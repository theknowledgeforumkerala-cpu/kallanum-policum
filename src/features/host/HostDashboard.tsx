import { useMemo, useState } from 'react';
import { Plus, Trash2, Shield, Sparkles, Settings2, Crown, Users } from 'lucide-react';
import { convertManglishToMalayalam, getMalayalamSuggestions } from '@/lib/i18n/manglish';
import { validateGameRoles } from '@/lib/game/stateMachine';
import type { GameRole, GameSettings } from '@/lib/types/game';

interface PresetRole {
  nameMl: string;
  nameEn: string;
  defaultPoints: number;
  category: 'royal' | 'security' | 'social';
}

export const PRESET_ROLES: PresetRole[] = [
  { nameMl: 'രാജാവ്', nameEn: 'Raja', defaultPoints: 2000, category: 'royal' },
  { nameMl: 'രാജ്ഞി', nameEn: 'Rajni', defaultPoints: 1500, category: 'royal' },
  { nameMl: 'മന്ത്രി', nameEn: 'Manthri', defaultPoints: 1000, category: 'royal' },
  { nameMl: 'രാജകുമാരൻ', nameEn: 'Rajakumaran', defaultPoints: 800, category: 'royal' },
  { nameMl: 'രാജകുമാരി', nameEn: 'Rajakumari', defaultPoints: 800, category: 'royal' },
  { nameMl: 'സൈനികൻ', nameEn: 'Sainikan', defaultPoints: 500, category: 'security' },
  { nameMl: 'കാവൽക്കാരൻ', nameEn: 'Kavalakaran', defaultPoints: 400, category: 'security' },
  { nameMl: 'ജാസൂസ്', nameEn: 'Jasoos', defaultPoints: 600, category: 'security' },
  { nameMl: 'സേനാപതി', nameEn: 'Senapathi', defaultPoints: 700, category: 'security' },
  { nameMl: 'അധ്യാപകൻ', nameEn: 'Adhyapakan', defaultPoints: 350, category: 'social' },
  { nameMl: 'വ്യാപാരി', nameEn: 'Vyapari', defaultPoints: 300, category: 'social' },
  { nameMl: 'കർഷകൻ', nameEn: 'Karshakan', defaultPoints: 250, category: 'social' },
  { nameMl: 'വൈദ്യൻ', nameEn: 'Vaidyan', defaultPoints: 450, category: 'social' },
  { nameMl: 'കവി', nameEn: 'Kavi', defaultPoints: 300, category: 'social' },
];

export const MANDATORY_ROLES: GameRole[] = [
  { id: 'role-police', nameMl: 'പോലീസ്', points: 100, isPolice: true, isThief: false, slotIndex: 0 },
  { id: 'role-thief', nameMl: 'കള്ളൻ', points: 0, isPolice: false, isThief: true, slotIndex: 1 },
];

interface HostDashboardProps {
  activePlayerCount: number;
  roles: GameRole[];
  totalCycles: number;
  settings: GameSettings;
  isLocked: boolean;
  onSaveConfig: (next: {
    roles: GameRole[];
    totalCycles: number;
    settings: GameSettings;
  }) => void;
}

