import type { AllowedImageMimeType } from '../../shared/types.ts';
import { isAllowedImageMimeType } from '../../shared/validation.ts';

export interface PreparedImage {
  mimeType: AllowedImageMimeType;
  base64: string;
  previewUrl: string;
  thumbnailUrl: string;
  originalName: string;
  sizeBytes: number;
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพนี้ได้'));
    img.src = src;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: AllowedImageMimeType,
  quality: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('ไม่สามารถแปลงรูปภาพได้'));
          return;
        }
        resolve(blob);
      },
      mimeType,
      quality
    );
  });
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('ไม่สามารถอ่านข้อมูลรูปภาพได้'));
      }
    };
    reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพได้'));
    reader.readAsDataURL(blob);
  });
}

function splitDataUrl(dataUrl: string): { base64: string } {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) {
    throw new Error('รูปแบบข้อมูลรูปภาพไม่ถูกต้อง');
  }
  return { base64: dataUrl.slice(commaIdx + 1) };
}

/**
 * Validates, strips EXIF metadata (via Canvas re-encode), and resizes an image for fast upload.
 */
export async function prepareImageFile(
  file: File,
  maxBytes: number
): Promise<PreparedImage> {
  if (!isAllowedImageMimeType(file.type)) {
    throw new Error('รองรับเฉพาะไฟล์รูปภาพ PNG, JPEG และ WebP เท่านั้น');
  }

  // Allow larger raw camera photos before resizing (up to 15 MB raw input).
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('ไฟล์รูปภาพต้นฉบับใหญ่เกิน 15 MB กรุณาเลือกภาพที่เล็กลง');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);

    // Re-encode via canvas to normalize orientation, shrink dimensions, and strip EXIF metadata.
    const maxDimension = 1600;
    let targetW = img.naturalWidth;
    let targetH = img.naturalHeight;
    if (targetW > maxDimension || targetH > maxDimension) {
      const ratio = Math.min(maxDimension / targetW, maxDimension / targetH);
      targetW = Math.max(1, Math.round(targetW * ratio));
      targetH = Math.max(1, Math.round(targetH * ratio));
    }

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('เบราว์เซอร์ไม่รองรับการประมวลผลรูปภาพ');
    }
    ctx.drawImage(img, 0, 0, targetW, targetH);

    let outputMime: AllowedImageMimeType =
      file.type === 'image/png' ? 'image/png' : 'image/jpeg';
    let blob = await canvasToBlob(canvas, outputMime, 0.86);

    // If PNG is still large (e.g., high-res photo saved as PNG), convert to JPEG.
    if (blob.size > maxBytes) {
      outputMime = 'image/jpeg';
      blob = await canvasToBlob(canvas, outputMime, 0.82);
    }
    if (blob.size > maxBytes) {
      blob = await canvasToBlob(canvas, outputMime, 0.65);
    }
    if (blob.size > maxBytes) {
      const maxMb = (maxBytes / (1024 * 1024)).toFixed(0);
      throw new Error(`รูปภาพยังมีขนาดเกิน ${maxMb} MB หลังย่อขนาด กรุณาครอปเฉพาะจุดที่ต้องการ`);
    }

    const previewUrl = await blobToDataUrl(blob);
    const { base64 } = splitDataUrl(previewUrl);

    // Create a tiny thumbnail for safe persistence in browser localStorage.
    const thumbMax = 360;
    const thumbRatio = Math.min(1, thumbMax / Math.max(targetW, targetH));
    const thumbCanvas = document.createElement('canvas');
    thumbCanvas.width = Math.max(1, Math.round(targetW * thumbRatio));
    thumbCanvas.height = Math.max(1, Math.round(targetH * thumbRatio));
    const thumbCtx = thumbCanvas.getContext('2d');
    let thumbnailUrl = previewUrl;
    if (thumbCtx) {
      thumbCtx.drawImage(canvas, 0, 0, thumbCanvas.width, thumbCanvas.height);
      const thumbBlob = await canvasToBlob(thumbCanvas, 'image/jpeg', 0.65);
      thumbnailUrl = await blobToDataUrl(thumbBlob);
    }

    return {
      mimeType: outputMime,
      base64,
      previewUrl,
      thumbnailUrl,
      originalName: file.name || 'screenshot',
      sizeBytes: blob.size,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
