# 08. Word flags ("this word sounds wrong")

A learner or parent taps a small flag next to a word and says whether the *normal speed* or the *slow speed* voice sounds wrong. The owner sees the word on a page in the admin portal, fixes the pronunciation data, and presses **Mark handled**. This doc follows one flag through all three codebases so a tool (or a person) can change any link without breaking the others.

> **Hard invariants**
> - **Nobody is identified.** The database keeps the flagging account only to stop duplicates and spam. No API route and no admin screen ever returns it. Keep it that way (a portal test asserts it).
> - **Flagging needs a signed-in account.** Signed-out taps show "Sign in to report"; the flag is not queued offline.
> - **One row per (account, word, reason).** Flagging again refreshes the row and re-opens it; it never makes a duplicate.
> - **The portal reads the table directly** (D1 binding `spelling_db`). It does not call the worker's admin routes.

## The path of one flag

```
Spelling Tutor app (this repo)            spelling-tutor-api (Worker)                 admin portal (own repo)
-----------------------------            ---------------------------                 -----------------------
FlagWordButton.jsx                        POST /api/spelling/flags                    /spelling-flags page
  -> services/flagApi.js flagWord()  -->    validate (zod), auth, 50/day cap   -->     lib/wordFlags.js
     { word, reason, spoken, voice }        INSERT ... ON CONFLICT DO UPDATE           reads word_flags (spelling_db)
                                            into word_flags (spelling-tutor-db)        Mark handled -> sets handled_at
```

| Link | Where | What it does |
|---|---|---|
| Button | `src/components/FlagWordButton.jsx` (used by `WordCard`, `AudioCard`, `ChoicePicker`, `QuizView`) | A flag icon; tapping opens a two-option menu (*Normal speed sounds wrong*, *Slow speed sounds wrong*). Shows "Sent. Thank you!", "Sign in to report." or "Could not send. Try again." Esc and outside-click close it. `spoken` is what that voice was given: the plain word for normal speed, the respelling for slow (`ihm-pos-suh-bul`); `voice` is the browser's default voice name. |
| Client call | `src/services/flagApi.js` | `flagWord({ word, reason, spoken, voice })` -> `POST /api/spelling/flags` through `apiFetch` (session cookie, JSON). Empty `spoken` / `voice` are left out. |
| Route | `apps/spelling-tutor-api/src/index.ts` (`POST /api/spelling/flags`) | Auth required. Body: `word` (trimmed, lowercased, must match `WORD_PARAM`), `reason` (`sounds_wrong_normal` or `sounds_wrong_slow`), optional `spoken` (max 120) and `voice` (max 80). Returns `201 { ok: true }`; `400` for a bad body; `401` with no session; `429` after 50 flags per account in 24 hours. |
| Table | `spelling-tutor-db.word_flags`, migration `0018_word_flags.sql` in `apps/spelling-tutor-api/migrations` | See below. |
| Portal page | `admin-portal` repo: `src/pages/wordFlags.js`, `src/lib/wordFlags.js`, route `/spelling-flags` | Groups open flags by word + reason with a count, newest first. Details in that repo's `docs/architecture/07_word_flags.md`. |

## The `word_flags` table (migration 0018)

| Column | Meaning |
|---|---|
| `id` | UUID, primary key |
| `user_id` | The flagging account. **Only** used for the unique key and the 50/day cap. Never returned by any route or shown anywhere. |
| `word` | Lowercase word |
| `reason` | `sounds_wrong_normal` or `sounds_wrong_slow` (the older `mispronounced` / `wrong_syllables` are retired; rows were cleared by hand) |
| `spoken` | What that voice was given (plain word at normal speed, respelling at slow speed), so you can see which one failed |
| `voice` | The device voice name (mispronunciations differ by voice) |
| `created_at` | Set on insert and refreshed when the same account flags again |
| `handled_at` | `NULL` = waiting for the owner. Set by *Mark handled*; cleared again when the same account flags the word again |

`UNIQUE (user_id, word, reason)` and an index on `(handled_at, created_at)`.

