-- കള്ളനും പോലീസും (Kallanum Policum) - Initial Schema
-- Server-authoritative multiplayer schema with Game Start Countdown & Room Lock

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Enums
CREATE TYPE public.member_role AS ENUM ('host', 'player');
CREATE TYPE public.room_privacy AS ENUM ('private', 'family');
CREATE TYPE public.game_status AS ENUM (
  'lobby',
  'start_countdown',
  'ready_locked',
  'in_progress',
  'paused',
  'completed',
  'abandoned'
);
CREATE TYPE public.round_phase AS ENUM (
  'fold_shake_drop',
  'picking',
  'police_guess',
  'public_reveal',
  'scoring',
  'completed'
);
CREATE TYPE public.fold_state AS ENUM ('idle', 'folded', 'shaken', 'dropped');
CREATE TYPE public.guess_outcome AS ENUM ('correct', 'wrong', 'no_guess');
CREATE TYPE public.video_mode AS ENUM ('video_voice', 'voice_only');

-- 1. Permanent Family Rooms
CREATE TABLE public.rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE CHECK (char_length(code) BETWEEN 4 AND 12),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  host_member_id uuid NULL,
  privacy public.room_privacy NOT NULL DEFAULT 'private',
  max_players integer NOT NULL DEFAULT 15 CHECK (max_players BETWEEN 4 AND 15),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Persistent Player Profiles
CREATE TABLE public.player_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id uuid NOT NULL UNIQUE,
  display_name text NOT NULL CHECK (char_length(display_name) BETWEEN 1 AND 40),
  avatar_config jsonb NOT NULL DEFAULT '{}'::jsonb,
  face_texture_path text NULL,
  pin_hash text NULL,
  consent_given_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 3. Room Members
CREATE TABLE public.room_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  profile_id uuid NOT NULL REFERENCES public.player_profiles(id) ON DELETE CASCADE,
  role public.member_role NOT NULL DEFAULT 'player',
  turn_order integer NOT NULL DEFAULT 0,
  is_ready boolean NOT NULL DEFAULT false,
  is_connected boolean NOT NULL DEFAULT true,
  is_spectator boolean NOT NULL DEFAULT false,
  joined_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (room_id, profile_id)
);

ALTER TABLE public.rooms
  ADD CONSTRAINT rooms_host_member_fk
  FOREIGN KEY (host_member_id) REFERENCES public.room_members(id) ON DELETE SET NULL;

-- 4. Role Categories & Library
CREATE TABLE public.role_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  name_ml text NOT NULL,
  name_en text NOT NULL,
  slug text NOT NULL,
  is_system boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (room_id, slug)
);

CREATE TABLE public.role_library (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  category_id uuid NOT NULL REFERENCES public.role_categories(id) ON DELETE CASCADE,
  name_ml text NOT NULL,
  name_en text NOT NULL,
  default_points integer NOT NULL DEFAULT 100 CHECK (default_points >= 0),
  is_mandatory boolean NOT NULL DEFAULT false,
  is_police boolean NOT NULL DEFAULT false,
  is_thief boolean NOT NULL DEFAULT false,
  slug text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (room_id, slug)
);

-- 5. Individual Games (includes Start Countdown & Irreversible Lock fields)
CREATE TABLE public.games (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  status public.game_status NOT NULL DEFAULT 'lobby',
  countdown_started_at timestamptz NULL,
  countdown_lock_at timestamptz NULL,
  countdown_ends_at timestamptz NULL,
  is_join_locked boolean NOT NULL DEFAULT false,
  total_cycles integer NOT NULL DEFAULT 1 CHECK (total_cycles >= 1),
  current_cycle integer NOT NULL DEFAULT 1,
  current_round_number integer NOT NULL DEFAULT 0,
  total_rounds integer NOT NULL DEFAULT 0,
  active_player_count integer NOT NULL DEFAULT 0,
  winner_member_ids uuid[] NOT NULL DEFAULT '{}',
  started_at timestamptz NULL,
  completed_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 6. Immutable Snapshot of Players Locked Into a Game
CREATE TABLE public.game_players (
  game_id uuid NOT NULL REFERENCES public.games(id) ON DELETE CASCADE,
  member_id uuid NOT NULL REFERENCES public.room_members(id) ON DELETE CASCADE,
  turn_order integer NOT NULL,
  display_name text NOT NULL,
  PRIMARY KEY (game_id, member_id),
  UNIQUE (game_id, turn_order)
);

-- 7. Locked Per-Game Settings
CREATE TABLE public.game_settings (
  game_id uuid PRIMARY KEY REFERENCES public.games(id) ON DELETE CASCADE,
  reveal_timer_sec integer NOT NULL DEFAULT 20 CHECK (reveal_timer_sec BETWEEN 5 AND 300),
  police_guess_timer_sec integer NOT NULL DEFAULT 30 CHECK (police_guess_timer_sec BETWEEN 5 AND 300),
  discussion_timer_sec integer NOT NULL DEFAULT 0 CHECK (discussion_timer_sec BETWEEN 0 AND 300),
  auto_reveal boolean NOT NULL DEFAULT true,
  video_mode public.video_mode NOT NULL DEFAULT 'video_voice'
);

-- 8. Active Roles Selected for a Game
CREATE TABLE public.game_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id uuid NOT NULL REFERENCES public.games(id) ON DELETE CASCADE,
  role_library_id uuid NULL REFERENCES public.role_library(id) ON DELETE SET NULL,
  name_ml text NOT NULL,
  points integer NOT NULL CHECK (points >= 0),
  is_police boolean NOT NULL DEFAULT false,
  is_thief boolean NOT NULL DEFAULT false,
  slot_index integer NOT NULL,
  UNIQUE (game_id, slot_index),
  UNIQUE (game_id, name_ml)
);

