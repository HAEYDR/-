export interface CompressedImageResult {
  dataUrl: string;
  fileName: string;
  bytes: number;
}

const ALLOWED_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);

export function validateImageFile(file: File, maxRawBytes = 10 * 1024 * 1024): string | null {
  if (!ALLOWED_TYPES.has(file.type.toLowerCase())) {
    return 'الصيغة غير مدعومة. يرجى اختيار صورة بصيغة JPG أو PNG أو WebP فقط.';
  }
  if (file.size > maxRawBytes) {
    return 'حجم الملف كبير جداً. الحد الأقصى المسموح 10 ميجابايت قبل الضغط.';
  }
  return null;
}

export async function compressImageFileToDataUrl(
  file: File,
  options: { maxDimension?: number; maxBytes?: number; quality?: number } = {},
): Promise<CompressedImageResult> {
  const err = validateImageFile(file);
  if (err) throw new Error(err);

  const maxDimension = options.maxDimension ?? 1280;
  const maxBytes = options.maxBytes ?? 650 * 1024;
  let quality = options.quality ?? 0.84;

  const imgUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('تعذر قراءة الصورة المختارة.'));
      el.src = imgUrl;
    });

    let width = img.naturalWidth || img.width;
    let height = img.naturalHeight || img.height;
    if (width > maxDimension || height > maxDimension) {
      const scale = maxDimension / Math.max(width, height);
      width = Math.max(1, Math.round(width * scale));
      height = Math.max(1, Math.round(height * scale));
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas context unavailable');
    ctx.drawImage(img, 0, 0, width, height);

    const targetMime = file.type === 'image/png' ? 'image/webp' : 'image/jpeg';
    let dataUrl = canvas.toDataURL(targetMime, quality);
    let approxBytes = Math.floor((dataUrl.length * 3) / 4);

    while (approxBytes > maxBytes && quality > 0.35) {
      quality = Math.max(0.35, quality - 0.12);
      dataUrl = canvas.toDataURL('image/jpeg', quality);
      approxBytes = Math.floor((dataUrl.length * 3) / 4);
    }

    return {
      dataUrl,
      fileName: file.name || 'image.jpg',
      bytes: approxBytes,
    };
  } finally {
    URL.revokeObjectURL(imgUrl);
  }
}

export async function renderCroppedAvatarDataUrl(
  imageSrc: string,
  options: { zoom: number; offsetX: number; offsetY: number; outputSize?: number },
): Promise<CompressedImageResult> {
  const size = options.outputSize ?? 400;
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('تعذر تحميل الصورة للقص.'));
    el.src = imageSrc;
  });

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas context unavailable');

  const baseScale = Math.max(size / img.naturalWidth, size / img.naturalHeight);
  const scale = baseScale * options.zoom;
  const drawW = img.naturalWidth * scale;
  const drawH = img.naturalHeight * scale;
  const x = (size - drawW) / 2 + options.offsetX;
  const y = (size - drawH) / 2 + options.offsetY;

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, size, size);
  ctx.drawImage(img, x, y, drawW, drawH);

  let quality = 0.85;
  let dataUrl = canvas.toDataURL('image/jpeg', quality);
  let bytes = Math.floor((dataUrl.length * 3) / 4);
  while (bytes > 320 * 1024 && quality > 0.4) {
    quality -= 0.1;
    dataUrl = canvas.toDataURL('image/jpeg', quality);
    bytes = Math.floor((dataUrl.length * 3) / 4);
  }

  return { dataUrl, fileName: 'avatar.jpg', bytes };
}
