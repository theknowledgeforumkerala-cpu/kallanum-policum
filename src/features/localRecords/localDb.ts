export const LOCAL_DB_NAME = 'kallanum_policum_local';
export const LOCAL_DB_VERSION = 1;
export const PREFERENCES_STORAGE_KEY = 'kp_player_preferences_v1';

export type ActivityEventKind =
  | 'player_joined'
  | 'player_left'
  | 'player_disconnected'
  | 'player_reconnecting'
  | 'player_reconnected'
  | 'host_changed'
  | 'room_closed';

export interface ActivityNotificationRecord {
  id: string;
  roomCode: string;
  kind: ActivityEventKind;
  message: string;
  createdAt: string;
  seen: boolean;
}

export interface ChatReadStateRecord {
  roomId: string;
  lastReadMessageId: string | null;
  lastReadAt: string;
}

export interface MatchStandingEntry {
  memberId: string;
  displayName: string;
  totalPoints: number;
  rank: number;
  isWinner: boolean;
  isRemoved: boolean;
  revealedRoles: string[]; // Publicly revealed roles only
}

export interface CompletedMatchRecord {
  matchId: string; // Unique gameId
  roomCode: string;
  roomName: string;
  completedAt: string;
  durationSec: number | null;
  localMemberId: string;
  localPlayerName: string;
  localRank: number;
  localPoints: number;
  localWon: boolean;
  localPoliceCorrect: number;
  localPoliceWrong: number;
  localThiefEscapes: number;
  winnerNames: string[];
  standings: MatchStandingEntry[];
  earnedTitles: string[];
  unlockedAchievementIds: string[];
}

export interface PlayerStatistics {
  id: 'default';
  matchesPlayed: number;
  matchesWon: number;
  totalPoints: number;
  successfulPoliceGuesses: number;
  successfulThiefEscapes: number;
  winRate: number;
  bestWinStreak: number;
  currentWinStreak: number;
  updatedAt: string;
}

export interface UnlockedAchievement {
  id: string;
  name: string;
  description: string;
  conditionText: string;
  unlockedAt: string;
}

export interface EarnedTitleRecord {
  id: string;
  title: string;
  matchId: string;
  earnedAt: string;
}

export interface PlayerPreferences {
  lastDisplayName: string;
  recordsBannerDismissed?: boolean;
}

export const DEFAULT_STATISTICS: PlayerStatistics = {
  id: 'default',
  matchesPlayed: 0,
  matchesWon: 0,
  totalPoints: 0,
  successfulPoliceGuesses: 0,
  successfulThiefEscapes: 0,
  winRate: 0,
  bestWinStreak: 0,
  currentWinStreak: 0,
  updatedAt: new Date(0).toISOString(),
};

const STORE_NAMES = [
  'activity_notifications',
  'chat_read_states',
  'completed_matches',
  'player_statistics',
  'achievements',
  'earned_titles',
] as const;

type StoreName = (typeof STORE_NAMES)[number];

class LocalPlayerDatabase {
  private dbPromise: Promise<IDBDatabase | null> | null = null;
  private memoryFallback = new Map<StoreName, Map<string, unknown>>();

  constructor() {
    for (const name of STORE_NAMES) {
      this.memoryFallback.set(name, new Map());
    }
  }

  private getStoreKey(store: StoreName, value: Record<string, unknown>): string {
    if (store === 'chat_read_states') return String(value.roomId ?? '');
    if (store === 'completed_matches') return String(value.matchId ?? '');
    return String(value.id ?? '');
  }

