// supabase/functions/dntt-clean-images/index.ts
// Edge Function: DỌN ẢNH ĐNTT TỰ ĐỘNG hằng tháng (lịch hẹn giờ pg_cron gọi lúc 7h sáng ngày 1, giờ Việt Nam).
// Làm đúng việc của nút "Dọn ảnh ĐNTT" ở Cài đặt: xoá ảnh QR + ảnh thanh toán của các ĐNTT "Đã thanh toán" có ngày
// thanh toán TRƯỚC ngày 1 tháng hiện tại, rồi ghi "đã dọn ảnh" vào ĐNTT + 1 dòng nhật ký (bảng dntt_clean_runs).
//
// Cần chạy trước: supabase/sql/2026-12-18-dntt-gop-y.sql + 2026-12-18b-dntt-don-anh-tu-dong.sql.
// Deploy riêng (gộp code KHÔNG tự deploy): tên function "dntt-clean-images", TẮT "Verify JWT" (lịch hẹn giờ gọi bằng
// mã bí mật riêng, không bằng tài khoản đăng nhập).
// Không cần đặt secret nào cho function: mã bí mật do database tự sinh, nằm trong Vault ('dntt_clean_secret');
// function hỏi database (hàm dntt_clean_job_secret_ok) xem mã nhận được có đúng không. SUPABASE_URL /
// SUPABASE_SERVICE_ROLE_KEY do Supabase tự cấp. File này KHÔNG chứa khoá bí mật nào.
//
// An toàn:
//   - Chỉ chạy khi có header x-cron-secret đúng (người ngoài gọi URL → 401, không xoá gì).
//   - Danh sách ảnh do database tính (cùng quy tắc với nút bấm tay), không đoán từ tên file.
//   - Chốt an toàn: định xoá > 70% số ảnh trong kho (và > 20 ảnh) → coi là bất thường, KHÔNG xoá, ghi "blocked".
//   - Thử ?dry_run=1: chỉ báo sẽ xoá gì, không xoá, không ghi nhật ký.

const BUCKET = 'dntt-files';
const CHUNK = 100;
const MAX_RATIO = 0.7;
const MIN_FILES_FOR_RATIO = 20;

type CleanList = {
  cutoff: string;
  requests: number;
  files: { name: string; size: number }[];
  total_bytes: number;
  all_files: number;
  all_bytes: number;
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

export async function handle(req: Request): Promise<Response> {
  const given = req.headers.get('x-cron-secret') || '';
  if (given.length < 32) return json({ error: 'unauthorized' }, 401);

  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) return json({ error: 'Thiếu SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY' }, 500);
  const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
  const dryRun = new URL(req.url).searchParams.get('dry_run') === '1';

  const rpc = async (fn: string, args: Record<string, unknown> = {}) => {
    const r = await fetch(`${url}/rest/v1/rpc/${fn}`, { method: 'POST', headers, body: JSON.stringify(args) });
    const text = await r.text();
    if (!r.ok) throw new Error(`${fn}: ${r.status} ${text.slice(0, 300)}`);
    return text ? JSON.parse(text) : null;
  };
  try {
    if ((await rpc('dntt_clean_job_secret_ok', { p_secret: given })) !== true) return json({ error: 'unauthorized' }, 401);
  } catch {
    return json({ error: 'unauthorized' }, 401);
  }
  const finish = (status: string, deleted: number, bytes: number, failed: number, message: string | null) =>
    rpc('dntt_clean_job_finish', { p_status: status, p_deleted: deleted, p_bytes: bytes, p_failed: failed, p_message: message });

  let deleted = 0, bytes = 0, failed = 0;
  try {
    const list: CleanList = await rpc('dntt_clean_job_list');
    const files = list.files || [];
    const summary = { cutoff: list.cutoff, due_files: files.length, due_bytes: list.total_bytes, requests: list.requests,
                      all_files: list.all_files, all_bytes: list.all_bytes };
    if (dryRun) return json({ dry_run: true, ...summary, sample: files.slice(0, 10).map(f => f.name) });

    if (files.length > MIN_FILES_FOR_RATIO && files.length > list.all_files * MAX_RATIO) {
      const msg = `Chốt an toàn: định xoá ${files.length}/${list.all_files} ảnh (> ${MAX_RATIO * 100}% kho) — không xoá, cần người kiểm tra rồi bấm tay.`;
      await finish('blocked', 0, 0, 0, msg);
      return json({ status: 'blocked', message: msg, ...summary });
    }

    const sizeOf = new Map(files.map(f => [f.name, Number(f.size) || 0]));
    const errors: string[] = [];
    for (let i = 0; i < files.length; i += CHUNK) {
      const chunk = files.slice(i, i + CHUNK).map(f => f.name);
      const r = await fetch(`${url}/storage/v1/object/${BUCKET}`, {
        method: 'DELETE', headers, body: JSON.stringify({ prefixes: chunk }),
      });
      if (!r.ok) { failed += chunk.length; errors.push(`${r.status} ${(await r.text()).slice(0, 200)}`); continue; }
      const gone = new Set(((await r.json()) || []).map((o: { name: string }) => o.name));
      for (const n of chunk) {
        if (gone.has(n)) { deleted++; bytes += sizeOf.get(n) || 0; } else failed++;
      }
    }
    const status = failed > 0 ? 'partial' : 'ok';
    const marked = await finish(status, deleted, bytes, failed, errors.length ? errors.slice(0, 5).join(' | ') : null);
    return json({ status, deleted, bytes, failed, marked, ...summary });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    try { await finish('error', deleted, bytes, failed, msg); } catch { /* không ghi được nhật ký: vẫn trả lỗi */ }
    return json({ status: 'error', message: msg, deleted }, 500);
  }
}

// Deno.serve chỉ có khi chạy trên Supabase (khi kiểm thử bằng node, file chỉ xuất hàm handle)
if (typeof Deno !== 'undefined' && typeof Deno.serve === 'function') Deno.serve(handle);