**Handled is per row, shown per group.** *Mark handled* updates every open row for a word + reason. A different account flagging the same word later creates a new open row, so the word comes back on the page with a count of 1. That is intended: it means the fix did not work or a new voice has the problem.

## Reading the data

- **Admin portal (the normal way):** `https://admin.goodplusfast.com/spelling-flags`, behind Cloudflare Access. Reads `word_flags` through its own `spelling_db` binding. Has a dashboard card with the open count.
- **Worker admin routes (not used by the portal):** `GET /api/spelling/admin/flags` (`?handled=1` for handled ones) and `POST /api/spelling/admin/flags/handled` `{ word, reason }`. Gated to `ADMIN_EMAILS` inside the Worker (a logged-in admin session, not Cloudflare Access). They return the same grouped shape and never include the account.

## Syllable fix suggestions (migration 0020)

The flag menu has a third choice, **Syllables look wrong**, but only for a grown-up who cannot edit the list: signed in, practicing as a child profile (kid mode included, since **Practice as** turns it on; the onboarding tip stays off in kid mode) (`kind: 'managed'`) on a list that someone else assigned (`readOnly`). Typical case: a parent joined the child with a share code from the other parent, who owns the lists. Anyone who can edit a list fixes the split in the editor instead.

```
practice screen (sender)                    spelling-tutor-api                         decks screen (list owner)
FlagWordButton "Syllables look wrong"       POST /api/spelling/syllable-suggestions    SyllableSuggestions banner
  fix box: "Now: han-dsome"           -->     guardian/owner of the child only  -->      "Jerome suggested 2 syllable fixes"
  Send only when letters spell the word        one open per (list, word), 20/day         Review -> card per word:
                                              table syllable_suggestions                 Accept / Edit / Dismiss
```

| Link | Where | What it does |
|---|---|---|
| Who sees it | `syllableFixFor` in `src/hooks/useSyllableFix.js`, provided by `PracticePage` as `SyllableFixContext` | `null` (no choice) unless the rules above hold; otherwise `{ listId, splitFor(word) }` |
| Fix box | `FlagWordButton.jsx` | Shows the current split, an input labelled *Fix the syllables*; Send is disabled until the letters spell the word and the split changed. Server refusals (400, 409 *changed* / *taken*, 429) show the server's own message; anything else is "Could not send. Try again." |
| Helpers | `src/utils/syllableSplit.js` (app), `src/lib/syllableSuggestions.ts` (worker) | `cleanSplit`, `splitSpells`, `splitInList`; the app also has `replaceSplitInList`, which keeps the number and keeps the respelling only when its syllable count still matches |
| Send | `POST /api/spelling/syllable-suggestions` (learner-level) | `{ list_id, word, current, suggested }`. Only the child's owner or guardian (`canActAsLearner` and a managed learner), else 404. The list must be assigned to that child and owned by someone else (400 *own list*). 409 when the list's split is no longer `current`, or someone else's suggestion for that word is waiting; the same sender sending again replaces theirs. 429 after 20 per account per day |
| Owner inbox | `GET /api/spelling/list-suggestions`, `POST /api/spelling/list-suggestions/:id/decision` `{ decision: 'accepted'\|'dismissed' }` (user-level) | Open suggestions on lists the caller owns, newest first, with list name, the split when suggested, the split now (`list_split`) and the sender as a first name or masked email. The sender's account id is never returned |
| Review | `src/components/SyllableSuggestions.jsx` on `DashboardPage` (never in kid mode) | Banner with **Review**; a dialog with one card per word: word, list, Now / Suggested, sender and time. A card is stale (only Dismiss) when the word's split in the owner's list is no longer the one suggested against. Accept marks the row and saves the new split into the owner's list through `saveWords`, so it syncs like any edit; the sender sees it on their next list load. Deck progress is keyed by the joined word, so it is kept |

Onboarding: the practice tutorial step `practice_syllable_fix` points at the flag (`data-tutorial="syllable-fix"`); it only appears where the choice does.

## Changing it safely

