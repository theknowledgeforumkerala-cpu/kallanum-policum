import { useState, type ChangeEvent } from 'react';
import { Camera, Trash2, CheckCircle2, ScanFace } from 'lucide-react';

interface SelfieAvatarStudioProps {
  displayName: string;
  avatarUrl: string | null;
  onSaveAvatar: (dataUrl: string | null) => void;
}

export function SelfieAvatarStudio({
  displayName,
  avatarUrl,
  onSaveAvatar,
}: SelfieAvatarStudioProps) {
  const [consent, setConsent] = useState(false);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !consent) return;

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onSaveAvatar(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="rounded-xl border border-[#C6922C]/30 bg-[#1B100A]/55 p-4 space-y-3 text-[#F6EFE2]">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold text-[#F6EFE2] flex items-center gap-2">
          <ScanFace className="w-4 h-4 text-[#F3C86A]" />
          3D Face Avatar (Selfie Avatar)
        </h3>
        {avatarUrl && (
          <button
            type="button"
            onClick={() => onSaveAvatar(null)}
            className="inline-flex items-center gap-1 text-xs text-[#F3C86A] hover:underline"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Delete
          </button>
        )}
      </div>

      <div className="flex items-center gap-4">
        <div className="relative shrink-0">
          <div className="w-16 h-16 rounded-full border-2 border-[#F3C86A] bg-[#3E271A] shadow-[0_0_16px_rgba(243,200,106,0.35)] overflow-hidden flex items-center justify-center">
            {avatarUrl ? (
              <img src={avatarUrl} alt={displayName} className="w-full h-full object-cover" />
            ) : (
              <span className="text-xl font-bold text-[#F3C86A]">
                {displayName.slice(0, 1).toUpperCase() || 'K'}
              </span>
            )}
          </div>
          <span className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-[#2B1B12] border border-[#F3C86A]/70 flex items-center justify-center">
            <Camera className="w-3 h-3 text-[#F3C86A]" />
          </span>
        </div>

        <div className="space-y-2.5 flex-1">
          <label className="flex items-start gap-2 text-xs text-[#EDE0C8]/90 cursor-pointer leading-snug">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
              className="mt-0.5 accent-[#C6922C]"
            />
            <span>I consent to using my selfie to generate my 3D game avatar.</span>
          </label>

          <label
            className={`w-full inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition ${
              consent
                ? 'bg-gradient-to-b from-[#F3DC9B] to-[#C6922C] text-[#2B1B12] cursor-pointer shadow hover:brightness-105'
                : 'bg-[#EDE0C8]/85 text-[#2B1B12]/70 cursor-not-allowed'
            }`}
          >
            <Camera className="w-4 h-4" />
            Upload Selfie
            <input
              type="file"
              accept="image/*"
              disabled={!consent}
              onChange={handleFileChange}
              className="hidden"
            />
          </label>
          {avatarUrl && (
            <span className="inline-flex items-center gap-1 text-xs text-emerald-400 font-semibold">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Avatar Ready
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
