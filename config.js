// Supabase values are replaced by GitHub Actions variables on deploy. See README.md.
var CONFIG = {
    SUPABASE_URL: '',
    SUPABASE_PUBLISHABLE_KEY: '',
    APP_TITLE: 'Listlet Meals',
    DB_TABLE: 'listlet_meals',
    // Upstream shared/api.js defaults its date-range column to content_date;
    // this schema predates that name (see sql/setup.sql's slot_date).
    CONTENT_DATE_COLUMN: 'slot_date'
};
