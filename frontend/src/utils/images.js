// Prepares an image the user picked for upload: draws it onto a canvas at most
// `maxPx` wide/high and re-encodes it as PNG, WebP or JPEG under `maxBytes`.
// Re-encoding also turns SVG, GIF and others into a plain bitmap, so nothing
// but pixels ever reaches the server.

const MAX_SOURCE_BYTES = 15 * 1024 * 1024;

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ img, url });
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("That file couldn't be opened as an image."));
    };
    img.src = url;
  });
}

/** Bytes a base64 data URL decodes to. */
export function dataUrlSize(dataUrl) {
  const b64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  return Math.floor((b64.length * 3) / 4) - (b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0);
}

export function formatBytes(n) {
  return n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
}

/**
 * @param {File} file
 * @param {object} o
 * @param {number} o.maxPx     longest side in pixels
 * @param {number} o.maxBytes  size limit after encoding
 * @param {boolean} [o.square] draw centred on a square canvas (favicons)
 * @param {boolean} [o.photo]  photos (backgrounds) are encoded as JPEG
 * @returns {Promise<{ dataUrl: string, bytes: number, width: number, height: number }>}
 */
export async function prepareImage(file, { maxPx, maxBytes, square = false, photo = false }) {
  if (!file?.type?.startsWith('image/')) throw new Error('Choose an image file (PNG, JPG, WebP, GIF or SVG).');
  if (file.size > MAX_SOURCE_BYTES) throw new Error(`That image is too large. Choose one under ${formatBytes(MAX_SOURCE_BYTES)}.`);

  const { img, url } = await loadImage(file);
  try {
    const srcW = img.naturalWidth || maxPx;
    const srcH = img.naturalHeight || maxPx;
    const formats = photo
      ? [['image/jpeg', 0.85], ['image/jpeg', 0.75], ['image/jpeg', 0.65]]
      : [['image/png'], ['image/webp', 0.9], ['image/webp', 0.8]];

    let limit = maxPx;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const scale = Math.min(1, limit / Math.max(srcW, srcH));
      const w = Math.max(1, Math.round(srcW * scale));
      const h = Math.max(1, Math.round(srcH * scale));
      const canvas = document.createElement('canvas');
      canvas.width = square ? Math.max(w, h) : w;
      canvas.height = square ? Math.max(w, h) : h;
      const ctx = canvas.getContext('2d');
      if (photo) {
        ctx.fillStyle = '#ffffff'; // JPEG has no transparency
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);

      for (const [type, quality] of formats) {
        const dataUrl = canvas.toDataURL(type, quality);
        // Browsers without WebP encoding silently return PNG instead.
        if (!dataUrl.startsWith(`data:${type};`)) continue;
        const bytes = dataUrlSize(dataUrl);
        if (bytes <= maxBytes) return { dataUrl, bytes, width: canvas.width, height: canvas.height };
      }
      limit = Math.round(limit * 0.75);
    }
    throw new Error(`That image is still too large after shrinking. Try a simpler image (max ${formatBytes(maxBytes)}).`);
  } finally {
    URL.revokeObjectURL(url);
  }
}
