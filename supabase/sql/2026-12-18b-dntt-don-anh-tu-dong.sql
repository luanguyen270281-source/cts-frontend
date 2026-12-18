-- =====================================================================================================
-- 2026-12-18b  DỌN ẢNH ĐNTT TỰ ĐỘNG — LỊCH HẸN GIỜ 7h SÁNG NGÀY 1 HẰNG THÁNG (giờ Việt Nam)
--
-- Chạy trong SQL Editor của dự án **cts-contract** (KHÔNG phải "CTS CRM"). Chạy lại nhiều lần vẫn an toàn.
-- Thứ tự:
--   1. Đã chạy 2026-12-18-dntt-gop-y.sql.
--   2. Lưu địa chỉ dự án vào Vault (1 lần; KHÔNG ghi vào file này — repo công khai):
--        select vault.create_secret('https://<mã dự án>.supabase.co', 'dntt_project_url');
--   3. Chạy file này: bật pg_cron + pg_net, database TỰ SINH mã bí mật ngẫu nhiên vào Vault ('dntt_clean_secret' —
--      không ai cần biết / gõ mã này), đặt lịch hẹn giờ.
--   4. Deploy Edge Function "dntt-clean-images" (tắt Verify JWT). Không cần đặt secret cho function.
--   5. Chạy thử (không xoá gì): select public._dntt_clean_trigger(true);  rồi xem kết quả:
--        select status_code, content from net._http_response order by id desc limit 1;
--
-- Lịch: '0 0 1 * *' theo giờ UTC = 7h00 sáng ngày 1 giờ Việt Nam (UTC+7). Mốc dọn tính theo giờ Việt Nam nên chạy
-- ngày 1 là xoá ảnh của ĐNTT đã thanh toán đến hết ngày cuối tháng trước.
-- Kết quả mỗi lần chạy: bảng dntt_clean_runs (Cài đặt → Quy trình duyệt ĐNTT hiện lần gần nhất).
-- Tắt lịch: select cron.unschedule('dntt-clean-images-monthly');
-- =====================================================================================================

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

-- Mã bí mật: database tự sinh 1 lần (64 ký tự ngẫu nhiên), chỉ nằm trong Vault.
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'dntt_clean_secret') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'dntt_clean_secret',
                                'Mã bí mật để lịch hẹn giờ gọi Edge Function dntt-clean-images');
  end if;
end $$;

-- Edge Function hỏi: mã nhận được có đúng mã trong Vault không (chỉ service_role gọi được)
create or replace function public.dntt_clean_job_secret_ok(p_secret text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(length(p_secret) >= 32 and p_secret = (select decrypted_secret from vault.decrypted_secrets
                                                         where name = 'dntt_clean_secret'), false)
$$;
revoke execute on function public.dntt_clean_job_secret_ok(text) from public, anon, authenticated;
grant execute on function public.dntt_clean_job_secret_ok(text) to service_role;

-- Gọi Edge Function, đọc địa chỉ + mã bí mật từ Vault lúc chạy (không ghi cứng vào lịch). p_dry_run: chỉ báo, không xoá.
drop function if exists public._dntt_clean_trigger();
create or replace function public._dntt_clean_trigger(p_dry_run boolean default false)
returns bigint language plpgsql security definer set search_path = public, extensions as $$
declare v_url text; v_secret text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'dntt_project_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'dntt_clean_secret';
  if v_url is null or v_secret is null then
    insert into dntt_clean_runs (mode, status, message, actor_name)
    values ('auto', 'error', 'Thiếu secret dntt_project_url / dntt_clean_secret trong Vault — lịch hẹn giờ không gọi được hàm dọn ảnh.', 'Tự động (hằng tháng)');
    return null;
  end if;
  return net.http_post(
    url := rtrim(v_url, '/') || '/functions/v1/dntt-clean-images' || case when p_dry_run then '?dry_run=1' else '' end,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000);
end $$;
revoke execute on function public._dntt_clean_trigger(boolean) from public, anon, authenticated;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'dntt-clean-images-monthly') then
    perform cron.unschedule('dntt-clean-images-monthly');
  end if;
  perform cron.schedule('dntt-clean-images-monthly', '0 0 1 * *', 'select public._dntt_clean_trigger()');
end $$;

-- Kiểm tra (tuỳ chọn):
--   select jobname, schedule, command, active from cron.job where jobname = 'dntt-clean-images-monthly';
--   select * from cron.job_run_details where jobid = (select jobid from cron.job where jobname = 'dntt-clean-images-monthly') order by start_time desc limit 5;
--   select * from dntt_clean_runs order by id desc limit 5;
