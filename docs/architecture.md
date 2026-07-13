# Architecture

Living reference for how `listlet-meals` is wired together. Update on each commit when the structure, data model, or boundaries change.

## Shape of the app

A static, build-step-free vanilla-JS app on top of the `listlet-shared` starter kit. Pages are selected by the `?list=` query parameter, with a `?view=` overlay:

- `?list=library` — the one special list: meal definitions (name, structured recipe, default meal type, macros).
- `?list=<calendar>` — any non-`library` name is an independent calendar of planned slots on a **real, dated** Saturday-start week. `?date=YYYY-MM-DD` anchors which week renders (default: today); prev/next nav rewrites it. All calendars are structurally identical — there is **no default/privileged name**; a `?list=` is always explicit (Home shows the picker when it's absent).
- `?list=<calendar>&view=trends[&date=][&range=2|4|12]` — read-only trends (calories/protein per day + weekly averages) for that calendar.
- `?list=capture` — the raw voice/quick-capture log (the other special list). See "Voice capture" below.
- no `?list=` — the Home page (`view/home.js`, **not** `shared/home.js`): create a list with an explicit type, browse existing lists with type badges (sorted calendars → library → capture, then name), and a collapsed "Deleted lists" section (soft delete / restore). See "List metadata" below.

`index.html` boots in this order: shared infra (`shared/*.js`) → `core/{content,dates,library,slots,macros,capture}.js` → `meals-core.js` (facade) → `view/utils.js` → `view/library.js` → `view/week.js` → `view/trends.js` → `view/captures.js` → `app.js` → an inline `App.stashPendingCaptureFromUrl()` (pre-auth) → `Auth.init` callback that renders `Header`, runs `App.ensureMockSeed`, redirects to `?list=capture` if a capture is pending and we're elsewhere, then either `App.init` (when a list is in the URL) or `HomeView.render` (`shared/home.js` still ships but is not booted). `App.init` reads `?view=`: `trends` → `TrendsView.init`; otherwise it resolves the list's **type** (the stored `_lists` meta wins; a list without a meta row — or a failed meta fetch — falls back to name inference: `library`/`capture` by name, else calendar) and dispatches to `CapturesView.init`, `LibraryView.init`, or `WeekView.init`.

## Layers and boundaries

```
┌──────────────────────────────────────────────────────────┐
│ index.html  — script tags, no logic                      │
├──────────────────────────────────────────────────────────┤
│ app.js      — shell. Dispatches ?list= to a view module  │
│               and owns the one-time mock-mode seed.      │
├──────────────────────────────────────────────────────────┤
│ view/                                                    │
│   home.js     — HomeView: landing page (no ?list=).      │
│                 Create list w/ type, badges, soft        │
│                 delete + restore (replaces shared/home)  │
│   library.js  — LibraryView: renders ?list=library       │
│   week.js     — WeekView: any non-library ?list=         │
│                 (dated planner, drag-and-drop, picker)   │
│   trends.js   — TrendsView: ?view=trends (read-only      │
│                 charts + weekly averages)                │
│   captures.js — CapturesView: ?list=capture (raw         │
│                 capture log + manual/Shortcut capture,   │
│                 upload-URL + iOS-Shortcut help dialog)   │
│   utils.js    — ViewUtils: presentation helpers          │
│                 (formatMacros, formatQuantity,           │
│                 convertQuantity, renderRecipeHtml).      │
│                 Pure, Jest-required.                     │
│                                                          │
│   View modules own DOM render + event wiring + their own │
│   in-memory items copy. They call into MealsCore for     │
│   every state transformation and persist via api.        │
├──────────────────────────────────────────────────────────┤
│ core/         — pure functions, no DOM, no window.       │
│   content.js  — MealsContent: parseContent, serialize    │
│   dates.js    — MealsDates: ISO date math (Phase 1+)     │
│   library.js  — MealsLibrary: make/update/index/group/   │
│                 summarize/scale meal definitions         │
│   slots.js    — MealsSlots: nextOrder/add/move/remove/   │
│                 setMealType/copyWeekSlots/               │
│                 filterSlotsByType                        │
│   macros.js   — MealsMacros: resolveSlot, summarizeMacros│
│   capture.js  — MealsCapture: make/parse/markProcessed   │
│                 captures + makeSymptom                    │
│   lists.js    — MealsLists: list metadata (type + soft   │
│                 delete) via the hidden `_lists` list     │
│ meals-core.js — thin facade re-exporting the flat        │
│                 MealsCore object the views/CLI call.     │
│                 Required by Jest, attached to            │
│                 window.MealsCore in the browser.         │
├──────────────────────────────────────────────────────────┤
│ shared/     — upstream starter kit. DO NOT EDIT.         │
│   api.js          createApi(listName) → CRUD on the      │
│                   shared `content` column (Supabase or   │
│                   localStorage mock).                    │
│   auth.js         Google sign-in, gates app render.      │
│   header.js       Top bar.                               │
│   home.js         Landing page when no ?list= is set.    │
│   sync.js         Polls/refreshes items.                 │
│   supabase-client.js, config-loader.js, utils.js,        │
│   version.js                                             │
└──────────────────────────────────────────────────────────┘
```

The hard rule: every state transformation goes through `MealsCore`. A view module parses items, calls a `MealsCore.*` function, applies the result to its in-memory `items` array, re-renders, then persists via `api`. Presentation formatting (e.g. macro strings) goes through `ViewUtils`, not `MealsCore`.

## Data model

The shared backend only persists a `content` string per item. We JSON-encode meal-specific shapes into it.

**Library item content** (`?list=library`):
```js
{ kind: "meal", name, recipe, default_meal_type, macros: { cal?, protein?, carbs?, fat? }, adhoc?: true }
```

`adhoc: true` marks a meal created by the planner's **quick add** (a name + optional macros logged on the fly, empty recipe). The key is present only when true — real and promoted meals omit it entirely. Ad-hoc meals are hidden from the picker list and the library page, but they stay in the live-join index so their placed slots resolve and count toward day totals, and they can be re-placed only via their existing slots. Promotion happens through the CLI: `update --id <uuid> --file recipe.json` writes a real recipe and clears the flag on the same row id, so already-placed slots keep working.

`recipe` is a **structured object**, not a string:
```js
recipe: {
  ingredients: [
    { qty: 200,  unit: "g",     item: "pasta" },
    { qty: 0.5,  unit: "cup",   item: "parmesan", note: "grated" },
    { qty: null, unit: null,    item: "salt",     note: "to taste" }  // qty:null never scales
  ],
  steps: ["Boil salted water.", "Cook pasta 10 min."]
}
```
Quantities are plain decimals (fractions are a render concern). Macros are **per serving** (= per ×1 batch); the recipe modal's ×N stepper scales the ingredient display and the macro display (`macro × N`) at render time only — stored values never change.

**Calendar item content** (any non-`library` `?list=`):
```js
{ kind: "slot", library_id, date: "YYYY-MM-DD", meal_type, order, overrides?: { name?, macros? } }
```

Notes:
- `overrides` is present only when the user **edited that placed instance** (slot modal → Edit). It shadows the live join for that one slot: an override `name` replaces the resolved name; override `macros` **replace** the library macros entirely (`{}` = "this slot has no macros"). Day/week totals honor it (`summarizeMacros` resolves each slot through `resolveSlot`). Editing an instance never touches the library row or any other slot; **Reset to library** deletes the key; saving the edit form with values equal to the library meal stores nothing (`makeSlotOverrides` → `null`), so an un-edited slot keeps following library edits. `moveSlot` preserves the field (whole-object copies) and `copyWeekSlots` carries it onto copies. A slot whose library meal was deleted still renders its overrides (name/macros) while `found` stays false.
- A slot stores **no name/macros/recipe snapshot**. A calendar page fetches its own list plus the shared `library` on boot and renders as a **live join**: it builds a `{ [libraryRowId]: parsedMeal }` map (`MealsCore.indexLibrary`) and resolves each slot's name + macros from its library row by `library_id` (`MealsCore.resolveSlot`); expanding a slot fetches the same row's recipe. A library edit (e.g. via the CLI) therefore shows up on the next reload without remove/re-add — and **retroactively changes past day/week totals** (accepted). A slot whose library meal was **deleted** has no match, so it renders a `(deleted meal)` fallback and contributes 0 to totals.
- `date` is a real ISO calendar date. The planner renders the 7 dates (Sat→Fri) of the week containing `?date=` (default today, validated; falls back to the local wall-clock day). **No legacy / migration:** the dated shape *is* the slot shape, so `parseSlots` simply keeps slots with a valid `date` and ignores anything else.
- The DB mirrors a slot's `date` in a **generated, content-derived `slot_date` column** (`slot_date date generated always as (meals_slot_date(content)) stored`, indexed on `(list_name, slot_date)` — see `sql/setup.sql` / `sql/migrations/001_add_slot_date.sql`). `content` stays the single writable source of truth; `slot_date` is a read-only projection you can't write directly, so it can't drift. It exists purely so calendar reads can **range-filter by date** (`shared/api.js#fetchItems({dateFrom,dateTo})`) and fetch only the visible week / trends range instead of the whole list — the fix for the old ~1000-row cap (see "Known limits"). Library rows and any dateless/malformed content resolve to `NULL slot_date` (the `meals_slot_date` helper swallows parse errors), so a range query excludes them, exactly like `parseSlots`.
- `meal_type` is one of `["breakfast","lunch","dinner","snack"]`.
- Any macro field may be missing or `null`. `summarizeMacros` only emits keys that appeared at least once.
- `order` is per-(date, meal_type), 0-indexed, and recompacted on move / delete.

**Capture item content** (`?list=capture`):
```js
{ kind: "capture", text, at, source, processed_at, note? }
```
The raw voice/quick-capture log. Captures are stored **verbatim** — `text` is the dictated string, `at` the event time (ISO 8601, or `null`), `source` is `"shortcut" | "web" | "cli"`. The capture path does no interpretation; `processed_at` is `null` until the reconcile step lands the content and stamps an outcome `note`. Captures carry no `date`, so `slot_date` is `NULL` and they're excluded from calendar/trends range fetches. See "Voice capture" + [`docs/voice-capture.md`](voice-capture.md).

**List metadata** (`?list=_lists` — hidden, never rendered as a page):
```js
{ kind: "list_meta", list: "<name>", type: "calendar"|"library"|"capture", deleted_at: null | "<iso>" }
```
Lists have no table of their own — a list is a distinct `list_name` across item rows, so per-list properties live as one `list_meta` item per list in the hidden **`_lists`** list (no DB migration; same content-only model, works identically in mock mode). `type` drives the Home badge/sort **and** the `App.init` view dispatch (so a list created as e.g. type `capture` renders as a capture log regardless of its name); `deleted_at` is the soft-delete stamp (Home hides deleted lists behind a collapsed "Deleted lists" section with restore — the underlying item rows are untouched, and a direct `?list=` URL still opens a deleted list). A list with **no** meta row (all pre-feature lists) behaves exactly as before: name-inferred type, not deleted. A meta row also anchors a still-empty list, so a freshly created list survives on Home before its first item. `mergeLists` excludes `_lists` itself from Home; the first meta wins on a duplicated `list` name.

**Symptom item content** (a reconcile output, written onto a calendar `?list=`):
```js
{ kind: "symptom", text, date, at, category, severity }
```
A dated symptom (`category`/`severity` may be `null`). Because it has a `date`, it range-fetches alongside meal slots; the planner/trends views currently read only `kind:"slot"`, so symptoms are surfaced in the capture log + CLI (planner chips are future work).

## `MealsCore` surface

Implemented across the `core/` modules and re-exported, unchanged, by the `meals-core.js` facade — view modules and the CLI keep calling the same flat `MealsCore.*` names. Each module uses the same UMD-lite pattern (`var X = (function(){…})(); window.X = X; module.exports = X;`); cross-module deps resolve via `require('./content')` under Node and the script-tag-ordered global in the browser (`index.html` loads `core/content.js` → `dates.js` → `library.js` → `slots.js` → `macros.js` → `meals-core.js`). All pure; covered 1:1 by `tests/unit/{content,dates,library,slots,macros}.test.js` (each requires its module directly, not the facade).

- `parseContent(jsonString)` → object | `null` _(content)_
- `serialize(obj)` → string _(content)_
- `isIsoDate(s)`, `addDays(iso, n)`, `dayOfWeek(iso)` → `'sat'..'fri'`, `weekStart(iso)` → the Saturday on/before, `weekDates(iso)` → 7 ISO dates Sat→Fri, `daysBetween(from, to)` → signed day count, `dateRange(from, to)` → inclusive ISO array _(dates; pure UTC string math, no local `Date` parsing)_
- `nextOrder(slots, date, mealType)` → number
- `addSlot(weekItems, libraryMeal, date)` → `{ newSlotContent }` — meal_type comes from the library meal's `default_meal_type`; emits `{ kind, library_id, date, meal_type, order }`
- `moveSlot(slots, id, toDate, toMealType, toIndex)` → new slot array with recompacted `order` within source and target (date, meal_type) sections
- `removeSlot(slots, id)` → new slot array with recompacted `order` within the source (date, meal_type)
- `setMealType(slots, id, mealType)` → new slot array
- `makeSlotOverrides(input, libraryMeal)` → normalized per-slot `{ name?, macros? }` overrides from raw form values (`input = { name, macros: { cal, protein, carbs, fat } }`, strings fine), or **`null` when the form equals the library meal** (name after trim; macros as a key/value set) so an unchanged save clears/skips the override. `name` included only when non-blank and different from the library name; `macros` (a full replacement, never a merge) only when different. With no library meal (deleted), everything entered is kept (macros always included).
- `setSlotOverrides(slots, id, overridesOrNull)` → new slot array with the matching slot's `overrides` set, or the key **deleted** when passed `null`/`undefined` (revert to the pure library join).
- `indexLibrary(libraryItems)` → `{ [rowId]: parsedMeal }` map (skips non-meal / unparseable rows; null input → `{}`). Built once per week load to drive the live join. **Includes ad-hoc meals** so their slots resolve.
- `resolveSlot(slot, libraryById)` → `{ name, macros, found, edited }` — joins a slot to its live library meal; when absent (deleted), returns the `(deleted meal)` fallback with `found: false`. Per-slot `overrides` shadow the join (name replaces, macros replace entirely) and set `edited: true` (non-empty overrides object); `found` still reflects the library join alone. Tolerates a null map (resolves to the fallback, never throws).
- `summarizeMacros(slots, libraryById)` → totals object (only keys that appeared), summing each slot's **resolved** macros (live library join shadowed by per-slot overrides, via `resolveSlot`); slots resolving to no macros contribute nothing. Tolerates a null map.
- `summarizeMacrosByDate(slots, libraryById)` → `{ [iso]: macros }` — one entry per date with ≥1 slot (reuses `summarizeMacros` per day group; ignores undated slots; a date whose meals are all deleted → `{}`). Tolerates a null map.
- `summarizeWeeklyAverages(byDate, fromIso, toIso)` → `[{ week_start, days_logged, avg }]` — buckets `byDate` into Saturday-start weeks spanning the inclusive range, averaging each macro over **days logged** (not 7), rounded to 1 decimal; empty weeks included with `avg: {}`; an empty range (from after to) → `[]`.
- `summarizeLibrary(items)` → `[{ id, name, default_meal_type }]` sorted by name. **Excludes ad-hoc meals** (hidden from pickers/listings until promoted); `groupLibraryByType` inherits the exclusion.
- `groupLibraryByType(items, filter)` → `[{ meal_type, meals }]` in canonical meal-type order, empty types omitted; `filter` (a meal type) restricts to one group (`'all'`/undefined = no restriction). Drives the picker's grouped/filtered render.
- `copyWeekSlots(sourceSlots, targetSlots, fromWeek, toWeek, types, days)` → fresh `{ kind:'slot', library_id, date, meal_type, order }` objects: every source slot (or only those whose `meal_type` is in the `types` array and whose weekday name (`dayOfWeek`) is in the `days` array; for each filter `null` = all, `[]` = none) shifted onto the matching weekday of the target week (per-slot `overrides` carried onto copies as fresh objects). **Additive only** — target slots are untouched and each copy's `order` continues after its target (date, meal_type) section's max, preserving source relative order. `fromWeek`/`toWeek` snap to their week starts. Powers the planner's Copy dialog.
- `filterSlotsByType(slots, type)` — `'all'` passes through
- `makeLibraryMeal(input)` → library `content` object `{ kind:'meal', name, recipe, default_meal_type, macros }`. Requires a non-blank `name`, defaults `default_meal_type` to `dinner` (throws on an unknown type), runs `input.recipe` through an internal `normalizeRecipe` (always a `{ ingredients, steps }` object — coerces `qty` to number/`null`, defaults `unit` to `null`, drops item-less ingredients and blank steps; a missing or non-object recipe → `{ ingredients: [], steps: [] }`), and keeps only macro keys whose value coerces to a finite number. Appends `adhoc: true` only when `input.adhoc === true` (anything else omits the key). Used by the `scripts/library.js` CLI and the planner's quick add.
- `updateLibraryMeal(existing, changes)` → merges `changes` onto an existing parsed meal and returns a fresh `content` object. Only fields present in `changes` override; macros merge per-key (pass `''`/`null` to clear one); a `changes.recipe` flows through `normalizeRecipe` via `makeLibraryMeal`. The `adhoc` flag is preserved unless `changes.adhoc` is present (a recipe-only change does **not** clear it — promotion is CLI policy, not core policy). Validation is delegated to `makeLibraryMeal`. Lets the CLI edit a row **in place** (stable `id`) so placed week slots keep their recipe link.
- `scaleRecipe(recipe, factor)` → a new (non-mutating) recipe with each numeric ingredient `qty` multiplied by `factor` (`null` qty stays `null`; units/items/notes/steps untouched). Tolerates a missing / `null` / `{}` recipe (returns `{ ingredients: [], steps: [] }`), since `getLibraryMeal` returns `{}` for an orphaned slot.

From `core/capture.js` (`MealsCapture`; covered by `tests/unit/capture.test.js`):

- `makeCapture({ text, at?, source? })` → `{ kind:'capture', text, at, source, processed_at:null }`. Trims/requires `text`; `at` kept only if a non-empty string (else `null`); `source` defaults to `'unknown'`.
- `parseCaptures(items)` → parsed capture objects (`kind:'capture'` only) with the row `id` attached, sorted newest-first by `at` (captures with no `at` last). Null/empty input → `[]`.
- `isProcessed(capture)` → `!!capture.processed_at`.
- `markProcessed(capture, { at, note? })` → non-mutating copy with `processed_at` stamped and an optional outcome `note`.
- `makeSymptom({ text, date, at?, category?, severity? })` → `{ kind:'symptom', … }`; requires non-blank `text` + a valid ISO `date`, coerces `severity` to a finite number or `null`.

From `core/lists.js` (`MealsLists`; covered by `tests/unit/lists.test.js`):

- `META_LIST` = `'_lists'`, `LIST_TYPES` = `['calendar','library','capture']` (also the Home sort order).
- `inferListType(name)` → `'library'` / `'capture'` for those exact names, else `'calendar'`.
- `makeListMeta({ list, type? })` → `{ kind:'list_meta', list, type, deleted_at:null }`; trims/requires `list`, rejects the reserved `_lists` name and unknown types; `type` defaults from `inferListType`.
- `parseListMetas(items)` → parsed metas with row `id` attached (`kind:'list_meta'` only; first meta wins per name; null input → `[]`).
- `setListDeleted(meta, at)` → non-mutating copy with `deleted_at` set to the ISO string, or `null` to restore.
- `mergeLists(lists, metas)` → one view model per list `{ name, type, deleted_at, meta_id, count, updated_at }`: joins `createApi.getAllLists()` output with metas, hides `_lists`, includes meta-only (empty) lists with `count: 0`; a meta-less list gets inferred type + not-deleted. Tolerates null inputs.
- `partitionLists(merged)` → `{ active, deleted }`, each sorted by `LIST_TYPES` order then case-insensitive name.
- `resolveListType(name, metas)` → the stored meta type (if valid) else `inferListType(name)`. Drives `App.init` dispatch.

## `ViewUtils` surface

Defined in `view/utils.js`. Pure presentation helpers, covered by `tests/unit/view-utils.test.js`.

- `formatMacros(m)` → `'500 cal • 20g P • 50g C • 10g F'` (skips missing / non-numeric keys, no leading/trailing separator, empty string for null / `{}`).
- `formatQuantity(num)` → decimal rendered as a nice fraction: whole part + nearest snapped vulgar fraction (⅛ ¼ ⅓ ⅜ ½ ⅝ ⅔ ¾ ⅞) within a tight tolerance, else a ≤2dp decimal. `1.5 → "1½"`, `2/3 → "⅔"`, `0.2 → "0.2"`, `null → ""`.
- `convertQuantity(qty, unit)` → a nicer equivalent of a US-volume amount in a **larger** unit (`3, 'tsp' → '1 tbsp'`, `4, 'tbsp' → '¼ cup'`), or `null` when there isn't one. Compares in teaspoons (3 tsp = 1 tbsp, 16 tbsp = 1 cup), tries the largest unit first, and only converts to a "nice" amount: whole tbsp; whole cups or the kitchen fractions ¼ ⅓ ½ ⅔ ¾ (nothing under ¼ cup). Unit aliases (`teaspoons`, `tablespoon`, `Tbsp`, `cups`, …) are normalized; unknown units / non-positive qty → `null`. Display-only — stored quantities never change.
- `renderRecipeHtml(recipe, factor)` → an already-escaped HTML string (a `.recipe-ingredients` list + numbered `.recipe-steps` list) shared by the library card (×1) and the week modal (×N). Scales numeric quantities by `factor` (qty:`null` rows show just item/note); when `factor ≠ 1` and the scaled amount has a nicer larger-unit equivalent, appends it as an `.ing-conv` parenthetical after the unit (`3 tsp (1 tbsp) olive oil`) via `convertQuantity`. Missing / null / `{}` / empty recipe → `(no recipe)`. Self-contained (a local `esc()`, no browser globals) so it `require()`s standalone under Jest.
- `formatDayLabel(iso)` → `'Sat 6/13'` (weekday + M/D, no leading zeros). Computes the weekday locally so `view/utils.js` stays standalone-requirable (no `MealsDates` dependency).
- `localIsoDate(dateObj)` → `'YYYY-MM-DD'` from the Date's **local** components, so "today" is the wall-clock day (never a UTC shift across midnight). Takes the Date as an argument for testability.

## `app.js` responsibilities

A thin shell:

- `App.init(el, listName)` — creates the per-list `api`, then reads `?view=`: `trends` → `TrendsView.init` (the trends view reads a planner list, so this is gated before the list branch; `?list=library&view=trends` is harmless-empty). Otherwise it is **async**: it fetches the `_lists` metas and dispatches by `MealsCore.resolveListType(listName, metas)` — `capture` → `CapturesView`, `library` → `LibraryView`, else `WeekView` — so a stored type overrides name inference (a failed meta fetch degrades to `inferListType`). The planner is **not** tied to any particular name; any calendar-typed `?list=` renders a planner, so all in-view nav links must carry the *current* `api.listName`, never a literal name.
- `App.ensureMockSeed()` — one-time `DEMO_LIBRARY` insert when running in mock mode with an empty library. Called from `index.html` before any view init.
- Capture plumbing: `App.stashPendingCaptureFromUrl()` (run inline pre-`Auth.init`) reads `?text=&at=&source=` and, if `text` is present, stashes `{text, at, source}` to `localStorage` then strips those params via `history.replaceState` (so a reload can't double-capture). It runs before auth so the stash survives the OAuth redirect (which drops the query string). `App.hasPendingCapture()` peeks; `App.takePendingCapture()` reads-and-clears atomically. The boot routes a pending capture to `?list=capture` when not already there; `CapturesView` does the actual insert + UI feedback.

## View module responsibilities

Each `*View.init(container, api)` module:

- Owns its own in-memory `items` array (loaded via `api.fetchItems()`).
- Wires `Sync.init(api, refreshCb)` so cross-tab updates re-render.
- Renders its DOM and wires its events.
- Persists by calling `api.updateItem` / `createItem` / `deleteItem` after applying a `MealsCore` result.

`LibraryView` additionally calls back to `App.ensureMockSeed()` during render so a freshly opened mock-mode library page populates itself.

`WeekView` additionally fetches the library alongside the week on boot (`loadAndRender`, in parallel) and keeps a `libraryCache` + a `libraryById` map (`MealsCore.indexLibrary`). Before fetching it calls `api.setDateRange(weekDates[0], weekDates[6])` so the slot fetch — and Sync's later arg-less refresh — is **bounded to the visible week** via the `slot_date` column (no ~1000-row cap exposure). Nav is a full page reload, so the range is recomputed per load; the library fetch is left unbounded. The map drives the live join for slot names, macros, and day totals; `libraryCache` also feeds the picker and the recipe modal's `getLibraryMeal`. `libraryById` is initialized to `{}` (not null) so a realtime `Sync`-triggered `render()` that fires before the library load resolves slots to fallbacks instead of crashing. It resolves a module-level `weekOf` once in `init` (from `?date=` validated via `isIsoDate`, else `localIsoDate(new Date())`, snapped to `weekStart`); `render` iterates `weekDates(weekOf)`, tags columns/sections/summaries with `data-date`, marks today's column `.today`, and renders a week-nav bar (`‹` / `Week of …` / `›` plain links that rewrite `?date=`, plus **Today** and **Trends**). Every nav link carries the current `?list=` (`api.listName`, URL-encoded), not a hardcoded name, so the planner stays on whatever list it was opened under. A `Sync` re-render keeps the same `weekOf` (module state).

`TrendsView` is **read-only** (no `Sync`). It resolves `weekOf` + `range` (∈ 2|4|12, default 4) from the URL, fetches the week + library in parallel (the slot fetch bounded to the range window via `api.fetchItems({dateFrom,dateTo})`, the same `rangeWindow()` used by `render`), builds `summarizeMacrosByDate`, and renders range pills (links), a back-to-planner link (all carrying the current `?list=`, not a hardcoded name), two inline-SVG bar charts (`cal`/`protein` per day, scaled to the range max), and a `summarizeWeeklyAverages` table. The SVG fills width via `preserveAspectRatio="none"` (non-uniform scale) so it holds **bars only**; the Saturday tick labels render as HTML in a sibling `.trends-axis` row, each positioned at its bar's center percentage, so glyphs never stretch with the chart. The range ends at the anchored week's Friday and extends `range` Saturdays back.

`HomeView` renders the landing page (no `?list=`; called with just a container, no `api`/`Sync` — it builds its own `createApi(MealsCore.META_LIST)`). It fetches `createApi.getAllLists()` + the `_lists` items in parallel, merges via `MealsCore.mergeLists`/`partitionLists`, and renders: a create form (name + type `<select>` from `LIST_TYPES` — creating writes a `list_meta` item then navigates to the new list; an existing active name just opens; a deleted name errors "restore it instead"), the open-by-name box, active list rows (link, type badge, count, updated date, **Delete**), and — only when non-empty — a `<details class="home-deleted">` section listing deleted lists with **Restore** (expanded state survives re-render). Delete/restore rewrite the meta item's `deleted_at` via `MealsCore.setListDeleted` (a legacy list with no meta row gets one created on first delete), then refetch + re-render.

`CapturesView` renders `?list=capture`, the raw capture log. It owns the manual capture box (a textarea → `MealsCore.makeCapture({ source:'web' })` → `api.createItem`) and `flushPending()`, which inserts a Shortcut/redirect-stashed capture (via `App.takePendingCapture()`) with inline status (`Saving…` / `✓ Captured` / error + Retry — the retry holds the capture object in memory, so a transient failure isn't lost). It wires `Sync` for cross-tab refresh and renders captures via `MealsCore.parseCaptures` newest-first, each with a `new`/`reconciled` badge and (when processed) its outcome note. It does **no** interpretation — that's the reconcile CLI/skill.

### Voice capture

End-to-end flow for the dictation → reconcile path: the iOS Shortcut opens `?list=capture&text=…&at=…`; `App.stashPendingCaptureFromUrl()` stashes it pre-auth (surviving the OAuth redirect), `CapturesView` inserts the raw row under the existing Google session (no endpoint/secret/service-role key), and later `scripts/capture.js` + the `/reconcile-captures` skill turn raw text into meal slots / library recipes / symptom rows and stamp each capture processed. The capture/interpret split is the core principle — capture is dumb and fast; all intelligence is in reconcile. Full guide (incl. Shortcut build steps): [`docs/voice-capture.md`](voice-capture.md).

### Picker + quick add

The day picker (`+` on a day header) lists promoted library meals grouped by type (`MealsCore.groupLibraryByType`). A **Quick add** button at the top — rendered before the empty-list branch so it survives an empty/filtered-out library — flips the picker body to a small form: name, meal-type select (preselected from the active filter, else dinner), and four `inputmode="decimal"` macro inputs (≥16px fonts so iOS doesn't zoom). Submit builds the meal via `MealsCore.makeLibraryMeal({..., adhoc: true})`, creates the library row, then places a slot on that day. If the slot write fails, the just-created library row is rolled back (best effort; a stranded row is recoverable via `library.js list --adhoc`). The created row is pushed into `libraryCache`/`libraryById` so the new slot resolves without a refetch. The recipe modal shows a "no recipe yet" note for ad-hoc meals and hides the scale stepper.

### Copy this week to another week

A **Copy** pill in the week-nav opens `#copy-dialog`: a native `<input type="date">` (the calendar control — any picked date means "the week containing it", defaulting to **today**, i.e. the current week), a live "Week of …" label (suffixed "(this week)" for the current week and "(the week you’re viewing)" for the viewed one, so the default is recognizable without opening the picker), four meal-type checkboxes, and seven weekday checkboxes Sat→Fri (all checked). Tapping anywhere in the date input pops the native picker via `showPicker()` where supported (typed dates aren't needed for near-term week hopping). The **viewed** week is the source; submit fetches the destination week with an explicit per-call range (`api.fetchItems({dateFrom,dateTo})`, leaving the instance default bounded to the viewed week), runs `MealsCore.copyWeekSlots(viewedSlots, destSlots, weekOf, destWeek, types)`, creates one item per copy, and **navigates to the destination week** (full reload, like the nav links) so the result is visible. The copy is **additive only** — it never removes or reorders existing destination slots — and re-copying appends duplicates rather than deduping (visible immediately, easy to delete). Copying the viewed week onto itself, an empty type or day selection, an invalid date, or an empty viewed week is rejected inline (`.copy-error`).

### Day column layout

Each day column renders four meal-type sections (`breakfast`, `lunch`, `dinner`, `snack`) as `.meal-section[data-day][data-meal-type]`. Slots live in their meal-type section, sorted by `order` within that section. The active filter (`all` / a specific meal type) controls which sections render. Empty sections still render so they remain valid drop targets.

### Slot card interactions

The slot card has two affordances: the card body opens the recipe modal on `click`, and a small iOS-style `.slot-grab` handle on the right starts a drag on `pointerdown`. The card's name + macro line are resolved live via `MealsCore.resolveSlot(slot, libraryById)`; an edited instance (per-slot overrides) gets a `.slot-edited` class and a small `.slot-edited-mark` dot after the name. The modal contains the meal name, the (per-serving) macro line, a `− ×N +` scale stepper, the recipe (rendered via `ViewUtils.renderRecipeHtml`), and destructive **Delete** plus **Edit** actions.

**Edit this instance:** the modal's **Edit** button swaps the dialog body for a `.slot-edit-form` (reusing the quick-add form styles) prefilled with the slot's *effective* (override-aware) name + macros. **Save** builds `MealsCore.makeSlotOverrides(formValues, libraryById[slot.library_id])` — `null` when nothing differs from the library meal — applies it via `MealsCore.setSlotOverrides`, and rewrites **only that one item's content** (reparsing the stored content and setting/deleting the `overrides` field, commitMove-style, so the attached row `id` never leaks into `content`), then `api.updateItem` + re-render. **Reset to library** (rendered only when the slot has overrides) persists `null` to delete the key. **Cancel** closes and reopens the normal modal. A blank name is rejected inline only when there is no library meal to fall back to. The recipe is fetched async after the modal opens; the stepper is enabled only once the fetch resolves and its change handler closes over the resolved recipe + the slot's live macros (resolved from the library by `library_id`; `dialog.dataset.factor` holds only the integer N), re-rendering ingredients via `renderRecipeHtml(recipe, N)` and the macro line via `formatMacros(macros × N)`. Drag changes both day and meal_type by dropping into a target `.meal-section`.

### Drag-and-drop

Pointer-based, works on mouse and touch alike, no gesture timing. `pointerdown` on `.slot-grab` immediately begins the drag (no long-press, no movement threshold). `.slot-grab` is the only element with `touch-action: none`, so the browser does not steal the gesture for scrolling — the rest of the card scrolls normally. Pointer capture is taken on `pointerdown` so the gesture survives the finger drifting off the handle. A floating ghost element follows the pointer; `elementFromPoint` (with the ghost briefly hidden) resolves the nearest `.meal-section` (falling back to the column + the slot's current meal_type if dropped outside any section). On `pointerup` a flag suppresses the synthesized `click` so the modal does not open after a drag. Commit goes through `MealsCore.moveSlot(id, day, mealType, index)` and a debounced batch of `api.updateItem` calls.

### Library card interactions

The whole library card is the toggle: click (or Enter/Space when focused) flips `library-body[hidden]` and `aria-expanded`. No separate toggle button.

## Persistence

`shared/api.js#createApi(listName)`:
- **Mock mode** (no `SUPABASE_URL` in config) — reads/writes `localStorage` under `listlet_<DB_TABLE>_<listName>`, e.g. `listlet_listlet_meals_groceries` and `listlet_listlet_meals_library`.
- **Supabase mode** — CRUD on the `listlet_meals` table, filtered by `list_name`.
- `fetchItems(opts)` takes an optional `{ dateFrom, dateTo }` (ISO `YYYY-MM-DD`, inclusive): Supabase mode chains `.gte(col, …)/.lte(col, …)` where `col` is `CONFIG.CONTENT_DATE_COLUMN` (`slot_date` here); mock mode filters the array by each row's parsed content date. `setDateRange(from, to)` stores an instance default that arg-less `fetchItems()` honors, so `Sync`'s refresh stays bounded. This feature is now upstream in listlet-shared (it started as a local patch here), so `shared/` carries no local edits; calling `fetchItems()` with no range is unchanged.

`shared/sync.js` provides cross-tab refresh; `app.js` re-renders when notified.

## Config

- `config.js` — checked in, default values. CI injects the production Supabase secrets into it at deploy time (`.github/workflows/deploy.yml`); the checked-in copy stays blank.
- `config.local.js` — gitignored, overrides for local dev. Loaded only on localhost by `shared/config-loader.js`, in preference to `config.js`.
- Keys: `APP_TITLE: 'Listlet Meals'`, `DB_TABLE: 'listlet_meals'`, optional `SUPABASE_URL` / `SUPABASE_PUBLISHABLE_KEY`.

## CLI tooling (`scripts/`)

Node scripts for tasks the browser app has no UI for yet — currently managing the meal library. These run in Node, never in the browser, and read credentials from a gitignored `.env` (see `.env.example`), separate from `config.local.js`.

- `scripts/library.js` — `list` / `add` / `update` / `delete` library meals. `add` and `update` accept `--file <path.json>` (a whole-meal JSON document `{ name, type, macros, recipe }` — the way to supply a structured recipe; its CLI-friendly `type` is mapped to `default_meal_type` before calling core), plus scalar flags (`--name`/`--type`/`--cal`/…) that override the file's fields. `add` builds `content` via `MealsCore.makeLibraryMeal`; `update` selects a row by `--id`/`--name` and rewrites its `content` in place via `MealsCore.updateLibraryMeal` (id stays stable, so week slots that point at it keep their recipe); `delete` accepts `--id <uuid>` or `--name <name>` (errors if a name is ambiguous). Ad-hoc support: `list` tags quick-added meals `[adhoc]` and `list --adhoc` filters to them; on `update`, passing `--file` **promotes** the meal (clears the flag — a full recipe means it's real), with `--adhoc true|false` as the explicit override. A `trends` subcommand exports per-day macro totals over `--from`/`--to` (defaults: `to` = local today, `from` = `to − 27d`) from a dated calendar list (`--list <name>`, required) joined live to the library, as `--format csv` (header `date,cal,protein,carbs,fat`, one row per day in range) or `json` (`{ from, to, days }`). Reads/writes the `listlet_meals` table (`list_name = 'library'`, or the `trends` `--list`).
- `scripts/capture.js` — the reconcile half of voice capture. `list [--all]` / `get <id>` read the `capture` list (parsed via `MealsCore.parseCaptures`); `add --text` inserts a raw capture (mostly for testing); `place --list <cal> --library-id <uuid> --date <iso> [--type]` lands a food capture as a calendar slot (`MealsCore.addSlot`); `symptom --list <cal> --date <iso> --text … [--severity] [--category]` lands a symptom row (`MealsCore.makeSymptom`); `process <id> --note …` stamps `processed_at` + an outcome note (`MealsCore.markProcessed`). Same `.env`/refresh-token auth as `library.js`. Driven interactively by the `/reconcile-captures` skill (`.claude/skills/reconcile-captures/`).
- `scripts/supabase-cli.js` — shared client. Authenticates as a real user with a stored Google **refresh token** (not a `service_role` key), so the CLI is bound by the same RLS as the app. Supabase rotates the refresh token on each use, so `login()` writes the new token back to `.env`.
- `scripts/google-login.js` — one-time bootstrap: serves `http://localhost:3000`, runs the Google OAuth flow, and writes `SUPABASE_REFRESH_TOKEN` into `.env`. Requires the Google provider enabled and `http://localhost:3000/auth/callback` allow-listed in Supabase.

`.env` keys: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` (same values as `config.local.js`), `SUPABASE_REFRESH_TOKEN` (bootstrapped), optional `DB_TABLE` (defaults to `listlet_meals`).

## Known limits

A calendar list grows without bound (~4 slots/day), and Supabase caps a single un-paginated `select` at ~1000 rows ordered **ascending by `created_at`** — so an unbounded read past ~1000 rows would silently drop the **newest** slots first. **Calendar reads are now bounded** by the `slot_date` range fetch (`fetchItems({dateFrom,dateTo})`), pulling only the visible week (~28 rows) or trends range, so the planner, browser trends, and CLI `trends` never approach the cap. The remaining unbounded reads are the **library** fetch and `createApi.getAllLists` — both small and nowhere near 1000 rows. If the library ever grows that large, the same mitigation applies (a `.range()`-based paginating loop, or an `archive --before <date>` CLI that moves old slot rows into `archive-<year>` lists).

This is noted alongside future work like auto meal-picking and meal-prep planning.

## Tests

- `tests/unit/{content,dates,library,slots,macros,capture,lists}.test.js` — Jest, pure-function coverage of the `core/` modules (1:1 with the modules).
- `tests/unit/view-utils.test.js` — Jest, pure-function coverage of `ViewUtils.formatMacros`, `formatQuantity`, `convertQuantity`, and `renderRecipeHtml`.
- `tests/e2e/*.spec.js` — Playwright, drives the real DOM in mock mode (seed, planner, calendar, trends, library, filter, picker, meal-type, delete, quick-add, edit-slot, copy-week, recipe-scroll, touch-drag, capture, home). Date-dependent specs pin a fixed Saturday anchor (`2026-06-06`) for determinism.
- `npm test` / `npm run test:e2e` / `npm run test:all`.

Working agreement: don't commit on red. TDD when a test can fail first — Jest for `meals-core`, Playwright for DOM/glue.

## Files at a glance

| Path | Role |
|---|---|
| `index.html` | Script tags + boot script |
| `core/content.js` | `MealsContent` — parse/serialize the JSON `content` |
| `core/dates.js` | `MealsDates` — ISO date math (filled in Phase 1) |
| `core/library.js` | `MealsLibrary` — build/update/index/group/summarize/scale meals |
| `core/slots.js` | `MealsSlots` — slot ordering + add/move/remove/retype |
| `core/macros.js` | `MealsMacros` — slot→library join, macro summaries |
| `core/capture.js` | `MealsCapture` — make/parse/markProcessed captures + makeSymptom |
| `core/lists.js` | `MealsLists` — list metadata: type + soft delete via the hidden `_lists` list |
| `meals-core.js` | Thin facade re-exporting the flat `MealsCore` object |
| `app.js` | Shell: dispatch by `?list=`, mock-mode seed, capture stash/flush |
| `view/utils.js` | `ViewUtils` — shared view-layer helpers (`formatMacros`, `formatQuantity`, `convertQuantity`, `renderRecipeHtml`) |
| `view/home.js` | `HomeView` — landing page: create w/ type, badges, soft delete/restore |
| `view/library.js` | `LibraryView` — renders `?list=library` |
| `view/week.js` | `WeekView` — renders any non-`library` `?list=` calendar (dated grid, drag, picker, cards, week-nav) |
| `view/trends.js` | `TrendsView` — read-only `?view=trends` (charts + weekly averages) |
| `view/captures.js` | `CapturesView` — raw capture log + manual/Shortcut capture (`?list=capture`) |
| `app.css` | App-specific styles |
| `config.js` / `config.local.js` | Runtime config |
| `shared/` | Upstream starter kit — vendored verbatim, do not edit |
| `scripts/library.js` | CLI to list/add/update/delete library meals (no UI yet) |
| `scripts/capture.js` | CLI to reconcile raw captures → slots / symptoms / processed |
| `scripts/supabase-cli.js` | Shared CLI Supabase client + refresh-token login |
| `scripts/google-login.js` | One-time OAuth bootstrap for the CLI refresh token |
| `.env` / `.env.example` | CLI credentials (gitignored / template) |
| `sql/setup.sql` | Supabase table setup (incl. generated `slot_date` column) |
| `sql/migrations/001_add_slot_date.sql` | Add `slot_date` to an existing prod table |
| `tests/unit/` | Jest |
| `tests/e2e/` | Playwright |
| `docs/architecture.md` | This file |
| `docs/voice-capture.md` | Voice capture flow + iOS Shortcut build steps |
| `.claude/skills/reconcile-captures/` | Skill driving the capture → structured-data reconcile loop |
