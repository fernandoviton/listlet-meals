const { test, expect } = require('./fixtures');

// Fixed Saturday anchor so the week is deterministic (no clock mocking). The
// week of 2026-06-06 runs Sat 6/6 → Fri 6/12.
const SAT = '2026-06-06';
const MON = '2026-06-08';
const WED = '2026-06-10';

function slotItem(id, date, order, opts) {
    opts = opts || {};
    const now = new Date().toISOString();
    return {
        id: id,
        list_name: 'week',
        content: JSON.stringify({
            kind: 'slot',
            library_id: opts.library_id || 'lib-' + id,
            date: date,
            meal_type: opts.meal_type || 'lunch',
            order: order
        }),
        created_at: now,
        updated_at: now
    };
}

function libraryItem(id, name, opts) {
    opts = opts || {};
    const now = new Date().toISOString();
    return {
        id: id,
        list_name: 'library',
        content: JSON.stringify({
            kind: 'meal',
            name: name,
            recipe: opts.recipe || { ingredients: [], steps: [] },
            default_meal_type: opts.meal_type || 'lunch',
            macros: opts.macros || {}
        }),
        created_at: now,
        updated_at: now
    };
}

async function seed(page, week, library) {
    await page.goto('/');
    await page.evaluate(({ week, library }) => {
        localStorage.clear();
        if (week) localStorage.setItem('listlet_listlet_meals_planner', JSON.stringify(week));
        if (library) localStorage.setItem('listlet_listlet_meals_library', JSON.stringify(library));
    }, { week, library });
}

// One Pasta meal (cal 500, protein 20) placed on Monday.
async function seedPastaMonday(page) {
    await seed(page,
        [slotItem('s1', MON, 0, { library_id: 'lib-pasta' })],
        [libraryItem('lib-pasta', 'Pasta', { macros: { cal: 500, protein: 20 } })]
    );
    await page.goto('/?list=planner&date=' + SAT);
}

async function openEditForm(page, date) {
    await page.locator('.day-column[data-date="' + date + '"] .slot-card .slot-name').click();
    await expect(page.locator('#recipe-dialog')).toHaveAttribute('open', '');
    await page.locator('#recipe-dialog .dialog-edit').click();
    const form = page.locator('#recipe-dialog .slot-edit-form');
    await expect(form).toBeVisible();
    return form;
}

async function editMondayPasta(page) {
    const form = await openEditForm(page, MON);
    await form.locator('input[name="name"]').fill('Pasta night');
    await form.locator('input[name="cal"]').fill('650');
    await form.locator('.slot-edit-save').click();
    await expect(page.locator('#recipe-dialog')).not.toHaveAttribute('open', '');
}

test('edit a placed slot: name + cal override the card, mark it edited, and update the day total', async ({ page }) => {
    await seedPastaMonday(page);

    await editMondayPasta(page);

    const card = page.locator('.day-column[data-date="' + MON + '"] .slot-card');
    await expect(card.locator('.slot-name')).toHaveText('Pasta night');
    await expect(card.locator('.slot-macros')).toContainText('650 cal');
    await expect(card).toHaveClass(/slot-edited/);
    await expect(card.locator('.slot-edited-mark')).toBeVisible();
    await expect(page.locator('.day-column[data-date="' + MON + '"] .day-summary')).toContainText('650 cal');
});

test('the edit persists across reload', async ({ page }) => {
    await seedPastaMonday(page);
    await editMondayPasta(page);

    await page.waitForTimeout(300);
    await page.goto('/?list=planner&date=' + SAT);

    const card = page.locator('.day-column[data-date="' + MON + '"] .slot-card');
    await expect(card.locator('.slot-name')).toHaveText('Pasta night');
    await expect(card).toHaveClass(/slot-edited/);
    await expect(page.locator('.day-column[data-date="' + MON + '"] .day-summary')).toContainText('650 cal');
});

