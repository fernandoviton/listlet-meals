// List-level metadata: type + soft-delete for named lists.
//
// Lists have no table of their own — a list is just a distinct list_name across
// item rows. Per-list metadata (type, deleted_at) lives in a special hidden
// list, `_lists`, holding one { kind:'list_meta' } item per list. Lists without
// a meta row fall back to name-inferred type ('library'/'capture' by name, else
// 'calendar') and not-deleted, so pre-existing lists need no backfill.
// Pure functions, no DOM, no window access inside. Loaded as a <script> in the
// browser and require()'d by Jest tests.

var MealsLists = (function() {
    var isNode = (typeof module !== 'undefined' && module.exports);
    var Content = isNode ? require('./content') : MealsContent;

    // The hidden list that stores the meta rows themselves.
    var META_LIST = '_lists';

    // Display/sort order: calendars are the everyday working lists, so they lead.
    var LIST_TYPES = ['calendar', 'library', 'capture'];

    function inferListType(name) {
        if (name === 'library') return 'library';
        if (name === 'capture') return 'capture';
        return 'calendar';
    }

    function makeListMeta(input) {
        var src = input || {};
        var list = typeof src.list === 'string' ? src.list.trim() : '';
        if (!list) throw new Error('list name is required');
        if (list === META_LIST) throw new Error('"' + META_LIST + '" is reserved');
        var type = src.type === undefined || src.type === null ? inferListType(list) : src.type;
        if (LIST_TYPES.indexOf(type) === -1) throw new Error('unknown list type: ' + type);
        return { kind: 'list_meta', list: list, type: type, deleted_at: null };
    }

    // Rows ({ id, content }) → parsed meta objects with their row id attached.
    // Skips non-meta / unparseable rows; the first meta wins on a duplicated name.
    function parseListMetas(items) {
        if (!items || !items.length) return [];
        var out = [];
        var seen = {};
        for (var i = 0; i < items.length; i++) {
            var parsed = Content.parseContent(items[i].content);
            if (parsed && parsed.kind === 'list_meta' &&
                typeof parsed.list === 'string' && parsed.list &&
                !seen[parsed.list]) {
                seen[parsed.list] = true;
                parsed.id = items[i].id;
                out.push(parsed);
            }
        }
        return out;
    }

    // Stamp / clear deleted_at (non-mutating). `at` is an ISO timestamp, or null
    // to restore.
    function setListDeleted(meta, at) {
        var copy = Object.assign({}, meta);
        copy.deleted_at = (typeof at === 'string' && at) ? at : null;
        return copy;
    }

    // Join getAllLists() output ([{ list_name, count, updated_at }]) with parsed
    // metas into one view model per list: { name, type, deleted_at, meta_id,
    // count, updated_at }. Meta-only (still empty) lists appear with count 0;
    // the hidden meta list itself is excluded.
    function mergeLists(lists, metas) {
        var byName = {};
        var order = [];
        var i;
        for (i = 0; lists && i < lists.length; i++) {
            var l = lists[i];
            if (l.list_name === META_LIST) continue;
            byName[l.list_name] = {
                name: l.list_name,
                type: inferListType(l.list_name),
                deleted_at: null,
                meta_id: null,
                count: l.count || 0,
                updated_at: l.updated_at || null
            };
            order.push(l.list_name);
        }
        for (i = 0; metas && i < metas.length; i++) {
            var m = metas[i];
            if (m.list === META_LIST) continue;
            var entry = byName[m.list];
            if (!entry) {
                entry = { name: m.list, type: inferListType(m.list), deleted_at: null, meta_id: null, count: 0, updated_at: null };
                byName[m.list] = entry;
                order.push(m.list);
            }
            if (LIST_TYPES.indexOf(m.type) !== -1) entry.type = m.type;
            entry.deleted_at = m.deleted_at || null;
            entry.meta_id = m.id || null;
        }
        return order.map(function(name) { return byName[name]; });
    }

    // Split merged lists into { active, deleted }, each sorted by type
    // (LIST_TYPES order) then case-insensitive name.
    function partitionLists(merged) {
        var active = [];
        var deleted = [];
        for (var i = 0; merged && i < merged.length; i++) {
            (merged[i].deleted_at ? deleted : active).push(merged[i]);
        }
        function bySort(a, b) {
            var ta = LIST_TYPES.indexOf(a.type), tb = LIST_TYPES.indexOf(b.type);
            if (ta !== tb) return ta - tb;
            var na = (a.name || '').toLowerCase(), nb = (b.name || '').toLowerCase();
            return na < nb ? -1 : na > nb ? 1 : 0;
        }
        active.sort(bySort);
        deleted.sort(bySort);
        return { active: active, deleted: deleted };
    }

    // Which view should a ?list= render as? The stored meta type wins; a list
    // without a meta row falls back to name inference.
    function resolveListType(name, metas) {
        for (var i = 0; metas && i < metas.length; i++) {
            if (metas[i].list === name && LIST_TYPES.indexOf(metas[i].type) !== -1) {
                return metas[i].type;
            }
        }
        return inferListType(name);
    }

    return {
        META_LIST: META_LIST,
        LIST_TYPES: LIST_TYPES,
        inferListType: inferListType,
        makeListMeta: makeListMeta,
        parseListMetas: parseListMetas,
        setListDeleted: setListDeleted,
        mergeLists: mergeLists,
        partitionLists: partitionLists,
        resolveListType: resolveListType
    };
})();

if (typeof window !== 'undefined') window.MealsLists = MealsLists;
if (typeof module !== 'undefined' && module.exports) module.exports = MealsLists;
