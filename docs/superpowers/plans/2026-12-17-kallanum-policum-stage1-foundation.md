# കള്ളനും പോലീസും (Kallanum Policum) — Stage 1 Foundation & Architecture Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Establish the full-stack project scaffold, Supabase PostgreSQL schema with strict secret-role RLS, authoritative game state machine (`1 Player Turn = 1 Complete Scoring Round`), scoring & Manglish-to-Malayalam utilities, and local development/test harness for **കള്ളനും പോലീസും**.

**Architecture:** React + Vite + TypeScript + Tailwind CSS frontend paired with Supabase PostgreSQL (RLS), Supabase Edge Functions, and Supabase Realtime. Secret role mappings live exclusively in `round_paper_secrets` (zero client `SELECT` access) and `player_role_assignments` (readable only by the owning player until `public_reveal`). An isolated `LocalDevTransport` (`VITE_LOCAL_DEV_MODE=true`) enables offline unit/integration testing without polluting production flows.

**Tech Stack:** React 19, Vite 6, TypeScript 5, Tailwind CSS v4, Three.js / `@react-three/fiber`, `@supabase/supabase-js`, `vitest`, Supabase PostgreSQL + Edge Functions.

**Spec:** `docs/superpowers/specs/2026-12-17-kallanum-policum-design.md`

## Global Constraints
- Room capacity: minimum `4` players, maximum `15` players (Host included as active player).
- Video/Voice rule: `1–10` players = `video_voice`; `11–15` players = `voice_only`.
- Core turn loop: `1 Player Turn = 1 Complete Scoring Round` (`fold_shake_drop` → `picking` → `police_guess` → `public_reveal` → `scoring` → `completed`).
- Total rounds per game = `active_player_count * total_cycles`.
- Police/Thief scoring: Police correct guess = Police `+100`, Thief `0`; Police wrong guess or `no_guess` = Police `0`, Thief `+100`.
- Secret roles must never be exposed in public Realtime events or client-accessible queries before `public_reveal`.
- Never commit `.env.local` or `SUPABASE_SECRET_KEY` to Git or reference secret keys in `src/`.

## Review Focus
- **Duplicate or missing mandatory roles in `validateGameRoles`:** Reject any role list without exactly 1 Police (`is_police`), 1 Thief (`is_thief`), duplicate role names/slugs, or count `!== active_player_count` (pinned in Task 3).
- **Out-of-order Fold → Shake → Drop or wrong-player turn action:** Reject `shake` before `fold`, `drop` before `shake`, or any action by a player other than `folder_member_id` (pinned in Task 3).
- **Double paper pick or Police self-guess:** Reject picking an already-claimed `paper_index`, picking twice by the same player, or Police guessing themselves (pinned in Task 3).
- **Early role leak in `player_role_assignments` RLS:** Verify SQL RLS policy denies reading another player's role while `rounds.phase` is `picking` or `police_guess`, and permits reading all roles in `public_reveal` / `scoring` / `completed` (pinned in Task 2).
- **Tied winners & leaderboard recomputation:** Verify `computeGameWinners` returns all tied top-scorers (`winner_member_ids`) and `computeLeaderboard` handles Police accuracy and win streaks deterministically (pinned in Task 4).

---

### Task 1: Project Scaffolding, Git & Environment Configuration

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `src/main.tsx`, `src/app/App.tsx`, `src/styles/index.css`
- Create: `.gitignore`, `.env.example`, `.env.local` (gitignored)
- Test: `tests/smoke/app.test.tsx`

**Interfaces:**
- Produces: Working Vite + React + TypeScript + Tailwind + Vitest workspace with `@/` path alias, Malayalam Google Fonts (`Noto Sans Malayalam`, `Noto Serif Malayalam`, `Caveat` for handwritten ledger), and nostalgic color tokens (`cream`, `antique-gold`, `warm-brown`, `dark-wood`).

