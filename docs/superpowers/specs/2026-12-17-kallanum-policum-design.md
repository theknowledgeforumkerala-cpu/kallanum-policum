# കള്ളനും പോലീസും (Kallanum Policum) — System Design Specification

**Date:** 2026-12-17  
**Approach:** Approach A — Server-Authoritative Supabase + LiveKit Architecture  
**Status:** Draft for Approval

---

## 1. Intent & Product Vision

**കള്ളനും പോലീസും — The Nostalgia Party Game** is a browser-based, real-time 3D multiplayer Malayalam party game inspired by the classic Indian paper-chit game. Families and friends (4–15 players, including the Host) join persistent private rooms via room code, create selfie-based 3D cartoon avatars, talk over LiveKit voice/video, and play turn-by-turn on a nostalgic 3D wooden table with a handwritten score ledger and lifetime family leaderboard.

### Goals
- Recreate the tactile nostalgia of folding, shaking, dropping, and picking paper chits in 3D.
- Enforce **strict server-side authority** for role shuffling, secret role privacy, turn order, timers, and scoring.
- Implement the exact confirmed gameplay loop: **One Player Turn = One Complete Scoring Round** (`Fold → Shake → Drop → Everyone Picks → Private Role → Police Guess → Public Reveal → Score & Ledger`).
- Support **4–15 players** (Host plays and controls), with **Video + Voice for 1–10 players** and automatic **Voice Only for 11–15 players**.
- Provide a **Malayalam-first UI** with Manglish-to-Malayalam character input, nostalgic visual palette (cream, antique gold, warm brown, dark wood), and handwritten ledger animations.
- Persist family rooms, saved player profiles, daily game history, and lifetime leaderboards.

### Non-Goals
- Public matchmaking or open discovery lobbies (private room-code family rooms only).
- Supporting more than 15 players in a single room.
- Native mobile app binaries (responsive mobile-first web app deployed on Vercel).

### Anti-Goals
- Client-side role assignment, score calculation, or unvalidated state transitions.
- Exposing unrevealed roles through public Realtime payloads or client-readable database tables.
- Hardcoding mock players or fake game results into production flows.
- Allowing video rendering to freeze or degrade 3D table gameplay.

---

## 2. Approaches Considered

1. **Approach A — Server-Authoritative Supabase + LiveKit Architecture (Chosen)**
   - React + Vite + TypeScript + Tailwind + Three.js/R3F frontend, Supabase PostgreSQL (RLS) + Edge Functions + Realtime backend, LiveKit SFU for media, MediaPipe for client-side face segmentation.
   - *Tradeoff:* Meets all security, persistence, and Vercel/Supabase/LiveKit deployment requirements from the start; requires cloud or local Supabase/LiveKit credentials for live multiplayer media.
2. **Approach B — Local-First 3D Prototype, Backend Later (Rejected)**
   - Fast solo preview, but retrofitting server-authoritative RLS and secret-role isolation later requires rewriting the state and transport layers.
3. **Approach C — Custom Node.js WebSocket Server + Supabase DB (Rejected)**
   - Low-latency custom loop, but introduces an extra always-on server outside the Vercel + Supabase + LiveKit stack.

---

## 3. Project Architecture & Folder Structure

```text
kallanum-policum/
├── docs/
│   ├── superpowers/specs/
│   │   └── 2026-12-17-kallanum-policum-design.md
│   ├── architecture/
│   ├── api/
│   └── design/
├── public/
│   └── fonts/                      # Malayalam + Handwritten ledger fonts
├── src/
│   ├── app/                        # App shell, routing, providers, error boundaries
│   ├── features/
│   │   ├── audio/                  # Paper, pen, chime, victory sound effects
│   │   ├── avatar/                 # Selfie upload, MediaPipe face crop, 3D cartoon avatar
│   │   ├── comms/                  # LiveKit SFU client, 10-video/15-voice rule, controls
│   │   ├── game/                   # 3D table, Fold/Shake/Drop/Pick, Private Card, Police Guess, Reveal
│   │   ├── host/                   # Host Dashboard, Role Library, Quick Add, Manglish->Malayalam, Timers
│   │   ├── ledger/                 # Handwritten Ledger Book animation, Round & Overall views, Corrections
│   │   └── room/                   # Create/Join room, Saved Profiles, Family History, Leaderboard
│   ├── lib/
│   │   ├── i18n/                   # Malayalam UI strings & Manglish transliteration
│   │   ├── supabase/               # Typed Supabase client & Realtime helpers
│   │   ├── transport/              # Server API client + isolated local-dev test adapter
│   │   └── types/                  # Shared domain & state-machine types
│   └── styles/                     # Nostalgic theme tokens & Tailwind setup
├── supabase/
│   ├── config.toml
│   ├── migrations/                 # PostgreSQL schema, RLS policies, indexes, triggers
│   └── functions/                  # Authoritative Edge Functions
│       ├── _shared/                # Auth, validation, scoring, CORS, Supabase admin client
│       ├── room-manage/            # Create room, join room, profile save, kick/order
│       ├── game-control/           # Start, pause, resume, end game, configure roles/timers
│       ├── turn-action/            # Fold, Shake, Drop (active folder only)
│       ├── pick-paper/             # Atomic paper pick + CSPRNG secret role reveal to picker
│       ├── police-guess/           # Police-only guess submission & validation
│       ├── reveal-role/            # Manual reveal + auto-reveal on timer expiry
│       ├── advance-round/          # Score calculation, ledger write, next round or game end
│       ├── correct-score/          # Host-only audited score correction
│       └── livekit-token/          # Scoped LiveKit JWT + 10-player video/voice policy
└── tests/                          # Unit, state-machine, scoring, and integration tests
```