-- 9. Rounds (One Player Turn = One Complete Scoring Round)
CREATE TABLE public.rounds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id uuid NOT NULL REFERENCES public.games(id) ON DELETE CASCADE,
  round_number integer NOT NULL,
  cycle_number integer NOT NULL,
  folder_member_id uuid NOT NULL REFERENCES public.room_members(id),
  phase public.round_phase NOT NULL DEFAULT 'fold_shake_drop',
  fold_state public.fold_state NOT NULL DEFAULT 'idle',
  phase_deadline_at timestamptz NULL,
  police_member_id uuid NULL REFERENCES public.room_members(id),
  police_guess_member_id uuid NULL REFERENCES public.room_members(id),
  guess_outcome public.guess_outcome NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz NULL,
  UNIQUE (game_id, round_number)
);

-- 10. Public Paper Slots (NO role IDs stored here)
CREATE TABLE public.round_papers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  round_id uuid NOT NULL REFERENCES public.rounds(id) ON DELETE CASCADE,
  paper_index integer NOT NULL,
  picked_by_member_id uuid NULL REFERENCES public.room_members(id),
  picked_at timestamptz NULL,
  UNIQUE (round_id, paper_index),
  UNIQUE (round_id, picked_by_member_id)
);

-- 11. Server-Only Shuffled Role Mapping (Zero Client Access)
CREATE TABLE public.round_paper_secrets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  round_id uuid NOT NULL REFERENCES public.rounds(id) ON DELETE CASCADE,
  paper_index integer NOT NULL,
  game_role_id uuid NOT NULL REFERENCES public.game_roles(id) ON DELETE CASCADE,
  UNIQUE (round_id, paper_index),
  UNIQUE (round_id, game_role_id)
);

-- 12. Player Role Assignments (Private until public_reveal)
CREATE TABLE public.player_role_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  round_id uuid NOT NULL REFERENCES public.rounds(id) ON DELETE CASCADE,
  member_id uuid NOT NULL REFERENCES public.room_members(id) ON DELETE CASCADE,
  game_role_id uuid NOT NULL REFERENCES public.game_roles(id) ON DELETE CASCADE,
  revealed_at timestamptz NULL,
  UNIQUE (round_id, member_id)
);

-- 13. Ordered Game Events
CREATE TABLE public.game_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id uuid NOT NULL REFERENCES public.games(id) ON DELETE CASCADE,
  round_id uuid NULL REFERENCES public.rounds(id) ON DELETE CASCADE,
  actor_member_id uuid NULL REFERENCES public.room_members(id),
  event_type text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  seq bigserial NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 14. Police Guesses
CREATE TABLE public.police_guesses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  round_id uuid NOT NULL UNIQUE REFERENCES public.rounds(id) ON DELETE CASCADE,
  police_member_id uuid NOT NULL REFERENCES public.room_members(id),
  guessed_member_id uuid NULL REFERENCES public.room_members(id),
  is_correct boolean NOT NULL,
  guessed_at timestamptz NOT NULL DEFAULT now()
);

-- 15. Immutable Score History & Audited Host Corrections
CREATE TABLE public.score_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id uuid NOT NULL REFERENCES public.games(id) ON DELETE CASCADE,
  round_id uuid NOT NULL REFERENCES public.rounds(id) ON DELETE CASCADE,
  member_id uuid NOT NULL REFERENCES public.room_members(id) ON DELETE CASCADE,
  game_role_id uuid NOT NULL REFERENCES public.game_roles(id) ON DELETE CASCADE,
  base_points integer NOT NULL,
  awarded_points integer NOT NULL,
  is_correction boolean NOT NULL DEFAULT false,
  correction_note text NULL,
  created_by_member_id uuid NULL REFERENCES public.room_members(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 16. Persistent Room Leaderboard
CREATE TABLE public.room_leaderboard (
  room_id uuid NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  member_id uuid NOT NULL REFERENCES public.room_members(id) ON DELETE CASCADE,
  games_played integer NOT NULL DEFAULT 0,
  wins integer NOT NULL DEFAULT 0,
  total_points integer NOT NULL DEFAULT 0,
  highest_single_game_score integer NOT NULL DEFAULT 0,
  police_attempts integer NOT NULL DEFAULT 0,
  police_correct integer NOT NULL DEFAULT 0,
  current_win_streak integer NOT NULL DEFAULT 0,
  best_win_streak integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (room_id, member_id)
);

-- Helpful Indexes
CREATE INDEX idx_room_members_room ON public.room_members(room_id);
CREATE INDEX idx_games_room_status ON public.games(room_id, status);
CREATE INDEX idx_rounds_game_round ON public.rounds(game_id, round_number);
CREATE INDEX idx_score_history_game_member ON public.score_history(game_id, member_id);
CREATE INDEX idx_game_events_game_seq ON public.game_events(game_id, seq);
