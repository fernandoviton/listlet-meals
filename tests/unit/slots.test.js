const MealsSlots = require('../../core/slots');

describe('MealsSlots', () => {
    describe('nextOrder', () => {
        test('returns 0 for empty slot list', () => {
            expect(MealsSlots.nextOrder([], '2026-06-06', 'breakfast')).toBe(0);
        });

        test('returns max order + 1 for the given (date, meal_type)', () => {
            const slots = [
                { date: '2026-06-08', meal_type: 'lunch', order: 0 },
                { date: '2026-06-08', meal_type: 'lunch', order: 1 },
                { date: '2026-06-08', meal_type: 'lunch', order: 2 }
            ];
            expect(MealsSlots.nextOrder(slots, '2026-06-08', 'lunch')).toBe(3);
        });

        test('ignores slots from other dates or other meal types', () => {
            const slots = [
                { date: '2026-06-06', meal_type: 'lunch', order: 5 },
                { date: '2026-06-08', meal_type: 'breakfast', order: 7 },
                { date: '2026-06-08', meal_type: 'lunch', order: 0 }
            ];
            expect(MealsSlots.nextOrder(slots, '2026-06-08', 'lunch')).toBe(1);
            expect(MealsSlots.nextOrder(slots, '2026-06-08', 'dinner')).toBe(0);
            expect(MealsSlots.nextOrder(slots, '2026-06-09', 'lunch')).toBe(0);
        });
    });

    describe('filterSlotsByType', () => {
        const slots = [
            { meal_type: 'breakfast', id: 'a' },
            { meal_type: 'lunch', id: 'b' },
            { meal_type: 'dinner', id: 'c' },
            { meal_type: 'snack', id: 'd' }
        ];

        test('"all" returns identity', () => {
            expect(MealsSlots.filterSlotsByType(slots, 'all')).toEqual(slots);
        });

        test('specific type returns only matching slots', () => {
            expect(MealsSlots.filterSlotsByType(slots, 'lunch')).toEqual([
                { meal_type: 'lunch', id: 'b' }
            ]);
        });
    });

    describe('moveSlot', () => {
        function s(id, date, mealType, order) {
            return { id: id, date: date, meal_type: mealType, order: order };
        }

        function bySorted(slots, date, mealType) {
            return slots
                .filter(x => x.date === date && x.meal_type === mealType)
                .sort((a, b) => a.order - b.order)
                .map(x => x.id);
        }

        const MON = '2026-06-08';
        const TUE = '2026-06-09';

        test('moving within the same (date, meal_type) reorders only that section', () => {
            const slots = [
                s('a', MON, 'lunch', 0), s('b', MON, 'lunch', 1), s('c', MON, 'lunch', 2),
                s('x', TUE, 'lunch', 0), s('y', TUE, 'lunch', 1)
            ];
            const moved = MealsSlots.moveSlot(slots, 'c', MON, 'lunch', 0);
            expect(bySorted(moved, MON, 'lunch')).toEqual(['c', 'a', 'b']);
            expect(bySorted(moved, TUE, 'lunch')).toEqual(['x', 'y']);
        });

        test('moving across dates renumbers source and inserts at target index', () => {
            const slots = [
                s('a', MON, 'lunch', 0), s('b', MON, 'lunch', 1), s('c', MON, 'lunch', 2),
                s('x', TUE, 'lunch', 0), s('y', TUE, 'lunch', 1)
            ];
            const moved = MealsSlots.moveSlot(slots, 'b', TUE, 'lunch', 1);
            expect(bySorted(moved, MON, 'lunch')).toEqual(['a', 'c']);
            expect(bySorted(moved, TUE, 'lunch')).toEqual(['x', 'b', 'y']);
        });

        test('moving to a different meal_type within the same date updates meal_type and reorders both sections', () => {
            const slots = [
                s('a', MON, 'breakfast', 0), s('b', MON, 'breakfast', 1),
                s('c', MON, 'lunch', 0), s('d', MON, 'lunch', 1)
            ];
            const moved = MealsSlots.moveSlot(slots, 'a', MON, 'lunch', 1);
            expect(bySorted(moved, MON, 'breakfast')).toEqual(['b']);
            expect(bySorted(moved, MON, 'lunch')).toEqual(['c', 'a', 'd']);
            expect(moved.find(x => x.id === 'a').meal_type).toBe('lunch');
        });

        test('moving across both date and meal_type updates both fields and reorders sections', () => {
            const slots = [
                s('a', MON, 'breakfast', 0),
                s('x', TUE, 'dinner', 0), s('y', TUE, 'dinner', 1)
            ];
            const moved = MealsSlots.moveSlot(slots, 'a', TUE, 'dinner', 1);
            expect(bySorted(moved, MON, 'breakfast')).toEqual([]);
            expect(bySorted(moved, TUE, 'dinner')).toEqual(['x', 'a', 'y']);
            const a = moved.find(x => x.id === 'a');
            expect(a.date).toBe(TUE);
            expect(a.meal_type).toBe('dinner');
        });

        test('is pure (does not mutate input)', () => {
            const slots = [s('a', MON, 'lunch', 0), s('b', MON, 'lunch', 1)];
            const copy = JSON.parse(JSON.stringify(slots));
            MealsSlots.moveSlot(slots, 'b', MON, 'lunch', 0);
            expect(slots).toEqual(copy);
        });
    });

    describe('addSlot', () => {
        test('builds slot content from a library meal and date', () => {
            const libraryMeal = {
                id: 'lib-1',
                content: JSON.stringify({
                    kind: 'meal',
                    name: 'Oatmeal',
                    recipe: 'Cook oats.',
                    default_meal_type: 'breakfast',
                    macros: { cal: 300, protein: 10, carbs: 50, fat: 5 }
                })
            };
            const result = MealsSlots.addSlot([], libraryMeal, '2026-06-10');
            const parsed = JSON.parse(result.newSlotContent);
            expect(parsed.kind).toBe('slot');
            expect(parsed.library_id).toBe('lib-1');
            expect(parsed.date).toBe('2026-06-10');
            expect(parsed.day).toBeUndefined();
            expect(parsed.meal_type).toBe('breakfast');
            expect(parsed.order).toBe(0);
            // Snapshots are gone — the week joins live to the library by library_id.
            expect(parsed.name_snapshot).toBeUndefined();
            expect(parsed.macros_snapshot).toBeUndefined();
        });

        test('order continues from existing same-(date, meal_type) slots only', () => {
            const weekItems = [
                { id: 'a', content: JSON.stringify({ kind: 'slot', date: '2026-06-10', meal_type: 'lunch', order: 0 }) },
                { id: 'b', content: JSON.stringify({ kind: 'slot', date: '2026-06-10', meal_type: 'lunch', order: 1 }) },
                { id: 'c', content: JSON.stringify({ kind: 'slot', date: '2026-06-10', meal_type: 'dinner', order: 0 }) },
                { id: 'd', content: JSON.stringify({ kind: 'slot', date: '2026-06-11', meal_type: 'lunch', order: 0 }) }
            ];
            const libraryMeal = {
                id: 'lib-1',
                content: JSON.stringify({ kind: 'meal', name: 'X', recipe: '', default_meal_type: 'lunch', macros: {} })
            };
            const result = MealsSlots.addSlot(weekItems, libraryMeal, '2026-06-10');
            const parsed = JSON.parse(result.newSlotContent);
            expect(parsed.meal_type).toBe('lunch');
            expect(parsed.order).toBe(2);
        });
    });

    describe('removeSlot', () => {
        function s(id, date, mealType, order) {
            return { id: id, date: date, meal_type: mealType, order: order };
        }
        const MON = '2026-06-08';
        const TUE = '2026-06-09';

        test('removes the slot from the list', () => {
            const slots = [s('a', MON, 'lunch', 0), s('b', MON, 'lunch', 1)];
            const out = MealsSlots.removeSlot(slots, 'a');
            expect(out.map(x => x.id)).toEqual(['b']);
        });

        test('compacts order within the source (date, meal_type)', () => {
            const slots = [
                s('a', MON, 'lunch', 0), s('b', MON, 'lunch', 1), s('c', MON, 'lunch', 2)
            ];
            const out = MealsSlots.removeSlot(slots, 'b');
            const remaining = out.filter(x => x.date === MON && x.meal_type === 'lunch')
                .sort((a, b) => a.order - b.order);
            expect(remaining.map(x => x.id)).toEqual(['a', 'c']);
            expect(remaining.map(x => x.order)).toEqual([0, 1]);
        });

        test('leaves other sections alone', () => {
            const slots = [
                s('a', MON, 'lunch', 0), s('b', MON, 'lunch', 1),
                s('p', MON, 'dinner', 0), s('q', MON, 'dinner', 1),
                s('x', TUE, 'lunch', 0), s('y', TUE, 'lunch', 1)
            ];
            const out = MealsSlots.removeSlot(slots, 'a');
            const dinner = out.filter(x => x.date === MON && x.meal_type === 'dinner')
                .sort((a, b) => a.order - b.order);
            expect(dinner.map(x => x.order)).toEqual([0, 1]);
            const tue = out.filter(x => x.date === TUE && x.meal_type === 'lunch')
                .sort((a, b) => a.order - b.order);
            expect(tue.map(x => x.id)).toEqual(['x', 'y']);
            expect(tue.map(x => x.order)).toEqual([0, 1]);
        });

        test('unknown id returns an equivalent copy', () => {
            const slots = [s('a', MON, 'lunch', 0)];
            const out = MealsSlots.removeSlot(slots, 'missing');
            expect(out).toEqual(slots);
            expect(out).not.toBe(slots);
        });

        test('is pure (does not mutate input)', () => {
            const slots = [s('a', MON, 'lunch', 0), s('b', MON, 'lunch', 1)];
            const copy = JSON.parse(JSON.stringify(slots));
            MealsSlots.removeSlot(slots, 'a');
            expect(slots).toEqual(copy);
        });
    });

    describe('copyWeekSlots', () => {
        function s(id, date, mealType, order, libraryId) {
            return { id: id, kind: 'slot', library_id: libraryId || ('lib-' + id),
                     date: date, meal_type: mealType, order: order };
        }
        // Source week: Sat 2026-05-30 → Fri 2026-06-05. Target: Sat 2026-06-06 →.
        const SRC_SAT = '2026-05-30';
        const TGT_SAT = '2026-06-06';

        test('copies every slot onto the same weekday of the target week', () => {
            const source = [
                s('a', '2026-05-30', 'breakfast', 0), // Sat
                s('b', '2026-06-01', 'lunch', 0),     // Mon
                s('c', '2026-06-05', 'dinner', 0)     // Fri
            ];
            const out = MealsSlots.copyWeekSlots(source, [], SRC_SAT, TGT_SAT, null);
            expect(out.map(x => x.date)).toEqual(['2026-06-06', '2026-06-08', '2026-06-12']);
            expect(out.map(x => x.meal_type)).toEqual(['breakfast', 'lunch', 'dinner']);
            expect(out.map(x => x.library_id)).toEqual(['lib-a', 'lib-b', 'lib-c']);
        });

        test('copies are fresh slot objects: kind slot, no id carried over', () => {
            const out = MealsSlots.copyWeekSlots(
                [s('a', SRC_SAT, 'dinner', 0)], [], SRC_SAT, TGT_SAT, null);
            expect(out).toHaveLength(1);
            expect(out[0].kind).toBe('slot');
            expect(out[0].id).toBeUndefined();
        });

        test('null/omitted types copies all meal types; an array filters', () => {
            const source = [
                s('a', SRC_SAT, 'breakfast', 0),
                s('b', SRC_SAT, 'lunch', 0),
                s('c', SRC_SAT, 'dinner', 0),
                s('d', SRC_SAT, 'snack', 0)
            ];
            expect(MealsSlots.copyWeekSlots(source, [], SRC_SAT, TGT_SAT, null)).toHaveLength(4);
            const only = MealsSlots.copyWeekSlots(source, [], SRC_SAT, TGT_SAT, ['breakfast', 'snack']);
            expect(only.map(x => x.meal_type)).toEqual(['breakfast', 'snack']);
        });

        test('an empty types array copies nothing', () => {
            const source = [s('a', SRC_SAT, 'lunch', 0)];
            expect(MealsSlots.copyWeekSlots(source, [], SRC_SAT, TGT_SAT, [])).toEqual([]);
        });

        test('null/omitted days copies all weekdays; an array filters by weekday', () => {
            const source = [
                s('a', '2026-05-30', 'lunch', 0),  // Sat
                s('b', '2026-06-01', 'lunch', 0),  // Mon
                s('c', '2026-06-05', 'lunch', 0)   // Fri
            ];
            expect(MealsSlots.copyWeekSlots(source, [], SRC_SAT, TGT_SAT, null)).toHaveLength(3);
            expect(MealsSlots.copyWeekSlots(source, [], SRC_SAT, TGT_SAT, null, null)).toHaveLength(3);
            const only = MealsSlots.copyWeekSlots(source, [], SRC_SAT, TGT_SAT, null, ['sat', 'fri']);
            expect(only.map(x => x.library_id)).toEqual(['lib-a', 'lib-c']);
            expect(only.map(x => x.date)).toEqual(['2026-06-06', '2026-06-12']);
        });

        test('an empty days array copies nothing', () => {
            const source = [s('a', SRC_SAT, 'lunch', 0)];
            expect(MealsSlots.copyWeekSlots(source, [], SRC_SAT, TGT_SAT, null, [])).toEqual([]);
        });

        test('types and days filters combine', () => {
            const source = [
                s('a', '2026-05-30', 'breakfast', 0), // Sat breakfast
                s('b', '2026-05-30', 'dinner', 0),    // Sat dinner
                s('c', '2026-06-01', 'breakfast', 0)  // Mon breakfast
            ];
            const out = MealsSlots.copyWeekSlots(source, [], SRC_SAT, TGT_SAT, ['breakfast'], ['sat']);
            expect(out.map(x => x.library_id)).toEqual(['lib-a']);
        });

        test('only adds: orders continue after existing target-section slots', () => {
            const source = [s('a', SRC_SAT, 'lunch', 0), s('b', SRC_SAT, 'lunch', 1)];
            const target = [s('x', TGT_SAT, 'lunch', 0), s('y', TGT_SAT, 'lunch', 1)];
            const out = MealsSlots.copyWeekSlots(source, target, SRC_SAT, TGT_SAT, null);
            expect(out.map(x => x.order)).toEqual([2, 3]);
        });

        test('preserves the source relative order within a section', () => {
            const source = [s('b', SRC_SAT, 'dinner', 1), s('a', SRC_SAT, 'dinner', 0)];
            const out = MealsSlots.copyWeekSlots(source, [], SRC_SAT, TGT_SAT, null);
            expect(out.map(x => x.library_id)).toEqual(['lib-a', 'lib-b']);
            expect(out.map(x => x.order)).toEqual([0, 1]);
        });

        test('sections are ordered independently', () => {
            const source = [
                s('a', SRC_SAT, 'lunch', 0),
                s('b', '2026-06-01', 'lunch', 0),
                s('c', SRC_SAT, 'dinner', 0)
            ];
            const out = MealsSlots.copyWeekSlots(source, [], SRC_SAT, TGT_SAT, null);
            expect(out.every(x => x.order === 0)).toBe(true);
        });

        test('snaps mid-week from/to arguments to their week starts', () => {
            const source = [s('a', '2026-06-01', 'lunch', 0)]; // Mon of source week
            const out = MealsSlots.copyWeekSlots(source, [], '2026-06-03', '2026-06-10', null);
            expect(out[0].date).toBe('2026-06-08'); // Mon of target week
        });

        test('ignores non-slot rows in the source', () => {
            const source = [
                s('a', SRC_SAT, 'lunch', 0),
                { id: 'sym', kind: 'symptom', text: 'headache', date: SRC_SAT }
            ];
            const out = MealsSlots.copyWeekSlots(source, [], SRC_SAT, TGT_SAT, null);
            expect(out).toHaveLength(1);
            expect(out[0].kind).toBe('slot');
        });

        test('empty source returns []', () => {
            expect(MealsSlots.copyWeekSlots([], [], SRC_SAT, TGT_SAT, null)).toEqual([]);
        });

        test('copies carry the source slot overrides as a fresh copy', () => {
            const src = s('a', SRC_SAT, 'lunch', 0);
            src.overrides = { name: 'Big Bowl', macros: { cal: 700 } };
            const out = MealsSlots.copyWeekSlots([src], [], SRC_SAT, TGT_SAT, null);
            expect(out[0].overrides).toEqual({ name: 'Big Bowl', macros: { cal: 700 } });
            expect(out[0].overrides).not.toBe(src.overrides);
            expect(out[0].overrides.macros).not.toBe(src.overrides.macros);
        });

        test('slots without overrides do not gain an overrides key', () => {
            const out = MealsSlots.copyWeekSlots(
                [s('a', SRC_SAT, 'lunch', 0)], [], SRC_SAT, TGT_SAT, null);
            expect(out[0]).not.toHaveProperty('overrides');
        });

        test('is pure (does not mutate inputs)', () => {
            const source = [s('a', SRC_SAT, 'lunch', 0)];
            const target = [s('x', TGT_SAT, 'lunch', 0)];
            const sourceCopy = JSON.parse(JSON.stringify(source));
            const targetCopy = JSON.parse(JSON.stringify(target));
            MealsSlots.copyWeekSlots(source, target, SRC_SAT, TGT_SAT, null);
            expect(source).toEqual(sourceCopy);
            expect(target).toEqual(targetCopy);
        });
    });

    describe('makeSlotOverrides', () => {
        const lib = { kind: 'meal', name: 'Oatmeal', macros: { cal: 300, protein: 10 } };

        test('returns null when the form matches the library meal (name + macros)', () => {
            expect(MealsSlots.makeSlotOverrides(
                { name: 'Oatmeal', macros: { cal: 300, protein: 10 } }, lib)).toBeNull();
        });

        test('returns null when values match after trimming and string coercion', () => {
            expect(MealsSlots.makeSlotOverrides(
                { name: '  Oatmeal  ', macros: { cal: '300', protein: '10', carbs: '', fat: '' } }, lib)).toBeNull();
        });

        test('includes only name when only the name differs', () => {
            expect(MealsSlots.makeSlotOverrides(
                { name: 'Big Oatmeal', macros: { cal: 300, protein: 10 } }, lib))
                .toEqual({ name: 'Big Oatmeal' });
        });

        test('includes only macros when only macros differ', () => {
            expect(MealsSlots.makeSlotOverrides(
                { name: 'Oatmeal', macros: { cal: 350, protein: 10 } }, lib))
                .toEqual({ macros: { cal: 350, protein: 10 } });
        });

        test('includes both when both differ', () => {
            expect(MealsSlots.makeSlotOverrides(
                { name: 'Half Oatmeal', macros: { cal: 150, protein: 5 } }, lib))
                .toEqual({ name: 'Half Oatmeal', macros: { cal: 150, protein: 5 } });
        });

        test('blank name falls back to the library name (treated as unchanged)', () => {
            expect(MealsSlots.makeSlotOverrides(
                { name: '   ', macros: { cal: 300, protein: 10 } }, lib)).toBeNull();
            expect(MealsSlots.makeSlotOverrides(
                { name: '', macros: { cal: 400, protein: 10 } }, lib))
                .toEqual({ macros: { cal: 400, protein: 10 } });
        });

        test('macros override replaces library macros: clearing all fields means no macros', () => {
            expect(MealsSlots.makeSlotOverrides(
                { name: 'Oatmeal', macros: { cal: '', protein: '', carbs: '', fat: '' } }, lib))
                .toEqual({ macros: {} });
        });

        test('a macro subset differing in key set counts as different macros', () => {
            expect(MealsSlots.makeSlotOverrides(
                { name: 'Oatmeal', macros: { cal: 300 } }, lib))
                .toEqual({ macros: { cal: 300 } });
        });

        test('coerces string macros to numbers and drops non-numeric values', () => {
            const out = MealsSlots.makeSlotOverrides(
                { name: 'Oatmeal', macros: { cal: '410', protein: 'abc', carbs: null, fat: undefined } }, lib);
            expect(out).toEqual({ macros: { cal: 410 } });
        });

        test('with a null library meal, includes whatever was entered (macros always)', () => {
            expect(MealsSlots.makeSlotOverrides(
                { name: ' Mystery ', macros: { cal: '120' } }, null))
                .toEqual({ name: 'Mystery', macros: { cal: 120 } });
            expect(MealsSlots.makeSlotOverrides(
                { name: '', macros: {} }, undefined))
                .toEqual({ macros: {} });
        });
    });

    describe('setSlotOverrides', () => {
        function s(id) {
            return { id: id, date: '2026-06-08', meal_type: 'lunch', order: 0 };
        }

        test('sets overrides on the matching slot only', () => {
            const slots = [s('a'), s('b')];
            const out = MealsSlots.setSlotOverrides(slots, 'b', { name: 'Big' });
            expect(out.find(x => x.id === 'a').overrides).toBeUndefined();
            expect(out.find(x => x.id === 'b').overrides).toEqual({ name: 'Big' });
        });

        test('passing null deletes the overrides key (revert)', () => {
            const slots = [Object.assign(s('a'), { overrides: { macros: { cal: 1 } } })];
            const out = MealsSlots.setSlotOverrides(slots, 'a', null);
            expect(out[0]).not.toHaveProperty('overrides');
        });

        test('passing undefined also deletes the overrides key', () => {
            const slots = [Object.assign(s('a'), { overrides: { name: 'X' } })];
            const out = MealsSlots.setSlotOverrides(slots, 'a', undefined);
            expect(out[0]).not.toHaveProperty('overrides');
        });

        test('unknown id returns an equivalent copy', () => {
            const slots = [s('a')];
            const out = MealsSlots.setSlotOverrides(slots, 'missing', { name: 'X' });
            expect(out).toEqual(slots);
            expect(out).not.toBe(slots);
        });

        test('is pure (does not mutate input)', () => {
            const slots = [s('a')];
            const copy = JSON.parse(JSON.stringify(slots));
            MealsSlots.setSlotOverrides(slots, 'a', { name: 'X' });
            expect(slots).toEqual(copy);
        });
    });

    describe('setMealType', () => {
        function s(id, date, order, mealType) {
            return { id: id, date: date, order: order, meal_type: mealType };
        }
        const MON = '2026-06-08';

        test('updates meal_type of the targeted slot only', () => {
            const slots = [s('a', MON, 0, 'breakfast'), s('b', MON, 1, 'lunch')];
            const out = MealsSlots.setMealType(slots, 'b', 'snack');
            expect(out.find(x => x.id === 'a').meal_type).toBe('breakfast');
            expect(out.find(x => x.id === 'b').meal_type).toBe('snack');
        });

        test('is pure (does not mutate input)', () => {
            const slots = [s('a', MON, 0, 'lunch')];
            const copy = JSON.parse(JSON.stringify(slots));
            MealsSlots.setMealType(slots, 'a', 'dinner');
            expect(slots).toEqual(copy);
        });

        test('unknown id returns an equivalent copy', () => {
            const slots = [s('a', MON, 0, 'lunch')];
            const out = MealsSlots.setMealType(slots, 'missing', 'snack');
            expect(out).toEqual(slots);
            expect(out).not.toBe(slots);
        });
    });
});
