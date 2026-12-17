import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Camera, Trash2, CheckCircle2, ScanFace, ImagePlus, Aperture, X } from 'lucide-react';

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
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopCamera = () => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    setCameraOpen(false);
  };

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        for (const track of streamRef.current.getTracks()) {
          track.stop();
        }
      }
    };
  }, []);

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

  const openLiveCamera = async () => {
    if (!consent) return;
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Live camera not supported in this browser. Use Upload / Gallery.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 640 } },
      });
      streamRef.current = stream;
      setCameraOpen(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      });
    } catch {
      setCameraError('Camera permission denied or unavailable.');
    }
  };

  const capturePhoto = () => {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement('canvas');
    const size = Math.min(video.videoWidth || 480, video.videoHeight || 480);
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const sx = ((video.videoWidth || size) - size) / 2;
    const sy = ((video.videoHeight || size) - size) / 2;
    ctx.drawImage(video, sx, sy, size, size, 0, 0, size, size);
    onSaveAvatar(canvas.toDataURL('image/jpeg', 0.85));
    stopCamera();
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

          <div className="flex flex-wrap gap-2">
            {/* Native Camera + Gallery picker on mobile/desktop */}
            <label
              className={`flex-1 min-w-[130px] inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition ${
                consent
                  ? 'bg-gradient-to-b from-[#F3DC9B] to-[#C6922C] text-[#2B1B12] cursor-pointer shadow hover:brightness-105'
                  : 'bg-[#EDE0C8]/85 text-[#2B1B12]/70 cursor-not-allowed'
              }`}
            >
              <ImagePlus className="w-4 h-4" />
              Camera / Gallery
              <input
                type="file"
                accept="image/*"
                disabled={!consent}
                onChange={handleFileChange}
                className="hidden"
              />
            </label>

            {/* Live Webcam / Front-Camera Capture */}
            <button
              type="button"
              disabled={!consent}
              onClick={openLiveCamera}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#C6922C]/50 bg-[#2B1B12] px-3 py-2 text-xs font-bold text-[#F3C86A] hover:border-[#F3C86A] disabled:opacity-40"
            >
              <Camera className="w-4 h-4" />
              Take Photo
            </button>
          </div>

          {cameraError && <p className="text-[11px] text-rose-400">{cameraError}</p>}

          {avatarUrl && (
            <span className="inline-flex items-center gap-1 text-xs text-emerald-400 font-semibold">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Avatar Ready
            </span>
          )}
        </div>
      </div>

      {cameraOpen && (
        <div className="rounded-xl border border-[#F3C86A]/50 bg-[#2B1B12] p-3 space-y-2.5 animate-fade-slide">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="w-full max-h-56 rounded-lg object-cover bg-black"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={stopCamera}
              className="inline-flex items-center gap-1 rounded-lg border border-[#C6922C]/40 px-3 py-1.5 text-xs font-semibold text-[#EDE0C8]"
            >
              <X className="w-3.5 h-3.5" />
              Cancel
            </button>
            <button
              type="button"
              onClick={capturePhoto}
              className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-b from-[#F3C86A] to-[#C6922C] px-4 py-1.5 text-xs font-bold text-[#2B1B12]"
            >
              <Aperture className="w-4 h-4" />
              Capture Selfie
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
