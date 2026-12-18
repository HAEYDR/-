import React, { useEffect, useRef, useState } from 'react';
import { Camera, Check, Trash2, Upload, X } from 'lucide-react';
import type { AppLang } from '../i18n/translations';
import { renderCroppedAvatarDataUrl, validateImageFile } from '../lib/image-compression';

interface AvatarEditorModalProps {
  open: boolean;
  lang: AppLang;
  hasExistingAvatar: boolean;
  onSave: (dataUrl: string) => Promise<void>;
  onDelete: () => Promise<void>;
  onClose: () => void;
}

export const AvatarEditorModal: React.FC<AvatarEditorModalProps> = ({
  open,
  lang,
  hasExistingAvatar,
  onSave,
  onDelete,
  onClose,
}) => {
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offsetX, setOffsetX] = useState(0);
  const [offsetY, setOffsetY] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const stopCamera = () => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) track.stop();
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    if (!open) {
      stopCamera();
      setSourceUrl(null);
      setZoom(1);
      setOffsetX(0);
      setOffsetY(0);
      setError(null);
    }
    return () => stopCamera();
  }, [open]);

  if (!open) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const err = validateImageFile(file);
    if (err) {
      setError(err);
      return;
    }
    setError(null);
    stopCamera();
    const reader = new FileReader();
    reader.onload = () => {
      setSourceUrl(String(reader.result));
      setZoom(1);
      setOffsetX(0);
      setOffsetY(0);
    };
    reader.readAsDataURL(file);
  };

  const handleStartCamera = async () => {
    setError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setError(
        lang === 'ar'
          ? 'الكاميرا غير مدعومة في هذا المتصفح.'
          : 'Camera capture is not supported in this browser.',
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 640 } },
      });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      }, 60);
    } catch {
      setError(
        lang === 'ar'
          ? 'تعذر الوصول إلى الكاميرا. تحقق من أذونات المتصفح.'
          : 'Unable to access camera. Check browser permissions.',
      );
    }
  };

  const handleCapturePhoto = () => {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 640;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    setSourceUrl(canvas.toDataURL('image/jpeg', 0.92));
    stopCamera();
  };

  const handleSave = async () => {
    if (!sourceUrl) return;
    setSaving(true);
    setError(null);
    try {
      const compressed = await renderCroppedAvatarDataUrl(sourceUrl, {
        zoom,
        offsetX,
        offsetY,
        outputSize: 400,
      });
      await onSave(compressed.dataUrl);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save avatar.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    setSaving(true);
    setError(null);
    try {
      await onDelete();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove avatar.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
      <div className="w-full max-w-lg max-h-[90dvh] flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-5 py-4 shrink-0">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {lang === 'ar' ? 'تعديل الصورة الشخصية' : 'Edit Profile Photo'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          <div className="flex flex-wrap gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 transition"
            >
              <Upload className="h-4 w-4" />
              <span>{lang === 'ar' ? 'رفع صورة من الجهاز' : 'Upload Photo'}</span>
            </button>
            <button
              type="button"
              onClick={handleStartCamera}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            >
              <Camera className="h-4 w-4" />
              <span>{lang === 'ar' ? 'التقاط بالكاميرا' : 'Take Photo'}</span>
            </button>
            {hasExistingAvatar && (
              <button
                type="button"
                disabled={saving}
                onClick={handleDelete}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 dark:border-rose-800 px-3 py-2 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{lang === 'ar' ? 'حذف واستعادة الافتراضية' : 'Reset to Default'}</span>
              </button>
            )}
          </div>

          {error && (
            <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-400">
              {error}
            </div>
          )}

          {cameraActive && (
            <div className="space-y-3 text-center">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="mx-auto h-64 w-64 rounded-full object-cover border-2 border-emerald-500 bg-black"
              />
              <button
                type="button"
                onClick={handleCapturePhoto}
                className="rounded-lg bg-emerald-600 px-5 py-2 text-sm font-semibold text-white"
              >
                {lang === 'ar' ? 'التقاط الصورة الآن' : 'Capture'}
              </button>
            </div>
          )}

          {sourceUrl && !cameraActive && (
            <div className="space-y-4">
              <div className="mx-auto h-52 w-52 overflow-hidden rounded-full border-2 border-emerald-500 bg-slate-950 relative flex items-center justify-center">
                <img
                  src={sourceUrl}
                  alt="Preview"
                  style={{
                    transform: `translate(${offsetX}px, ${offsetY}px) scale(${zoom})`,
                  }}
                  className="max-w-none h-full w-full object-cover select-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="text-slate-600 dark:text-slate-400">
                    {lang === 'ar' ? 'التكبير' : 'Zoom'} ({zoom.toFixed(1)}x)
                  </span>
                  <input
                    type="range"
                    min="1"
                    max="2.5"
                    step="0.05"
                    value={zoom}
                    onChange={(e) => setZoom(Number(e.target.value))}
                    className="w-full accent-emerald-600"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-600 dark:text-slate-400">
                    {lang === 'ar' ? 'إزاحة أفقية' : 'Horizontal'}
                  </span>
                  <input
                    type="range"
                    min="-80"
                    max="80"
                    step="2"
                    value={offsetX}
                    onChange={(e) => setOffsetX(Number(e.target.value))}
                    className="w-full accent-emerald-600"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-600 dark:text-slate-400">
                    {lang === 'ar' ? 'إزاحة عمودية' : 'Vertical'}
                  </span>
                  <input
                    type="range"
                    min="-80"
                    max="80"
                    step="2"
                    value={offsetY}
                    onChange={(e) => setOffsetY(Number(e.target.value))}
                    className="w-full accent-emerald-600"
                  />
                </label>
              </div>
            </div>
          )}

          {!sourceUrl && !cameraActive && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {lang === 'ar'
                ? 'الصيغ المدعومة: JPG، PNG، WebP. يتم قص وضغط الصورة تلقائياً قبل الحفظ.'
                : 'Supported formats: JPG, PNG, WebP. Images are automatically cropped and compressed.'}
            </p>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-200 dark:border-slate-800 px-5 py-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            {lang === 'ar' ? 'إلغاء' : 'Cancel'}
          </button>
          <button
            type="button"
            disabled={!sourceUrl || saving}
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
          >
            <Check className="h-4 w-4" />
            <span>{saving ? (lang === 'ar' ? 'جاري الحفظ...' : 'Saving...') : (lang === 'ar' ? 'حفظ الصورة' : 'Save Photo')}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