export function HostDashboard({
  activePlayerCount,
  roles: initialRoles,
  totalCycles: initialCycles,
  settings: initialSettings,
  isLocked,
  onSaveConfig,
}: HostDashboardProps) {
  const [roles, setRoles] = useState<GameRole[]>(
    initialRoles.length >= 2 ? initialRoles : MANDATORY_ROLES
  );
  const [totalCycles, setTotalCycles] = useState(initialCycles);
  const [settings, setSettings] = useState<GameSettings>(initialSettings);
  const [customInput, setCustomInput] = useState('');
  const [customPoints, setCustomPoints] = useState(500);
  const [activeCategory, setActiveCategory] = useState<'royal' | 'security' | 'social'>('royal');
  const [activeTab, setActiveTab] = useState<'characters' | 'settings'>('characters');

  const suggestions = useMemo(() => getMalayalamSuggestions(customInput), [customInput]);
  const convertedName = useMemo(() => convertManglishToMalayalam(customInput), [customInput]);

  const roleValidation = useMemo(
    () => validateGameRoles(roles, Math.max(4, activePlayerCount)),
    [roles, activePlayerCount]
  );

  const addRole = (nameMl: string, points: number) => {
    const clean = nameMl.trim();
    if (!clean || roles.some((r) => r.nameMl === clean)) return;
    setRoles((prev) => [
      ...prev,
      {
        id: `role-${Date.now()}-${prev.length}`,
        nameMl: clean,
        points: Math.max(0, points),
        isPolice: false,
        isThief: false,
        slotIndex: prev.length,
      },
    ]);
  };

  const removeRole = (id: string) => {
    setRoles((prev) =>
      prev
        .filter((r) => r.id !== id || r.isPolice || r.isThief)
        .map((r, idx) => ({ ...r, slotIndex: idx }))
    );
  };

  const updatePoints = (id: string, points: number) => {
    setRoles((prev) =>
      prev.map((r) => (r.id === id && !r.isPolice && !r.isThief ? { ...r, points: Math.max(0, points) } : r))
    );
  };

  return (
    <section className="rounded-2xl border border-[#C6922C]/40 bg-[#2B1B12]/85 backdrop-blur-md p-5 space-y-4 text-[#F6EFE2] shadow-2xl">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#C6922C]/25 pb-3">
        <div className="flex items-center gap-2">
          <Settings2 className="w-5 h-5 text-[#F3C86A]" />
          <h2 className="text-lg font-bold text-[#F6EFE2]">Host Dashboard</h2>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('characters')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
              activeTab === 'characters'
                ? 'bg-gradient-to-b from-[#F3C86A] to-[#C6922C] text-[#2B1B12]'
                : 'bg-[#1B100A] border border-[#C6922C]/35 text-[#EDE0C8]'
            }`}
          >
            Characters ({roles.length}/{activePlayerCount})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
              activeTab === 'settings'
                ? 'bg-gradient-to-b from-[#F3C86A] to-[#C6922C] text-[#2B1B12]'
                : 'bg-[#1B100A] border border-[#C6922C]/35 text-[#EDE0C8]'
            }`}
          >
            Settings & Timers
          </button>
        </div>
      </div>

      {activeTab === 'characters' ? (
        <>
          {/* Quick Add Categories */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ['royal', 'Royal Court', Crown],
                  ['security', 'Security & Guard', Shield],
                  ['social', 'Town & Society', Users],
                ] as const
              ).map(([cat, label, Icon]) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setActiveCategory(cat)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${
                    activeCategory === cat
                      ? 'bg-gradient-to-b from-[#F3C86A] to-[#C6922C] text-[#2B1B12] shadow'
                      : 'bg-[#1B100A]/75 text-[#EDE0C8] border border-[#C6922C]/30 hover:border-[#F3C86A]/60'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap gap-2">
              {PRESET_ROLES.filter((p) => p.category === activeCategory).map((preset) => {
                const alreadyAdded = roles.some((r) => r.nameMl === preset.nameMl);
                return (
                  <button
                    key={preset.nameMl}
                    type="button"
                    disabled={alreadyAdded || isLocked}
                    onClick={() => addRole(preset.nameMl, preset.defaultPoints)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#1B100A]/70 border border-[#C6922C]/35 text-[#F6EFE2] hover:border-[#F3C86A] disabled:opacity-40"
                  >
                    <Plus className="w-3.5 h-3.5 text-[#F3C86A]" />
                    {preset.nameMl} ({preset.defaultPoints})
                  </button>
                );
              })}
            </div>
          </div>

          {/* Manglish to Malayalam Custom Role */}
          <div className="rounded-xl bg-[#1B100A]/65 p-3.5 border border-[#C6922C]/30 space-y-2">
            <label className="block text-xs font-semibold text-[#F3C86A]">
              Add Custom Character (Manglish → Malayalam)
            </label>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={customInput}
                disabled={isLocked}
                onChange={(e) => setCustomInput(e.target.value)}
                placeholder="e.g. Raja, Manthri, Sainikan..."
                className="flex-1 min-w-[180px] rounded-lg border border-[#C6922C]/30 bg-[#2B1B12]/90 px-3 py-1.5 text-sm text-[#F6EFE2] placeholder:text-[#EDE0C8]/40"
              />
              <input
                type="number"
                min={0}
                step={50}
                disabled={isLocked}
                value={customPoints}
                onChange={(e) => setCustomPoints(Number(e.target.value))}
                className="w-24 rounded-lg border border-[#C6922C]/30 bg-[#2B1B12]/90 px-2.5 py-1.5 text-sm text-[#F6EFE2]"
                aria-label="Character Points"
              />
              <button
                type="button"
                disabled={!convertedName || isLocked}
                onClick={() => {
                  addRole(convertedName, customPoints);
                  setCustomInput('');
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-gradient-to-b from-[#F3C86A] to-[#C6922C] px-3.5 py-1.5 text-sm font-bold text-[#2B1B12] hover:brightness-105 disabled:opacity-40"
              >
                <Sparkles className="w-4 h-4" />
                Add ({convertedName || '...'})
              </button>
            </div>
            {suggestions.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {suggestions.map((s) => (
                  <button
                    key={s}
                    type="button"
                    disabled={isLocked}
                    onClick={() => {
                      addRole(s, customPoints);
                      setCustomInput('');
                    }}
                    className="text-xs px-2.5 py-0.5 rounded bg-[#2B1B12] border border-[#C6922C]/35 text-[#F6EFE2] hover:border-[#F3C86A]"
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Selected Active Roles */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {roles.map((r) => (
              <div
                key={r.id}
                className="flex items-center justify-between rounded-xl bg-[#1B100A]/70 px-3.5 py-2.5 border border-[#C6922C]/30"
              >
                <div className="flex items-center gap-2">
                  {(r.isPolice || r.isThief) && <Shield className="w-4 h-4 text-[#F3C86A]" />}
                  <span className="font-semibold text-sm text-[#F6EFE2]">{r.nameMl}</span>
                  {(r.isPolice || r.isThief) && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#C6922C]/20 text-[#F3C86A]">
                      Mandatory
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {r.isPolice || r.isThief ? (
                    <span className="text-xs font-semibold text-[#EDE0C8]/75">±100</span>
                  ) : (
                    <input
                      type="number"
                      min={0}
                      step={50}
                      disabled={isLocked}
                      value={r.points}
                      onChange={(e) => updatePoints(r.id, Number(e.target.value))}
                      className="w-20 rounded border border-[#C6922C]/35 bg-[#2B1B12] px-2 py-0.5 text-xs text-right text-[#F6EFE2]"
                    />
                  )}
                  {!r.isPolice && !r.isThief && (
                    <button
                      type="button"
                      disabled={isLocked}
                      onClick={() => removeRole(r.id)}
                      className="text-rose-400 hover:opacity-75 disabled:opacity-30"
                      aria-label={`Remove ${r.nameMl}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </>
      ) : (
        /* Settings & Timers Tab */
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-1">
          <label className="text-xs space-y-1.5 rounded-xl bg-[#1B100A]/65 p-3 border border-[#C6922C]/25">
            <span className="font-semibold text-[#F3C86A] block">Round Cycles</span>
            <input
              type="number"
              min={1}
              max={10}
              disabled={isLocked}
              value={totalCycles}
              onChange={(e) => setTotalCycles(Math.max(1, Number(e.target.value)))}
              className="w-full rounded-lg border border-[#C6922C]/30 bg-[#2B1B12] px-2.5 py-1.5 text-sm text-[#F6EFE2]"
            />
          </label>
          <label className="text-xs space-y-1.5 rounded-xl bg-[#1B100A]/65 p-3 border border-[#C6922C]/25">
            <span className="font-semibold text-[#F3C86A] block">Police Guess Timer (sec)</span>
            <input
              type="number"
              min={10}
              max={180}
              disabled={isLocked}
              value={settings.policeGuessTimerSec}
              onChange={(e) =>
                setSettings((s) => ({ ...s, policeGuessTimerSec: Number(e.target.value) }))
              }
              className="w-full rounded-lg border border-[#C6922C]/30 bg-[#2B1B12] px-2.5 py-1.5 text-sm text-[#F6EFE2]"
            />
          </label>
          <label className="text-xs space-y-1.5 rounded-xl bg-[#1B100A]/65 p-3 border border-[#C6922C]/25">
            <span className="font-semibold text-[#F3C86A] block">Reveal Timer (sec)</span>
            <input
              type="number"
              min={10}
              max={180}
              disabled={isLocked}
              value={settings.revealTimerSec}
              onChange={(e) =>
                setSettings((s) => ({ ...s, revealTimerSec: Number(e.target.value) }))
              }
              className="w-full rounded-lg border border-[#C6922C]/30 bg-[#2B1B12] px-2.5 py-1.5 text-sm text-[#F6EFE2]"
            />
          </label>
          <label className="text-xs space-y-1.5 rounded-xl bg-[#1B100A]/65 p-3 border border-[#C6922C]/25">
            <span className="font-semibold text-[#F3C86A] block">Discussion Timer (sec)</span>
            <input
              type="number"
              min={0}
              max={180}
              disabled={isLocked}
              value={settings.discussionTimerSec}
              onChange={(e) =>
                setSettings((s) => ({ ...s, discussionTimerSec: Number(e.target.value) }))
              }
              className="w-full rounded-lg border border-[#C6922C]/30 bg-[#2B1B12] px-2.5 py-1.5 text-sm text-[#F6EFE2]"
            />
          </label>
          <label className="text-xs space-y-1.5 rounded-xl bg-[#1B100A]/65 p-3 border border-[#C6922C]/25">
            <span className="font-semibold text-[#F3C86A] block">Reconnect Grace (sec)</span>
            <input
              type="number"
              min={15}
              max={300}
              disabled={isLocked}
              value={settings.reconnectGraceSec}
              onChange={(e) =>
                setSettings((s) => ({ ...s, reconnectGraceSec: Number(e.target.value) }))
              }
              className="w-full rounded-lg border border-[#C6922C]/30 bg-[#2B1B12] px-2.5 py-1.5 text-sm text-[#F6EFE2]"
            />
          </label>
          <label className="flex items-center gap-2.5 text-xs rounded-xl bg-[#1B100A]/65 p-3 border border-[#C6922C]/25 cursor-pointer">
            <input
              type="checkbox"
              disabled={isLocked}
              checked={settings.autoReveal}
              onChange={(e) =>
                setSettings((s) => ({ ...s, autoReveal: e.target.checked }))
              }
              className="accent-[#C6922C]"
            />
            <span className="font-semibold text-[#F6EFE2]">Auto-Reveal on Timer Expiry</span>
          </label>
        </div>
      )}

      {!roleValidation.ok && (
        <p className="text-xs font-medium text-rose-400">{roleValidation.error}</p>
      )}

      <button
        type="button"
        disabled={!roleValidation.ok || isLocked}
        onClick={() => onSaveConfig({ roles, totalCycles, settings })}
        className="w-full rounded-xl bg-gradient-to-b from-[#4A2E1B] to-[#341E10] border border-[#C6922C]/60 py-2.5 text-sm font-bold text-[#F6EFE2] hover:brightness-110 disabled:opacity-40"
      >
        Save Game Configuration
      </button>
    </section>
  );
}
