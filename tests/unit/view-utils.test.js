const ViewUtils = require('../../view/utils');

describe('ViewUtils.formatMacros', () => {
    test('returns empty string for null / undefined', () => {
        expect(ViewUtils.formatMacros(null)).toBe('');
        expect(ViewUtils.formatMacros(undefined)).toBe('');
    });

    test('returns empty string for empty object', () => {
        expect(ViewUtils.formatMacros({})).toBe('');
    });

    test('formats all four keys in cal/P/C/F order with • separator', () => {
        expect(ViewUtils.formatMacros({ cal: 500, protein: 20, carbs: 50, fat: 10 }))
            .toBe('500 cal • 20g P • 50g C • 10g F');
    });

    test('emits only keys that are present, no leading or trailing separator', () => {
        expect(ViewUtils.formatMacros({ cal: 320 })).toBe('320 cal');
        expect(ViewUtils.formatMacros({ protein: 12, fat: 6 })).toBe('12g P • 6g F');
    });

    test('skips non-numeric values', () => {
        expect(ViewUtils.formatMacros({ cal: '500', protein: 20, carbs: null, fat: undefined }))
            .toBe('20g P');
    });
});

describe('ViewUtils.formatQuantity', () => {
    test('whole numbers render without a fraction', () => {
        expect(ViewUtils.formatQuantity(2)).toBe('2');
        expect(ViewUtils.formatQuantity(0)).toBe('0');
    });

    test('clean halves / quarters / thirds snap to unicode fractions', () => {
        expect(ViewUtils.formatQuantity(1.5)).toBe('1½');
        expect(ViewUtils.formatQuantity(0.5)).toBe('½');
        expect(ViewUtils.formatQuantity(0.25)).toBe('¼');
        expect(ViewUtils.formatQuantity(0.75)).toBe('¾');
        expect(ViewUtils.formatQuantity(2.75)).toBe('2¾');
        expect(ViewUtils.formatQuantity(2 / 3)).toBe('⅔');
        expect(ViewUtils.formatQuantity(1 / 3)).toBe('⅓');
    });

    test('a decimal with no clean fraction falls back to ≤2dp', () => {
        expect(ViewUtils.formatQuantity(0.2)).toBe('0.2');
        expect(ViewUtils.formatQuantity(1.23)).toBe('1.23');
    });

    test('null / undefined render as empty string', () => {
        expect(ViewUtils.formatQuantity(null)).toBe('');
        expect(ViewUtils.formatQuantity(undefined)).toBe('');
    });
});

describe('ViewUtils.convertQuantity', () => {
    test('3 tsp converts up to 1 tbsp', () => {
        expect(ViewUtils.convertQuantity(3, 'tsp')).toBe('1 tbsp');
        expect(ViewUtils.convertQuantity(6, 'tsp')).toBe('2 tbsp');
    });

    test('tbsp converts up to nice cup fractions', () => {
        expect(ViewUtils.convertQuantity(4, 'tbsp')).toBe('¼ cup');
        expect(ViewUtils.convertQuantity(8, 'tbsp')).toBe('½ cup');
        expect(ViewUtils.convertQuantity(12, 'tbsp')).toBe('¾ cup');
        expect(ViewUtils.convertQuantity(16, 'tbsp')).toBe('1 cup');
        expect(ViewUtils.convertQuantity(24, 'tbsp')).toBe('1½ cup');
    });

    test('thirds of a cup are recognized', () => {
        expect(ViewUtils.convertQuantity(16 / 3, 'tbsp')).toBe('⅓ cup');
        expect(ViewUtils.convertQuantity(32 / 3, 'tbsp')).toBe('⅔ cup');
    });

    test('tsp prefers the largest nice unit', () => {
        expect(ViewUtils.convertQuantity(24, 'tsp')).toBe('½ cup');
        expect(ViewUtils.convertQuantity(12, 'tsp')).toBe('¼ cup');
    });

    test('amounts with no nicer equivalent return null', () => {
        expect(ViewUtils.convertQuantity(2, 'tsp')).toBe(null);   // ⅔ tbsp — not nice
        expect(ViewUtils.convertQuantity(4, 'tsp')).toBe(null);   // 1⅓ tbsp — not whole
        expect(ViewUtils.convertQuantity(5, 'tbsp')).toBe(null);  // 0.3125 cup
        expect(ViewUtils.convertQuantity(2, 'tbsp')).toBe(null);  // ⅛ cup — below min
        expect(ViewUtils.convertQuantity(1.5, 'tsp')).toBe(null); // ½ tbsp — not whole
    });

    test('unit aliases and case are normalized', () => {
        expect(ViewUtils.convertQuantity(3, 'teaspoons')).toBe('1 tbsp');
        expect(ViewUtils.convertQuantity(3, 'teaspoon')).toBe('1 tbsp');
        expect(ViewUtils.convertQuantity(4, 'Tbsp')).toBe('¼ cup');
        expect(ViewUtils.convertQuantity(4, 'tablespoons')).toBe('¼ cup');
    });

    test('non-volume units, cups, and invalid qty return null', () => {
        expect(ViewUtils.convertQuantity(200, 'g')).toBe(null);
        expect(ViewUtils.convertQuantity(2, 'cup')).toBe(null);
        expect(ViewUtils.convertQuantity(null, 'tsp')).toBe(null);
        expect(ViewUtils.convertQuantity(0, 'tsp')).toBe(null);
        expect(ViewUtils.convertQuantity(3, null)).toBe(null);
        expect(ViewUtils.convertQuantity(3, undefined)).toBe(null);
    });
});

