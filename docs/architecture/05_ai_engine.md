# 05 — Struggle & Pattern Engine (Phase 5)

Phase 5 is delivered in three parts. This document describes what is **built** and is extended after 5b and 5c.

| Part | Scope | Status |
|---|---|---|
| 5a | Shared AI quota, practice sessions, session-aware friction, mastery, pattern tagging, flame | Built and deployed |
| 5b | AI kid tips and parent pattern reports | Built (pending deploy) |
| 5c | Progress dashboard and weekly digest | Built (pending deploy) |

---

## 1. Shared AI quota (all GPF apps)

One daily neuron budget and one kill switch cover every app that calls Workers AI, so the Cloudflare account is monitored in a single place.

- Tables `ai_admin_config` (key/value) and `ai_neuron_log` (with an `app` column) live in **`good_plus_fast_db`**, migration `jerome-portfolio/migrations/0005_shared_ai_quota.sql`.
- Keys: `ai_enabled`, `neuron_daily_limit`, `neurons_used_today`, `last_reset_date`.
- **Atomic accounting.** Each AI call logs to `ai_neuron_log`, then runs a single
  `UPDATE ... SET value = CAST(CAST(value AS INTEGER) + ? AS TEXT) ... RETURNING value`, so concurrent requests from any app cannot lose updates.
  The kill switch is flipped by one conditional `UPDATE` (`WHERE ai_enabled != 'false' AND used >= limit`); only the request that flips it sends the admin email.
- **Every** AI call, including fire-and-forget auto-triggers, must read `ai_enabled` first and skip when it is `'false'`.
- Flashy Cards' own per-user card-generation caps (`ai_usage`, `ai_usage_global`) stay in its own DB.
- The daily reset cron (`0 3 * * *`), the daily report email and `/api/fc/admin/ai-*` still run in the Flashy Cards worker, now against the shared tables. Moving them to an app-neutral worker is deferred (see Open Items).
- **Admin gate.** `isAdminRequest` allows the admin email, or any request when the Worker itself is served from localhost (`wrangler dev`). It must never trust the `Origin` or `Referer` headers, which any client can forge; an earlier version did, which let any logged-in user switch AI off or change the limit. A test guards this.

## 2. Sessions and session answers

- One visit to a list is one **practice session**. The React app creates `session_id` (UUID) when `PracticeView` mounts and sends it, with `list_id` and the `typed` letter, on every attempt.
- Every Check press is still stored in `attempts` (raw history). A session cannot end until every word is 100%, so the last answer is always right and says nothing. Scoring therefore collapses attempts to one **session answer** per (session, word, position): `misses` = how many times that letter was wrong during the visit, `correct` = never missed, `typed` = the first wrong letter (`toSessionAnswers`; replaced "final answer only" in Oct 2026, which scored every word 0).
- Attempts without a `session_id` (older clients) count as one-answer sessions.
- `attempts.learner_id` is who practiced (a user's own id, or a child's learner id); `attempts.user_id` is always the logged-in account that recorded it. Scores, patterns, sessions, profile and digests all key on `learner_id` (family accounts, migration `0012`).

## 3. Friction and mastery (`src/lib/scoring.ts`)

- **Friction** (per word): each session answer with `m` misses adds `10 × m²` (1 miss = 10, the same letter missed twice = 40, three times = 90); a session answer with no misses subtracts 5. Summed over the word, floor 0. Repeats of the same letter weigh more than the same number of misses spread over different letters (3 letters missed once = 30).
- **Flame** at friction >= 40 (`FLAME_THRESHOLD`). The AI kid tip threshold is 70 (`AI_TIP_THRESHOLD`, used in 5b).
- **Mastery:** 3 perfect sessions in a row (`MASTERY_STREAK`). A session is perfect when no recorded letter was missed during it and it covered at least `min(3, word length)` letters. On mastery friction resets to 0, `ai_suggestion` clears, and `word_scores.mastered_at` is set; only attempts **after** `mastered_at` count toward friction from then on.
- **Bounded reads:** each recompute reads at most the last 400 attempts for the word. `attempt_count` / `error_count` remain raw counts.
- Recompute is idempotent, so a retried batch never double-counts.
- Anonymous users get the same flame from `src/utils/friction.js`, computed from their localStorage queue (kept in sync with `scoring.ts`).

## 4. Pattern tagging (`src/lib/patternTagger.ts`)

