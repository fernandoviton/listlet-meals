---
name: add-to-library
description: Add a meal to the library (?list=library) — research the recipe or store-bought item, present a draft for the user to iterate on, and only write to the DB after they approve. Use when the user wants to add a recipe, add a store item, or "add X to the library".
---

# /add-to-library

Add one (or a few) meals to the shared library. The point is **research → propose → iterate → upload only on approval** — never write to the DB before the user signs off on the numbers and the recipe.

> **🚫 Hard rule: never run any `add`/`update` command until the user has explicitly approved the draft.**
> This holds for **every** add, no exceptions — including a bare quick-add with estimated macros and no recipe (e.g. "add 20 peanuts"). "Simple," "small," or "obvious" items are **not** exempt. Estimating macros and adding in one step is the exact mistake this skill exists to prevent: present the draft first (step 3), wait for a clear "yes," then upload (step 4). If in doubt whether the user approved, ask — do not write.

All commands run from the **main checkout** (needs `.env` + `node_modules`). Writes go to the real Supabase `listlet_meals` table (`list_name='library'`), not mock/localStorage.

## 0. Clarify what's being added

From the user's request, work out:

- **What** the meal is (a dish, or a store-bought/restaurant item).
- Whether it's a **real recipe** (structured ingredients + steps) or a **store/restaurant item** (bought as-is — the "recipe" is just the product, or nothing).
- The **meal type** (`breakfast|lunch|dinner|snack`) if implied; otherwise you'll propose one.

If it's genuinely ambiguous, ask. Otherwise infer and let the user correct you at the review step.

## 1. Check for an existing / ad-hoc row first

```bash
node scripts/library.js list
```

- If the meal **already exists as a real recipe**, don't duplicate — ask whether the user wants to `update` it instead.
- If it exists as an **ad-hoc row** (`[adhoc]`, usually a quick-add or a prior quick-log), plan to **promote in place** with `update --id <uuid> --file …` so any placed slots keep their live join. Grab its `id`.
- Otherwise it's a fresh `add`.

## 2. Research the meal

Find real numbers — don't invent macros.

- **Store-bought / branded / restaurant** (e.g. "Yasso bar", "Chipotle bowl") → look up the **published label / nutrition info** with WebSearch. Note the flavor/size variance and pick a representative value (state which). The recipe is minimal: a single "ingredient" for the product with a `note` on serving/flavor, and a one-line step (or omit steps).
- **A cooked dish** → find or reconstruct a real recipe (WebSearch a reputable source if the user didn't give one), then compute **per-serving** macros from the ingredients. Follow the **recipe authoring convention** in CLAUDE.md:
  - `recipe` is the structured `{ ingredients: [{ qty, unit, item, note? }], steps: [...] }` object — not a string.
  - Quantities are plain decimals; `qty: null` = "to taste".
  - Macros are **per serving (×1)**.
  - For rice/pasta/dried beans/oats and similar (measured cooked, bought dry): list the **cooked** qty and put the **uncooked/dry** equivalent in `note`.

If the user supplied their own recipe or macros, use those — research only to fill gaps.

## 3. Present the draft — STOP and wait for approval (do NOT write)

Show the user the full proposed meal **before touching the DB**:

- Name, meal type, and per-serving macros (`cal / protein / carbs / fat`).
- The ingredient list and steps (or, for a store item, the product + serving note).
- Where each macro number came from (label, computed from ingredients, user-provided).

Then **iterate**: let the user adjust name, type, macros, servings, ingredients, notes. Loop here until they're happy. Do not run any `add`/`update` command during this phase.

## 4. Upload after approval

Once the user approves, write the whole-meal JSON to the gitignored `tmp/` dir and run the CLI:

- **New meal:**
  ```bash
  node scripts/library.js add --file tmp/<meal>.json
  ```
- **Promote an existing ad-hoc row** (keeps the `id`, auto-clears the adhoc flag):
  ```bash
  node scripts/library.js update --id <uuid> --file tmp/<meal>.json
  ```
- **Update an existing real meal:**
  ```bash
  node scripts/library.js update --id <uuid> --file tmp/<meal>.json
  ```

The JSON is a whole-meal document `{ name, type, macros, recipe }` (the CLI maps `type` → `default_meal_type`). Scalar flags (`--name`/`--type`/`--cal`/…) override file fields if you need a last tweak.

## 5. Confirm

Report back the CLI's output (name + id), and note it now shows in the picker and on the library page (`?list=library`). If more meals were requested, loop from step 1.

## Allowed Tools
Bash, WebSearch, WebFetch, AskUserQuestion, Read, Write
