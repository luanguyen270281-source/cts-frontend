// src/lib/compressImage.js
// Nén ảnh hóa đơn VAT ngay trước khi upload lên Supabase Storage (gói Free chỉ có 1 GB).
// - Thu nhỏ để cạnh dài nhất <= MAX_SIDE px (ảnh chụp điện thoại thường 3000–4000px, vài MB).
//   Trang A4 từ PDF (~1190x1684) đã nhỏ hơn nên giữ nguyên kích thước, chỉ nén lại chất lượng.
// - Lưu dạng JPEG chất lượng QUALITY: chữ trên hóa đơn vẫn rõ khi xem / in.
// - Nền trắng (ảnh PNG trong suốt chuyển sang JPEG không bị nền đen).
// - Nếu bản nén không nhỏ hơn đáng kể (VD ảnh chụp màn hình PNG ít màu) hoặc có lỗi → giữ nguyên ảnh gốc.
// Chỉ ảnh LƯU TRỮ bị nén; ảnh gửi cho AI đọc hóa đơn vẫn là ảnh gốc.
const MAX_SIDE = 2000;
const QUALITY = 0.8;
const MIN_SAVING = 0.9; // bản nén phải nhỏ hơn 90% bản gốc mới dùng

function loadImage(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Không đọc được ảnh')); };
    img.src = url;
  });
}

export async function compressInvoiceImage(blob, mediaType) {
  const original = { blob, mediaType };
  // GIF (có thể là ảnh động) và loại lạ → không đụng.
  if (!/^image\/(jpeg|png|webp)$/.test(mediaType)) return original;
  try {
    // <img> tự xoay ảnh theo EXIF (ảnh chụp điện thoại) trên các trình duyệt hiện nay.
    const img = await loadImage(blob);
    const w0 = img.naturalWidth, h0 = img.naturalHeight;
    if (!w0 || !h0) return original;
    const scale = Math.min(1, MAX_SIDE / Math.max(w0, h0));
    const w = Math.round(w0 * scale), h = Math.round(h0 * scale);

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, w, h);

    const out = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', QUALITY));
    if (!out || out.size >= blob.size * MIN_SAVING) return original;
    return { blob: out, mediaType: 'image/jpeg' };
  } catch (e) {
    console.warn('Không nén được ảnh hóa đơn, dùng ảnh gốc:', e?.message);
    return original;
  }
}
