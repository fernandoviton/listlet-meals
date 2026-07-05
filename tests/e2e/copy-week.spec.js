const { test, expect } = require('./fixtures');

// Copy-to-another-week: the planner's Copy button opens a dialog that copies
// the VIEWED week onto a destination week picked with a native date input
// (any date picks its containing week; defaults to today), filtered by
// per-meal-type checkboxes (all checked). Copying only ADDS — existing
// destination slots are never touched — and on success the app navigates to
// the destination week so the result is visible.

const SRC_SAT = '2026-05-30';   // viewed (source) week — has slots
const DST_SAT = '2026-06-06';   // destination week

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
            // Viewed (source) week: Sat breakfast+snack, Mon lunch, Fri dinner.
            slot('s1', 'lib-b', '2026-05-30', 'breakfast', 0),
            slot('s2', 'lib-s', '2026-05-30', 'snack', 0),
            slot('s3', 'lib-l', '2026-06-01', 'lunch', 0),
            slot('s4', 'lib-d', '2026-06-05', 'dinner', 0),
            // Destination week already has a Saturday dinner — copy must keep it.
            slot('t1', 'lib-d', '2026-06-06', 'dinner', 0)
        ]
    });
}

function section(page, date, type) {
    return page.locator('.meal-section[data-date="' + date + '"][data-meal-type="' + type + '"] .slot-card');
}

test('Copy opens a dialog defaulting to today with all meal types checked', async ({ page }) => {
    await seed(page);
    await page.goto('/?list=planner&date=' + SRC_SAT);

    await page.locator('.week-nav-copy').click();
    const dialog = page.locator('#copy-dialog');
    await expect(dialog).toBeVisible();

    // Destination defaults to today's local date (the current week).
    const todayIso = await page.evaluate(() => {
        const d = new Date();
        const p = n => (n < 10 ? '0' : '') + n;
        return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
    });
    await expect(dialog.locator('input[type="date"]')).toHaveValue(todayIso);
    await expect(dialog.locator('.copy-dest-week')).toHaveText(/Week of/);
    for (const t of ['breakfast', 'lunch', 'dinner', 'snack']) {
        await expect(dialog.locator('input[name="copy-type"][value="' + t + '"]')).toBeChecked();
    }
    for (const d of ['sat', 'sun', 'mon', 'tue', 'wed', 'thu', 'fri']) {
        await expect(dialog.locator('input[name="copy-day"][value="' + d + '"]')).toBeChecked();
    }
});

test('unchecking days copies only the checked weekdays', async ({ page }) => {
    await seed(page);
    await page.goto('/?list=planner&date=' + SRC_SAT);

    await page.locator('.week-nav-copy').click();
    const dialog = page.locator('#copy-dialog');
    await dialog.locator('input[type="date"]').fill(DST_SAT);
    for (const d of ['sun', 'mon', 'tue', 'wed', 'thu', 'fri']) {
        await dialog.locator('input[name="copy-day"][value="' + d + '"]').uncheck();
    }
    await dialog.locator('.copy-submit').click();
    await expect(page).toHaveURL(/date=2026-06-06/);

    // Only Saturday's slots came over.
    await expect(section(page, '2026-06-06', 'breakfast')).toHaveText(/Oatmeal/);
    await expect(section(page, '2026-06-06', 'snack')).toHaveText(/Yogurt/);
    await expect(section(page, '2026-06-08', 'lunch')).toHaveCount(0);
    await expect(section(page, '2026-06-12', 'dinner')).toHaveCount(0);
});

test('no days checked is rejected', async ({ page }) => {
    await seed(page);
    await page.goto('/?list=planner&date=' + SRC_SAT);

    await page.locator('.week-nav-copy').click();
    const dialog = page.locator('#copy-dialog');
    await dialog.locator('input[type="date"]').fill(DST_SAT);
    for (const d of ['sat', 'sun', 'mon', 'tue', 'wed', 'thu', 'fri']) {
        await dialog.locator('input[name="copy-day"][value="' + d + '"]').uncheck();
    }
    await dialog.locator('.copy-submit').click();

    await expect(dialog).toBeVisible();
    await expect(dialog.locator('.copy-error')).toHaveText(/at least one day/i);
});

test('the destination label flags the current week and the viewed week without opening the picker', async ({ page }) => {
    await seed(page);
    await page.goto('/?list=planner&date=' + SRC_SAT);

    await page.locator('.week-nav-copy').click();
    const dialog = page.locator('#copy-dialog');
    const label = dialog.locator('.copy-dest-week');

    // Default destination is today → flagged as this week, at a glance.
    await expect(label).toHaveText(/this week/);

    // Some other week → plain label, no marker.
    await dialog.locator('input[type="date"]').fill(DST_SAT);
    await expect(label).toHaveText(/Week of Sat 6\/6/);
    await expect(label).not.toHaveText(/this week/);

    // The viewed week → warned before submitting (it would be rejected).
    await dialog.locator('input[type="date"]').fill(SRC_SAT);
    await expect(label).toHaveText(/viewing/);
});

