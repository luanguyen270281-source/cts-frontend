-- =====================================================================================================
-- 2026-12-18  DUYỆT ĐNTT — GÓP Ý ĐỢT 2
--
-- Chạy trong SQL Editor của dự án **cts-contract** (KHÔNG phải "CTS CRM"). Chạy lại nhiều lần vẫn an toàn.
-- Phải chạy SAU file 2026-12-17-duyet-dntt.sql và TRƯỚC khi gộp code "dntt-gop-y-dot-2" lên web.
--
-- 1. Đổi tên 3 cấp duyệt trong thông báo lỗi / nhãn trạng thái (mã trong database GIỮ NGUYÊN kt1 / kt2 / kt3):
--      kt1 = KT thanh toán, kt2 = KT trưởng, kt3 = KT thanh toán QT.
-- 2. Kế toán sửa tay 4 cột công nợ (Số nợ, Nợ quá hạn, Công nợ thuế LUZ, Công nợ thuế CTS) của TỪNG ĐNTT ở màn
--    Duyệt ĐNTT: lưu riêng trên ĐNTT đó (không đổi công nợ của khách hàng / các ĐNTT khác), có ghi lịch sử.
--    ĐNTT đã sửa tay → màn Duyệt ĐNTT + file xuất luôn hiện số đã sửa tay; chưa sửa → hiện như cũ.
--    Sửa phải bấm nút ✏️ rồi xác nhận trong cửa sổ có so sánh số cũ → số mới; số đã sửa tay có đánh dấu (ai sửa, lúc nào)
--    và bỏ được để về số tự động. Không xoá / đổi dữ liệu cũ.
-- 3. Dọn ảnh ĐNTT hằng tháng: xoá ảnh QR + ảnh thanh toán của các ĐNTT "Đã thanh toán" có ngày thanh toán TRƯỚC ngày 1
--    của tháng hiện tại. ĐNTT đó ghi lại "đã dọn ảnh ngày ...". Tự động ngày 1 hằng tháng (cài thêm theo file
--    2026-12-18b-dntt-don-anh-tu-dong.sql) + Admin bấm tay dự phòng ở Cài đặt → Quy trình duyệt ĐNTT.
-- =====================================================================================================

-- ───────── 1. Cột lưu công nợ sửa tay ─────────
alter table public.payment_requests add column if not exists edit_debt_total   numeric;
alter table public.payment_requests add column if not exists edit_debt_overdue numeric;
alter table public.payment_requests add column if not exists edit_tax_luz      numeric;
alter table public.payment_requests add column if not exists edit_tax_cts      numeric;
alter table public.payment_requests add column if not exists debt_edited_at    timestamptz;  -- null = chưa sửa tay
alter table public.payment_requests add column if not exists debt_edited_by    uuid;
alter table public.payment_requests add column if not exists images_cleaned_at timestamptz;  -- null = ảnh còn nguyên

-- ───────── 2. Tên cấp duyệt ─────────
create or replace function public.dntt_level_name(p_level int)
returns text language sql immutable as $$
  select case p_level when 1 then 'KT thanh toán' when 2 then 'KT trưởng' when 3 then 'KT thanh toán QT'
                      else 'KT' || coalesce(p_level::text, '') end
$$;

create or replace function public.dntt_status_label(p_status text)
returns text language sql immutable as $$
  select case p_status
    when 'draft' then 'Dự thảo' when 'pending' then 'Chờ duyệt' when 'rejected' then 'Từ chối'
    when 'kt1' then dntt_level_name(1) || ' duyệt' when 'kt2' then dntt_level_name(2) || ' duyệt'
    when 'kt3' then dntt_level_name(3) || ' duyệt'
    when 'paid' then 'Đã thanh toán' else coalesce(p_status, '') end
$$;