---

## 4. Database Schema & Secret-Role Security

### Core Tables
| Table | Purpose |
| :--- | :--- |
| `rooms` | Permanent family rooms (`id`, `code` unique, `name`, `host_member_id`, `privacy`, `max_players` 4–15) |
| `player_profiles` | Persistent player identity (`id`, `auth_user_id`, `display_name`, `avatar_config`, `face_texture_path`, `consent_given_at`) |
| `room_members` | Room membership (`id`, `room_id`, `profile_id`, `role` `'host'|'player'`, `turn_order`, `is_ready`, `is_connected`) |
| `role_categories` | System & custom character categories (`രാജകീയ വിഭാഗം`, `സുരക്ഷാ വിഭാഗം`, `സാമൂഹിക വിഭാഗം`, `Custom`) |
| `role_library` | Reusable characters (`name_ml`, `name_en`, `default_points`, `is_mandatory`, `slug`) |
| `games` | Individual games (`status` `'lobby'|'start_countdown'|'ready_locked'|'in_progress'|'paused'|'completed'|'abandoned'`, `countdown_started_at`, `countdown_lock_at`, `countdown_ends_at`, `is_join_locked bool`, `total_cycles`, `current_cycle`, `current_round_number`, `total_rounds`, `active_player_count`, `winner_member_ids uuid[]`) |
| `game_players` | Immutable snapshot of active players & `turn_order` when Host starts the game (prevents mid-game roster drift and leave/rejoin bypass) |
| `game_settings` | Locked per-game rules (`reveal_timer_sec`, `police_guess_timer_sec`, `discussion_timer_sec`, `auto_reveal`, `video_mode`) |
| `game_roles` | Active roles for a game (`name_ml`, `points`, `is_police`, `is_thief`, `slot_index`); count = `active_player_count`, all roles unique (15+ preset Malayalam roles seeded) |
| `rounds` | One row per player turn/scoring round (`round_number`, `cycle_number`, `folder_member_id`, `phase`, `fold_state`, `phase_deadline_at`, `police_guess_member_id`, `guess_outcome`) |
| `round_papers` | Public paper slots (`round_id`, `paper_index`, `picked_by_member_id`, `picked_at`) — **contains NO role IDs** |
| `round_paper_secrets` | Server-only shuffled mapping (`round_id`, `paper_index`, `game_role_id`) — **RLS denies all client access** |
| `player_role_assignments` | Assigned role per player (`round_id`, `member_id`, `game_role_id`, `revealed_at`) — **RLS allows SELECT only for own `member_id` OR after `public_reveal`** |
| `game_events` | Ordered event log (`Fold`, `Shake`, `Drop`, `Pick`, `Guess`, `Reveal`, `Score`) |
| `police_guesses` | Police decision record per round (`round_id`, `police_member_id`, `guessed_member_id`, `is_correct`) |
| `score_history` | Immutable round-by-round scores + audited host corrections (`is_correction`, `correction_note`) |
| `room_leaderboard` | Aggregated lifetime stats (`games_played`, `wins`, `total_points`, `highest_single_game_score`, `police_attempts`, `police_correct`, `current_win_streak`, `best_win_streak`) |

### Security Invariants (RLS + Edge Functions)
1. **Zero Secret Role Leakage:** `round_paper_secrets` has RLS enabled with zero `SELECT` policies (only Edge Functions using `service_role` read it). `player_role_assignments` allows `SELECT` only when `member_id` belongs to `auth.uid()` OR `rounds.phase IN ('public_reveal', 'scoring', 'completed')`.
2. **No Client Score/State Tampering:** `rounds`, `score_history`, `room_leaderboard`, `games`, `game_roles`, and `police_guesses` reject direct client `INSERT/UPDATE/DELETE` via RLS; all mutations go through validated Edge Functions.
3. **Room Isolation:** Every room-scoped table checks membership in `room_members` for `auth.uid()`.
4. **Atomic Paper Picking:** Picking a paper executes an atomic conditional update (`WHERE picked_by_member_id IS NULL`) so two players can never claim the same paper.