- **New reason:** add it to the `FlagWordButton` `REASONS` list, the zod enum and the admin `reason` enum in `spelling-tutor-api/src/index.ts`, the label tables in the portal (`REASON` in `src/pages/wordFlags.js`, `REASONS` in `src/lib/wordFlags.js`), and the tests. There is no database CHECK constraint, so no migration is needed.
- **New column:** needs a new migration in `apps/spelling-tutor-api/migrations` (applied by hand, **before** the Worker deploy; see `03_backend_and_schema.md`), then update the portal's test fixture copy `tests/fixtures/0018_word_flags.sql` (or add a new fixture).
- **Never add the account column to a select** in either repo. The portal has a test that fails if the text `user_id` appears in its `src/lib` or `src/pages` files.

## Tests

| Where | What |
|---|---|
| `src/components/FlagWordButton.test.jsx` (this repo) | Menu, sending, sign-in and error states |
| `FlagWordButton.syllableFix.test.jsx`, `SyllableSuggestions.test.jsx`, `useSyllableFix.test.js`, `utils/syllableSplit.test.js` (this repo) | Who sees the choice, the fix box, the banner, Accept / Edit / Dismiss, stale cards, split helpers |
| `apps/spelling-tutor-api/src/syllableSuggestions.test.ts` | Guardian sends, owner reads and decides, one open per word, refusals (owner, teacher, unlinked, signed out, bad letters, stale), daily limit |
| `apps/spelling-tutor-api/src/api.test.ts` (the flags test) | Insert, same-account refresh without a duplicate, another account counts twice, bad reason is 400, no session is 401, non-admin gets 403 on the admin routes, handled and re-opened |
| `admin-portal/tests/wordFlags.test.js` | Page and grouping, dashboard count, no account ids, escaping, Mark handled and re-open, bad input and wrong-origin POST refused |

## Deploy order and checks

1. Migration `0018` applied to `spelling-tutor-db` (done in production on 2026-12-03).
2. Deploy the Worker: `cd "Astro Project/apps/spelling-tutor-api"; npm run deploy` (live since 2026-12-03).
3. Deploy the portal: from the `admin-portal` repo, `npx wrangler deploy`.
4. Smoke test: flag a word in the app, then open `/spelling-flags` as the admin; it should be listed.

**Checking the route from a terminal:** use a JSON content type, because the Astro site in front of the Worker rejects form-style cross-site POSTs with `403 "Cross-site POST form submissions are forbidden"` (curl's default). A healthy, signed-out answer is `401 {"error":"Unauthorized: No session found"}`:

```powershell
curl.exe -i -X POST -H "Content-Type: application/json" -d "{}" https://www.goodplusfast.com/api/spelling/flags
```

(`goodplusfast.com` redirects to `www.goodplusfast.com`; a plain `curl` does not follow the 301.)

**If `wrangler deploy` says "No access to the specified service":** the `CLOUDFLARE_API_TOKEN` environment variable overrides `wrangler login`. Run `npx wrangler whoami`; if it says the token comes from that variable, the token lacks *Account > Workers Scripts > Edit* for the Good Plus Fast account (or the variable holds a different token than the one you edited in the dashboard; Cloudflare never shows a token's value again, so roll it and save the new value). Never paste tokens into chats, docs or commits.

## History
- 2026-12: the flag menu opens centered across the screen (portaled to `<body>`, `position: fixed`), just under the flag, and moves up above the phone keyboard (`visualViewport`), so it is never cut off at the edge.
- 2026-12: *Syllables look wrong* also shows in kid mode (Practice as), at Jerome's request; the list owner still reviews every suggestion.
- 2026-12: the flag menu got the brand color (`--color-primary`) behind its choices, with light buttons on it, so it stands out from the card under it in both themes.
- 2026-12: *Syllables look wrong* came back as a suggestion to the list owner, only for grown-ups who cannot edit the list (migration 0020, `syllable_suggestions`).
- 2026-12: the reasons became *normal speed* / *slow speed sounds wrong* so the exact pace is captured with what was spoken; *Wrong syllables* was dropped (user edits are recorded in `syllable_corrections`).
- 2026-12: flag button, route, table (migration 0018) and the admin portal page shipped. Emailing the owner on every flag (like the contact form) was considered and rejected; the portal page is the one way flags are read.
