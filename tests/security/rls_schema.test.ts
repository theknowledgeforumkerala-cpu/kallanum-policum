import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const migrationsDir = path.resolve(process.cwd(), 'supabase/migrations');
const schemaSql = fs.readFileSync(path.join(migrationsDir, '202612170001_initial_schema.sql'), 'utf8');
const rlsSql = fs.readFileSync(path.join(migrationsDir, '202612170002_rls_policies.sql'), 'utf8');
const seedSql = fs.readFileSync(path.join(migrationsDir, '202612170003_seed_roles.sql'), 'utf8');

describe('Supabase Schema & RLS Security Invariants', () => {
  const tables = [
    'rooms',
    'player_profiles',
    'room_members',
    'role_categories',
    'role_library',
    'games',
    'game_players',
    'game_settings',
    'game_roles',
    'rounds',
    'round_papers',
    'round_paper_secrets',
    'player_role_assignments',
    'game_events',
    'police_guesses',
    'score_history',
    'room_leaderboard',
  ];

  it('enables RLS on every table', () => {
    for (const table of tables) {
      expect(rlsSql).toContain(`ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY;`);
    }
  });

  it('never grants client policies on round_paper_secrets', () => {
    expect(rlsSql).not.toMatch(/CREATE POLICY\s+[^;]+ON\s+public\.round_paper_secrets/i);
  });

  it('gates player_role_assignments visibility on own member_id or public_reveal/scoring/completed', () => {
    expect(rlsSql).toContain("r.phase IN ('public_reveal', 'scoring', 'completed')");
    expect(rlsSql).toContain('member_id = public.current_member_id(g.room_id)');
  });

  it('includes game start countdown and irreversible join-lock columns', () => {
    expect(schemaSql).toContain("'start_countdown'");
    expect(schemaSql).toContain("'ready_locked'");
    expect(schemaSql).toContain('countdown_started_at');
    expect(schemaSql).toContain('countdown_lock_at');
    expect(schemaSql).toContain('countdown_ends_at');
    expect(schemaSql).toContain('is_join_locked');
  });

  it('seeds at least 16 unique Malayalam roles including mandatory Police and Thief', () => {
    expect(seedSql).toContain("'പോലീസ്'");
    expect(seedSql).toContain("'കള്ളൻ'");
    const roleMatches = seedSql.match(/\(\s*NULL\s*,\s*'11111111-1111-1111-1111-11111111110[1-4]'/g) ?? [];
    expect(roleMatches.length).toBeGreaterThanOrEqual(16);
  });
});