---

## 5. Authoritative Game State Machine

### 5.0 Game Start Countdown & Room Lock Mechanism
```text
LOBBY ──(all 4..15 players press START)──▶ ALL_READY / START_COUNTDOWN (0–4s)
  ▲                                               │
  │ (any player presses NOT READY while           │ (server clock >= countdown_lock_at)
  │  now() < countdown_lock_at)                   ▼
  └───────────────────────────────────────── READY_LOCKED (4–8s, irreversible)
                                                  │
                                                  │ (server clock >= countdown_ends_at)
                                                  ▼
                                             GAME_STARTED (in_progress, Round 1)
```
- **Start Confirmation:** Every active player (including Host) must press `START` (`is_ready = true`). When all `4..15` active players confirm and `game_roles` count matches `active_player_count`, the server atomically sets `status = 'start_countdown'`, `countdown_started_at = now()`, `countdown_lock_at = now() + 4s`, `countdown_ends_at = now() + 8s`.
- **First 4 Seconds (`START_COUNTDOWN`, `now() < countdown_lock_at`):** Any player can press `NOT READY`, which atomically cancels the countdown, clears countdown timestamps, sets that player's `is_ready = false`, and returns `status = 'lobby'`.
- **After 4 Seconds (`READY_LOCKED`, `now() >= countdown_lock_at`):** Irreversible server lock (`is_join_locked = true`). `NOT READY` is rejected by the server; new `join_room` requests are rejected at the server level; leaving and attempting to rejoin as a new participant is blocked for this game session.
- **At 8 Seconds (`GAME_STARTED`, `now() >= countdown_ends_at`):** Server atomically snapshots `game_players`, transitions `games.status = 'in_progress'`, and creates Round 1 (`fold_shake_drop`). All clients synchronize countdowns from server timestamps.

**Core Rule:** `1 Player Turn = 1 Complete Scoring Round`.  
If there are `N` players (4–15) and `C` configured cycles, `total_rounds = N * C`.

### Round Phases
1. **`fold_shake_drop`**:
   - Active `folder_member_id` performs `fold` → `shake` → `drop` sequentially.
   - Server validates `actor == folder_member_id` and valid transition order, updates `rounds.fold_state`, and broadcasts synchronized animation event.
   - On `drop`, server shuffles the `N` `game_roles` with CSPRNG (`crypto.getRandomValues`), writes `round_paper_secrets` and empty `round_papers`, and transitions to `picking`.
2. **`picking`**:
   - Every active player picks exactly one unpicked `paper_index`.
   - Server returns the picker's own secret role privately in the Edge Function response (and writes `player_role_assignments`).
   - Once all `N` players have picked, server transitions to `police_guess` and sets `phase_deadline_at = now() + police_guess_timer_sec`.
3. **`police_guess`**:
   - Players view their Private Role Card (`രാജാവ്`, `പോലീസ്`, `കള്ളൻ`, etc.).
   - Only the player holding `is_police = true` sees the Police Investigation UI and can submit `guessed_member_id` (cannot guess themselves).
   - When Police submits (or timer expires → `no_guess`), server transitions to `public_reveal` and sets `phase_deadline_at = now() + reveal_timer_sec`.
4. **`public_reveal`**:
   - Players click **"കഥാപാത്രം വെളിപ്പെടുത്തുക"** to reveal their role publicly.
   - When all players have revealed OR `reveal_timer_sec` expires (auto-reveal), server reveals any remaining players and transitions to `scoring`.
5. **`scoring`**:
   - Server calculates points:
     - Police correct guess: Police `+100`, Thief `0`.
     - Police wrong guess or `no_guess`: Police `0`, Thief `+100`.
     - All other roles: their configured `game_roles.points`.
   - Writes `score_history` rows and triggers the **Vintage Score Ledger** animation on all clients.
6. **`completed`**:
   - Host advances to the next round (`round_number + 1`, rotating `folder_member_id` by `turn_order`).
   - When `round_number == total_rounds`, game transitions to `completed`, updates `room_leaderboard` and `games.winner_member_ids` (supports co-winners on ties), and preserves full history.