test('copying all types lands the viewed week on the destination weekdays, keeps existing slots, and navigates there', async ({ page }) => {
    await seed(page);
    await page.goto('/?list=planner&date=' + SRC_SAT);

    await page.locator('.week-nav-copy').click();
    await page.locator('#copy-dialog input[type="date"]').fill(DST_SAT);
    await page.locator('#copy-dialog .copy-submit').click();

    // Success navigates to the destination week.
    await expect(page).toHaveURL(/date=2026-06-06/);
    await expect(page.locator('.week-nav-label')).toHaveText('Week of Sat 6/6');

    await expect(section(page, '2026-06-06', 'breakfast')).toHaveText(/Oatmeal/);
    await expect(section(page, '2026-06-06', 'snack')).toHaveText(/Yogurt/);
    await expect(section(page, '2026-06-08', 'lunch')).toHaveText(/Chicken Wrap/);
    await expect(section(page, '2026-06-12', 'dinner')).toHaveText(/Pasta/);
    // Only adds: the pre-existing Saturday dinner is still there, plus nothing
    // else landed on it (the source had no Saturday dinner).
    await expect(section(page, '2026-06-06', 'dinner')).toHaveCount(1);

    // Persisted, not just rendered.
    await page.reload();
    await expect(section(page, '2026-06-08', 'lunch')).toHaveText(/Chicken Wrap/);
});

test('unchecking meal types copies only the checked ones', async ({ page }) => {
    await seed(page);
    await page.goto('/?list=planner&date=' + SRC_SAT);

    await page.locator('.week-nav-copy').click();
    const dialog = page.locator('#copy-dialog');
    await dialog.locator('input[type="date"]').fill(DST_SAT);
    for (const t of ['lunch', 'dinner', 'snack']) {
        await dialog.locator('input[name="copy-type"][value="' + t + '"]').uncheck();
    }
    await dialog.locator('.copy-submit').click();
    await expect(page).toHaveURL(/date=2026-06-06/);

    await expect(section(page, '2026-06-06', 'breakfast')).toHaveText(/Oatmeal/);
    await expect(section(page, '2026-06-06', 'snack')).toHaveCount(0);
    await expect(section(page, '2026-06-08', 'lunch')).toHaveCount(0);
    await expect(section(page, '2026-06-12', 'dinner')).toHaveCount(0);
});

test('picking any date selects its containing week as the destination', async ({ page }) => {
    await seed(page);
    await page.goto('/?list=planner&date=' + SRC_SAT);

    await page.locator('.week-nav-copy').click();
    const dialog = page.locator('#copy-dialog');
    // A mid-week date (Wed 6/10) snaps to the week of Sat 6/6.
    await dialog.locator('input[type="date"]').fill('2026-06-10');
    await expect(dialog.locator('.copy-dest-week')).toHaveText(/Sat 6\/6/);
    await dialog.locator('.copy-submit').click();

    await expect(page).toHaveURL(/date=2026-06-06/);
    // Source Sat dinner? None — but Fri dinner lands on Fri 6/12.
    await expect(section(page, '2026-06-12', 'dinner')).toHaveText(/Pasta/);
    // The destination's pre-existing Saturday dinner is joined by nothing.
    await expect(section(page, '2026-06-06', 'dinner')).toHaveCount(1);
});

test('copying the viewed week onto itself is rejected', async ({ page }) => {
    await seed(page);
    await page.goto('/?list=planner&date=' + SRC_SAT);

    await page.locator('.week-nav-copy').click();
    const dialog = page.locator('#copy-dialog');
    await dialog.locator('input[type="date"]').fill(SRC_SAT);
    await dialog.locator('.copy-submit').click();

    await expect(dialog).toBeVisible();
    await expect(dialog.locator('.copy-error')).toBeVisible();
    await expect(page).toHaveURL(/date=2026-05-30/); // stayed put
});

test('an empty viewed week reports there is nothing to copy', async ({ page }) => {
    await seed(page);
    await page.goto('/?list=planner&date=2026-04-04'); // empty week

    await page.locator('.week-nav-copy').click();
    const dialog = page.locator('#copy-dialog');
    await dialog.locator('input[type="date"]').fill(DST_SAT);
    await dialog.locator('.copy-submit').click();

    await expect(dialog).toBeVisible();
    await expect(dialog.locator('.copy-error')).toHaveText(/Nothing to copy/i);
});