describe('ViewUtils.formatDayLabel', () => {
    test('renders weekday + M/D with no leading zeros', () => {
        expect(ViewUtils.formatDayLabel('2026-06-06')).toBe('Sat 6/6');
        expect(ViewUtils.formatDayLabel('2026-06-13')).toBe('Sat 6/13');
        expect(ViewUtils.formatDayLabel('2026-06-08')).toBe('Mon 6/8');
        expect(ViewUtils.formatDayLabel('2026-12-31')).toBe('Thu 12/31');
    });
});

describe('ViewUtils.localIsoDate', () => {
    test('formats a Date as YYYY-MM-DD from its local components', () => {
        // Construct via local-component args so the test is timezone-agnostic.
        expect(ViewUtils.localIsoDate(new Date(2026, 5, 6))).toBe('2026-06-06');
        expect(ViewUtils.localIsoDate(new Date(2026, 11, 31))).toBe('2026-12-31');
        expect(ViewUtils.localIsoDate(new Date(2026, 0, 1))).toBe('2026-01-01');
    });
});

describe('ViewUtils.formatRecipeText', () => {
    const recipe = {
        ingredients: [
            { qty: 200, unit: 'g', item: 'pasta' },
            { qty: 0.5, unit: 'cup', item: 'parmesan', note: 'grated' },
            { qty: null, unit: null, item: 'salt', note: 'to taste' }
        ],
        steps: ['Boil water.', 'Cook pasta 10 min.']
    };

    test('renders an ingredients block and a numbered steps block', () => {
        const text = ViewUtils.formatRecipeText(recipe);
        expect(text).toContain('Ingredients:');
        expect(text).toContain('- 200 g pasta');
        expect(text).toContain('- ½ cup parmesan (grated)');
        expect(text).toContain('- salt (to taste)');
        expect(text).toContain('Steps:');
        expect(text).toContain('1. Boil water.');
        expect(text).toContain('2. Cook pasta 10 min.');
    });

    test('a qty:null row shows just the item (and note), no leading space', () => {
        const text = ViewUtils.formatRecipeText({
            ingredients: [{ qty: null, unit: null, item: 'salt', note: 'to taste' }],
            steps: []
        });
        expect(text).toContain('- salt (to taste)');
        expect(text).not.toContain('Steps:');
    });

    test('an ingredients-only recipe omits the Steps block', () => {
        const text = ViewUtils.formatRecipeText({
            ingredients: [{ qty: 1, unit: 'cup', item: 'rice' }],
            steps: []
        });
        expect(text).toContain('Ingredients:');
        expect(text).not.toContain('Steps:');
    });

    test('empty / null / undefined / {} recipe renders "(no recipe)"', () => {
        expect(ViewUtils.formatRecipeText({ ingredients: [], steps: [] })).toBe('(no recipe)');
        expect(ViewUtils.formatRecipeText(null)).toBe('(no recipe)');
        expect(ViewUtils.formatRecipeText(undefined)).toBe('(no recipe)');
        expect(ViewUtils.formatRecipeText({})).toBe('(no recipe)');
    });
});