  private openDb(): Promise<IDBDatabase | null> {
    if (typeof indexedDB === 'undefined') {
      return Promise.resolve(null);
    }
    if (this.dbPromise) return this.dbPromise;

    this.dbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(LOCAL_DB_NAME, LOCAL_DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('activity_notifications')) {
            const s = db.createObjectStore('activity_notifications', { keyPath: 'id' });
            s.createIndex('roomCode', 'roomCode', { unique: false });
            s.createIndex('createdAt', 'createdAt', { unique: false });
          }
          if (!db.objectStoreNames.contains('chat_read_states')) {
            db.createObjectStore('chat_read_states', { keyPath: 'roomId' });
          }
          if (!db.objectStoreNames.contains('completed_matches')) {
            const s = db.createObjectStore('completed_matches', { keyPath: 'matchId' });
            s.createIndex('completedAt', 'completedAt', { unique: false });
          }
          if (!db.objectStoreNames.contains('player_statistics')) {
            db.createObjectStore('player_statistics', { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains('achievements')) {
            db.createObjectStore('achievements', { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains('earned_titles')) {
            const s = db.createObjectStore('earned_titles', { keyPath: 'id' });
            s.createIndex('matchId', 'matchId', { unique: false });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
        req.onblocked = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    return this.dbPromise;
  }

  private async withStore<T>(
    storeName: StoreName,
    mode: IDBTransactionMode,
    fn: (store: IDBObjectStore) => IDBRequest<T>
  ): Promise<T | null> {
    const db = await this.openDb();
    if (!db) return null;
    try {
      return await new Promise<T | null>((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        const req = fn(store);
        req.onsuccess = () => resolve(req.result ?? null);
        req.onerror = () => reject(req.error);
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'QuotaExceededError') {
        await this.pruneOldRecords();
      }
      return null;
    }
  }

  private async pruneOldRecords(): Promise<void> {
    const notifs = await this.getAll<ActivityNotificationRecord>('activity_notifications');
    if (notifs.length > 40) {
      const sorted = [...notifs].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      for (const old of sorted.slice(0, notifs.length - 40)) {
        await this.delete('activity_notifications', old.id);
      }
    }
    const matches = await this.getAll<CompletedMatchRecord>('completed_matches');
    if (matches.length > 50) {
      const sorted = [...matches].sort((a, b) => a.completedAt.localeCompare(b.completedAt));
      for (const old of sorted.slice(0, matches.length - 50)) {
        await this.delete('completed_matches', old.matchId);
      }
    }
  }

  async get<T>(storeName: StoreName, key: string): Promise<T | null> {
    const db = await this.openDb();
    if (!db) {
      return (this.memoryFallback.get(storeName)?.get(key) as T | undefined) ?? null;
    }
    return this.withStore<T>(storeName, 'readonly', (s) => s.get(key));
  }

  async getAll<T>(storeName: StoreName): Promise<T[]> {
    const db = await this.openDb();
    if (!db) {
      return Array.from(this.memoryFallback.get(storeName)?.values() ?? []) as T[];
    }
    const res = await this.withStore<T[]>(storeName, 'readonly', (s) => s.getAll());
    return Array.isArray(res) ? res : [];
  }

  async put<T extends Record<string, unknown>>(storeName: StoreName, value: T): Promise<void> {
    const key = this.getStoreKey(storeName, value);
    this.memoryFallback.get(storeName)?.set(key, value);
    await this.withStore(storeName, 'readwrite', (s) => s.put(value));
  }

  async delete(storeName: StoreName, key: string): Promise<void> {
    this.memoryFallback.get(storeName)?.delete(key);
    await this.withStore(storeName, 'readwrite', (s) => s.delete(key));
  }

  async clearAllForTests(): Promise<void> {
    for (const name of STORE_NAMES) {
      this.memoryFallback.get(name)?.clear();
      await this.withStore(name, 'readwrite', (s) => s.clear());
    }
  }

  // Domain helpers
  async getMatch(matchId: string): Promise<CompletedMatchRecord | null> {
    return this.get<CompletedMatchRecord>('completed_matches', matchId);
  }

  async getAllMatches(): Promise<CompletedMatchRecord[]> {
    const all = await this.getAll<CompletedMatchRecord>('completed_matches');
    return all
      .filter((m) => m && typeof m.matchId === 'string' && Array.isArray(m.standings))
      .sort((a, b) => b.completedAt.localeCompare(a.completedAt));
  }

  async getStatistics(): Promise<PlayerStatistics> {
    const stored = await this.get<PlayerStatistics>('player_statistics', 'default');
    if (!stored || typeof stored.matchesPlayed !== 'number') {
      return { ...DEFAULT_STATISTICS };
    }
    return stored;
  }

  async getAchievements(): Promise<UnlockedAchievement[]> {
    const all = await this.getAll<UnlockedAchievement>('achievements');
    return all.filter((a) => a && typeof a.id === 'string');
  }

  async getEarnedTitles(): Promise<EarnedTitleRecord[]> {
    const all = await this.getAll<EarnedTitleRecord>('earned_titles');
    return all
      .filter((t) => t && typeof t.id === 'string')
      .sort((a, b) => b.earnedAt.localeCompare(a.earnedAt));
  }

  async getChatReadState(roomId: string): Promise<ChatReadStateRecord | null> {
    return this.get<ChatReadStateRecord>('chat_read_states', roomId);
  }

  async saveChatReadState(state: ChatReadStateRecord): Promise<void> {
    await this.put('chat_read_states', state as unknown as Record<string, unknown>);
  }

  async getActivityNotifications(roomCode?: string): Promise<ActivityNotificationRecord[]> {
    const all = await this.getAll<ActivityNotificationRecord>('activity_notifications');
    return all
      .filter((n) => n && typeof n.id === 'string' && (!roomCode || n.roomCode === roomCode))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 40);
  }

  async saveActivityNotification(item: ActivityNotificationRecord): Promise<void> {
    const existing = await this.get<ActivityNotificationRecord>('activity_notifications', item.id);
    if (existing) return;
    await this.put('activity_notifications', item as unknown as Record<string, unknown>);
  }
}

export const localDb = new LocalPlayerDatabase();

export function readPlayerPreferences(): PlayerPreferences {
  try {
    if (typeof localStorage === 'undefined' || typeof localStorage.getItem !== 'function') {
      return { lastDisplayName: '' };
    }
    const raw = localStorage.getItem(PREFERENCES_STORAGE_KEY);
    if (!raw) return { lastDisplayName: '' };
    const parsed = JSON.parse(raw) as Partial<PlayerPreferences>;
    return {
      lastDisplayName: typeof parsed.lastDisplayName === 'string' ? parsed.lastDisplayName : '',
      recordsBannerDismissed: Boolean(parsed.recordsBannerDismissed),
    };
  } catch {
    return { lastDisplayName: '' };
  }
}

export function writePlayerPreferences(patch: Partial<PlayerPreferences>): void {
  try {
    if (typeof localStorage === 'undefined' || typeof localStorage.setItem !== 'function') return;
    const current = readPlayerPreferences();
    localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({ ...current, ...patch }));
  } catch {
    // Ignore quota or private-mode localStorage errors
  }
}
