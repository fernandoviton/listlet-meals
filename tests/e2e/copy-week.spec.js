const { test, expect } = require('./fixtures');

// Copy-from-another-week: the planner's Copy button opens a dialog with a
// native date input (any date picks its containing week; defaults to last
// week) and per-meal-type checkboxes (all checked). Copying only ADDS —
// existing target slots are never touched.

const TGT_SAT = '2026-06-06';   // viewed week
const SRC_SAT = '2026-05-30';   // last week (the default source)
const OLD_SAT = '2026-05-23';   // two weeks back (a custom source)

function meal(id, name, type) {
    return {
        id: id, list_name: 'library',
        content: JSON.stringify({
            kind: 'meal', name: name, recipe: { ingredients: [], steps: [] },
            default_meal_type: type, macros: { cal: 100 }
        }),
        created_at: new Date().toISOString(), updated_at: new Date().toISOString()
    };
}

function slot(id, libraryId, date, mealType, order) {
    return {
        id: id, list_name: 'planner',
        content: JSON.stringify({
            kind: 'slot', library_id: libraryId, date: date,
            meal_type: mealType, order: order
        }),
        created_at: new Date().toISOString(), updated_at: new Date().toISOString()
    };
}

async function seed(page) {
    await page.goto('/');
    await page.evaluate(({ library, slots }) => {
        localStorage.clear();
        localStorage.setItem('listlet_listlet_meals_library', JSON.stringify(library));
        localStorage.setItem('listlet_listlet_meals_planner', JSON.stringify(slots));
    }, {
        library: [
            meal('lib-b', 'Oatmeal', 'breakfast'),
            meal('lib-l', 'Chicken Wrap', 'lunch'),
            meal('lib-d', 'Pasta', 'dinner'),
            meal('lib-s', 'Yogurt', 'snack')
        ],
        slots: [
            // Source week (last week): Sat breakfast+snack, Mon lunch, Fri dinner.
            slot('s1', 'lib-b', '2026-05-30', 'breakfast', 0),
            slot('s2', 'lib-s', '2026-05-30', 'snack', 0),
            slot('s3', 'lib-l', '2026-06-01', 'lunch', 0),
            slot('s4', 'lib-d', '2026-06-05', 'dinner', 0),
            // Two weeks back: one dinner (for the custom-source test).
            slot('s5', 'lib-l', '2026-05-23', 'dinner', 0),
            // Target week already has a Saturday dinner — copy must keep it.
            slot('t1', 'lib-d', '2026-06-06', 'dinner', 0)
        ]
    });
}

function section(page, date, type) {
    return page.locator('.meal-section[data-date="' + date + '"][data-meal-type="' + type + '"] .slot-card');
}

test('Copy opens a dialog defaulting to last week with all meal types checked', async ({ page }) => {
    await seed(page);
    await page.goto('/?list=planner&date=' + TGT_SAT);

    await page.locator('.week-nav-copy').click();
    const dialog = page.locator('#copy-dialog');
    await expect(dialog).toBeVisible();

    await expect(dialog.locator('input[type="date"]')).toHaveValue(SRC_SAT);
    await expect(dialog.locator('.copy-source-week')).toHaveText(/Sat 5\/30/);
    for (const t of ['breakfast', 'lunch', 'dinner', 'snack']) {
        await expect(dialog.locator('input[name="copy-type"][value="' + t + '"]')).toBeChecked();
    }
});

test('copying all types lands every slot on the matching weekday and keeps existing slots', async ({ page }) => {
    await seed(page);
    await page.goto('/?list=planner&date=' + TGT_SAT);

    await page.locator('.week-nav-copy').click();
    await page.locator('#copy-dialog .copy-submit').click();
    await expect(page.locator('#copy-dialog')).not.toBeVisible();

    await expect(section(page, '2026-06-06', 'breakfast')).toHaveText(/Oatmeal/);
    await expect(section(page, '2026-06-06', 'snack')).toHaveText(/Yogurt/);
    await expect(section(page, '2026-06-08', 'lunch')).toHaveText(/Chicken Wrap/);
    await expect(section(page, '2026-06-12', 'dinner')).toHaveText(/Pasta/);
    // Only adds: the pre-existing Saturday dinner is still there, plus nothing
    // else landed on it (source had no Saturday dinner).
    await expect(section(page, '2026-06-06', 'dinner')).toHaveCount(1);

    // Persisted, not just rendered.
    await page.reload();
    await expect(section(page, '2026-06-08', 'lunch')).toHaveText(/Chicken Wrap/);
});

test('unchecking meal types copies only the checked ones', async ({ page }) => {
    await seed(page);
    await page.goto('/?list=planner&date=' + TGT_SAT);

    await page.locator('.week-nav-copy').click();
    const dialog = page.locator('#copy-dialog');
    for (const t of ['lunch', 'dinner', 'snack']) {
        await dialog.locator('input[name="copy-type"][value="' + t + '"]').uncheck();
    }
    await dialog.locator('.copy-submit').click();
    await expect(dialog).not.toBeVisible();

    await expect(section(page, '2026-06-06', 'breakfast')).toHaveText(/Oatmeal/);
    await expect(section(page, '2026-06-06', 'snack')).toHaveCount(0);
    await expect(section(page, '2026-06-08', 'lunch')).toHaveCount(0);
    await expect(section(page, '2026-06-12', 'dinner')).toHaveCount(0);
});

test('picking any date selects its containing week as the source', async ({ page }) => {
    await seed(page);
    await page.goto('/?list=planner&date=' + TGT_SAT);

    await page.locator('.week-nav-copy').click();
    const dialog = page.locator('#copy-dialog');
    // A mid-week date (Wed 5/27) snaps to the week of Sat 5/23.
    await dialog.locator('input[type="date"]').fill('2026-05-27');
    await expect(dialog.locator('.copy-source-week')).toHaveText(/Sat 5\/23/);
    await dialog.locator('.copy-submit').click();
    await expect(dialog).not.toBeVisible();

    // s5 was a Saturday dinner two weeks back → lands on Sat 6/6 after the
    // existing dinner.
    const satDinner = section(page, '2026-06-06', 'dinner');
    await expect(satDinner).toHaveCount(2);
    await expect(satDinner.nth(1)).toHaveText(/Chicken Wrap/);
});

test('copying the viewed week onto itself is rejected', async ({ page }) => {
    await seed(page);
    await page.goto('/?list=planner&date=' + TGT_SAT);

    await page.locator('.week-nav-copy').click();
    const dialog = page.locator('#copy-dialog');
    await dialog.locator('input[type="date"]').fill(TGT_SAT);
    await dialog.locator('.copy-submit').click();

    await expect(dialog).toBeVisible();
    await expect(dialog.locator('.copy-error')).toBeVisible();
    await expect(section(page, '2026-06-06', 'dinner')).toHaveCount(1);
});

test('an empty source week reports there is nothing to copy', async ({ page }) => {
    await seed(page);
    await page.goto('/?list=planner&date=' + TGT_SAT);

    await page.locator('.week-nav-copy').click();
    const dialog = page.locator('#copy-dialog');
    await dialog.locator('input[type="date"]').fill('2026-04-04'); // empty week
    await dialog.locator('.copy-submit').click();

    await expect(dialog).toBeVisible();
    await expect(dialog.locator('.copy-error')).toHaveText(/Nothing to copy/i);
});