- [ ] **Step 1: Initialize `package.json` and install dependencies**
  Create `package.json` with scripts (`dev`, `build`, `preview`, `test`, `typecheck`, `lint`) and install `react`, `react-dom`, `@supabase/supabase-js`, `lucide-react`, `three`, `@react-three/fiber`, `@react-three/drei`, plus devDependencies (`vite`, `@vitejs/plugin-react`, `typescript`, `tailwindcss`, `@tailwindcss/vite`, `vitest`, `@testing-library/react`, `@testing-library/jest-dom`, `jsdom`, `@types/react`, `@types/react-dom`, `@types/three`).
- [ ] **Step 2: Configure `.gitignore`, `.env.example`, and `.env.local`**
  Ensure `.env`, `.env.local`, `.env.*.local`, `node_modules`, `dist` are in `.gitignore`. Populate `.env.example` with placeholder keys (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_LIVEKIT_URL`, `VITE_LOCAL_DEV_MODE`). Populate `.env.local` with the user's connected `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (publishable key only in `VITE_*`).
- [ ] **Step 3: Configure `tsconfig.json`, `vite.config.ts`, `index.html`, and `src/styles/index.css`**
  Configure `@/*` alias to `src/*`, Vitest `jsdom` environment, Malayalam title `കള്ളനും പോലീസും — The Nostalgia Party Game`, and nostalgic theme CSS variables.
- [ ] **Step 4: Write smoke test `tests/smoke/app.test.tsx`**
  Assert `App` renders the Malayalam title `കള്ളനും പോലീസും` without crashing.
- [ ] **Step 5: Run tests & typecheck**
  Run: `npx vitest run tests/smoke/app.test.tsx && npm run typecheck`
  Expected: PASS, 0 TypeScript errors.
- [ ] **Step 6: Commit**
  `git init` (if needed), `git add .gitignore .env.example package.json tsconfig.json vite.config.ts index.html src/ tests/` and commit `"chore: scaffold Vite + React + TS + Tailwind + Vitest foundation"`.

---

### Task 2: Supabase Schema, Strict RLS Policies & Preset Malayalam Role Seeds

**Files:**
- Create: `supabase/config.toml`
- Create: `supabase/migrations/202612170001_initial_schema.sql`
- Create: `supabase/migrations/202612170002_rls_policies.sql`
- Create: `supabase/migrations/202612170003_seed_roles.sql`
- Test: `tests/security/rls_schema.test.ts`

**Interfaces:**
- Produces: Complete PostgreSQL schema for all 17 tables (`rooms`, `player_profiles`, `room_members`, `role_categories`, `role_library`, `games`, `game_players`, `game_settings`, `game_roles`, `rounds`, `round_papers`, `round_paper_secrets`, `player_role_assignments`, `game_events`, `police_guesses`, `score_history`, `room_leaderboard`), helper SQL functions (`is_room_member(uuid)`, `current_member_id(uuid)`), RLS policies enforcing secret-role isolation, and 16+ seeded Malayalam roles across `രാജകീയ വിഭാഗം`, `സുരക്ഷാ വിഭാഗം`, and `സാമൂഹിക വിഭാഗം`.

- [ ] **Step 1: Write `supabase/migrations/202612170001_initial_schema.sql`**
  Define enums (`game_status`, `round_phase`, `fold_state`, `guess_outcome`, `video_mode`, `member_role`), all 17 tables with `CHECK` constraints (`max_players BETWEEN 4 AND 15`), foreign keys, and indexes.
- [ ] **Step 2: Write `supabase/migrations/202612170002_rls_policies.sql`**
  Enable RLS on every table.
  - `round_paper_secrets`: RLS enabled, **zero** client policies.
  - `player_role_assignments`: `SELECT` allowed only if `member_id = current_member_id(round_game_room_id)` OR `EXISTS (SELECT 1 FROM rounds r WHERE r.id = round_id AND r.phase IN ('public_reveal', 'scoring', 'completed'))`.
  - Direct client `INSERT/UPDATE/DELETE` blocked on `games`, `game_players`, `game_roles`, `rounds`, `round_papers`, `police_guesses`, `score_history`, `room_leaderboard`.
- [ ] **Step 3: Write `supabase/migrations/202612170003_seed_roles.sql`**
  Seed the 3 system categories (`രാജകീയ വിഭാഗം`, `സുരക്ഷാ വിഭാഗം`, `സാമൂഹിക വിഭാഗം`) and 16 unique Malayalam roles (Mandatory: `പോലീസ്` [100], `കള്ളൻ` [0]; Royal: `രാജാവ്` [2000], `രാജ്ഞി` [1500], `മന്ത്രി` [1000], `രാജകുമാരൻ` [800], `രാജകുമാരി` [800]; Security: `സൈനികൻ` [500], `കാവൽക്കാരൻ` [400], `ജാസൂസ്` [600], `സേനാപതി` [700]; Social: `അധ്യാപകൻ` [350], `വ്യാപാരി` [300], `കർഷകൻ` [250], `വൈദ്യൻ` [450], `കവി` [300]).
- [ ] **Step 4: Write schema/RLS static verification test `tests/security/rls_schema.test.ts`**
  Parse the migration SQL files to assert every table has `ENABLE ROW LEVEL SECURITY`, `round_paper_secrets` has no `CREATE POLICY` granting client access, `player_role_assignments` gates visibility on `public_reveal`/`scoring`/`completed` or own `member_id`, and at least 16 unique roles including `പോലീസ്` and `കള്ളൻ` are seeded.
- [ ] **Step 5: Run test**
  Run: `npx vitest run tests/security/rls_schema.test.ts`
  Expected: PASS.
- [ ] **Step 6: Commit**
  Commit migrations and test (`"feat(db): add PostgreSQL schema, secret-role RLS policies, and Malayalam role seeds"`).

---

### Task 3: Domain Types & Authoritative Game State Machine

**Files:**
- Create: `src/lib/types/game.ts`
- Create: `src/lib/game/stateMachine.ts`
- Test: `tests/game/stateMachine.test.ts`

**Interfaces:**
- Produces:
  - Types: `RoundPhase`, `FoldState`, `GuessOutcome`, `VideoMode`, `GameRole`, `RoundState`, `GameStateSnapshot`, `TurnAction` (`'fold' | 'shake' | 'drop'`).
  - Functions:
    - `validateGameRoles(roles: GameRole[], playerCount: number): { ok: true } | { ok: false; error: string }`
    - `resolveVideoMode(playerCount: number): VideoMode` (`<= 10 ? 'video_voice' : 'voice_only'`)
    - `canPerformTurnAction(round: RoundState, actorMemberId: string, action: TurnAction): boolean`
    - `advanceFoldState(current: FoldState, action: TurnAction): FoldState`
    - `canPickPaper(round: RoundState, papers: { paperIndex: number; pickedByMemberId: string | null }[], memberId: string, paperIndex: number): boolean`
    - `canSubmitPoliceGuess(round: RoundState, policeMemberId: string, actorMemberId: string, guessedMemberId: string): boolean`
    - `createNextRoundPlan(game: { activePlayerIds: string[]; totalCycles: number; currentRoundNumber: number }): { isGameComplete: boolean; nextRoundNumber: number; nextCycleNumber: number; nextFolderMemberId: string | null }`

- [ ] **Step 1: Write failing tests in `tests/game/stateMachine.test.ts`**
  Cover:
  - `validateGameRoles`: rejects missing Police, missing Thief, duplicate role names, or count != `playerCount`; accepts valid 4–15 unique roles.
  - `resolveVideoMode`: returns `'video_voice'` for 1–10 and `'voice_only'` for 11–15.
  - `canPerformTurnAction` & `advanceFoldState`: enforces `idle -> folded -> shaken -> dropped` and rejects non-folder players or out-of-order actions.
  - `canPickPaper`: rejects already-picked paper or second pick by same player.
  - `canSubmitPoliceGuess`: rejects non-Police player and Police guessing themselves.
  - `createNextRoundPlan`: verifies 4 players × 3 cycles = 12 rounds, rotating `folder_member_id` in order, completing after round 12.
- [ ] **Step 2: Run test to verify it fails**
  Run: `npx vitest run tests/game/stateMachine.test.ts`
  Expected: FAIL (module not found).
- [ ] **Step 3: Implement `src/lib/types/game.ts` and `src/lib/game/stateMachine.ts`**
- [ ] **Step 4: Run test to verify it passes**
  Run: `npx vitest run tests/game/stateMachine.test.ts`
  Expected: PASS.
- [ ] **Step 5: Commit**
  Commit `"feat(game): add domain types and authoritative round state machine"`.

---

### Task 4: Scoring Engine, Tie/Winner Logic & Leaderboard Calculator

**Files:**
- Create: `src/lib/game/scoring.ts`
- Test: `tests/game/scoring.test.ts`

**Interfaces:**
- Consumes: `GameRole`, `GuessOutcome` from `src/lib/types/game.ts`.
- Produces:
  - `calculateRoundScores(assignments: { memberId: string; role: GameRole }[], guessOutcome: Exclude<GuessOutcome, null>): { memberId: string; gameRoleId: string; basePoints: number; awardedPoints: number }[]`
  - `computeGameWinners(totals: { memberId: string; totalPoints: number }[]): string[]`
  - `computeLeaderboard(games: { winnerMemberIds: string[]; scores: { memberId: string; totalPoints: number }[]; policeRounds: { policeMemberId: string; isCorrect: boolean }[] }[]): Record<string, LeaderboardEntry>`

- [ ] **Step 1: Write failing tests in `tests/game/scoring.test.ts`**
  Assert:
  - Correct guess: Police `+100`, Thief `0`, other roles receive their configured `points`.
  - Wrong guess & `no_guess`: Police `0`, Thief `+100`, other roles receive their configured `points`.
  - `computeGameWinners`: returns single winner or multiple co-winners on exact tie.
  - `computeLeaderboard`: accurately computes `games_played`, `wins`, `total_points`, `highest_single_game_score`, `police_attempts`, `police_correct`, `current_win_streak`, `best_win_streak`.
- [ ] **Step 2: Run test to verify it fails**
  Run: `npx vitest run tests/game/scoring.test.ts`
  Expected: FAIL.
- [ ] **Step 3: Implement `src/lib/game/scoring.ts`**
- [ ] **Step 4: Run test to verify it passes**
  Run: `npx vitest run tests/game/scoring.test.ts`
  Expected: PASS.
- [ ] **Step 5: Commit**
  Commit `"feat(game): add scoring engine, co-winner tie handling, and leaderboard calculator"`.

---

### Task 5: Manglish-to-Malayalam Transliterator & Malayalam UI Dictionary

**Files:**
- Create: `src/lib/i18n/manglish.ts`
- Create: `src/lib/i18n/ml.ts`
- Test: `tests/i18n/manglish.test.ts`

**Interfaces:**
- Produces:
  - `convertManglishToMalayalam(input: string): string` (handles dictionary hits like `Raja -> രാജാവ്`, `Rajni -> രാജ്ഞി`, `Manthri -> മന്ത്രി`, `Sainikan -> സൈനികൻ`, `Police -> പോലീസ്`, `Kallan -> കള്ളൻ` plus phonetic Malayalam script conversion for custom Manglish words).
  - `getMalayalamSuggestions(input: string): string[]`
  - `ML` typed Malayalam UI dictionary for Lobby, Host Dashboard, Turn Actions, Role Cards, Ledger, and Comms.

- [ ] **Step 1: Write failing tests in `tests/i18n/manglish.test.ts`**
  Assert exact conversions for `Raja`, `Rajni`, `Manthri`, `Sainikan`, `Police`, `Kallan` and suggestion ranking.
- [ ] **Step 2: Run test to verify it fails**
  Run: `npx vitest run tests/i18n/manglish.test.ts`
- [ ] **Step 3: Implement `src/lib/i18n/manglish.ts` and `src/lib/i18n/ml.ts`**
- [ ] **Step 4: Run test to verify it passes**
  Run: `npx vitest run tests/i18n/manglish.test.ts`
- [ ] **Step 5: Commit**
  Commit `"feat(i18n): add Manglish-to-Malayalam converter and Malayalam UI strings"`.

---

### Task 6: Supabase Client, Shared Edge Function Utilities & Transport Abstraction

**Files:**
- Create: `src/lib/supabase/client.ts`
- Create: `src/lib/transport/types.ts`
- Create: `src/lib/transport/supabaseTransport.ts`
- Create: `src/lib/transport/localDevTransport.ts`
- Create: `supabase/functions/_shared/cors.ts`
- Create: `supabase/functions/_shared/supabaseAdmin.ts`
- Test: `tests/transport/localDevTransport.test.ts`

**Interfaces:**
- Produces:
  - `GameTransport` interface (`createRoom`, `joinRoom`, `updateGameSettings`, `startGame`, `performTurnAction`, `pickPaper`, `submitPoliceGuess`, `revealRole`, `advanceRound`, `correctScore`, `getLiveKitToken`).
  - `SupabaseTransport` (production/cloud implementation calling Supabase Edge Functions + Realtime).
  - `LocalDevTransport` (isolated in-memory state-machine harness active **only** when `VITE_LOCAL_DEV_MODE === 'true'`, never used in production).
  - Shared Edge Function CORS + `service_role` admin helper.

- [ ] **Step 1: Write failing integration test `tests/transport/localDevTransport.test.ts`**
  Simulate a complete 4-player, 1-cycle (4-round) game through `LocalDevTransport`: Create Room → 3 Joins → Start Game → for each of 4 rounds: Fold → Shake → Drop → 4 Picks (verify private role returned only to picker) → Police Guess → Public Reveal → Score & Advance → verify final `completed` status and leaderboard totals.
- [ ] **Step 2: Run test to verify it fails**
  Run: `npx vitest run tests/transport/localDevTransport.test.ts`
- [ ] **Step 3: Implement `src/lib/supabase/client.ts`, `src/lib/transport/*`, and `supabase/functions/_shared/*`**
- [ ] **Step 4: Run full Stage 1 test suite & build**
  Run: `npx vitest run && npm run typecheck && npm run build`
  Expected: All tests PASS, clean TypeScript & Vite production build.
- [ ] **Step 5: Commit**
  Commit `"feat(transport): add Supabase client, Edge Function helpers, and isolated LocalDevTransport"`.

---

## Upcoming Stages (Separate Plans After Stage 1 Verification)
- **Stage 2:** Room Creation/Join, Anonymous Auth & Saved Profiles, Host Dashboard, Character Library & Quick Add.
- **Stage 3:** Authoritative Edge Functions (`room-manage`, `game-control`, `turn-action`, `pick-paper`, `police-guess`, `reveal-role`, `advance-round`) + 3D Virtual Table (Three.js/R3F) & Fold/Shake/Drop/Pick animations.
- **Stage 4:** Vintage Score Ledger Book Animation, Round & Overall Ledgers, Host Corrections, Daily History & Lifetime Leaderboard.
- **Stage 5:** MediaPipe 3D Face Avatars, LiveKit Voice/Video (1–10 / 11–15 rule), Nostalgic SFX, Performance Tuning & Vercel Deployment.