test('the library meal itself is untouched by a slot edit', async ({ page }) => {
    await seedPastaMonday(page);
    await editMondayPasta(page);

    await page.waitForTimeout(300);
    await page.goto('/?list=library');
    await expect(page.locator('.library-name')).toHaveText(['Pasta']);
});

test('placing the same library meal on another day uses the original name/macros', async ({ page }) => {
    await seedPastaMonday(page);
    await editMondayPasta(page);

    await page.locator('.day-column[data-date="' + WED + '"] .day-add').click();
    await page.locator('#picker-dialog .picker-meal', { hasText: 'Pasta' }).click();

    const wedCard = page.locator('.day-column[data-date="' + WED + '"] .slot-card');
    await expect(wedCard.locator('.slot-name')).toHaveText('Pasta');
    await expect(wedCard.locator('.slot-macros')).toContainText('500 cal');
    await expect(wedCard).not.toHaveClass(/slot-edited/);

    // Monday's edited instance is unaffected by the new placement.
    await expect(page.locator('.day-column[data-date="' + MON + '"] .slot-name')).toHaveText('Pasta night');
});

test('reopening the edit form shows the overridden values; Reset to library reverts them', async ({ page }) => {
    await seedPastaMonday(page);
    await editMondayPasta(page);

    const form = await openEditForm(page, MON);
    await expect(form.locator('input[name="name"]')).toHaveValue('Pasta night');
    await expect(form.locator('input[name="cal"]')).toHaveValue('650');
    await expect(form.locator('input[name="protein"]')).toHaveValue('20');

    await form.locator('.slot-edit-reset').click();
    await expect(page.locator('#recipe-dialog')).not.toHaveAttribute('open', '');

    const card = page.locator('.day-column[data-date="' + MON + '"] .slot-card');
    await expect(card.locator('.slot-name')).toHaveText('Pasta');
    await expect(card.locator('.slot-macros')).toContainText('500 cal');
    await expect(card).not.toHaveClass(/slot-edited/);
    await expect(card.locator('.slot-edited-mark')).toHaveCount(0);
    await expect(page.locator('.day-column[data-date="' + MON + '"] .day-summary')).toContainText('500 cal');

    // And it stays reverted after reload.
    await page.waitForTimeout(300);
    await page.goto('/?list=planner&date=' + SAT);
    await expect(page.locator('.day-column[data-date="' + MON + '"] .slot-name')).toHaveText('Pasta');
    await expect(page.locator('.day-column[data-date="' + MON + '"] .slot-card')).not.toHaveClass(/slot-edited/);
});

test('saving the edit form unchanged leaves the slot un-edited (and shows no Reset button)', async ({ page }) => {
    await seedPastaMonday(page);

    const form = await openEditForm(page, MON);
    // A fresh, un-edited slot has no overrides, so no Reset button.
    await expect(form.locator('.slot-edit-reset')).toHaveCount(0);
    await form.locator('.slot-edit-save').click();
    await expect(page.locator('#recipe-dialog')).not.toHaveAttribute('open', '');

    const card = page.locator('.day-column[data-date="' + MON + '"] .slot-card');
    await expect(card.locator('.slot-name')).toHaveText('Pasta');
    await expect(card).not.toHaveClass(/slot-edited/);
    await expect(card.locator('.slot-edited-mark')).toHaveCount(0);
});

test('Cancel returns to the recipe view without saving', async ({ page }) => {
    await seedPastaMonday(page);

    const form = await openEditForm(page, MON);
    await form.locator('input[name="name"]').fill('Should not stick');
    await form.locator('.slot-edit-cancel').click();

    // Back to the normal modal view (or closed) — either way, nothing saved.
    await expect(page.locator('#recipe-dialog .slot-edit-form')).toHaveCount(0);
    if (await page.locator('#recipe-dialog[open]').count()) {
        await page.keyboard.press('Escape');
    }
    const card = page.locator('.day-column[data-date="' + MON + '"] .slot-card');
    await expect(card.locator('.slot-name')).toHaveText('Pasta');
    await expect(card).not.toHaveClass(/slot-edited/);
});