### 5.1 Edge-Case & Operational Rules (Proposed Defaults)
- **Mid-Game Roster & Disconnects:** Active players are snapshotted into `game_players` at game start. Late joiners wait in the room as Spectators until the next game (and if an 11th participant joins LiveKit, `video_mode` switches to `voice_only` with a Malayalam notice). If the active folder or a picker disconnects/stalls during `fold_shake_drop` or `picking`, the Host can trigger **Skip / Auto-Pick** so the round never deadlocks.
- **Discussion Timer & Manual Reveal:** `discussion_timer_sec` (when > 0) runs as an optional pre-guess discussion countdown before Police locks in their guess. When `auto_reveal = false`, `public_reveal` waits for all players to click Reveal, with a Host **"Force Reveal All"** fallback for AFK players.
- **Role Uniqueness & Police/Thief Scoring:** Every game uses `N` unique roles (1 Police, 1 Thief, and `N-2` distinct roles; 15+ preset Malayalam roles are seeded across the 3 categories). Police/Thief scoring follows the fixed `+100`/`0` (correct) and `0`/`+100` (wrong or `no_guess`) rule; Host customizes points for all other characters.
- **Score Corrections, Ties & Early End:** Host score corrections (`correct-score`) are audited in `score_history` and trigger a deterministic recomputation of `room_leaderboard` from `score_history`. Tied top scores are recorded as co-winners (`winner_member_ids`). Ending a game early marks it `abandoned` (no leaderboard win) unless the Host chooses "Finish & Save Scores" after at least 1 completed round.
- **Shared-Device & Cross-Device Profile Recovery:** Anonymous Auth (`auth.uid()`) binds to `player_profiles` by default, with an optional 4-digit family PIN (or Host-approved reclaim) for switching/reclaiming saved profiles across devices, plus optional Email/OTP linking for Hosts.

---

## 6. Authentication, Room Management & Media

- **Authentication:** Supabase Anonymous Auth (`signInAnonymously()`) on first visit, with optional email link/account linking. `auth.uid()` is bound to `player_profiles` so returning family members automatically recover their name and avatar when rejoining a Room Code.
- **Host Authority:** Host is both an active player and the room administrator (`rooms.host_member_id`). All host actions (role selection, points, timers, start/pause/end, turn order, score corrections) are verified server-side.
- **LiveKit Voice & Video:**
  - `livekit-token` Edge Function checks `active_player_count`:
    - `1–10` players: issues token with `canPublish: true` for camera & mic (`video_voice`).
    - `11–15` players: issues token with camera publishing disabled (`voice_only`) and broadcasts a Malayalam mode-change notification when the 11th player joins.
  - Adaptive bitrate, simulcast, lazy-loaded video tiles, and speaking-player highlight.
- **3D Face Avatar Pipeline:**
  - Client-side MediaPipe Face Detection & Segmentation crops the player's face from their selfie (with explicit consent & delete/replace support) and maps it onto a low-poly 3D cartoon avatar with role-specific outfits and idle/celebration animations.

---

## 7. Local Development & Testing Strategy

- **Cloud Mode (Default when `.env` has Supabase + LiveKit keys):** Uses real Supabase PostgreSQL, Edge Functions, Realtime, and LiveKit SFU.
- **Local Supabase Mode:** Supports `npx supabase start` for local Postgres, Edge Functions, and Realtime testing without touching production.
- **Isolated Local Dev / Test Harness (`VITE_LOCAL_DEV_MODE=true`):** A clearly separated transport adapter for offline UI/3D/state-machine verification and automated Vitest suites (covering state transitions, scoring rules, turn cycles, Manglish-to-Malayalam conversion, and security invariants). Never used in production builds.

---

## 8. Staged Implementation Roadmap

1. **Stage 1 — Foundation, Schema & State Machine Core:** Project scaffolding (Vite + React + TS + Tailwind), Supabase SQL migrations + RLS, shared state-machine & scoring logic, Vitest suite.
2. **Stage 2 — Room, Auth, Host Dashboard & Malayalam UI:** Anonymous auth, Create/Join Room, Saved Profiles, Host Dashboard, Character Library, Quick Add categories, Manglish-to-Malayalam converter, Timers/Cycles.
3. **Stage 3 — 3D Virtual Table & Synchronized Gameplay:** Three.js/R3F wooden table, Fold/Shake/Drop/Pick animations, Edge Functions for all round phases, Private Role Card, Police Investigation, Public Reveal.
4. **Stage 4 — Vintage Score Ledger & Family History:** Handwritten Ledger Book animation, Round & Overall Ledger views, Host score corrections, Daily History, Lifetime Leaderboard.
5. **Stage 5 — 3D Face Avatars, LiveKit Voice/Video & Polish:** MediaPipe selfie face crop + 3D avatar outfits, LiveKit SFU with 10-video/15-voice auto-switching, nostalgic SFX, performance tuning, Vercel deployment config.
