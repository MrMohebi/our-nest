import { api } from './api.ts';
import { mediaUrl } from './native.ts';

/** Shrinks a photo to at most `max` px on the long side and re-encodes it as JPEG. */
export async function shrink(file: File, max = 1600, quality = 0.82): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('encode'))), 'image/jpeg', quality));
}

export async function uploadPhoto(file: File): Promise<string> {
  const blob = await shrink(file);
  const { id } = await api<{ id: string }>('POST', '/api/uploads', blob);
  return id;
}

export const photoUrl = (id: string) => mediaUrl(`/api/uploads/${id}`);
