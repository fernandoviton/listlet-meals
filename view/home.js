// Home view. Renders the landing page (no ?list= in the URL): create a list
// with an explicit type, open by name, and browse existing lists with type
// badges — plus a collapsed "Deleted lists" section (soft delete / restore).
//
// Replaces shared/home.js (which shared/ still ships; we just don't boot it).
// List metadata (type, deleted_at) lives as { kind:'list_meta' } items in the
// hidden `_lists` list — see core/lists.js. DOM + event wiring only; all
// merging/sorting/state transforms go through MealsCore.

var HomeView = (function() {
    var container = null;
    var metaApi = null;
    var merged = [];   // MealsCore.mergeLists output
    var metas = [];    // parsed meta rows (with ids)
    var createError = null;

    async function render(el) {
        container = el;
        metaApi = createApi(MealsCore.META_LIST);
        container.innerHTML = '<div class="loading">Loading lists...</div>';
        await reload();
    }

    async function reload() {
        try {
            var results = await Promise.all([
                createApi.getAllLists(),
                metaApi.fetchItems()
            ]);
            metas = MealsCore.parseListMetas(results[1]);
            merged = MealsCore.mergeLists(results[0], metas);
            renderPage();
        } catch (err) {
            container.innerHTML = '<div class="error">Failed to load lists: ' + escapeHtml(err.message) + '</div>';
        }
    }

    function findList(name) {
        for (var i = 0; i < merged.length; i++) {
            if (merged[i].name === name) return merged[i];
        }
        return null;
    }

    function findMeta(name) {
        for (var i = 0; i < metas.length; i++) {
            if (metas[i].list === name) return metas[i];
        }
        return null;
    }

    function typeBadge(type) {
        return '<span class="home-type-badge home-type-' + escapeHtml(type) + '">' + escapeHtml(type) + '</span>';
    }

    function listRow(l) {
        var updated = l.updated_at ? new Date(l.updated_at).toLocaleDateString() : '';
        var countLabel = l.count ? l.count + (l.count === 1 ? ' item' : ' items') : 'empty';
        return '<li class="home-list-item">' +
            '<a href="./?list=' + encodeURIComponent(l.name) + '">' +
                '<span class="home-list-name">' + escapeHtml(l.name) + '</span>' +
                typeBadge(l.type) +
                '<span class="home-list-info">' +
                    '<span class="home-list-count">' + escapeHtml(countLabel) + '</span>' +
                    (updated ? '<span class="home-list-date">' + escapeHtml(updated) + '</span>' : '') +
                '</span>' +
            '</a>' +
            '<button type="button" class="home-list-delete" data-name="' + escapeHtml(l.name) + '" title="Delete list">Delete</button>' +
        '</li>';
    }

    function deletedRow(l) {
        return '<li class="home-deleted-item">' +
            '<span class="home-list-name">' + escapeHtml(l.name) + '</span>' +
            typeBadge(l.type) +
            '<button type="button" class="home-list-restore" data-name="' + escapeHtml(l.name) + '">Restore</button>' +
        '</li>';
    }

    function renderPage() {
        // Keep the Deleted section's expanded state across a rebuild.
        var prevDetails = container.querySelector('.home-deleted');
        var deletedOpen = !!(prevDetails && prevDetails.open);

        var parts = MealsCore.partitionLists(merged);

        var typeOptions = '';
        for (var t = 0; t < MealsCore.LIST_TYPES.length; t++) {
            var type = MealsCore.LIST_TYPES[t];
            typeOptions += '<option value="' + type + '">' + type + '</option>';
        }

        var html = '<div class="home-page">' +
            '<div class="home-actions">' +
                '<form class="home-create">' +
                    '<input type="text" class="input home-create-name" placeholder="New list name...">' +
                    '<select class="input home-create-type" title="List type">' + typeOptions + '</select>' +
                    '<button type="submit" class="btn btn-primary home-create-btn">Create</button>' +
                '</form>' +
                (createError ? '<div class="home-create-error">' + escapeHtml(createError) + '</div>' : '') +
                '<div class="home-open">' +
                    '<input type="text" class="input" id="openListInput" placeholder="Open list by name...">' +
                    '<button class="btn btn-secondary" id="openListBtn">Go</button>' +
                '</div>' +
            '</div>' +
            '<div class="home-lists">';

        if (!parts.active.length) {
            html += '<p class="home-empty">No lists yet. Create one to get started.</p>';
        } else {
            html += '<ul class="home-list-items">';
            for (var i = 0; i < parts.active.length; i++) html += listRow(parts.active[i]);
            html += '</ul>';
        }
        html += '</div>';

        if (parts.deleted.length) {
            html += '<details class="home-deleted"' + (deletedOpen ? ' open' : '') + '>' +
                '<summary>Deleted lists (' + parts.deleted.length + ')</summary>' +
                '<ul class="home-deleted-items">';
            for (var j = 0; j < parts.deleted.length; j++) html += deletedRow(parts.deleted[j]);
            html += '</ul></details>';
        }

        html += '</div>';
        container.innerHTML = html;
        bindEvents();
    }

    function bindEvents() {
        container.querySelector('.home-create').addEventListener('submit', onCreate);

        var openInput = container.querySelector('#openListInput');
        container.querySelector('#openListBtn').addEventListener('click', openByName);
        openInput.addEventListener('keydown', function(e) {
            if (e.key === 'Enter') openByName();
        });
        function openByName() {
            var name = openInput.value.trim();
            if (name) window.location.href = './?list=' + encodeURIComponent(name);
        }

        container.querySelectorAll('.home-list-delete').forEach(function(btn) {
            btn.addEventListener('click', function() { setDeleted(btn.dataset.name, new Date().toISOString()); });
        });
        container.querySelectorAll('.home-list-restore').forEach(function(btn) {
            btn.addEventListener('click', function() { setDeleted(btn.dataset.name, null); });
        });
    }

    async function onCreate(e) {
        e.preventDefault();
        var name = container.querySelector('.home-create-name').value.trim();
        var type = container.querySelector('.home-create-type').value;
        createError = null;

        var existing = findList(name);
        if (existing && existing.deleted_at) {
            createError = '“' + name + '” exists in Deleted lists — restore it instead.';
            renderPage();
            return;
        }
        if (existing) {
            // Already there: just open it.
            window.location.href = './?list=' + encodeURIComponent(name);
            return;
        }

        try {
            var meta = MealsCore.makeListMeta({ list: name, type: type });
            await metaApi.createItem({ content: MealsCore.serialize(meta) });
            window.location.href = './?list=' + encodeURIComponent(meta.list);
        } catch (err) {
            createError = err.message || 'Could not create list';
            renderPage();
        }
    }

    // Soft delete (at = ISO timestamp) or restore (at = null). A legacy list
    // with no meta row gets one created on first delete.
    async function setDeleted(name, at) {
        var entry = findList(name);
        if (!entry) return;
        try {
            var meta = findMeta(name);
            if (meta) {
                var updated = MealsCore.setListDeleted(
                    { kind: 'list_meta', list: meta.list, type: meta.type, deleted_at: meta.deleted_at }, at);
                await metaApi.updateItem(meta.id, { content: MealsCore.serialize(updated) });
            } else {
                var fresh = MealsCore.setListDeleted(MealsCore.makeListMeta({ list: name, type: entry.type }), at);
                await metaApi.createItem({ content: MealsCore.serialize(fresh) });
            }
            await reload();
        } catch (err) {
            createError = (at ? 'Delete' : 'Restore') + ' failed: ' + (err.message || 'unknown error');
            renderPage();
        }
    }

    return {
        render: render
    };
})();

if (typeof window !== 'undefined') window.HomeView = HomeView;
