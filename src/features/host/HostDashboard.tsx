import { useMemo, useState } from 'react';
import { Plus, Trash2, Shield, Sparkles, Settings2, Crown, Users } from 'lucide-react';
import { convertManglishToMalayalam, getMalayalamSuggestions } from '@/lib/i18n/manglish';
import { validateGameRoles } from '@/lib/game/stateMachine';
import { CharacterIllustration } from '@/features/characters/CharacterIllustration';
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
    <section className="ruled-paper rounded-2xl border border-[#E5DAC2] p-5 pl-11 space-y-4 text-[#1E3A8A]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E3A8A]/15 pb-3">
        <div className="flex items-center gap-2">
          <Settings2 className="w-5 h-5 text-[#B91C1C]" />
          <h2 className="text-lg font-bold text-[#1E3A8A]" style={{ fontFamily: 'var(--font-display)' }}>
            Host Dashboard
          </h2>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('characters')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
              activeTab === 'characters'
                ? 'bg-[#1E3A8A] text-white'
                : 'bg-[#FAF5E8] border border-[#1E3A8A]/25 text-[#1E3A8A]'
            }`}
          >
            Characters ({roles.length}/{activePlayerCount})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
              activeTab === 'settings'
                ? 'bg-[#1E3A8A] text-white'
                : 'bg-[#FAF5E8] border border-[#1E3A8A]/25 text-[#1E3A8A]'
            }`}
          >
            Settings & Timers
          </button>
        </div>
      </div>

      {activeTab === 'characters' ? (
        <>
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
                      ? 'marigold-button'
                      : 'bg-[#FAF5E8] text-[#1E3A8A] border border-[#E5DAC2]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {PRESET_ROLES.filter((p) => p.category === activeCategory).map((preset) => {
                const alreadyAdded = roles.some((r) => r.nameMl === preset.nameMl);
                return (
                  <button
                    key={preset.nameMl}
                    type="button"
                    disabled={alreadyAdded || isLocked}
                    onClick={() => addRole(preset.nameMl, preset.defaultPoints)}
                    className="flex flex-col items-center gap-1 p-2.5 rounded-xl text-xs font-semibold bg-[#FAF5E8] border border-[#1E3A8A]/25 text-[#1E3A8A] hover:bg-[#1E3A8A] hover:text-white disabled:opacity-40 transition"
                  >
                    <CharacterIllustration roleId={preset.nameEn} roleName={preset.nameMl} size="md" />
                    <span className="inline-flex items-center gap-1 font-bold">
                      <Plus className="w-3 h-3" />
                      {preset.nameMl} ({preset.defaultPoints})
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-xl bg-[#FAF5E8] p-3.5 border border-[#E5DAC2] space-y-2">
            <label className="block text-xs font-bold text-[#1E3A8A]">
              Add Custom Character (Manglish → Malayalam)
            </label>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={customInput}
                disabled={isLocked}
                onChange={(e) => setCustomInput(e.target.value)}
                placeholder="e.g. Raja, Manthri, Sainikan..."
                className="flex-1 min-w-[180px] rounded-lg border border-[#1E3A8A]/25 bg-white px-3 py-1.5 text-sm text-[#1E3A8A]"
              />
              <input
                type="number"
                min={0}
                step={50}
                disabled={isLocked}
                value={customPoints}
                onChange={(e) => setCustomPoints(Number(e.target.value))}
                className="w-24 rounded-lg border border-[#1E3A8A]/25 bg-white px-2.5 py-1.5 text-sm text-[#1E3A8A]"
                aria-label="Character Points"
              />
              <button
                type="button"
                disabled={!convertedName || isLocked}
                onClick={() => {
                  addRole(convertedName, customPoints);
                  setCustomInput('');
                }}
                className="marigold-button inline-flex items-center gap-1 rounded-lg px-3.5 py-1.5 text-sm font-bold disabled:opacity-40"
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
                    className="text-xs px-2.5 py-0.5 rounded bg-white border border-[#1E3A8A]/25 text-[#1E3A8A] hover:bg-[#1E3A8A] hover:text-white"
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {roles.map((r) => (
              <div
                key={r.id}
                className="flex items-center justify-between rounded-xl bg-[#FAF5E8] px-3.5 py-2.5 border border-[#E5DAC2]"
              >
                <div className="flex items-center gap-2">
                  {(r.isPolice || r.isThief) && <Shield className="w-4 h-4 text-[#B91C1C]" />}
                  <span className="font-bold text-sm text-[#1E3A8A]">{r.nameMl}</span>
                  {(r.isPolice || r.isThief) && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#B91C1C]/10 text-[#B91C1C] font-semibold">
                      Mandatory
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {r.isPolice || r.isThief ? (
                    <span className="text-xs font-semibold text-[#3B5998]">±100</span>
                  ) : (
                    <input
                      type="number"
                      min={0}
                      step={50}
                      disabled={isLocked}
                      value={r.points}
                      onChange={(e) => updatePoints(r.id, Number(e.target.value))}
                      className="w-20 rounded border border-[#1E3A8A]/25 bg-white px-2 py-0.5 text-xs text-right text-[#1E3A8A]"
                    />
                  )}
                  {!r.isPolice && !r.isThief && (
                    <button
                      type="button"
                      disabled={isLocked}
                      onClick={() => removeRole(r.id)}
                      className="text-[#B91C1C] hover:opacity-75 disabled:opacity-30"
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
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-1">
          <label className="text-xs space-y-1.5 rounded-xl bg-[#FAF5E8] p-3 border border-[#E5DAC2]">
            <span className="font-bold text-[#1E3A8A] block">Round Cycles</span>
            <input
              type="number"
              min={1}
              max={10}
              disabled={isLocked}
              value={totalCycles}
              onChange={(e) => setTotalCycles(Math.max(1, Number(e.target.value)))}
              className="w-full rounded-lg border border-[#1E3A8A]/25 bg-white px-2.5 py-1.5 text-sm text-[#1E3A8A]"
            />
          </label>
          <label className="text-xs space-y-1.5 rounded-xl bg-[#FAF5E8] p-3 border border-[#E5DAC2]">
            <span className="font-bold text-[#1E3A8A] block">Police Guess Timer (sec)</span>
            <input
              type="number"
              min={10}
              max={180}
              disabled={isLocked}
              value={settings.policeGuessTimerSec}
              onChange={(e) =>
                setSettings((s) => ({ ...s, policeGuessTimerSec: Number(e.target.value) }))
              }
              className="w-full rounded-lg border border-[#1E3A8A]/25 bg-white px-2.5 py-1.5 text-sm text-[#1E3A8A]"
            />
          </label>
          <label className="text-xs space-y-1.5 rounded-xl bg-[#FAF5E8] p-3 border border-[#E5DAC2]">
            <span className="font-bold text-[#1E3A8A] block">Reveal Timer (sec)</span>
            <input
              type="number"
              min={10}
              max={180}
              disabled={isLocked}
              value={settings.revealTimerSec}
              onChange={(e) =>
                setSettings((s) => ({ ...s, revealTimerSec: Number(e.target.value) }))
              }
              className="w-full rounded-lg border border-[#1E3A8A]/25 bg-white px-2.5 py-1.5 text-sm text-[#1E3A8A]"
            />
          </label>
          <label className="text-xs space-y-1.5 rounded-xl bg-[#FAF5E8] p-3 border border-[#E5DAC2]">
            <span className="font-bold text-[#1E3A8A] block">Discussion Timer (sec)</span>
            <input
              type="number"
              min={0}
              max={180}
              disabled={isLocked}
              value={settings.discussionTimerSec}
              onChange={(e) =>
                setSettings((s) => ({ ...s, discussionTimerSec: Number(e.target.value) }))
              }
              className="w-full rounded-lg border border-[#1E3A8A]/25 bg-white px-2.5 py-1.5 text-sm text-[#1E3A8A]"
            />
          </label>
          <label className="text-xs space-y-1.5 rounded-xl bg-[#FAF5E8] p-3 border border-[#E5DAC2]">
            <span className="font-bold text-[#1E3A8A] block">Reconnect Grace (sec)</span>
            <input
              type="number"
              min={15}
              max={300}
              disabled={isLocked}
              value={settings.reconnectGraceSec}
              onChange={(e) =>
                setSettings((s) => ({ ...s, reconnectGraceSec: Number(e.target.value) }))
              }
              className="w-full rounded-lg border border-[#1E3A8A]/25 bg-white px-2.5 py-1.5 text-sm text-[#1E3A8A]"
            />
          </label>
          <label className="flex items-center gap-2.5 text-xs rounded-xl bg-[#FAF5E8] p-3 border border-[#E5DAC2] cursor-pointer">
            <input
              type="checkbox"
              disabled={isLocked}
              checked={settings.autoReveal}
              onChange={(e) =>
                setSettings((s) => ({ ...s, autoReveal: e.target.checked }))
              }
              className="accent-[#1E3A8A]"
            />
            <span className="font-bold text-[#1E3A8A]">Auto-Reveal on Timer Expiry</span>
          </label>
        </div>
      )}

      {!roleValidation.ok && (
        <p className="text-xs font-semibold text-[#B91C1C]">{roleValidation.error}</p>
      )}

      <button
        type="button"
        disabled={!roleValidation.ok || isLocked}
        onClick={() => onSaveConfig({ roles, totalCycles, settings })}
        className="ink-button w-full rounded-xl py-2.5 text-sm font-bold disabled:opacity-40"
      >
        Save Game Configuration
      </button>
    </section>
  );
}
