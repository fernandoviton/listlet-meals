// Facade over the core/ modules. Re-exports the same flat `MealsCore` object the
// view layer and CLI have always called, so splitting the implementation into
// core/{content,dates,library,slots,macros}.js requires zero call-site changes.
//
// In the browser the modules attach themselves to window (script-tag order in
// index.html loads them before this file); under Node each is require()'d.
// Loaded as a <script> in the browser and require()'d by Jest tests.

var MealsCore = (function() {
    var isNode = (typeof module !== 'undefined' && module.exports);
    var Content = isNode ? require('./core/content') : MealsContent;
    var Dates   = isNode ? require('./core/dates')   : MealsDates;
    var Library = isNode ? require('./core/library') : MealsLibrary;
    var Slots   = isNode ? require('./core/slots')   : MealsSlots;
    var Macros  = isNode ? require('./core/macros')  : MealsMacros;
    var Capture = isNode ? require('./core/capture') : MealsCapture;
    var Lists   = isNode ? require('./core/lists')   : MealsLists;

    return {
        // content
        parseContent: Content.parseContent,
        serialize: Content.serialize,
        // dates
        isIsoDate: Dates.isIsoDate,
        addDays: Dates.addDays,
        dayOfWeek: Dates.dayOfWeek,
        weekStart: Dates.weekStart,
        weekDates: Dates.weekDates,
        daysBetween: Dates.daysBetween,
        dateRange: Dates.dateRange,
        // slots
        nextOrder: Slots.nextOrder,
        addSlot: Slots.addSlot,
        moveSlot: Slots.moveSlot,
        removeSlot: Slots.removeSlot,
        setMealType: Slots.setMealType,
        makeSlotOverrides: Slots.makeSlotOverrides,
        setSlotOverrides: Slots.setSlotOverrides,
        copyWeekSlots: Slots.copyWeekSlots,
        filterSlotsByType: Slots.filterSlotsByType,
        // macros
        summarizeMacros: Macros.summarizeMacros,
        resolveSlot: Macros.resolveSlot,
        summarizeMacrosByDate: Macros.summarizeMacrosByDate,
        summarizeWeeklyAverages: Macros.summarizeWeeklyAverages,
        // library
        indexLibrary: Library.indexLibrary,
        summarizeLibrary: Library.summarizeLibrary,
        groupLibraryByType: Library.groupLibraryByType,
        makeLibraryMeal: Library.makeLibraryMeal,
        updateLibraryMeal: Library.updateLibraryMeal,
        scaleRecipe: Library.scaleRecipe,
        // capture
        makeCapture: Capture.makeCapture,
        parseCaptures: Capture.parseCaptures,
        isProcessed: Capture.isProcessed,
        markProcessed: Capture.markProcessed,
        makeSymptom: Capture.makeSymptom,
        // lists (per-list metadata: type + soft delete)
        META_LIST: Lists.META_LIST,
        LIST_TYPES: Lists.LIST_TYPES,
        inferListType: Lists.inferListType,
        makeListMeta: Lists.makeListMeta,
        parseListMetas: Lists.parseListMetas,
        setListDeleted: Lists.setListDeleted,
        mergeLists: Lists.mergeLists,
        partitionLists: Lists.partitionLists,
        resolveListType: Lists.resolveListType
    };
})();

if (typeof window !== 'undefined') window.MealsCore = MealsCore;
if (typeof module !== 'undefined' && module.exports) module.exports = MealsCore;
