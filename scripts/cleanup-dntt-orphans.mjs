// Dọn ảnh thừa trong kho Storage `dntt-files` (ảnh thanh toán + ảnh mã QR của ĐNTT Thanh toán hộ).
// Nên chạy định kỳ, ví dụ đầu mỗi tháng. Web đã tự xoá ảnh bị bỏ khi bấm ✕ / Lưu; script này dọn phần còn sót:
// tải ảnh rồi đóng tab / mất mạng trước khi Lưu, xoá dòng ngoại tệ có QR ở Tổng hợp chung, lưu lỗi giữa chừng.
//
// Cần chạy trước file SQL supabase/sql/2026-12-17-duyet-dntt.sql (hàm dntt_orphan_files).
// File này KHÔNG chứa khoá bí mật: service key nhập qua biến môi trường khi chạy, không ghi vào file nào.
//
// Cách chạy (PowerShell, tại thư mục dự án):
//   $env:SUPABASE_SERVICE_ROLE_KEY = "<service_role key>"   # Supabase cts-contract → Project Settings → API Keys
//   node scripts/cleanup-dntt-orphans.mjs            # CHẠY THỬ: chỉ liệt kê, không xoá gì
//   node scripts/cleanup-dntt-orphans.mjs --apply    # Sao lưu ảnh thừa ra Desktop rồi mới xoá
//
// An toàn:
//   - Chỉ xoá ảnh KHÔNG còn dòng / ĐNTT nào trỏ tới VÀ tải lên quá 24 giờ (không đụng ảnh đang soạn dở).
//   - Danh sách do database tính (hàm dntt_orphan_files), không phải đoán từ tên file.
//   - Ảnh thừa > 50% số ảnh trong kho → coi là bất thường, dừng, không xoá.
//   - --apply: tải từng ảnh về thư mục sao lưu trước; ảnh nào tải lỗi thì KHÔNG xoá ảnh đó.
//   - Xoá qua Storage API (database chặn xoá thẳng bằng SQL).

import { createClient } from '@supabase/supabase-js';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const BUCKET = 'dntt-files';
const MIN_AGE_HOURS = 24;
const APPLY = process.argv.includes('--apply');
const BACKUP_DIR = path.join(os.homedir(), 'Desktop', `dntt-orphans-backup-${new Date().toISOString().slice(0, 10)}`);

function readSupabaseUrl() {
  if (process.env.SUPABASE_URL) return process.env.SUPABASE_URL;
  try {
    const txt = fs.readFileSync('.env', 'utf8');
    return txt.match(/^VITE_SUPABASE_URL\s*=\s*["']?([^"'\r\n]+)/m)?.[1];
  } catch { return undefined; }
}

const url = readSupabaseUrl();
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error('Thiếu SUPABASE_SERVICE_ROLE_KEY (biến môi trường) hoặc VITE_SUPABASE_URL (file .env / biến SUPABASE_URL).');
  process.exit(1);
}
const supabase = createClient(url, key, { auth: { persistSession: false } });
const mb = (bytes) => (bytes / 1024 / 1024).toFixed(1) + ' MB';

async function main() {
  console.log(APPLY ? '=== CHẾ ĐỘ XOÁ (--apply) ===' : '=== CHẠY THỬ (không xoá gì) ===');

  const { data: r, error } = await supabase.rpc('dntt_orphan_files', { p_min_age_hours: MIN_AGE_HOURS });
  if (error) throw new Error('Gọi dntt_orphan_files lỗi (đã chạy file SQL chưa?): ' + error.message);

  const orphans = r.orphans || [];
  const orphanBytes = orphans.reduce((s, f) => s + Number(f.size || 0), 0);
  console.log(`Ảnh trong kho: ${r.total} (${mb(r.total_bytes)}) — đang dùng ${r.used}, mới tải < ${MIN_AGE_HOURS}h ${r.too_new}`);
  console.log(`Ảnh thừa: ${orphans.length} (${mb(orphanBytes)}) → sau khi dọn còn khoảng ${mb(r.total_bytes - orphanBytes)}`);
  if (r.empty_draft?.length) {
    console.log(`(Chỉ báo, KHÔNG xoá) ${r.empty_draft.length} ảnh thanh toán của ĐNTT Dự thảo/Từ chối đã bị xoá hết dòng.`);
  }

  if (orphans.length === 0) { console.log('Không có gì để dọn.'); return; }
  if (orphans.length > r.total / 2) {
    console.error('DỪNG: hơn 50% ảnh bị coi là thừa — bất thường, kiểm tra lại trước khi xoá.');
    process.exit(1);
  }
  console.log(`Cũ nhất: ${orphans[0].created_at}  Mới nhất: ${orphans.at(-1).created_at}`);
  console.log('Ví dụ:', orphans.slice(0, 5).map(f => f.name).join(', '));

  if (!APPLY) {
    console.log('\nChạy thử xong. Kiểm tra số liệu trên rồi chạy lại với --apply để sao lưu + xoá.');
    return;
  }

  // Sao lưu từng ảnh trước khi xoá (giữ nguyên thư mục con "<id ĐNTT>/<pay|qr>/")
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  fs.writeFileSync(path.join(BACKUP_DIR, '_orphans.json'), JSON.stringify(orphans, null, 2));
  console.log(`\nSao lưu vào: ${BACKUP_DIR}`);
  const backedUp = [];
  let failed = 0;
  for (const [i, f] of orphans.entries()) {
    const dest = path.join(BACKUP_DIR, ...f.name.split('/'));
    if (fs.existsSync(dest) && fs.statSync(dest).size === Number(f.size)) { backedUp.push(f.name); continue; }
    const { data: blob, error: dlErr } = await supabase.storage.from(BUCKET).download(f.name);
    if (dlErr) { failed++; console.error(`  Tải lỗi (sẽ KHÔNG xoá): ${f.name} — ${dlErr.message}`); continue; }
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, Buffer.from(await blob.arrayBuffer()));
    backedUp.push(f.name);
    if ((i + 1) % 50 === 0) console.log(`  đã sao lưu ${i + 1}/${orphans.length}`);
  }
  console.log(`Sao lưu xong: ${backedUp.length} ảnh, lỗi ${failed}`);

  // Xoá theo lô 100 — chỉ những ảnh đã sao lưu được
  let removed = 0;
  for (let i = 0; i < backedUp.length; i += 100) {
    const { data, error: rmErr } = await supabase.storage.from(BUCKET).remove(backedUp.slice(i, i + 100));
    if (rmErr) { console.error('  Xoá lô lỗi:', rmErr.message); continue; }
    removed += data?.length ?? 0;
  }
  console.log(`\nĐã xoá ${removed} ảnh. Bản sao lưu vẫn giữ ở ${BACKUP_DIR} — xoá tay khi đã chắc chắn.`);
}

main().catch(e => { console.error(e.message || e); process.exit(1); });
