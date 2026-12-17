import { Loader2 } from 'lucide-react';

export function ButtonSpinner({ label }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-2">
      <Loader2 className="w-4 h-4 animate-spin" />
      {label && <span>{label}</span>}
    </span>
  );
}

export function RoomSkeleton() {
  return (
    <div className="space-y-4 animate-fade-slide" aria-label="Loading room...">
      <div className="rounded-2xl border border-[#C6922C]/30 bg-[#2B1B12]/80 p-4 space-y-3">
        <div className="h-4 w-40 rounded bg-[#C6922C]/25 animate-pulse" />
        <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2.5">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="h-20 rounded-xl border border-[#C6922C]/20 bg-[#1B100A]/60 animate-pulse"
            />
          ))}
        </div>
      </div>
      <div className="rounded-2xl border border-[#C6922C]/30 bg-[#2B1B12]/80 p-5 space-y-3">
        <div className="h-5 w-48 rounded bg-[#C6922C]/25 animate-pulse" />
        <div className="h-24 rounded-xl bg-[#1B100A]/60 animate-pulse" />
      </div>
    </div>
  );
}