-- ───────── 3. Phản hồi (giống hệt bản 17/12, chỉ đổi tên cấp trong thông báo) ─────────
create or replace function public.dntt_respond(p_ids uuid[], p_level int, p_decision text, p_notes jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare r payment_requests; v_from text; v_to text; v_note text; v_ids uuid[]; v_n int := 0;
        v_skipped jsonb := '[]'::jsonb; v_missing text;
begin
  if p_level not in (1, 2, 3) then raise exception 'Cấp duyệt không hợp lệ.'; end if;
  if p_decision not in ('approve', 'reject') then raise exception 'Quyết định không hợp lệ.'; end if;
  if not dntt_is_approver(p_level) then
    raise exception 'Bạn không thuộc cấp % trong cấu hình quy trình duyệt.', dntt_level_name(p_level);
  end if;
  select array_agg(distinct x) into v_ids from unnest(p_ids) x where x is not null;
  if v_ids is null then raise exception 'Chưa chọn ĐNTT nào.'; end if;

  v_from := case p_level when 1 then 'pending' when 2 then 'kt1' else 'kt2' end;
  v_to   := case when p_decision = 'reject' then 'rejected' else 'kt' || p_level end;

  perform 1 from payment_requests where id = any(v_ids) order by id for update;  -- khoá theo thứ tự id, tránh kẹt

  if p_decision = 'reject' then
    select string_agg(coalesce(request_no, '?'), ', ' order by request_no) into v_missing
    from payment_requests
    where id = any(v_ids) and status = v_from and nullif(trim(coalesce(p_notes ->> id::text, '')), '') is null;
    if v_missing is not null then
      raise exception 'ĐNTT % chưa nhập Note (bắt buộc khi Từ chối). Không ĐNTT nào được cập nhật.', v_missing;
    end if;
  end if;

  select v_skipped || coalesce(jsonb_agg(jsonb_build_object('id', x, 'request_no', null, 'reason', 'ĐNTT không còn tồn tại')), '[]'::jsonb)
    into v_skipped
  from unnest(v_ids) x where not exists (select 1 from payment_requests where id = x);

  for r in select * from payment_requests where id = any(v_ids) order by request_no, id loop
    if r.status <> v_from then
      v_skipped := v_skipped || jsonb_build_array(jsonb_build_object('id', r.id, 'request_no', r.request_no,
        'reason', format('đang ở trạng thái "%s", không còn chờ %s phản hồi', dntt_status_label(r.status), dntt_level_name(p_level))));
      continue;
    end if;
    v_note := nullif(trim(coalesce(p_notes ->> r.id::text, '')), '');
    update payment_requests set
      status = v_to, updated_at = now(),
      kt1_by = case when p_level = 1 then auth.uid() else kt1_by end,
      kt1_decision = case when p_level = 1 then p_decision else kt1_decision end,
      kt1_at = case when p_level = 1 then now() else kt1_at end,
      kt1_note = case when p_level = 1 then v_note else kt1_note end,
      kt2_by = case when p_level = 2 then auth.uid() else kt2_by end,
      kt2_decision = case when p_level = 2 then p_decision else kt2_decision end,
      kt2_at = case when p_level = 2 then now() else kt2_at end,
      kt2_note = case when p_level = 2 then v_note else kt2_note end,
      kt3_by = case when p_level = 3 then auth.uid() else kt3_by end,
      kt3_decision = case when p_level = 3 then p_decision else kt3_decision end,
      kt3_at = case when p_level = 3 then now() else kt3_at end,
      kt3_note = case when p_level = 3 then v_note else kt3_note end
    where id = r.id;
    perform _dntt_log(r.id, 'kt' || p_level || '_' || p_decision, v_from, v_to, v_note);
    v_n := v_n + 1;
  end loop;
  return jsonb_build_object('updated', v_n, 'skipped', v_skipped);
end $$;

-- ───────── 4. Ghi nhận thanh toán (giống bản 17/12, chỉ đổi tên cấp trong thông báo) ─────────
create or replace function public.dntt_mark_paid(p_id uuid, p_paid_date date)
returns public.payment_requests
language plpgsql security definer set search_path = public as $$
declare r payment_requests; d customer_debts;
begin
  if not dntt_is_approver(3) then
    raise exception 'Chỉ % (được cấu hình) mới ghi nhận thanh toán được.', dntt_level_name(3);
  end if;
  if p_paid_date is null then raise exception 'Vui lòng chọn ngày thanh toán.'; end if;
  select * into r from payment_requests where id = p_id for update;
  if not found then raise exception 'Không tìm thấy ĐNTT.'; end if;
  if r.status <> 'kt3' then
    raise exception 'ĐNTT đang ở trạng thái "%", chưa / không thể ghi nhận thanh toán.', dntt_status_label(r.status);
  end if;
  select * into d from customer_debts where customer_id = r.customer_id;
  update payment_requests set
    status = 'paid', paid_date = p_paid_date, paid_by = auth.uid(), paid_at = now(), updated_at = now(),
    snap_debt_total = coalesce(d.debt_total, 0), snap_debt_overdue = coalesce(d.debt_overdue, 0),
    snap_tax_luz = coalesce(d.tax_debt_luz, 0), snap_tax_cts = coalesce(d.tax_debt_cts, 0),
    snap_has_debt = (d.customer_id is not null)
  where id = p_id returning * into r;
  perform _dntt_log(p_id, 'paid', 'kt3', 'paid', null);
  return r;
end $$;

-- ───────── 5. Dòng ngoại tệ xuất "thông tin tài khoản xưởng" (giống bản 17/12; đổi thông báo; ĐNTT đã dọn ảnh → không QR) ─────────
create or replace function public.dntt_fx_lines(p_ids uuid[])
returns table (request_id uuid, request_no text, batch_id uuid, fx_content text, fx_account_name text, fx_account_no text,
               fx_qr jsonb, amount_cny numeric, exchange_rate numeric, customer_id text, sale_code text, sale_dept text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not dntt_is_approver(3) then raise exception 'Chỉ % (được cấu hình) mới xuất được file này.', dntt_level_name(3); end if;
  return query
    select r.id, r.request_no, b.id, b.fx_content, b.fx_account_name, b.fx_account_no,
           case when r.images_cleaned_at is null then b.fx_qr end, b.amount_cny,
           b.exchange_rate, r.customer_id, ps.ma_sale,
           (select s.value -> ps.department_id ->> 'name' from app_storage s where s.key = 'departments')
    from payment_requests r
    join cash_flow_batches b on b.request_id = r.id
    left join profiles ps on ps.id = r.created_by
    where r.id = any(p_ids) and r.status <> 'draft'
      and (b.amount_cny is not null or b.exchange_rate is not null or coalesce(trim(b.fx_content), '') <> ''
           or coalesce(trim(b.fx_account_name), '') <> '' or coalesce(trim(b.fx_account_no), '') <> '' or b.fx_qr is not null)
    order by r.created_at desc, r.id, b.id;
end $$;

-- ───────── 6. Danh sách màn Duyệt ĐNTT: ưu tiên công nợ đã sửa tay ─────────
-- Thứ tự lấy 4 số công nợ: đã sửa tay trên ĐNTT → (ĐNTT đã thanh toán) số chốt lúc thanh toán → công nợ KH hiện tại → 0.
-- Thêm 2 cột cuối (ai / lúc nào sửa tay công nợ) → đổi kiểu trả về nên phải xoá hàm cũ rồi tạo lại; web cũ vẫn chạy
-- (bỏ qua cột thừa).
drop function if exists public.dntt_approval_list(date);
create function public.dntt_approval_list(p_created_date date default null)
returns table (
  id uuid, request_no text, created_at timestamptz, customer_id text, customer_name text, seller_id text,
  status text, classification text, cts_phai_thu numeric, da_thu numeric, chenh_lech numeric, paid_date date,
  debt_total numeric, debt_overdue numeric, tax_debt_luz numeric, tax_debt_cts numeric,
  kt1_by_name text, kt1_decision text, kt1_at timestamptz, kt1_note text,
  kt2_by_name text, kt2_decision text, kt2_at timestamptz, kt2_note text,
  kt3_by_name text, kt3_decision text, kt3_at timestamptz, kt3_note text,
  created_by uuid, sale_name text, sale_code text, sale_dept text,
  debt_edited_at timestamptz, debt_edited_by_name text)
language sql stable security definer set search_path = public as $$
  select r.id, r.request_no, r.created_at, r.customer_id,
         (select c.data ->> 'companyName' from customers c where c.customer_id = r.customer_id limit 1),
         r.seller_id, r.status, r.classification, r.cts_phai_thu, r.da_thu, r.chenh_lech, r.paid_date,
         coalesce(case when r.debt_edited_at is not null then r.edit_debt_total
                       when r.status = 'paid' then r.snap_debt_total else d.debt_total end, 0),
         coalesce(case when r.debt_edited_at is not null then r.edit_debt_overdue
                       when r.status = 'paid' then r.snap_debt_overdue else d.debt_overdue end, 0),
         coalesce(case when r.debt_edited_at is not null then r.edit_tax_luz
                       when r.status = 'paid' then r.snap_tax_luz else d.tax_debt_luz end, 0),
         coalesce(case when r.debt_edited_at is not null then r.edit_tax_cts
                       when r.status = 'paid' then r.snap_tax_cts else d.tax_debt_cts end, 0),
         coalesce(nullif(trim(p1.full_name), ''), p1.email), r.kt1_decision, r.kt1_at, r.kt1_note,
         coalesce(nullif(trim(p2.full_name), ''), p2.email), r.kt2_decision, r.kt2_at, r.kt2_note,
         coalesce(nullif(trim(p3.full_name), ''), p3.email), r.kt3_decision, r.kt3_at, r.kt3_note,
         r.created_by, coalesce(nullif(trim(ps.full_name), ''), ps.email), ps.ma_sale,
         (select s.value -> ps.department_id ->> 'name' from app_storage s where s.key = 'departments'),
         r.debt_edited_at,
         case when r.debt_edited_at is not null then coalesce(nullif(trim(pe.full_name), ''), pe.email) end
  from payment_requests r
  left join customer_debts d on d.customer_id = r.customer_id
  left join profiles pe on pe.id = r.debt_edited_by
  left join profiles p1 on p1.id = r.kt1_by
  left join profiles p2 on p2.id = r.kt2_by
  left join profiles p3 on p3.id = r.kt3_by
  left join profiles ps on ps.id = r.created_by
  where r.status <> 'draft'
    and dntt_visible(r.created_by, r.customer_id)
    and exists (select 1 from cash_flow_batches b where b.request_id = r.id)
    and (p_created_date is null or (r.created_at at time zone 'Asia/Ho_Chi_Minh')::date = p_created_date)
  order by r.created_at desc
$$;

-- ───────── 7. Sửa tay 4 cột công nợ của 1 ĐNTT ─────────
-- Ai: người thuộc BẤT KỲ cấp duyệt nào (KT thanh toán / KT trưởng / KT thanh toán QT) trong cấu hình.
-- Khi nào: ĐNTT đã gửi duyệt (không phải Dự thảo) và CHƯA thanh toán (Đã thanh toán = khoá).
-- Phải nhập đủ 4 số (không có nợ thì nhập 0). Lịch sử ghi "số cũ → số mới" của các ô thay đổi.
create or replace function public._dntt_fmt_money(p numeric)
returns text language sql immutable as $$
  select replace(to_char(round(coalesce(p, 0)), 'FM999,999,999,999,999,990'), ',', '.')
$$;

-- 4 số công nợ ĐANG HIỆN của 1 ĐNTT (cùng thứ tự ưu tiên với dntt_approval_list)
create or replace function public._dntt_current_debts(p_id uuid)
returns numeric[] language sql stable security definer set search_path = public as $$
  select array[
    coalesce(case when r.debt_edited_at is not null then r.edit_debt_total
                  when r.status = 'paid' then r.snap_debt_total else d.debt_total end, 0),
    coalesce(case when r.debt_edited_at is not null then r.edit_debt_overdue
                  when r.status = 'paid' then r.snap_debt_overdue else d.debt_overdue end, 0),
    coalesce(case when r.debt_edited_at is not null then r.edit_tax_luz
                  when r.status = 'paid' then r.snap_tax_luz else d.tax_debt_luz end, 0),
    coalesce(case when r.debt_edited_at is not null then r.edit_tax_cts
                  when r.status = 'paid' then r.snap_tax_cts else d.tax_debt_cts end, 0)]
  from payment_requests r left join customer_debts d on d.customer_id = r.customer_id
  where r.id = p_id
$$;
revoke execute on function public._dntt_current_debts(uuid) from public, anon, authenticated;

-- Câu lịch sử "Số nợ 1.000 → 2.000; ..." (chỉ các ô thay đổi)
create or replace function public._dntt_debt_diff(p_old numeric[], p_new numeric[])
returns text language sql immutable as $$
  select string_agg(format('%s %s → %s', n.label, _dntt_fmt_money(p_old[n.i]), _dntt_fmt_money(p_new[n.i])), '; ' order by n.i)
  from (values (1, 'Số nợ'), (2, 'Nợ quá hạn'), (3, 'Công nợ thuế LUZ'), (4, 'Công nợ thuế CTS')) as n(i, label)
  where p_old[n.i] is distinct from p_new[n.i]
$$;

create or replace function public.dntt_set_debts(p_id uuid, p_debt_total numeric, p_debt_overdue numeric,
                                                 p_tax_debt_luz numeric, p_tax_debt_cts numeric)
returns void
language plpgsql security definer set search_path = public as $$
declare r payment_requests; v_old numeric[]; v_new numeric[];
begin
  if not (dntt_is_approver(1) or dntt_is_approver(2) or dntt_is_approver(3)) then
    raise exception 'Chỉ người thuộc cấp duyệt ĐNTT (được cấu hình) mới sửa được công nợ.';
  end if;
  if p_debt_total is null or p_debt_overdue is null or p_tax_debt_luz is null or p_tax_debt_cts is null then
    raise exception 'Phải nhập đủ 4 số công nợ (không có nợ thì nhập 0).';
  end if;
  select * into r from payment_requests where id = p_id for update;
  if not found then raise exception 'Không tìm thấy ĐNTT.'; end if;
  if r.status in ('draft', 'paid') then
    raise exception 'ĐNTT đang ở trạng thái "%", không sửa công nợ được.', dntt_status_label(r.status);
  end if;
  v_old := _dntt_current_debts(p_id);
  v_new := array[round(p_debt_total), round(p_debt_overdue), round(p_tax_debt_luz), round(p_tax_debt_cts)];
  if v_old = v_new then return; end if;   -- không đổi gì → không ghi
  update payment_requests set
    edit_debt_total = v_new[1], edit_debt_overdue = v_new[2], edit_tax_luz = v_new[3], edit_tax_cts = v_new[4],
    debt_edited_at = now(), debt_edited_by = auth.uid()
  where id = p_id;
  perform _dntt_log(p_id, 'debt_edit', r.status, r.status, _dntt_debt_diff(v_old, v_new));
end $$;
revoke execute on function public.dntt_set_debts(uuid, numeric, numeric, numeric, numeric) from public, anon;
grant execute on function public.dntt_set_debts(uuid, numeric, numeric, numeric, numeric) to authenticated;

-- Bỏ số sửa tay → ĐNTT hiện lại số tự động (công nợ KH đã import). Cùng điều kiện quyền / trạng thái như sửa.
create or replace function public.dntt_reset_debts(p_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare r payment_requests; v_old numeric[]; v_new numeric[];
begin
  if not (dntt_is_approver(1) or dntt_is_approver(2) or dntt_is_approver(3)) then
    raise exception 'Chỉ người thuộc cấp duyệt ĐNTT (được cấu hình) mới sửa được công nợ.';
  end if;
  select * into r from payment_requests where id = p_id for update;
  if not found then raise exception 'Không tìm thấy ĐNTT.'; end if;
  if r.status in ('draft', 'paid') then
    raise exception 'ĐNTT đang ở trạng thái "%", không sửa công nợ được.', dntt_status_label(r.status);
  end if;
  if r.debt_edited_at is null then return; end if;
  v_old := _dntt_current_debts(p_id);
  update payment_requests set edit_debt_total = null, edit_debt_overdue = null, edit_tax_luz = null, edit_tax_cts = null,
    debt_edited_at = null, debt_edited_by = null where id = p_id;
  v_new := _dntt_current_debts(p_id);
  perform _dntt_log(p_id, 'debt_reset', r.status, r.status,
    coalesce(_dntt_debt_diff(v_old, v_new), 'Số tự động trùng số đã sửa tay'));
end $$;
revoke execute on function public.dntt_reset_debts(uuid) from public, anon;
grant execute on function public.dntt_reset_debts(uuid) to authenticated;

-- ───────── 8. Dọn ảnh ĐNTT hằng tháng (TỰ ĐỘNG ngày 1 + nút Admin bấm tay dự phòng) ─────────
-- Được dọn: ảnh trong thư mục của ĐNTT "Đã thanh toán" có ngày thanh toán TRƯỚC ngày 1 tháng hiện tại (giờ Việt Nam).
-- Ảnh mà ĐNTT khác (chưa đến hạn dọn) còn trỏ tới thì KHÔNG dọn.
-- Tự động: Edge Function "dntt-clean-images" (chạy bằng quyền service_role) do lịch hẹn giờ gọi — xem file
-- 2026-12-18b-dntt-don-anh-tu-dong.sql. Bấm tay: Admin ở Cài đặt → Quy trình duyệt ĐNTT.
-- Mỗi lần dọn (tự động hay bấm tay, thành công hay lỗi) đều ghi vào bảng dntt_clean_runs → Cài đặt hiện lần gần nhất.
create or replace function public._dntt_clean_cutoff()
returns date language sql stable as $$
  select date_trunc('month', (now() at time zone 'Asia/Ho_Chi_Minh'))::date
$$;

create or replace function public._dntt_request_cleanable(p_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from payment_requests r
                 where r.id = p_id and r.status = 'paid' and r.paid_date < _dntt_clean_cutoff())
$$;

-- File có đến hạn dọn không (KHÔNG xét người gọi)
create or replace function public._dntt_file_due(p_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select _dntt_request_cleanable(_dntt_path_request(p_name))
    and not exists (select 1 from cash_flow_batches b
                    where b.fx_qr->>'path' = p_name and b.request_id is distinct from _dntt_path_request(p_name)
                      and not coalesce(_dntt_request_cleanable(b.request_id), false))
    and not exists (select 1 from payment_requests r, jsonb_array_elements(r.payment_images) f
                    where f->>'path' = p_name and r.id <> _dntt_path_request(p_name) and not _dntt_request_cleanable(r.id))
$$;

-- Admin được xoá file đến hạn dọn (quyền xoá trong kho Storage cho nút bấm tay)
create or replace function public.dntt_file_cleanable(p_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and is_admin() and _dntt_file_due(p_name)
$$;

drop policy if exists dntt_files_clean_delete on storage.objects;
create policy dntt_files_clean_delete on storage.objects for delete
  using (bucket_id = 'dntt-files' and dntt_file_cleanable(name));

-- Nhật ký các lần dọn. mode: auto | manual. status: ok | partial (còn ảnh chưa xoá được) | blocked (chốt an toàn
-- dừng, không xoá) | error.
create table if not exists public.dntt_clean_runs (
  id              bigserial primary key,
  mode            text not null check (mode in ('auto', 'manual')),
  status          text not null check (status in ('ok', 'partial', 'blocked', 'error')),
  files_deleted   int not null default 0,
  bytes_freed     bigint not null default 0,
  files_failed    int not null default 0,
  requests_marked int not null default 0,
  message         text,
  actor           uuid,
  actor_name      text,
  created_at      timestamptz not null default now()
);
alter table public.dntt_clean_runs enable row level security;
revoke all on public.dntt_clean_runs from anon;
revoke insert, update, delete, truncate on public.dntt_clean_runs from authenticated;
grant select on public.dntt_clean_runs to authenticated;
drop policy if exists "Admin xem nhat ky don anh" on public.dntt_clean_runs;
create policy "Admin xem nhat ky don anh" on public.dntt_clean_runs for select using (is_admin());

-- Danh sách file đến hạn dọn + tổng kho (dùng chung cho nút bấm tay và Edge Function)
create or replace function public._dntt_clean_list()
returns jsonb language sql stable security definer set search_path = public as $$
  with due as (
    select x.name, coalesce((x.metadata->>'size')::bigint, 0) as size
    from storage.objects x where x.bucket_id = 'dntt-files' and _dntt_file_due(x.name)
  )
  select jsonb_build_object(
    'cutoff', _dntt_clean_cutoff(),
    'requests', (select count(distinct _dntt_path_request(name)) from due),
    'files', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'size', size, 'request_id', _dntt_path_request(name))) from due), '[]'::jsonb),
    'total_bytes', (select coalesce(sum(size), 0) from due),
    'all_files', (select count(*) from storage.objects y where y.bucket_id = 'dntt-files'),
    'all_bytes', (select coalesce(sum(coalesce((y.metadata->>'size')::bigint, 0)), 0) from storage.objects y where y.bucket_id = 'dntt-files'))
$$;
revoke execute on function public._dntt_clean_list() from public, anon, authenticated;

-- Ghi "đã dọn ảnh" cho ĐNTT đến hạn mà KHÔNG còn file nào trong kho (+ lịch sử từng ĐNTT). Trả số ĐNTT đã ghi.
create or replace function public._dntt_mark_cleaned(p_actor uuid, p_actor_name text)
returns int language plpgsql security definer set search_path = public as $$
declare v_ids uuid[];
begin
  select coalesce(array_agg(r.id), '{}') into v_ids from payment_requests r
  where r.status = 'paid' and r.paid_date < _dntt_clean_cutoff() and r.images_cleaned_at is null
    and (jsonb_array_length(r.payment_images) > 0
         or exists (select 1 from cash_flow_batches b where b.request_id = r.id and b.fx_qr is not null))
    and not exists (select 1 from storage.objects x
                    where x.bucket_id = 'dntt-files' and _dntt_path_request(x.name) = r.id);
  update payment_requests set images_cleaned_at = now() where id = any(v_ids);
  insert into payment_request_history (request_id, action, from_status, to_status, note, actor, actor_name)
  select id, 'images_cleaned', 'paid', 'paid', 'Dọn ảnh QR + ảnh thanh toán (định kỳ hằng tháng)', p_actor, p_actor_name
  from unnest(v_ids) as id;
  return coalesce(array_length(v_ids, 1), 0);
end $$;
revoke execute on function public._dntt_mark_cleaned(uuid, text) from public, anon, authenticated;

-- Ghi kết quả 1 lần dọn: đánh dấu ĐNTT đã dọn + 1 dòng nhật ký. Trả số ĐNTT đã đánh dấu.
create or replace function public._dntt_finish_clean(p_mode text, p_status text, p_deleted int, p_bytes bigint,
                                                     p_failed int, p_message text, p_actor uuid, p_actor_name text)
returns int language plpgsql security definer set search_path = public as $$
declare v_marked int := 0;
begin
  if p_status <> 'blocked' then v_marked := _dntt_mark_cleaned(p_actor, p_actor_name); end if;
  insert into dntt_clean_runs (mode, status, files_deleted, bytes_freed, files_failed, requests_marked, message, actor, actor_name)
  values (p_mode, p_status, coalesce(p_deleted, 0), coalesce(p_bytes, 0), coalesce(p_failed, 0), v_marked,
          left(p_message, 2000), p_actor, p_actor_name);
  return v_marked;
end $$;
revoke execute on function public._dntt_finish_clean(text, text, int, bigint, int, text, uuid, text) from public, anon, authenticated;

-- ── Nút bấm tay (Admin) ──
create or replace function public.dntt_clean_images_list()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Chỉ Admin được dọn ảnh ĐNTT.'; end if;
  return _dntt_clean_list();
end $$;
revoke execute on function public.dntt_clean_images_list() from public, anon;
grant execute on function public.dntt_clean_images_list() to authenticated;

drop function if exists public.dntt_mark_images_cleaned();
create or replace function public.dntt_mark_images_cleaned(p_deleted int, p_bytes bigint, p_failed int)
returns int language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Chỉ Admin được dọn ảnh ĐNTT.'; end if;
  return _dntt_finish_clean('manual', case when coalesce(p_failed, 0) > 0 then 'partial' else 'ok' end,
                            p_deleted, p_bytes, p_failed, null, auth.uid(), _dntt_my_name());
end $$;
revoke execute on function public.dntt_mark_images_cleaned(int, bigint, int) from public, anon;
grant execute on function public.dntt_mark_images_cleaned(int, bigint, int) to authenticated;

-- ── Tự động (chỉ service_role = Edge Function "dntt-clean-images" gọi được) ──
create or replace function public.dntt_clean_job_list()
returns jsonb language sql stable security definer set search_path = public as $$
  select _dntt_clean_list()
$$;
revoke execute on function public.dntt_clean_job_list() from public, anon, authenticated;
grant execute on function public.dntt_clean_job_list() to service_role;

create or replace function public.dntt_clean_job_finish(p_status text, p_deleted int, p_bytes bigint, p_failed int, p_message text)
returns int language sql security definer set search_path = public as $$
  select _dntt_finish_clean('auto', p_status, p_deleted, p_bytes, p_failed, p_message, null, 'Tự động (hằng tháng)')
$$;
revoke execute on function public.dntt_clean_job_finish(text, int, bigint, int, text) from public, anon, authenticated;
grant execute on function public.dntt_clean_job_finish(text, int, bigint, int, text) to service_role;
