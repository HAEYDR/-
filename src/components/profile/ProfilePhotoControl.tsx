import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { AlertCircle, Camera, ImagePlus, Info, RotateCcw, Save, X } from 'lucide-react';
import { useApp } from '../../app/AppContext';
import { Button } from '../ui/Button';
import { UserAvatar } from './UserAvatar';
import {
  formatPhotoFileSize,
  validateProfilePhotoFile,
} from '../../core/profile/photoValidation';

export interface ProfilePhotoControlProps {
  displayName: string;
  currentPhotoUrl?: string | null;
}

export function ProfilePhotoControl({ displayName, currentPhotoUrl }: ProfilePhotoControlProps) {
  const { locale } = useApp();
  const isAr = locale === 'ar';

  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  const [menuOpen, setMenuOpen] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [storageNotice, setStorageNotice] = useState(false);

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  const clearSelection = () => {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    setPreviewUrl(null);
    setSelectedFile(null);
    setErrorMsg(null);
    setStorageNotice(false);
    if (galleryInputRef.current) galleryInputRef.current.value = '';
    if (cameraInputRef.current) cameraInputRef.current.value = '';
  };

  const handleFilePicked = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    event.target.value = '';
    setStorageNotice(false);
    setErrorMsg(null);

    if (!file) return;

    const issue = validateProfilePhotoFile(file);
    if (issue === 'invalid_type') {
      setErrorMsg(
        isAr
          ? 'صيغة الصورة غير مدعومة. يرجى اختيار صورة بصيغة JPG أو PNG أو WEBP فقط.'
          : 'Unsupported file format. Please choose a JPG, PNG, or WEBP image only.',
      );
      return;
    }
    if (issue === 'file_too_large') {
      setErrorMsg(
        isAr
          ? 'حجم الصورة يتجاوز الحد المسموح به (5 ميجابايت كحد أقصى) أو الملف فارغ.'
          : 'File size exceeds the 5 MB limit or the file is empty.',
      );
      return;
    }
    if (issue === 'file_required') {
      setErrorMsg(isAr ? 'يرجى اختيار صورة صالحة.' : 'Please select a valid image.');
      return;
    }

    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
    setMenuOpen(true);
  };

  const handleSave = () => {
    if (!selectedFile) return;
    // Storage intentionally not enabled (Firebase Spark plan without Blaze, and Base64 in Firestore is disallowed).
    setStorageNotice(true);
  };

  const handleCancel = () => {
    clearSelection();
    setMenuOpen(false);
  };

  const effectivePreview = previewUrl ?? currentPhotoUrl ?? null;

  return (
    <div className="space-y-3">
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={handleFilePicked}
        className="sr-only"
        aria-label={isAr ? 'اختيار صورة من معرض الصور' : 'Choose photo from gallery'}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        capture="user"
        onChange={handleFilePicked}
        className="sr-only"
        aria-label={isAr ? 'التقاط صورة بالكاميرا' : 'Take photo with camera'}
      />

      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="relative shrink-0">
            <UserAvatar name={displayName} photoUrl={effectivePreview} size="xl" />
            {previewUrl ? (
              <span className="absolute -bottom-1 start-1/2 -translate-x-1/2 whitespace-nowrap rounded-md border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:border-amber-500/40 dark:bg-amber-950/90 dark:text-amber-300">
                {isAr ? 'معاينة' : 'Preview'}
              </span>
            ) : null}
          </div>
          <div className="min-w-0 space-y-1">
            <p className="text-sm font-bold text-[#0B120F] dark:text-[#F4F7F5]">
              {isAr ? 'الصورة الشخصية' : 'Profile photo'}
            </p>
            <p className="text-xs leading-relaxed text-[#596460] dark:text-[#9CA8A3]">
              {selectedFile
                ? isAr
                  ? `${selectedFile.name} · ${formatPhotoFileSize(selectedFile.size)} (جاهزة للمعاينة)`
                  : `${selectedFile.name} · ${formatPhotoFileSize(selectedFile.size)} (ready for preview)`
                : isAr
                  ? 'JPG أو PNG أو WEBP، بحد أقصى 5MB. يتم الاحتفاظ بالصورة الافتراضية عند عدم تعيين صورة.'
                  : 'JPG, PNG, or WEBP up to 5 MB. Your default avatar remains if no photo is saved.'}
            </p>
          </div>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            setErrorMsg(null);
            setStorageNotice(false);
            setMenuOpen((prev) => !prev);
          }}
        >
          <Camera className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{isAr ? 'تغيير الصورة الشخصية' : 'Change profile photo'}</span>
        </Button>
      </div>

      {menuOpen ? (
        <div className="rounded-xl border border-[#E3E6E8] bg-[#F6F7F8] p-4 space-y-3 dark:border-[#232F29] dark:bg-[#0B100E]">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => galleryInputRef.current?.click()}
            >
              <ImagePlus className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                {selectedFile
                  ? isAr
                    ? 'استبدال من المعرض'
                    : 'Replace from gallery'
                  : isAr
                    ? 'اختيار من المعرض'
                    : 'Choose from gallery'}
              </span>
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => cameraInputRef.current?.click()}
            >
              <Camera className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{isAr ? 'التقاط بالكاميرا' : 'Take with camera'}</span>
            </Button>

            {selectedFile ? (
              <>
                <Button type="button" size="sm" onClick={handleSave}>
                  <Save className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{isAr ? 'حفظ الصورة' : 'Save photo'}</span>
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={handleCancel}>
                  <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{isAr ? 'إلغاء التغيير' : 'Cancel change'}</span>
                </Button>
              </>
            ) : (
              <Button type="button" variant="ghost" size="sm" onClick={() => setMenuOpen(false)}>
                <X className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{isAr ? 'إغلاق' : 'Close'}</span>
              </Button>
            )}
          </div>

          {errorMsg ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800 dark:border-red-500/30 dark:bg-red-950/40 dark:text-red-300"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          ) : null}

          {storageNotice ? (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs leading-relaxed text-amber-950 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200"
            >
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" aria-hidden="true" />
              <div className="space-y-1">
                <p className="font-semibold">
                  {isAr
                    ? 'تمت معاينة الصورة بنجاح، لكن الحفظ الدائم يتطلب تفعيل وسيلة تخزين خارجية مجانية.'
                    : 'Preview is ready, but permanent saving requires configuring a free cloud storage provider.'}
                </p>
                <p>
                  {isAr
                    ? 'بما أن المشروع يعمل على خطة Firebase المجانية بدون Blaze وبما أن تخزين الصور بصيغة Base64 داخل Firestore غير مسموح، لم يتم رفع الملف أو تعديل صورتك الحالية. لإكمال الحفظ الفعلي يمكن ربط Cloudinary أو Cloudflare R2 أو Supabase Storage (خطة مجانية) أو ترقية Firebase Storage.'
                    : 'Because this project runs on the Firebase Spark plan (without Blaze) and Base64 image storage in Firestore is disabled, the file was not uploaded and your current avatar remains unchanged. To enable permanent uploads, connect a free storage service such as Cloudinary, Cloudflare R2, or Supabase Storage, or enable Firebase Storage on Blaze.'}
                </p>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
