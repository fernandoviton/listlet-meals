// Week-slot logic: ordering, add / move / remove / retype slots in a (date,
// meal_type) section. Pure functions, no DOM, no window access inside.
// Loaded as a <script> in the browser and require()'d by Jest tests.

var MealsSlots = (function() {
    var Content = (typeof module !== 'undefined' && module.exports)
        ? require('./content')
        : MealsContent;
    var Dates = (typeof module !== 'undefined' && module.exports)
        ? require('./dates')
        : MealsDates;

    function nextOrder(slots, date, mealType) {
        var max = -1;
        for (var i = 0; i < slots.length; i++) {
            if (slots[i].date === date && slots[i].meal_type === mealType
                && typeof slots[i].order === 'number' && slots[i].order > max) {
                max = slots[i].order;
            }
        }
        return max + 1;
    }

    function addSlot(weekItems, libraryMeal, date) {
        var meal = Content.parseContent(libraryMeal.content) || {};
        var existingSlots = [];
        for (var i = 0; i < weekItems.length; i++) {
            var parsed = Content.parseContent(weekItems[i].content);
            if (parsed && parsed.kind === 'slot') existingSlots.push(parsed);
        }
        var mealType = meal.default_meal_type || 'dinner';
        var slot = {
            kind: 'slot',
            library_id: libraryMeal.id,
            date: date,
            meal_type: mealType,
            order: nextOrder(existingSlots, date, mealType)
        };
        return { newSlotContent: Content.serialize(slot) };
    }

    function moveSlot(slots, id, toDate, toMealType, toIndex) {
        var copy = slots.map(function(s) {
            return Object.assign({}, s);
        });
        var moving = null;
        for (var i = 0; i < copy.length; i++) {
            if (copy[i].id === id) { moving = copy[i]; break; }
        }
        if (!moving) return copy;

        var fromDate = moving.date;
        var fromMealType = moving.meal_type;

        var targetSection = copy
            .filter(function(s) { return s.date === toDate && s.meal_type === toMealType && s.id !== id; })
            .sort(function(a, b) { return a.order - b.order; });

        moving.date = toDate;
        moving.meal_type = toMealType;
        var clampedIndex = Math.max(0, Math.min(toIndex, targetSection.length));
        targetSection.splice(clampedIndex, 0, moving);
        targetSection.forEach(function(s, idx) { s.order = idx; });

        if (fromDate !== toDate || fromMealType !== toMealType) {
            var sourceSection = copy
                .filter(function(s) { return s.date === fromDate && s.meal_type === fromMealType && s.id !== id; })
                .sort(function(a, b) { return a.order - b.order; });
            sourceSection.forEach(function(s, idx) { s.order = idx; });
        }

        return copy;
    }

    function removeSlot(slots, id) {
        var removed = null;
        var kept = [];
        for (var i = 0; i < slots.length; i++) {
            if (slots[i].id === id) {
                removed = slots[i];
            } else {
                kept.push(Object.assign({}, slots[i]));
            }
        }
        if (!removed) return kept;
        var sameSection = kept
            .filter(function(s) { return s.date === removed.date && s.meal_type === removed.meal_type; })
            .sort(function(a, b) { return a.order - b.order; });
        sameSection.forEach(function(s, idx) { s.order = idx; });
        return kept;
    }

    var MACRO_KEYS = ['cal', 'protein', 'carbs', 'fat'];

    // Coerce raw form macros into { key: <finite number> } keeping only keys
    // whose value coerces cleanly (same pattern as MealsLibrary.makeLibraryMeal).
    function normalizeOverrideMacros(rawMacros) {
        rawMacros = rawMacros || {};
        var macros = {};
        for (var i = 0; i < MACRO_KEYS.length; i++) {
            var key = MACRO_KEYS[i];
            var num = Number(rawMacros[key]);
            if (rawMacros[key] !== null && rawMacros[key] !== undefined && rawMacros[key] !== ''
                && !isNaN(num) && isFinite(num)) {
                macros[key] = num;
            }
        }
        return macros;
    }

    function macrosEqual(a, b) {
        for (var i = 0; i < MACRO_KEYS.length; i++) {
            var key = MACRO_KEYS[i];
            var inA = Object.prototype.hasOwnProperty.call(a, key);
            var inB = Object.prototype.hasOwnProperty.call(b, key);
            if (inA !== inB) return false;
            if (inA && a[key] !== b[key]) return false;
        }
        return true;
    }

    // Build a per-slot overrides object ({ name?, macros? }) from raw form
    // values, or null when the form matches the library meal — so saving an
    // unchanged form clears/skips the override and future library edits still
    // flow through. `name` is included only when non-blank and different from
    // the library name; `macros` (a full replacement, not a merge) only when
    // it differs from the library macros as a key/value set. With no library
    // meal (deleted), whatever was entered is kept — macros always included,
    // since there is nothing to fall through to.
    function makeSlotOverrides(input, libraryMeal) {
        input = input || {};
        var name = typeof input.name === 'string' ? input.name.trim() : '';
        var macros = normalizeOverrideMacros(input.macros);

        if (!libraryMeal) {
            var raw = { macros: macros };
            if (name) raw.name = name;
            return raw;
        }

        var libName = typeof libraryMeal.name === 'string' ? libraryMeal.name.trim() : '';
        var libMacros = normalizeOverrideMacros(libraryMeal.macros);

        var out = {};
        if (name && name !== libName) out.name = name;
        if (!macrosEqual(macros, libMacros)) out.macros = macros;
        if (!out.name && !out.macros) return null;
        return out;
    }

    // Non-mutating: set the slot's overrides object, or delete the key entirely
    // when passed null/undefined (revert to the pure library join).
    function setSlotOverrides(slots, id, overridesOrNull) {
        return slots.map(function(s) {
            var copy = Object.assign({}, s);
            if (copy.id === id) {
                if (overridesOrNull === null || overridesOrNull === undefined) {
                    delete copy.overrides;
                } else {
                    copy.overrides = overridesOrNull;
                }
            }
            return copy;
        });
    }

    function setMealType(slots, id, mealType) {
        return slots.map(function(s) {
            var copy = Object.assign({}, s);
            if (copy.id === id) copy.meal_type = mealType;
            return copy;
        });
    }

    // Copy one week's slots onto the matching weekdays of another week.
    // Additive only: existing target slots are untouched, and each copy's order
    // continues after its target (date, meal_type) section's current max.
    // `types` (meal types) and `days` ('sat'..'fri' weekday names) each filter
    // what copies: null/undefined means all, an empty array means nothing.
    // fromWeek/toWeek snap to their week starts, so any anchor date within
    // either week works.
    function copyWeekSlots(sourceSlots, targetSlots, fromWeek, toWeek, types, days) {
        var offset = Dates.daysBetween(Dates.weekStart(fromWeek), Dates.weekStart(toWeek));
        var wanted = null;
        if (types) {
            wanted = {};
            for (var t = 0; t < types.length; t++) wanted[types[t]] = true;
        }
        var wantedDays = null;
        if (days) {
            wantedDays = {};
            for (var d = 0; d < days.length; d++) wantedDays[days[d]] = true;
        }
        var picked = sourceSlots
            .filter(function(s) {
                return s && s.kind === 'slot'
                    && (!wanted || wanted[s.meal_type] === true)
                    && (!wantedDays || wantedDays[Dates.dayOfWeek(s.date)] === true);
            })
            .sort(function(a, b) {
                if (a.date !== b.date) return a.date < b.date ? -1 : 1;
                if (a.meal_type !== b.meal_type) return a.meal_type < b.meal_type ? -1 : 1;
                return a.order - b.order;
            });
        var placed = targetSlots.slice();
        var out = [];
        for (var i = 0; i < picked.length; i++) {
            var slot = {
                kind: 'slot',
                library_id: picked[i].library_id,
                date: Dates.addDays(picked[i].date, offset),
                meal_type: picked[i].meal_type,
                order: 0
            };
            if (picked[i].overrides) {
                var ov = Object.assign({}, picked[i].overrides);
                if (ov.macros) ov.macros = Object.assign({}, ov.macros);
                slot.overrides = ov;
            }
            slot.order = nextOrder(placed, slot.date, slot.meal_type);
            placed.push(slot);
            out.push(slot);
        }
        return out;
    }

    function filterSlotsByType(slots, type) {
        if (type === 'all') return slots;
        return slots.filter(function(s) { return s.meal_type === type; });
    }

    return {
        nextOrder: nextOrder,
        addSlot: addSlot,
        moveSlot: moveSlot,
        removeSlot: removeSlot,
        setMealType: setMealType,
        makeSlotOverrides: makeSlotOverrides,
        setSlotOverrides: setSlotOverrides,
        copyWeekSlots: copyWeekSlots,
        filterSlotsByType: filterSlotsByType
    };
})();

if (typeof window !== 'undefined') window.MealsSlots = MealsSlots;
if (typeof module !== 'undefined' && module.exports) module.exports = MealsSlots;
