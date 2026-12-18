import { getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage';
import { storage } from '../firebase';

const MAX_IMAGE_BYTES = 12 * 1024 * 1024; // 12 MB per page/cover

export function naturalCompareFilenames(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

export function sanitizeStorageFileName(rawName: string): string {
  const cleaned = rawName
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  return cleaned || `img_${Date.now()}.jpg`;
}

export function getReadableStorageError(error: unknown, isArabic: boolean): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';
  const msg = error instanceof Error ? error.message.toLowerCase() : '';

  if (code === 'storage/unauthorized' || msg.includes('permission') || msg.includes('unauthorized')) {
    return isArabic
      ? 'رفع الصور متوقف حالياً في Firebase Storage؛ فعّل Storage وقواعد الكتابة للمالك في Firebase Console، أو استخدم استيراد الروابط المباشرة بالأسفل.'
      : 'Firebase Storage denied upload. Enable Storage & owner write rules in Firebase Console, or use bulk direct HTTPS URLs below.';
  }
  if (code === 'storage/bucket-not-found' || code === 'storage/project-not-found') {
    return isArabic
      ? 'مساحة Firebase Storage غير مفعلة بعد لهذا المشروع. فعّلها من Firebase Console أو استخدم الروابط المباشرة.'
      : 'Firebase Storage bucket is not initialized yet. Enable it in Firebase Console or paste direct image URLs.';
  }
  if (code === 'storage/quota-exceeded') {
    return isArabic
      ? 'تم تجاوز المساحة المجانية لـ Firebase Storage.'
      : 'Firebase Storage free-tier quota exceeded.';
  }
  if (msg.includes('size') || msg.includes('large')) {
    return isArabic
      ? 'حجم إحدى الصور أكبر من الحد المسموح (12 ميجابايت).'
      : 'Image file exceeds the 12 MB limit.';
  }
  return isArabic
    ? 'تعذر رفع الصورة إلى Firebase Storage. تحقق من الاتصال أو فعّل Storage في Firebase Console.'
    : 'Could not upload image to Firebase Storage. Check connection or Storage setup.';
}

export function validateImageFile(file: File, isArabic: boolean): string | null {
  if (!file.type.startsWith('image/')) {
    return isArabic
      ? `الملف "${file.name}" ليس صورة صالحة.`
      : `"${file.name}" is not a valid image file.`;
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return isArabic
      ? `الصورة "${file.name}" تتجاوز 12 ميجابايت.`
      : `"${file.name}" exceeds the 12 MB limit.`;
  }
  return null;
}

export async function uploadImageToStorage(
  file: File,
  storagePath: string,
  onProgress?: (pct: number) => void
): Promise<string> {
  const storageRef = ref(storage, storagePath);
  return new Promise<string>((resolve, reject) => {
    const task = uploadBytesResumable(storageRef, file, {
      contentType: file.type || 'image/jpeg',
      cacheControl: 'public,max-age=31536000',
    });
    task.on(
      'state_changed',
      (snapshot) => {
        if (onProgress && snapshot.totalBytes > 0) {
          const pct = Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100);
          onProgress(pct);
        }
      },
      (err) => reject(err),
      async () => {
        try {
          const url = await getDownloadURL(task.snapshot.ref);
          resolve(url);
        } catch (err) {
          reject(err);
        }
      }
    );
  });
}
