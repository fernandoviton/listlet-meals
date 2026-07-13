// Shared view-layer helpers. Pure functions; no DOM, no window access inside.
// Loaded as a <script> in the browser and require()'d by Jest tests.

var ViewUtils = (function() {
    function formatMacros(m) {
        if (!m) return '';
        var parts = [];
        if (typeof m.cal === 'number') parts.push(m.cal + ' cal');
        if (typeof m.protein === 'number') parts.push(m.protein + 'g P');
        if (typeof m.carbs === 'number') parts.push(m.carbs + 'g C');
        if (typeof m.fat === 'number') parts.push(m.fat + 'g F');
        return parts.join(' • ');
    }

    // Local escape (element content only): single-quote escaping is intentionally
    // omitted — narrower than shared escapeHtml by design. Kept self-contained so
    // view/utils.js require()s standalone under Jest with no browser globals.
    function esc(s) {
        return String(s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    // Vulgar fractions we snap decimals to (rendering concern only — quantities are
    // stored as plain decimals).
    var FRACTIONS = [
        { v: 1 / 8, s: '⅛' },
        { v: 1 / 4, s: '¼' },
        { v: 1 / 3, s: '⅓' },
        { v: 3 / 8, s: '⅜' },
        { v: 1 / 2, s: '½' },
        { v: 5 / 8, s: '⅝' },
        { v: 2 / 3, s: '⅔' },
        { v: 3 / 4, s: '¾' },
        { v: 7 / 8, s: '⅞' }
    ];
    // Tight enough that 0.23 does NOT snap to ¼ (0.25) — falls back to a decimal.
    var FRAC_TOL = 0.0125;

    // Decimal → nice display: whole + snapped unicode fraction, else ≤2dp decimal.
    // null / undefined / non-number → ''.
    function formatQuantity(num) {
        if (typeof num !== 'number' || isNaN(num)) return '';
        var whole = Math.floor(num);
        var frac = num - whole;
        if (frac < FRAC_TOL) return String(whole);
        if (frac > 1 - FRAC_TOL) return String(whole + 1);
        for (var i = 0; i < FRACTIONS.length; i++) {
            if (Math.abs(frac - FRACTIONS[i].v) <= FRAC_TOL) {
                return (whole > 0 ? String(whole) : '') + FRACTIONS[i].s;
            }
        }
        return String(Math.round(num * 100) / 100);
    }

    // Smart volume-unit conversion (display only). Everything is compared in
    // teaspoons: 3 tsp = 1 tbsp, 16 tbsp = 1 cup.
    var TSP_PER = { tsp: 1, tbsp: 3, cup: 48 };
    var UNIT_ALIASES = {
        tsp: 'tsp', teaspoon: 'tsp', teaspoons: 'tsp',
        tbsp: 'tbsp', tbs: 'tbsp', tablespoon: 'tbsp', tablespoons: 'tbsp',
        cup: 'cup', cups: 'cup'
    };
    // Larger units to try for each source unit, largest first (so 24 tsp
    // becomes ½ cup, not 8 tbsp).
    var CONVERT_TARGETS = { tsp: ['cup', 'tbsp'], tbsp: ['cup'] };
    // A conversion is only worth showing when the target amount is "nice":
    // tbsp must land on a whole number; cups may also land on a kitchen
    // fraction, and anything under ¼ cup stays in tbsp.
    var NICE_FRACS = { tbsp: [], cup: [1 / 4, 1 / 3, 1 / 2, 2 / 3, 3 / 4] };
    var MIN_TARGET = { tbsp: 1, cup: 1 / 4 };
    var CONV_TOL = 0.02;

    // qty + unit → a nicer equivalent in a larger unit ('1 tbsp', '¼ cup'),
    // or null when there isn't one. Unknown units / non-positive qty → null.
    function convertQuantity(qty, unit) {
        if (typeof qty !== 'number' || isNaN(qty) || qty <= 0) return null;
        var canon = unit != null ? UNIT_ALIASES[String(unit).toLowerCase()] : null;
        if (!canon) return null;
        var targets = CONVERT_TARGETS[canon] || [];
        var tsp = qty * TSP_PER[canon];
        for (var i = 0; i < targets.length; i++) {
            var t = targets[i];
            var v = tsp / TSP_PER[t];
            if (v < MIN_TARGET[t] - CONV_TOL) continue;
            var whole = Math.round(v);
            if (whole >= 1 && Math.abs(v - whole) <= CONV_TOL) {
                return formatQuantity(whole) + ' ' + t;
            }
            var floor = Math.floor(v);
            var frac = v - floor;
            var nice = NICE_FRACS[t];
            for (var j = 0; j < nice.length; j++) {
                if (Math.abs(frac - nice[j]) <= CONV_TOL) {
                    return formatQuantity(floor + nice[j]) + ' ' + t;
                }
            }
        }
        return null;
    }

    // Render a structured recipe to an (already-escaped) HTML string shared by the
    // library card and the week modal. `factor` scales each numeric ingredient qty
    // (null qty never scales). A missing / null / {} / empty recipe → '(no recipe)'.
    function renderRecipeHtml(recipe, factor) {
        var f = Number(factor);
        if (isNaN(f)) f = 1;
        var base = (recipe && typeof recipe === 'object') ? recipe : {};
        var ingredients = Array.isArray(base.ingredients) ? base.ingredients : [];
        var steps = Array.isArray(base.steps) ? base.steps : [];
        if (ingredients.length === 0 && steps.length === 0) return '(no recipe)';

        var html = '';
        if (ingredients.length) {
            html += '<ul class="recipe-ingredients">';
            for (var i = 0; i < ingredients.length; i++) {
                var ing = ingredients[i] || {};
                var qty = (typeof ing.qty === 'number') ? ing.qty * f : null;
                var parts = [];
                var qtyStr = formatQuantity(qty);
                if (qtyStr) parts.push('<span class="ing-qty">' + esc(qtyStr) + '</span>');
                if (ing.unit) parts.push(esc(ing.unit));
                // Only when scaled: the stored amount is the author's chosen
                // measure; a multiplied one may read nicer in a larger unit.
                if (f !== 1) {
                    var conv = convertQuantity(qty, ing.unit);
                    if (conv) parts.push('<span class="ing-conv">(' + esc(conv) + ')</span>');
                }
                parts.push(esc(ing.item != null ? ing.item : ''));
                var line = parts.join(' ');
                if (ing.note) line += ' <span class="ing-note">(' + esc(ing.note) + ')</span>';
                html += '<li>' + line + '</li>';
            }
            html += '</ul>';
        }
        if (steps.length) {
            html += '<ol class="recipe-steps">';
            for (var j = 0; j < steps.length; j++) {
                html += '<li>' + esc(steps[j]) + '</li>';
            }
            html += '</ol>';
        }
        return html;
    }

    // Render a structured recipe to plain text (terminal / CLI). Mirrors
    // renderRecipeHtml's shape decisions — same qty formatting, same
    // '(no recipe)' fallback — but no HTML, no escaping, and no scaling
    // (the CLI shows the stored ×1 recipe).
    function formatRecipeText(recipe) {
        var base = (recipe && typeof recipe === 'object') ? recipe : {};
        var ingredients = Array.isArray(base.ingredients) ? base.ingredients : [];
        var steps = Array.isArray(base.steps) ? base.steps : [];
        if (ingredients.length === 0 && steps.length === 0) return '(no recipe)';

        var lines = [];
        if (ingredients.length) {
            lines.push('Ingredients:');
            for (var i = 0; i < ingredients.length; i++) {
                var ing = ingredients[i] || {};
                var parts = [];
                var qtyStr = formatQuantity(ing.qty);
                if (qtyStr) parts.push(qtyStr);
                if (ing.unit) parts.push(String(ing.unit));
                parts.push(ing.item != null ? String(ing.item) : '');
                var line = '  - ' + parts.join(' ');
                if (ing.note) line += ' (' + String(ing.note) + ')';
                lines.push(line);
            }
        }
        if (steps.length) {
            if (lines.length) lines.push('');
            lines.push('Steps:');
            for (var j = 0; j < steps.length; j++) {
                lines.push('  ' + (j + 1) + '. ' + String(steps[j]));
            }
        }
        return lines.join('\n');
    }

    // Weekday label, computed locally so view/utils.js stays standalone-
    // requirable (no MealsDates dependency). DOW is sat-first to match the
    // planner's week; index = (getUTCDay()+1)%7.
    var DOW_LABELS = ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'];

    // 'YYYY-MM-DD' → 'Sat 6/13' (weekday + M/D, no leading zeros).
    function formatDayLabel(iso) {
        var y = Number(iso.slice(0, 4));
        var m = Number(iso.slice(5, 7));
        var d = Number(iso.slice(8, 10));
        var dt = new Date(Date.UTC(y, m - 1, d));
        var label = DOW_LABELS[(dt.getUTCDay() + 1) % 7];
        return label + ' ' + m + '/' + d;
    }

    // A Date → 'YYYY-MM-DD' from its *local* components, so "today" is the
    // wall-clock day (never a UTC shift across midnight). Takes the Date as an
    // argument for testability.
    function localIsoDate(dateObj) {
        var y = dateObj.getFullYear();
        var m = dateObj.getMonth() + 1;
        var d = dateObj.getDate();
        return y + '-' + (m < 10 ? '0' : '') + m + '-' + (d < 10 ? '0' : '') + d;
    }

    return {
        formatMacros: formatMacros,
        formatQuantity: formatQuantity,
        convertQuantity: convertQuantity,
        renderRecipeHtml: renderRecipeHtml,
        formatRecipeText: formatRecipeText,
        formatDayLabel: formatDayLabel,
        localIsoDate: localIsoDate
    };
})();

if (typeof window !== 'undefined') window.ViewUtils = ViewUtils;
if (typeof module !== 'undefined' && module.exports) module.exports = ViewUtils;
