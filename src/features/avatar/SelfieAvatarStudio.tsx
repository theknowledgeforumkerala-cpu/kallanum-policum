import { useState, type ChangeEvent } from 'react';
import { Trash2, CheckCircle2, ScanFace, ImagePlus } from 'lucide-react';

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
    <div className="ruled-paper rounded-2xl border border-[#E5DAC2] p-4 pl-11 space-y-3 text-[#1E3A8A]">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold text-[#1E3A8A] flex items-center gap-2">
          <ScanFace className="w-4 h-4 text-[#B91C1C]" />
          3D Face Avatar (Selfie Avatar)
        </h3>
        {avatarUrl && (
          <button
            type="button"
            onClick={() => onSaveAvatar(null)}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#B91C1C] hover:underline"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Delete
          </button>
        )}
      </div>

      <div className="flex items-center gap-4">
        <div className="relative shrink-0">
          <div className="w-16 h-16 rounded-full border-2 border-[#1E3A8A] bg-[#FAF5E8] shadow-sm overflow-hidden flex items-center justify-center">
            {avatarUrl ? (
              <img src={avatarUrl} alt={displayName} className="w-full h-full object-cover" />
            ) : (
              <span className="text-xl font-bold text-[#1E3A8A]" style={{ fontFamily: 'var(--font-hand)' }}>
                {displayName.slice(0, 1).toUpperCase() || 'K'}
              </span>
            )}
          </div>
          <span className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-[#FFFDF7] border border-[#1E3A8A] flex items-center justify-center">
            <ImagePlus className="w-3 h-3 text-[#1E3A8A]" />
          </span>
        </div>

        <div className="space-y-2.5 flex-1">
          <label className="flex items-start gap-2 text-xs text-[#3B5998] cursor-pointer leading-snug">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
              className="mt-0.5 accent-[#1E3A8A]"
            />
            <span>I consent to using my selfie to generate my 3D game avatar.</span>
          </label>

          <div className="flex flex-wrap gap-2">
            <label
              className={`flex-1 min-w-[130px] inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition ${
                consent
                  ? 'marigold-button cursor-pointer hover:brightness-105'
                  : 'bg-[#E5DAC2] text-[#3B5998]/60 cursor-not-allowed'
              }`}
            >
              <ImagePlus className="w-4 h-4" />
              Upload Photo
              <input
                type="file"
                accept="image/*"
                disabled={!consent}
                onChange={handleFileChange}
                className="hidden"
              />
            </label>
          </div>

          {avatarUrl && (
            <span className="inline-flex items-center gap-1 text-xs text-emerald-700 font-semibold">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Avatar Ready
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
