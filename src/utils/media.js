import { uploadImage } from '../api/content.js';

export const imageTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'];
const MB = 1024 * 1024;

export function fileSize(bytes) {
  return bytes >= MB ? (bytes / MB).toFixed(1) + ' MB' : Math.max(1, Math.round(bytes / 1024)) + ' KB';
}

export function imageMarkdown({ name, url }) {
  const alt = name.replace(/\.[^.]+$/, '').replace(/[\r\n]/g, ' ').replace(/[\\[\]<>*_!`]/g, '\\$&');
  return '![' + alt + '](' + url + ')';
}

async function keepOriginal(file) {
  if (file.type === 'image/gif' || file.type === 'image/avif') return true;
  if (file.type === 'image/webp') {
    const data = new Uint8Array(await file.slice(0, 21).arrayBuffer());
    return String.fromCharCode(...data.slice(12, 16)) === 'VP8X' && Boolean(data[20] & 2);
  }
  if (file.type !== 'image/png') return false;
  // APNG declares the animation before the first frame's IDAT.
  const data = new DataView(await file.slice(0, 65536).arrayBuffer());
  for (let i = 8; i + 8 <= data.byteLength; i += data.getUint32(i) + 12) {
    const type = data.getUint32(i + 4);
    if (type === 0x6163544c) return true; // acTL
    if (type === 0x49444154) return false; // IDAT
  }
  return true;
}

async function compress(file) {
  if (!imageTypes.includes(file.type)) throw new Error('请选择 JPG、PNG、WebP、GIF 或 AVIF 图片');
  if (!file.size || file.size > 32 * MB) throw new Error('原图应在 0 到 32 MB 之间');
  const retain = await keepOriginal(file);
  if (retain && file.size > 10 * MB) throw new Error('动图或 AVIF 需小于 10 MB');
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error('无法读取这张图片'); });
  const canvas = document.createElement('canvas');
  try {
    if (retain) return file;
    const ratio = Math.min(1, 2400 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
    canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', 0.86));
    if (!blob || blob.type !== 'image/webp' || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.webp', { type: blob.type });
  } finally {
    bitmap.close();
    canvas.width = canvas.height = 0;
  }
}

export async function uploadOptimized(file) {
  const image = await compress(file);
  if (image.size > 10 * MB) throw new Error('压缩后仍超过 10 MB，请缩小图片');
  return uploadImage(image);
}