`tagWord(word)` returns, per letter position, the pattern categories that letter belongs to. `tagMiss(word, position, typed)` adds `reversals` when the typed letter is the mirror of the expected one (b/d, p/q, n/u, m/w). Tagging is deterministic; **the AI never tags**, it only explains (5b).

Categories: `silent_letters`, `double_consonants`, `vowel_teams`, `r_controlled`, `digraphs`, `endings`, `short_vowels`, `schwa`, `blends`, `soft_c_g`, `ck_dge_tch`, `plurals`, `prefixes`, `y_rules`, `contractions`, `reversals`, `open_syllables`, `drop_silent_e`, `c_vs_k_initial`, `high_frequency_irregular`, `roots`. A position may carry several. Letters no rule recognizes are recorded as `untagged` (never shown to users; feeds the Phase 9 admin report). Rules are heuristics (for example, prefix and plural rules have small exception lists), so extend them by adding a rule plus a test case. Before adding a category for a letter group from the admin **Spelling patterns** screen, check where it sits in the example words: a group that straddles a prefix and the next letter (`mp` in im-polite, `nd` in in-direct) means a prefix rule is missing, not a new pattern. 2026-12: `in-` and `im-` (only before b, m, p) joined the prefixes and `ct` (act, perfect; the c of -ction) joined blends, from the `mp`, `nd` and `ct` candidates.

Notes on the newer categories:
- `open_syllables` covers **one-syllable** words only (me, hi, go, fly). Multi-syllable cases such as ti/ger need syllable breaks, which the server does not receive yet.
- `drop_silent_e` is tagged on the first letter of `-ing` after a consonant-vowel-consonant base (making). Words like "visiting" match the same shape, so they add harmless correct answers; only real misses matter.
- `soft_c_g` (label **"Hard and soft c and g"**, Oct 2026) tags **both** sides of the contrast: a c or g before e/i/y is soft, before a/o/u hard, and the first letter of `cc`/`gg` is hard (accept, bigger). Letters with no vowel after them (clap, magic, ch, ng) are not tagged. g before e/i/y is **soft by default**; it stays hard for `HARD_G_WORDS` (get, girl, tiger, finger…; a trailing s is ignored), the second g of `gg`, and ng + ing (singing) unless the word matches `SOFT_NGE_ING` (changing). `soccer` is the one hard-c exception (`HARD_C_WORDS`). The key stays `soft_c_g` so saved `pattern_stats` rows keep working. The description carries the "Gentle Cindy" mnemonic (Ge Gi Gy, Ce Ci Cy) for AI tips and reports. Extend the exception lists as the admin portal shows gaps.
- `high_frequency_irregular` and `roots` are list-based (`IRREGULAR_HIGH_FREQUENCY`, `ROOTS_*` in `patternTagger.ts`); extend the lists as the Phase 9 report shows gaps.
- Not built: homophones (needs sentence context) and compound words (needs a curated word list). Revisit later.

## 5. Pattern statistics (`pattern_stats`, per learner)

Recomputed after every attempts batch from the learner's last 30 days of session answers (at most 3000 raw rows).

**Blank answers are ignored.** A Check with nothing typed (`typed = ''`) still counts as a miss for the word's friction (so the flame works), but is dropped before pattern statistics are built, because a blank says nothing about which pattern a child struggles with. Dropping happens before the per-session collapse, so an earlier real wrong answer in the same session is kept. Legacy rows with `typed` NULL are not treated as blank.

| State | Rule |
|---|---|
| `active` | misses on >= 3 distinct words in >= 1 session (`PATTERN_MIN_WORDS`, `PATTERN_MIN_SESSIONS`; was 2 sessions before Oct 2026) |
| `cleared` | was active, and >= 90% correct over its last 10 tagged answers (`PATTERN_CLEAR_ACCURACY`, `PATTERN_CLEAR_WINDOW`) |
| `watching` | anything else |

After a pattern is cleared, only misses **newer than `cleared_at`** can re-qualify it, so old misses in the window cannot flip it straight back to active. A (re)activation sets `first_qualified_at` and clears any cached `report_json` so 5b regenerates the parent report.

## 6. AI generation (Phase 5b)

Code: `src/lib/ai.ts` (orchestration), `aiQuota.ts` (budget), `prompts.ts` (prompts and parsers), `patternInfo.ts` (names used in reports).

| Feature | Trigger | Cached in | Invalidated by |
|---|---|---|---|
| Kid tip | Friction crosses 70 for the first time (auto), or a manual request for a word at 40 or above | `word_scores.ai_suggestion` | Mastering the word |
| Parent report | A pattern becomes `active` (auto), or a manual request | `pattern_stats.report_json` | The pattern re-activating after it cleared |