describe('ViewUtils.renderRecipeHtml', () => {
    const recipe = {
        ingredients: [
            { qty: 200, unit: 'g', item: 'pasta' },
            { qty: 0.5, unit: 'cup', item: 'parmesan', note: 'grated' },
            { qty: null, unit: null, item: 'salt', note: 'to taste' }
        ],
        steps: ['Boil water.', 'Cook pasta 10 min.']
    };

    test('renders an ingredient list and a numbered step list', () => {
        const html = ViewUtils.renderRecipeHtml(recipe, 1);
        expect(html).toContain('recipe-ingredients');
        expect(html).toContain('recipe-steps');
        expect(html).toContain('200');
        expect(html).toContain('g');
        expect(html).toContain('pasta');
        expect(html).toContain('½');
        expect(html).toContain('parmesan');
        expect(html).toContain('grated');
        expect(html).toContain('Boil water.');
        expect(html).toContain('Cook pasta 10 min.');
    });

    test('a qty:null row shows just the item (and note), no qty', () => {
        const html = ViewUtils.renderRecipeHtml({
            ingredients: [{ qty: null, unit: null, item: 'salt', note: 'to taste' }],
            steps: []
        }, 1);
        expect(html).toContain('salt');
        expect(html).toContain('to taste');
    });

    test('scales numeric quantities by the factor; null qty unchanged', () => {
        const html = ViewUtils.renderRecipeHtml(recipe, 2);
        expect(html).toContain('400');
        expect(html).toContain('1'); // 0.5 cup parmesan ×2 = 1
        expect(html).toContain('salt');
    });

    test('escapes its input', () => {
        const html = ViewUtils.renderRecipeHtml({
            ingredients: [{ qty: 1, unit: '<b>', item: 'a & b', note: '"x"' }],
            steps: ['<script>boom</script>']
        }, 1);
        expect(html).not.toContain('<script>boom');
        expect(html).toContain('&lt;script&gt;');
        expect(html).toContain('a &amp; b');
        expect(html).toContain('&lt;b&gt;');
    });

    test('a scaled qty with a nicer unit shows the conversion in parentheses', () => {
        const html = ViewUtils.renderRecipeHtml({
            ingredients: [{ qty: 1, unit: 'tsp', item: 'vanilla' }],
            steps: []
        }, 3);
        expect(html).toContain('ing-conv');
        expect(html).toContain('(1 tbsp)');
    });

    test('tbsp scaled to a nice cup fraction shows the cup conversion', () => {
        const html = ViewUtils.renderRecipeHtml({
            ingredients: [{ qty: 2, unit: 'tbsp', item: 'butter' }],
            steps: []
        }, 2);
        expect(html).toContain('(¼ cup)');
    });

    test('no conversion is shown at ×1', () => {
        const html = ViewUtils.renderRecipeHtml({
            ingredients: [{ qty: 4, unit: 'tbsp', item: 'butter' }],
            steps: []
        }, 1);
        expect(html).not.toContain('ing-conv');
        expect(html).not.toContain('cup');
    });

    test('no conversion span when the scaled amount has no nicer unit', () => {
        const html = ViewUtils.renderRecipeHtml({
            ingredients: [{ qty: 1, unit: 'tsp', item: 'vanilla' }],
            steps: []
        }, 2);
        expect(html).not.toContain('ing-conv');
    });

    test('empty / null / undefined / {} recipe renders "(no recipe)"', () => {
        expect(ViewUtils.renderRecipeHtml({ ingredients: [], steps: [] }, 1)).toBe('(no recipe)');
        expect(ViewUtils.renderRecipeHtml(null, 1)).toBe('(no recipe)');
        expect(ViewUtils.renderRecipeHtml(undefined, 1)).toBe('(no recipe)');
        expect(ViewUtils.renderRecipeHtml({}, 1)).toBe('(no recipe)');
    });
});
