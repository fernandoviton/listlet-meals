---
name: promote-adhoc
description: Sweep the ad-hoc meal backlog (quick-adds with no recipe) and promote the ones worth keeping into real library recipes, in place, so placed slots keep their link. Use when the user says "promote my ad-hoc meals", "turn quick-adds into recipes", "clean up ad-hoc meals", or asks what quick-adds have piled up.
---

# /promote-adhoc

Quick add (planner) and quick-logging (`/reconcile-captures`) both create **ad-hoc** library rows — a name, maybe macros, empty recipe, `adhoc: true`. They're hidden from the picker and the library page but still join into placed slots. This skill is the cleanup pass: **survey the backlog → triage with the user → promote the keepers into real recipes.**

Where `/add-to-library` starts from a meal the user names, this one starts from the backlog and works down it.

All commands run from the **main checkout** (needs `.env` + `node_modules`). Writes go to the real Supabase `listlet_meals` table (`list_name='library'`), not mock/localStorage.

> **🚫 Hard rule: never run an `add`/`update` until the user has explicitly approved that meal's draft.** Same rule as `/add-to-library`, and it applies per meal — approving one promotion is not approval for the rest of the batch.

## 1. Survey the backlog

```bash
node scripts/library.js list --adhoc
```

Output is `id  name  [type]  macros`, ordered **oldest → newest by creation**, so the most recent quick-adds are at the bottom. If it prints `(no ad-hoc meals)`, say so and stop.

Present the list back to the user grouped so it's easy to triage — e.g. obvious recurring staples vs. one-offs, and anything that looks like a duplicate of a meal already in `node scripts/library.js list`.

There is **no CLI for counting how often a meal is placed**, so don't claim frequency data you don't have. Recency and the user's own read are the signal — ask which ones they actually eat repeatedly.

## 2. Triage — decide per meal, with the user

For each row, land on one of:

- **Promote with a full recipe** — a real dish they eat often. → step 3.
- **Promote as-is** — macros are right and there's no recipe to write (a branded/store item, a piece of fruit). Just clear the flag so it becomes pickable:
  ```bash
  node scripts/library.js update --id <uuid> --adhoc false
  ```
  Still show the user the name/type/macros and get a yes first; fix any wrong macros in the same `update` (`--cal`, `--protein`, …).
- **Leave ad-hoc** — genuine one-off. It keeps working in its placed slots; no action.
- **Delete** — junk or a typo row. ⚠️ Warn first: deleting orphans any slot pointing at it, which then renders `(deleted meal)` and contributes 0 to day/week totals. Only delete when the user accepts that.
  ```bash
  node scripts/library.js delete --id <uuid>
  ```

**Duplicates of an existing real meal** are the awkward case: there's no way to re-point placed slots at the real row. Either leave the ad-hoc row alone (its history stays intact) or delete it and accept the orphaned slots — the user's call, not yours.

Don't try to do the whole backlog in one pass unless the user wants to. Agree on a short batch.

## 3. Research + draft each promotion

Same research and drafting rules as `/add-to-library` steps 2–3 — read that skill if you need the detail. In short:

Start from what's already stored, so you keep the user's own numbers:

```bash
node scripts/library.js get --id <uuid> --format json
```

Then build the whole-meal JSON `{ name, type, macros, recipe }`:

- `recipe` is the structured `{ ingredients: [{ qty, unit, item, note? }], steps: [...] }` object — never a string. `qty: null` = "to taste".
- Macros are **per serving (×1)**. Find real numbers (label lookup for store items, computed from ingredients for a dish); don't invent them. Existing ad-hoc macros were often the user's own estimate — keep them unless research says otherwise, and flag it when you change a number.
- Follow the recipe authoring convention in CLAUDE.md: rice/pasta/dried beans/oats and similar list the **cooked** qty with the **uncooked/dry** equivalent in `note`.
- Keep the ad-hoc row's `name` and `default_meal_type` unless the user wants them changed — the name is what they'll recognize in the picker.

**Present the draft and wait for approval.** Show name, type, per-serving macros, ingredients + steps, and where each macro came from. Iterate until they're happy. No DB writes during this phase.

## 4. Promote in place

Write the approved JSON to the gitignored `tmp/` dir, then:

```bash
node scripts/library.js update --id <uuid> --file tmp/<meal>.json
```

**Always `update --id`, never delete + re-add.** The row keeps its `id`, so every already-placed slot keeps its live join and its macros in past day/week totals. Passing `--file` auto-clears the adhoc flag.

Note that promoting **retroactively changes past totals** for any slot pointing at this meal, since slots resolve macros live. If a promotion moves the macros a lot, mention it — that's expected behavior, not a bug.

## 5. Loop, then summarize

Work down the agreed batch, one meal at a time. At the end report:

- Promoted (with recipes) — name + id.
- Promoted as-is (flag cleared only).
- Left ad-hoc / deleted, and why.
- What's still in the backlog for next time.

They now show in the picker and on the library page (`?list=library`); re-run `list --adhoc` if the user wants to confirm what's left.

## Allowed Tools
Bash, WebSearch, WebFetch, AskUserQuestion, Read, Write
