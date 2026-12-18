import { useState } from 'react';
import {
  Bell,
  Crown,
  DoorClosed,
  LogOut,
  RefreshCw,
  UserPlus,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import type {
  ActivityEventKind,
  ActivityNotificationRecord,
} from '@/features/localRecords/localDb';

function ActivityIcon({ kind }: { kind: ActivityEventKind }) {
  const cls = 'w-3.5 h-3.5 shrink-0';
  switch (kind) {
    case 'player_joined':
      return <UserPlus className={`${cls} text-[#2F6F73]`} />;
    case 'player_left':
      return <LogOut className={`${cls} text-[#B84A39]`} />;
    case 'player_disconnected':
      return <WifiOff className={`${cls} text-[#B84A39]`} />;
    case 'player_reconnecting':
      return <RefreshCw className={`${cls} text-[#C9972C] animate-spin`} />;
    case 'player_reconnected':
      return <Wifi className={`${cls} text-[#2F6F73]`} />;
    case 'host_changed':
      return <Crown className={`${cls} text-[#C9972C]`} />;
    case 'room_closed':
      return <DoorClosed className={`${cls} text-[#B84A39]`} />;
  }
}

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

interface ActivityNotificationsBarProps {
  toasts: ActivityNotificationRecord[];
  history: ActivityNotificationRecord[];
  onDismissToast: (id: string) => void;
}

export function ActivityNotificationsBar({
  toasts,
  history,
  onDismissToast,
}: ActivityNotificationsBarProps) {
  const [open, setOpen] = useState(false);

  return (
    <>
      {/* Subtle floating toast pills */}
      {toasts.length > 0 && (
        <div
          className="fixed top-14 right-3 z-40 flex flex-col gap-1.5 max-w-xs pointer-events-none"
          aria-live="polite"
        >
          {toasts.map((t) => (
            <div
              key={t.id}
              className="pointer-events-auto flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#FFFDF7]/95 backdrop-blur border border-[#1F2D3D]/15 shadow-md text-xs text-[#1F2D3D] animate-page"
            >
              <ActivityIcon kind={t.kind} />
              <span className="font-semibold truncate">{t.message}</span>
              <span className="text-[10px] text-[#7A828C] shrink-0">{formatTime(t.createdAt)}</span>
              <button
                type="button"
                onClick={() => onDismissToast(t.id)}
                className="text-[#7A828C] hover:text-[#1F2D3D]"
                aria-label="Dismiss notification"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Compact room activity bell button + popover */}
      <div className="relative">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="p-2 rounded-full border border-[#1F2D3D]/15 bg-[#FFFDF7] text-[#1F2D3D] hover:bg-[#EFECE3] transition-colors relative"
          title="Room Activity"
          aria-label="Room Activity"
        >
          <Bell className="w-4 h-4" />
          {history.length > 0 && (
            <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-[#2F6F73]" />
          )}
        </button>

        {open && (
          <div className="absolute right-0 mt-2 w-72 rounded-2xl bg-[#FFFDF7] border border-[#1F2D3D]/15 shadow-xl z-50 p-3">
            <div className="flex items-center justify-between pb-2 mb-2 border-b border-[#1F2D3D]/10">
              <span className="text-xs font-extrabold uppercase tracking-wider text-[#1F2D3D]">
                Recent Activity
              </span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="text-[#7A828C] hover:text-[#1F2D3D]"
                aria-label="Close activity list"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            {history.length === 0 ? (
              <p className="text-xs text-[#7A828C] py-3 text-center">No recent activity yet.</p>
            ) : (
              <div className="max-h-56 overflow-y-auto space-y-1.5">
                {history.slice(0, 15).map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-xl bg-[#F7F1E1]/70 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <ActivityIcon kind={item.kind} />
                      <span className="text-[#1F2D3D] truncate">{item.message}</span>
                    </div>
                    <span className="text-[10px] text-[#7A828C] shrink-0">
                      {formatTime(item.createdAt)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </>
  );
}