- **Always through the shared budget.** `checkQuota()` (kill switch, then a per-user cap of 20 generations a day) runs before the model and `logNeurons()` after. The "user" is the **logged-in adult** (`userId`), not the child: all of one parent's children, or a teacher's class, share that adult's daily cap. The cost is logged even when the model returns unusable output, because the call was made.
- **Cached results are free.** A cached tip or report is served even while AI is disabled.
- **Untrusted output.** Model text is parsed to JSON, checked for the required fields, length-clamped, and example words are restricted to plain letters. Inputs to prompts are validated first (words by pattern, typed letters reduced to one lowercase letter), and prompts say the data is not instructions.
- **Auto-generation** runs after the response is sent (`waitUntil`), capped at 3 jobs per attempts batch (reports first, then tips). A failure in one job never stops the others.
- **Errors map to friendly HTTP codes:** 404 unknown, 409 not tricky enough or not active, 429 daily cap, 503 AI disabled, 502 unavailable or unusable output.

Client: `Modal` (focus trap, Esc, backdrop, returns focus), `AITipModal` (opened from the flame; signed-out visitors see a login link and no request is made), `PatternReportModal` (parent report and recent misses).

## 7. Progress, word detail and the weekly digest (Phase 5c)

- **Progress page** (`/progress`): weekly summary card, opt-in email switch, stat tiles, the Mastered / Struggling / Needs-practice buckets (`utils/progress.js`), the spelling patterns list with "Read report", and the all-words table. Patterns and the digest are extras: if either request fails the word progress still shows. A child in kid mode sees only the stat tiles, the buckets and the word table: no weekly summary, email switch or pattern reports (those requests are not even made).
- **Word detail** (`/progress/words/:word`, `GET /api/spelling/scores/:word`): per-letter attempts and misses from session answers (a session counts once per letter), the patterns each letter belongs to, and the cached tip. Miss counts are written out, not shown by color alone.
- **Digest** (`src/lib/digest.ts`): the weekly cron (`0 13 * * SUN`) builds one digest per learner (the user, a child or a class student) who practiced in the last 7 days and stores it in `weekly_digests`; the in-app card shows it. The summary sentence comes from the AI when the budget allows, paid by the learner's owner; otherwise a template is used. **Class students always get the template** (a class of 40 would spend 40 summaries a week). One failing learner never stops the run.
- **Email** is opt-in and off by default (`digest_prefs`), goes only to the account's own address, and is **only a link to the dashboard** (`/spelling/app/family`, plus `/classes` for a teacher): one email per adult, sent when anyone they can view practiced, with no names and no numbers in it. Every email carries a token-based unsubscribe link (`GET /api/spelling/digest/unsubscribe`, no login, identical response for any token). Delivery uses Resend (`src/lib/email.ts`, same provider and FROM address as the main site's contact form) — MailChannels was dropped because it now needs an API key of its own. Requires the `RESEND_API_KEY` secret (`wrangler secret put RESEND_API_KEY` in `apps/spelling-tutor-api`); without it, `sendEmail()` logs and returns `false` rather than throwing, so a digest run never crashes over a missing key.
- **Admin on-demand triggers** (`/admin/ai-credits` on the main site): "Send me a test digest" always emails only the signed-in admin, (`sendAdminTestDigest` in `digest.ts`) sends the same link-only email with a `[TEST]` subject (the result's `sample` flag says whether the admin had practice this week) — never touches `weekly_digests` or `digest_prefs`. "Run the weekly digest now" calls `runWeeklyDigests` directly, exactly like the Sunday cron. Both require an `ADMIN_EMAILS` match (checked in `spelling-tutor-api`, not just the main site) and are rate-limited (5/hour test, 2/hour run) via the `digest_admin_actions` table, which also logs every call (who, when, result) — this table doubles as the rate-limit store so the limit holds across Worker isolates without in-memory state.

## 8. API additions

| Method | Path | Notes |
|---|---|---|
| `POST` | `/api/spelling/attempts` | Accepts `typed`, `session_id`, `list_id`; upserts `practice_sessions`; recomputes word scores and pattern stats |
| `GET` | `/api/spelling/scores` | Adds `perfect_streak`, `mastered_at` |
| `GET` | `/api/spelling/patterns` | Learner's patterns (active first) with label, recent examples and cached report; excludes `untagged` |
| `POST` | `/api/spelling/scores/:word/analyze` | Kid tip for a tricky word (cached or generated) |
| `POST` | `/api/spelling/patterns/:pattern/analyze` | Parent report for an active pattern (cached or generated) |
| `GET` | `/api/spelling/scores/:word` | One word's score, per-letter results and tip |
| `GET` | `/api/spelling/digest/latest` | Newest weekly digest, or null |
| `GET` / `PUT` | `/api/spelling/digest/prefs` | Weekly email opt-in (off by default) |
| `GET` | `/api/spelling/digest/unsubscribe?token=` | Unsubscribe link from the email (no login) |
| `POST` | `/api/spelling/admin/digest/test` | Admin only: test digest email to the admin's own address (real data or a labeled sample) |
| `POST` | `/api/spelling/admin/digest/run` | Admin only: runs the full weekly digest job now |

## 9. Tests

```
cd "Astro Project/apps/spelling-tutor-api" && npm test    # tagger, scoring, AI, digest and HTTP API
cd "Astro Project/apps/flashy-cards-api"   && npm test    # shared quota, kill switch, admin gate
cd spelling_tutor                          && npm test    # React app
```
The two API suites use Node's built-in test runner (Node 22.6+, type stripping) and run the real SQL on in-memory SQLite through a small D1 stand-in (`spelling-tutor-api/src/lib/testing/d1.ts`, test-only). The AI is a fake, so tests never spend neurons or touch the network. What they cannot cover: real model output quality, real email delivery, and the Cloudflare cron trigger.

## 10. Open items
- Move the daily reset cron and admin routes to an app-neutral worker (the main site is an Astro worker with no `scheduled` handler, so this needs a small `gpf-cron` worker).
- Thresholds are constants at the top of `scoring.ts` and are expected to be tuned with real usage.
- `RESEND_API_KEY` needs to be set on `spelling-tutor-api` (`wrangler secret put RESEND_API_KEY`, same key value as the main site's) before the digest email, the admin test-send, or the AI-auto-disabled alert can actually deliver. Confirm with a real send before relying on any of them.
- Family accounts are built (see `04_auth_and_sync.md` §6b and `03_backend_and_schema.md`): digests, pattern stats and scores key on `learner_id`; the AI budget is the adult's. Open: a client timestamp on each queued attempt, so offline practice counts on the day it happened and "minutes practiced" becomes possible (today attempts are stamped when the server stores them).

## 11. Smart hiding & AI import (see `../action_plans/archives/smart_hiding_ai_plan.md`)
- **Smart hiding:** a list's `focusGroups` (stored as `word_lists.focus_groups`, migration 0006) switch hiding to `src/utils/smartHide.js` via `hiddenIndicesForLevel(…, { word, groups, struggle })`. L1 multiple choice (`ChoicePicker`; picking a letter moves focus to the next open blank, then Check, and typing a single letter picks it in the first open blank), L2 typed, L3 targets + alternating letters or the learner's active-pattern letters (`POST /api/spelling/patterns/positions`), L4 all. Words without a target fall back to 1-in-N. Harvey balls (`HarveyBall`, tokens `--harvey-fill` / `--harvey-ring`) show levels passed. The tagger gains `diphthongs`.
  Focus groups may now contain apostrophes (e.g. `n't`, `'ve`) for contraction lists. The on-screen keyboard always shows a `'` key (next to Backspace) so students can type the apostrophe. The photo import AI prompt guides the vision model to suggest `["n't"]` for negative contractions and `["'ve"]` for have-contractions.
- **Focus retries** (`src/utils/session.js`, `WordCardDeck`): the session counts misses per letter per word. When the same position is missed a second time (`FOCUS_AFTER_MISSES`), the next try hides only the repeatedly missed letters (e.g. `min_s`), typed (never multiple choice), with a "Focus on the tricky letter" status line. A focus try is logged as attempts but never calls `commit`, so the word's level doesn't move. Getting it right brings the word back once more at its normal hiding (`confirm`); passing that finishes the card and marks it `assisted`: a check mark on the gray miss background in the dot strip and the Legend ("finished with a focus retry"). It earns no session-grade credit (it is right only after the second try; see `07_quiz_and_keyboard.md` §11).
- **Auto-syllables (logged in):** `syllableData.js` dictionary → `POST /api/spelling/syllables` (cached per word in `syllable_cache`, migration 0007; only hyphen-only splits of the same letters are kept). Split text is shown for checking before save.
- **Photo import (logged in):** `PhotoImport` re-encodes to JPEG in the browser, then `POST /api/spelling/import/photo` (raw bytes) validates size (capped read), magic bytes, header dimensions and JPEG completeness, applies 5/day per user and 10/hour per hashed IP (`photo_import_log`, migration 0008) plus the shared quota, and calls `VISION_MODEL` (Llama 3.2 Vision: accept its license once per Cloudflare account by sending "agree"). The photo is never stored; output is strict-JSON, blocklisted and clamped. Hints are stored on the list (`word_lists.hints`) and shown after a miss.
- **Profile (`/profile`):** grade (`learner_profiles`, migration 0009), the sortable pattern table (`accuracy`, `last_practiced` on `GET /patterns`), and `POST /patterns/:pattern/generate` (5 words, 20 successful requests/day (40 attempts) via `word_generation_log`; tagger, grade heuristic, blocklist and de-duplication decide; one retry).
- **New patterns:** untagged misses and unmapped photo focus groups go to `pattern_candidates` (migration 0010); the admin portal's **Spelling patterns** page (admin.goodplusfast.com/spelling-patterns, reads spelling-tutor-db through its `spelling_db` binding) lists them (last 30 days, top 100) with a "Mark handled" button (`handled_at`, migration 0011; the group returns only if seen again) and a count on the dashboard. There is no email any more. `GET /api/spelling/admin/pattern-candidates` returns the same list.
- **Open:** graded word list source (replaces `gradeOk`), Workers AI vision vs Claude API, the optional draft-PR agent routine, a shared pattern registry for landing-page tiles, and tutorial steps for the choice picker / Harvey ball.
- **Local layout testing:** `npm run dev:mock` (or `tools/01.launch_dev.bat`) serves a fake logged-in API from `tools/devMockApi.js`; dev only.

### Cloudflare setup checklist for smart hiding
Run from `apps/spelling-tutor-api` in the website repo (`npx wrangler …`, authenticated with `CLOUDFLARE_API_TOKEN` or `wrangler login`).
1. **D1 migrations** (in order, `0006`-`0011`, then `0012`-`0017` for family accounts, see `03_backend_and_schema.md`): `npx wrangler d1 migrations apply spelling-tutor-db --remote`. Check with `npx wrangler d1 migrations list spelling-tutor-db --remote`. Migrations are not applied by deploys.
2. **Vision model license** (one time per Cloudflare account): Llama 3.2 Vision refuses until the license is accepted. Send the prompt `agree` to the model once, e.g. in the dashboard (Workers AI -> Models -> `llama-3.2-11b-vision-instruct` -> Playground) or `curl -X POST https://api.cloudflare.com/client/v4/accounts/$ACCOUNT_ID/ai/run/@cf/meta/llama-3.2-11b-vision-instruct -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" -d '{"prompt":"agree"}'`. No other binding is needed: the existing `AI` binding in `wrangler.jsonc` serves every Workers AI model. Models are not "enabled" per worker; usage is billed in neurons against the account.
3. **Secrets:** `npx wrangler secret put RESEND_API_KEY` (same value as the main site) so the weekly digests and the AI auto-disable alert can send.
4. **Cron:** `npx wrangler deploy` registers the one trigger (`0 13 * * SUN`: weekly digests and the 30-day purge of deleted child profiles). The Tuesday new-pattern email was removed (free plan: 5 cron triggers per account); the admin portal lists candidates. Confirm under Workers & Pages -> `spelling-tutor-api` -> Settings -> Triggers.
5. **Deploy:** `npx wrangler deploy` (or `tools/05.deploy_apis.bat`), then publish the app (`tools/03.publish_web_to_cloudflare.bat`).
6. **Budget:** every AI call counts against the shared `ai_admin_config` neuron cap. The vision model is billed at 4,410 neurons per million input tokens and 61,493 per million output tokens (Cloudflare pricing page), so a photo (about 5k input + 300 output tokens) costs roughly 50 neurons; `NEURONS_PER_IMAGE` is set to 100 in `photoImport.ts`. The free allowance is 10,000 neurons/day account-wide, shared with every other model and feature. Tune the constant after watching real usage at `/admin/ai-credits`. If the vision model proves too weak or too costly, only `runModel(..., { model, extra })` in the photo route changes (e.g. to the Claude API).
7. **Smoke test on prod:** log in, import a photo of a word list, open `/profile`, press *Generate 5 words*; then open admin.goodplusfast.com/spelling-patterns as the admin.
