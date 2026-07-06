const { test, expect } = require('./fixtures');

function slotRow(id, date) {
    const now = new Date().toISOString();
    return {
        id: id,
        list_name: 'planner',
        content: JSON.stringify({ kind: 'slot', library_id: 'lib-x', date: date, meal_type: 'dinner', order: 0 }),
        created_at: now,
        updated_at: now
    };
}

function metaRow(id, list, type, deletedAt) {
    const now = new Date().toISOString();
    return {
        id: id,
        list_name: '_lists',
        content: JSON.stringify({ kind: 'list_meta', list: list, type: type, deleted_at: deletedAt || null }),
        created_at: now,
        updated_at: now
    };
}

async function seed(page, opts) {
    opts = opts || {};
    await page.goto('/');
    await page.evaluate((opts) => {
        localStorage.clear();
        if (opts.planner) localStorage.setItem('listlet_listlet_meals_planner', JSON.stringify(opts.planner));
        if (opts.metas) localStorage.setItem('listlet_listlet_meals__lists', JSON.stringify(opts.metas));
    }, opts);
    await page.goto('/');
}

test('home shows type badges, sorted calendars first, and hides the meta list', async ({ page }) => {
    await seed(page, { planner: [slotRow('s1', '2026-06-06')] });

    const items = page.locator('.home-list-item');
    // planner (calendar) sorts before library (mock seed creates the library list)
    await expect(items.first().locator('.home-list-name')).toContainText('planner');
    await expect(items.first().locator('.home-type-badge')).toHaveText('calendar');
    await expect(page.locator('.home-list-item', { hasText: 'library' }).locator('.home-type-badge')).toHaveText('library');
    await expect(page.locator('.home-list-item', { hasText: '_lists' })).toHaveCount(0);
});

test('create with a name + type persists the list and opens it', async ({ page }) => {
    await seed(page, {});

    await page.locator('.home-create-name').fill('trip-food');
    await page.locator('.home-create-type').selectOption('calendar');
    await page.locator('.home-create-btn').click();
    await expect(page).toHaveURL(/\?list=trip-food$/);

    // Back on home, the still-empty list exists (anchored by its meta row).
    await page.goto('/');
    const row = page.locator('.home-list-item', { hasText: 'trip-food' });
    await expect(row).toHaveCount(1);
    await expect(row.locator('.home-type-badge')).toHaveText('calendar');
});

test('a created capture-type list dispatches to the capture view', async ({ page }) => {
    await seed(page, {});

    await page.locator('.home-create-name').fill('food-log');
    await page.locator('.home-create-type').selectOption('capture');
    await page.locator('.home-create-btn').click();

    await expect(page).toHaveURL(/\?list=food-log$/);
    await expect(page.locator('.capture-box')).toBeVisible();
});

test('delete moves a list into the collapsed Deleted section; restore brings it back', async ({ page }) => {
    await seed(page, { planner: [slotRow('s1', '2026-06-06')] });

    const row = page.locator('.home-list-item', { hasText: 'planner' });
    await row.locator('.home-list-delete').click();

    // Gone from the active list, present (but collapsed) under Deleted.
    await expect(page.locator('.home-list-item', { hasText: 'planner' })).toHaveCount(0);
    const deleted = page.locator('.home-deleted');
    await expect(deleted.locator('summary')).toContainText('Deleted');
    const deletedRow = deleted.locator('.home-deleted-item', { hasText: 'planner' });
    await expect(deletedRow).toBeHidden();

    // Survives a reload (deleted_at persisted on the meta row).
    await page.reload();
    await expect(page.locator('.home-list-item', { hasText: 'planner' })).toHaveCount(0);

    // Expand + restore.
    await page.locator('.home-deleted summary').click();
    await page.locator('.home-deleted-item', { hasText: 'planner' }).locator('.home-list-restore').click();
    await expect(page.locator('.home-list-item', { hasText: 'planner' })).toHaveCount(1);
});

test('a pre-deleted list stays out of the active list across loads', async ({ page }) => {
    await seed(page, {
        planner: [slotRow('s1', '2026-06-06')],
        metas: [metaRow('m1', 'planner', 'calendar', '2026-07-01T00:00:00Z')]
    });

    await expect(page.locator('.home-lists .home-list-item', { hasText: 'planner' })).toHaveCount(0);
    await page.locator('.home-deleted summary').click();
    await expect(page.locator('.home-deleted-item', { hasText: 'planner' })).toBeVisible();
});
