const MealsLists = require('../../core/lists');

describe('MealsLists.inferListType', () => {
    test('special names map to their types, everything else is a calendar', () => {
        expect(MealsLists.inferListType('library')).toBe('library');
        expect(MealsLists.inferListType('capture')).toBe('capture');
        expect(MealsLists.inferListType('planner')).toBe('calendar');
        expect(MealsLists.inferListType('groceries')).toBe('calendar');
    });
});

describe('MealsLists.makeListMeta', () => {
    test('builds a meta row, trimming the name', () => {
        const m = MealsLists.makeListMeta({ list: '  planner  ', type: 'calendar' });
        expect(m).toEqual({ kind: 'list_meta', list: 'planner', type: 'calendar', deleted_at: null });
    });

    test('defaults type from the name when omitted', () => {
        expect(MealsLists.makeListMeta({ list: 'capture' }).type).toBe('capture');
        expect(MealsLists.makeListMeta({ list: 'dinners' }).type).toBe('calendar');
    });

    test('throws on blank name, reserved meta-list name, or unknown type', () => {
        expect(() => MealsLists.makeListMeta({ list: '   ' })).toThrow();
        expect(() => MealsLists.makeListMeta({})).toThrow();
        expect(() => MealsLists.makeListMeta({ list: '_lists' })).toThrow();
        expect(() => MealsLists.makeListMeta({ list: 'x', type: 'nope' })).toThrow();
    });
});

describe('MealsLists.parseListMetas', () => {
    test('parses list_meta rows with row ids attached, skipping other kinds and junk', () => {
        const rows = [
            { id: 'm1', content: JSON.stringify({ kind: 'list_meta', list: 'planner', type: 'calendar', deleted_at: null }) },
            { id: 'x1', content: JSON.stringify({ kind: 'meal', name: 'Oatmeal' }) },
            { id: 'x2', content: 'not json' },
            { id: 'm2', content: JSON.stringify({ kind: 'list_meta', list: 'old', type: 'calendar', deleted_at: '2026-07-01T00:00:00Z' }) }
        ];
        const metas = MealsLists.parseListMetas(rows);
        expect(metas.map(m => m.list)).toEqual(['planner', 'old']);
        expect(metas[0].id).toBe('m1');
        expect(metas[1].deleted_at).toBe('2026-07-01T00:00:00Z');
    });

    test('keeps the first meta when a list name is duplicated', () => {
        const rows = [
            { id: 'm1', content: JSON.stringify({ kind: 'list_meta', list: 'planner', type: 'calendar', deleted_at: null }) },
            { id: 'm2', content: JSON.stringify({ kind: 'list_meta', list: 'planner', type: 'calendar', deleted_at: 'x' }) }
        ];
        const metas = MealsLists.parseListMetas(rows);
        expect(metas).toHaveLength(1);
        expect(metas[0].id).toBe('m1');
    });

    test('null / empty input → []', () => {
        expect(MealsLists.parseListMetas(null)).toEqual([]);
        expect(MealsLists.parseListMetas([])).toEqual([]);
    });
});

describe('MealsLists.setListDeleted', () => {
    const meta = { kind: 'list_meta', list: 'planner', type: 'calendar', deleted_at: null, id: 'm1' };

    test('stamps deleted_at without mutating', () => {
        const out = MealsLists.setListDeleted(meta, '2026-07-05T12:00:00Z');
        expect(out.deleted_at).toBe('2026-07-05T12:00:00Z');
        expect(meta.deleted_at).toBeNull();
    });

    test('null restores', () => {
        const del = MealsLists.setListDeleted(meta, '2026-07-05T12:00:00Z');
        expect(MealsLists.setListDeleted(del, null).deleted_at).toBeNull();
    });
});

describe('MealsLists.mergeLists', () => {
    const lists = [
        { list_name: 'planner', count: 12, updated_at: '2026-07-01T00:00:00Z' },
        { list_name: 'library', count: 30, updated_at: '2026-06-01T00:00:00Z' },
        { list_name: '_lists', count: 2, updated_at: '2026-07-02T00:00:00Z' }
    ];
    const metas = [
        { kind: 'list_meta', list: 'planner', type: 'calendar', deleted_at: null, id: 'm1' },
        { kind: 'list_meta', list: 'experiments', type: 'calendar', deleted_at: '2026-07-01T00:00:00Z', id: 'm2' }
    ];

    test('joins item-derived lists with metas; meta-only lists appear with count 0; _lists is hidden', () => {
        const merged = MealsLists.mergeLists(lists, metas);
        const byName = {};
        merged.forEach(l => { byName[l.name] = l; });

        expect(byName['_lists']).toBeUndefined();
        expect(byName['planner']).toMatchObject({ type: 'calendar', deleted_at: null, meta_id: 'm1', count: 12 });
        // no meta row → inferred type, not deleted, no meta id
        expect(byName['library']).toMatchObject({ type: 'library', deleted_at: null, meta_id: null });
        // meta-only (empty) list still exists
        expect(byName['experiments']).toMatchObject({ type: 'calendar', deleted_at: '2026-07-01T00:00:00Z', count: 0 });
    });

    test('tolerates null inputs', () => {
        expect(MealsLists.mergeLists(null, null)).toEqual([]);
        expect(MealsLists.mergeLists(lists, null).map(l => l.name).sort()).toEqual(['library', 'planner']);
    });
});

describe('MealsLists.partitionLists', () => {
    test('splits active/deleted and sorts by type (calendar, library, capture) then name', () => {
        const merged = [
            { name: 'library', type: 'library', deleted_at: null },
            { name: 'zebra', type: 'calendar', deleted_at: null },
            { name: 'capture', type: 'capture', deleted_at: null },
            { name: 'Alpha', type: 'calendar', deleted_at: null },
            { name: 'old', type: 'calendar', deleted_at: '2026-07-01T00:00:00Z' }
        ];
        const p = MealsLists.partitionLists(merged);
        expect(p.active.map(l => l.name)).toEqual(['Alpha', 'zebra', 'library', 'capture']);
        expect(p.deleted.map(l => l.name)).toEqual(['old']);
    });

    test('null input → empty partitions', () => {
        expect(MealsLists.partitionLists(null)).toEqual({ active: [], deleted: [] });
    });
});

describe('MealsLists.resolveListType', () => {
    const metas = [
        { kind: 'list_meta', list: 'food-log', type: 'capture', deleted_at: null, id: 'm1' }
    ];

    test('stored meta type wins over name inference', () => {
        expect(MealsLists.resolveListType('food-log', metas)).toBe('capture');
    });

    test('falls back to name inference without a meta', () => {
        expect(MealsLists.resolveListType('planner', metas)).toBe('calendar');
        expect(MealsLists.resolveListType('library', null)).toBe('library');
    });
});
