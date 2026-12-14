# 09. Stage site and the Family Bank

## Stage: a hidden test copy

Work that is not ready for the live app goes to the `stage` branch first. `main` is still production and
deploys only on push to `main` (`deploy.yml`).

| | Production | Stage |
|---|---|---|
| App branch (this repo) | `main` | `stage` |
| App address | `goodplusfast.com/spelling/app/` | `stage.spelling-tutor.pages.dev` (opens `/spelling/app/`) |
| App deploy | `deploy.yml` | `deploy-stage.yml` (tests, build, Pages preview branch `stage`) |
| API Worker | `spelling-tutor-api` | `spelling-tutor-api-staging` |
| API branch (website repo) | `main`, `deploy-spelling-api.yml` | `stage`, `deploy-spelling-api-stage.yml` |
| Databases | `spelling-tutor-db`, `good-plus-fast-db` | `spelling-tutor-db-staging`, `good-plus-fast-db-staging` |
| Family Bank | `family-bank` (not connected yet) | `family-bank-staging` |
| Sign-in | the main website's `/login` | stage-only `/login` page (`tools/stage-pages/static/login`) |

How stage fits together:

1. `deploy-stage.yml` builds the app exactly as production does and lays it out at `/spelling/app/`, with a
   copy of `index.html` at the top so deep links load the app. A small STAGE badge sits at the bottom of every screen.
2. It deploys from `tools/stage-pages/`, so that folder's `functions/` go with stage only:
   `functions/api/[[path]].js` passes every `/api/*` call to the staging Worker, so the app, its session cookie
   and the API share one address, as in production. `functions/index.js` sends `/` to `/spelling/app/`.
3. Sign-in: the staging Worker has a stage-only sign-in (`/api/auth/stage-login`, `/me`, `/logout`,
   website repo `apps/spelling-tutor-api/src/lib/stageAuth.ts`). It is on only when `STAGE_AUTH` is `"1"`,
   which only `env.staging` in `wrangler.jsonc` sets. The first sign-in with an email makes a test account;
   later sign-ins need the same password. Nothing on stage touches real accounts or practice data.
4. Stage is kept out of search engines (`X-Robots-Tag: noindex`, `robots.txt`) and linked from nowhere.
   It is not password-protected; anyone with the address could make a test account.

Moving stage to production: merge `stage` into `main` in this repo (the app) and in the website repo (the API).

## The Family Bank: connect the child's game

The Family Bank (repo `family-bank`) holds a child's credits across apps. Spelling Tutor pays in for practice and
sends the child's assigned words, with the misspellings he really made, to the game (Vocab's Construction).
The API side is `apps/spelling-tutor-api/src/lib/bank.ts` and `/api/spelling/bank/{status,pair,sync}`; it stays
off unless `BANK_SECRET` and a bank binding or URL are set (stage has them; production does not yet).

Parent screen (Family page, `GameConnectModal`):

* Each child card shows **Connect game** when the bank is on (`GET /api/spelling/bank/status` says
  `enabled: true`) and the adult may practice for the child: the owner or a second parent (guardian), never a teacher.
  If the status call fails or the bank is off, the button is hidden.
* In the game the child taps BANK, then CONNECT, and the game shows a 6-digit code. The parent types it in
  **Code on the game** (digits only, spaces and letters are dropped) and taps **Connect**, which calls
  `POST /api/spelling/bank/pair` for that child (`pairGame` in `familyApi.js`).
* Success says the game is linked. A wrong code (404), too many tries (429) or a bank outage shows the API's
  sentence and leaves the dialog open to try again.
* Tests: `src/gameConnect.test.jsx`.
* Once a game is connected the child's card shows **Connected** and this week's practice in the game
  (`GameActivityCard`): words, times each day and the share right on the first try. The numbers come from
  `GET /api/spelling/bank/activity`, which reads the words the game paid into the bank (parents only, like Connect).
