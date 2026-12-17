-- =====================================================================================================
-- 2026-12-17  QUY TRÌNH DUYỆT ĐỀ NGHỊ THANH TOÁN (ĐNTT) — THANH TOÁN HỘ
--
-- Chạy trong SQL Editor của dự án **cts-contract** (KHÔNG phải "CTS CRM"). Chạy lại nhiều lần vẫn an toàn.
-- Phải chạy file này TRƯỚC khi gộp code "Duyệt ĐNTT" lên web.
--
-- Không sửa dữ liệu cũ: ĐNTT tạo trước khi có quy trình KHÔNG có dòng trong payment_requests → hiện "(ĐNTT cũ)",
-- sửa, Lưu và In như trước và KHÔNG bao giờ vào quy trình duyệt. Chỉ ĐNTT tạo mới sau khi lên web mới có dòng
-- payment_requests (BA chốt Q07, 17/12/2026).
--
--   • payment_requests          : 1 dòng = 1 ĐNTT (id = cash_flow_batches.request_id). Trạng thái, Phân loại,
--                                 ảnh thanh toán, phản hồi KT1/KT2/KT3, ngày thanh toán, công nợ chốt khi thanh toán.
--   • payment_request_history   : lịch sử tạo mới / gửi duyệt / duyệt / từ chối / thanh toán (không sửa, không xoá).
--   • customer_debts            : công nợ khách hàng (4 số), chỉ cập nhật qua import.
--   • cash_flow_batches         : thêm Tên chủ TK, STK, Mã QR cho từng dòng ngoại tệ.
--   • app_storage 'dntt_approval_flow' : người duyệt từng cấp { "kt1": [uuid], "kt2": [...], "kt3": [...] }.
--   • Bucket Storage 'dntt-files': ảnh thanh toán + ảnh QR (chỉ nhận ảnh JPG/PNG/WEBP, tối đa 2 MB/file).
--   • dntt_orphan_files(): liệt kê ảnh thừa cho script dọn định kỳ scripts/cleanup-dntt-orphans.mjs.
--
-- Mọi thay đổi trạng thái chỉ đi qua các hàm dntt_* (kiểm tra quyền + trạng thái ngay trong database, khoá dòng
-- để 2 người bấm cùng lúc không ghi đè nhau). Web không ghi thẳng vào các bảng mới được.
-- =====================================================================================================

-- ───────── 1. Cột mới cho dòng ngoại tệ ─────────
alter table public.cash_flow_batches add column if not exists fx_account_name text;  -- Tên chủ TK
alter table public.cash_flow_batches add column if not exists fx_account_no   text;  -- STK (giữ dạng chữ: không mất số 0 đầu)
alter table public.cash_flow_batches add column if not exists fx_qr           jsonb; -- { path, mediaType } trong bucket dntt-files
create index if not exists cash_flow_batches_request_id_idx on public.cash_flow_batches (request_id);

-- ───────── 2. Bảng ĐNTT ─────────
create table if not exists public.payment_requests (
  id              uuid primary key,
  customer_id     text not null,
  branch_tax_code text,
  seller_id       text,
  request_no      text,
  request_date    date,
  classification  text check (classification in ('new_order', 'old_debt')),   -- Đơn hàng mới / Công nợ cũ
  status          text not null default 'draft'
                  check (status in ('draft', 'pending', 'rejected', 'kt1', 'kt2', 'kt3', 'paid')),
  cts_phai_thu    numeric,
  da_thu          numeric,
  chenh_lech      numeric,
  payment_images  jsonb not null default '[]'::jsonb,                          -- [{ path, mediaType, name }]
  kt1_by uuid, kt1_decision text, kt1_at timestamptz, kt1_note text,
  kt2_by uuid, kt2_decision text, kt2_at timestamptz, kt2_note text,
  kt3_by uuid, kt3_decision text, kt3_at timestamptz, kt3_note text,
  paid_date       date,
  paid_by         uuid,
  paid_at         timestamptz,
  snap_debt_total   numeric,       -- công nợ KH chốt lúc ghi nhận thanh toán
  snap_debt_overdue numeric,
  snap_tax_luz      numeric,
  snap_tax_cts      numeric,
  snap_has_debt     boolean,       -- lúc thanh toán KH đã có số công nợ chưa (chỉ để tra cứu; số chốt vẫn ghi 0 — BA chốt Q18)
  created_by      uuid not null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists payment_requests_created_at_idx on public.payment_requests (created_at desc);
create index if not exists payment_requests_customer_idx on public.payment_requests (customer_id);

create table if not exists public.payment_request_history (
  id          bigserial primary key,
  request_id  uuid not null references public.payment_requests(id) on delete cascade,
  action      text not null,      -- create | submit | kt1_approve | kt1_reject | ... | paid
  from_status text,
  to_status   text,
  note        text,
  actor       uuid,
  actor_name  text,               -- tên người thao tác TẠI THỜI ĐIỂM đó
  created_at  timestamptz not null default now()
);
create index if not exists payment_request_history_req_idx on public.payment_request_history (request_id, id);

create table if not exists public.customer_debts (
  customer_id  text primary key,
  debt_total   numeric not null,   -- Số nợ
  debt_overdue numeric not null,   -- Nợ quá hạn
  tax_debt_luz numeric not null,   -- Công nợ thuế LUZ
  tax_debt_cts numeric not null,   -- Công nợ thuế CTS
  updated_at   timestamptz not null default now(),
  updated_by   uuid
);

-- ───────── 3. Hàm phụ ─────────
create or replace function public.dntt_status_label(p_status text)
returns text language sql immutable as $$
  select case p_status
    when 'draft' then 'Dự thảo' when 'pending' then 'Chờ duyệt' when 'rejected' then 'Từ chối'
    when 'kt1' then 'KT1 duyệt' when 'kt2' then 'KT2 duyệt' when 'kt3' then 'KT3 duyệt'
    when 'paid' then 'Đã thanh toán' else coalesce(p_status, '') end
$$;

-- Sửa được ĐNTT của khách này không (giống hệt quyền sửa cash_flow_batches: admin, người tạo, Sale phụ trách khách)
create or replace function public.dntt_can_edit_owner(p_created_by uuid, p_customer_id text)
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and (
    is_admin() or p_created_by = auth.uid() or exists (
      select 1 from customers c
      where c.customer_id = p_customer_id
        and (c.data -> 'assignedSale' ->> 'name') = (select full_name from profiles where id = auth.uid())))
$$;

-- Xem được ĐNTT không: Admin, người tạo, Sale phụ trách KH. HCNS KHÔNG xem (BA chốt Q10, 17/12/2026).
create or replace function public.dntt_visible(p_created_by uuid, p_customer_id text)
returns boolean language sql stable security definer set search_path = public as $$
  select dntt_can_edit_owner(p_created_by, p_customer_id)
$$;

-- Người đang đăng nhập có thuộc cấp duyệt p_level (1/2/3) không. Phải còn là Admin tại thời điểm thao tác.
create or replace function public.dntt_is_approver(p_level int)
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and is_admin() and exists (
    select 1 from app_storage s
    where s.key = 'dntt_approval_flow'
      and jsonb_typeof(s.value -> ('kt' || p_level)) = 'array'
      and (s.value -> ('kt' || p_level)) ? auth.uid()::text)
$$;

create or replace function public._dntt_my_name()
returns text language sql stable security definer set search_path = public as $$
  select coalesce(nullif(trim(full_name), ''), email, id::text) from profiles where id = auth.uid()
$$;

create or replace function public._dntt_log(p_id uuid, p_action text, p_from text, p_to text, p_note text)
returns void language sql security definer set search_path = public as $$
  insert into payment_request_history (request_id, action, from_status, to_status, note, actor, actor_name)
  values (p_id, p_action, p_from, p_to, p_note, auth.uid(), _dntt_my_name())
$$;
revoke execute on function public._dntt_log(uuid, text, text, text, text) from public, anon, authenticated;

-- ───────── 4. Quyền trên bảng: chỉ ĐỌC trực tiếp, GHI qua hàm ─────────
alter table public.payment_requests enable row level security;
alter table public.payment_request_history enable row level security;
alter table public.customer_debts enable row level security;

revoke insert, update, delete, truncate on public.payment_requests, public.payment_request_history, public.customer_debts
  from anon, authenticated;
revoke all on public.payment_requests, public.payment_request_history, public.customer_debts from anon;
grant select on public.payment_requests, public.payment_request_history, public.customer_debts to authenticated;

drop policy if exists "Xem DNTT theo quyen" on public.payment_requests;
create policy "Xem DNTT theo quyen" on public.payment_requests for select
  using (dntt_visible(created_by, customer_id));

drop policy if exists "Xem lich su DNTT theo quyen" on public.payment_request_history;
create policy "Xem lich su DNTT theo quyen" on public.payment_request_history for select
  using (exists (select 1 from payment_requests r where r.id = request_id and dntt_visible(r.created_by, r.customer_id)));

-- Công nợ: Admin xem hết; Sale chỉ KH mình quản lý; HCNS không xem.
drop policy if exists "Xem cong no KH" on public.customer_debts;
create policy "Xem cong no KH" on public.customer_debts for select
  using (is_admin() or (auth.uid() is not null and not is_hr() and exists (
    select 1 from customers c
    where c.customer_id = customer_debts.customer_id
      and (c.created_by = auth.uid()
           or (c.data -> 'assignedSale' ->> 'name') = (select full_name from profiles where id = auth.uid())))));

-- ───────── 5. Khoá nội dung ĐNTT khi không còn ở Dự thảo / Từ chối ─────────
-- Chặn mọi đường sửa (màn ĐNTT, Tổng hợp chung, gọi API thẳng): các cột lấy từ ĐNTT không đổi được, không thêm /
-- xoá lô của ĐNTT đã gửi duyệt. Các cột Tổng hợp chung tự nhập (Ghi chú, Báo giá, Ngày chuyển xưởng, Thuế phí, Lần 2...)
-- vẫn sửa được như cũ.
create or replace function public.dntt_guard_batches()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_status text; v_no text;
begin
  if tg_op in ('UPDATE', 'DELETE') then
    if old.request_id is not null then
    select status, request_no into v_status, v_no from payment_requests where id = old.request_id;
    if v_status is not null and v_status not in ('draft', 'rejected') then
      if tg_op = 'DELETE' then
        raise exception 'ĐNTT % đang ở trạng thái "%" nên không xoá được dòng này.', coalesce(v_no, ''), dntt_status_label(v_status);
      end if;
      if (new.customer_id, new.branch_tax_code, new.seller_id, new.bank_account, new.bank_name, new.payment_request_no,
          new.goods_desc, new.deposit_vnd, new.customer_paid_total, new.customer_paid_date, new.order_date,
          new.exchange_rate, new.amount_cny, new.cny_transferred, new.request_id, new.fx_content,
          new.sale_name, new.sale_phone, new.fx_account_name, new.fx_account_no, new.fx_qr)
         is distinct from
         (old.customer_id, old.branch_tax_code, old.seller_id, old.bank_account, old.bank_name, old.payment_request_no,
          old.goods_desc, old.deposit_vnd, old.customer_paid_total, old.customer_paid_date, old.order_date,
          old.exchange_rate, old.amount_cny, old.cny_transferred, old.request_id, old.fx_content,
          old.sale_name, old.sale_phone, old.fx_account_name, old.fx_account_no, old.fx_qr) then
        raise exception 'ĐNTT % đang ở trạng thái "%" nên không sửa được nội dung lấy từ ĐNTT.', coalesce(v_no, ''), dntt_status_label(v_status);
      end if;
    end if;
    end if;
  end if;
  if tg_op <> 'DELETE' and new.request_id is not null then
    if tg_op = 'UPDATE' then
      if new.request_id is not distinct from old.request_id then
        return new;
      end if;
    end if;
    select status, request_no into v_status, v_no from payment_requests where id = new.request_id;
    if v_status is not null and v_status not in ('draft', 'rejected') then
      raise exception 'ĐNTT % đang ở trạng thái "%" nên không thêm dòng được.', coalesce(v_no, ''), dntt_status_label(v_status);
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

drop trigger if exists dntt_guard_batches on public.cash_flow_batches;
create trigger dntt_guard_batches before insert or update or delete on public.cash_flow_batches
  for each row execute function public.dntt_guard_batches();

-- ───────── 6. Lưu thông tin chung ĐNTT (nút Lưu / Lưu và gửi duyệt) ─────────
-- Gọi được khi ĐNTT chưa có (tạo mới → Dự thảo) hoặc đang Dự thảo / Từ chối. Trạng thái giữ nguyên.
create or replace function public.dntt_save_header(
  p_id uuid, p_customer_id text, p_branch_tax_code text, p_seller_id text, p_request_no text, p_request_date date,
  p_classification text, p_cts_phai_thu numeric, p_da_thu numeric, p_chenh_lech numeric, p_payment_images jsonb)
returns public.payment_requests
language plpgsql security definer set search_path = public as $$
declare r payment_requests; v_owner uuid;
begin
  if auth.uid() is null or not (is_admin() or is_approved()) then
    raise exception 'Tài khoản chưa được duyệt, không lưu được ĐNTT.';
  end if;
  if p_id is null then raise exception 'Thiếu mã ĐNTT.'; end if;
  if coalesce(trim(p_customer_id), '') = '' then raise exception 'Vui lòng chọn khách hàng.'; end if;
  if p_classification is null or p_classification not in ('new_order', 'old_debt') then
    raise exception 'Vui lòng chọn Phân loại (Đơn hàng mới / Công nợ cũ).';
  end if;
  if jsonb_typeof(coalesce(p_payment_images, '[]'::jsonb)) <> 'array' then raise exception 'Danh sách ảnh không hợp lệ.'; end if;

  select * into r from payment_requests where id = p_id for update;
  if found then
    if not dntt_can_edit_owner(r.created_by, r.customer_id) then raise exception 'Bạn không có quyền sửa ĐNTT này.'; end if;
    if r.status not in ('draft', 'rejected') then
      raise exception 'ĐNTT đang ở trạng thái "%", không sửa được.', dntt_status_label(r.status);
    end if;
    update payment_requests set
      customer_id = p_customer_id, branch_tax_code = p_branch_tax_code, seller_id = p_seller_id,
      request_no = p_request_no, request_date = p_request_date, classification = p_classification,
      cts_phai_thu = p_cts_phai_thu, da_thu = p_da_thu, chenh_lech = p_chenh_lech,
      payment_images = coalesce(p_payment_images, '[]'::jsonb), updated_at = now()
    where id = p_id returning * into r;
    return r;
  end if;

  -- ĐNTT mới, hoặc ĐNTT cũ (đã có lô với request_id này) được lưu lại lần đầu → người lưu phải sửa được các lô đó.
  if exists (select 1 from cash_flow_batches b where b.request_id = p_id
             and not dntt_can_edit_owner(b.created_by, b.customer_id)) then
    raise exception 'Bạn không có quyền sửa ĐNTT này.';
  end if;
  select b.created_by into v_owner from cash_flow_batches b where b.request_id = p_id and b.created_by is not null limit 1;
  insert into payment_requests (id, customer_id, branch_tax_code, seller_id, request_no, request_date, classification,
                                cts_phai_thu, da_thu, chenh_lech, payment_images, status, created_by)
  values (p_id, p_customer_id, p_branch_tax_code, p_seller_id, p_request_no, p_request_date, p_classification,
          p_cts_phai_thu, p_da_thu, p_chenh_lech, coalesce(p_payment_images, '[]'::jsonb), 'draft', coalesce(v_owner, auth.uid()))
  returning * into r;
  perform _dntt_log(p_id, 'create', null, 'draft', null);
  return r;
end $$;

-- ───────── 7. Gửi duyệt ─────────
create or replace function public.dntt_submit(p_id uuid)
returns public.payment_requests
language plpgsql security definer set search_path = public as $$
declare r payment_requests; v_from text;
begin
  select * into r from payment_requests where id = p_id for update;
  if not found then raise exception 'Không tìm thấy ĐNTT (hãy Lưu trước).'; end if;
  if not dntt_can_edit_owner(r.created_by, r.customer_id) then raise exception 'Bạn không có quyền gửi duyệt ĐNTT này.'; end if;
  if r.status not in ('draft', 'rejected') then
    raise exception 'ĐNTT đang ở trạng thái "%", không gửi duyệt được.', dntt_status_label(r.status);
  end if;
  if r.classification is null then raise exception 'Vui lòng chọn Phân loại trước khi gửi duyệt.'; end if;
  if not exists (select 1 from cash_flow_batches b where b.request_id = p_id) then
    raise exception 'ĐNTT chưa có dòng chứng từ / ngoại tệ nào.';
  end if;
  v_from := r.status;
  update payment_requests set status = 'pending', updated_at = now() where id = p_id returning * into r;
  perform _dntt_log(p_id, 'submit', v_from, 'pending', null);
  return r;
end $$;

-- ───────── 8. KT1/KT2/KT3 phản hồi (1 hoặc nhiều ĐNTT) ─────────
-- p_notes: { "<id ĐNTT>": "note", ... }. Từ chối bắt buộc Note từng ĐNTT (thiếu Note → không ĐNTT nào đổi).
-- ĐNTT không còn chờ cấp này (người cùng cấp đã phản hồi trước, ĐNTT đã bị xoá…) → BỎ QUA ĐNTT đó, vẫn cập nhật các
-- ĐNTT còn lại và trả về danh sách bị bỏ qua kèm lý do (BA chốt Q24, 17/12/2026).
-- Trả về: { "updated": số ĐNTT đã cập nhật, "skipped": [{ "id", "request_no", "reason" }] }
-- Đổi kiểu trả về (int → jsonb) nên phải xoá hàm cũ trước.
drop function if exists public.dntt_respond(uuid[], int, text, jsonb);
create or replace function public.dntt_respond(p_ids uuid[], p_level int, p_decision text, p_notes jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare r payment_requests; v_from text; v_to text; v_note text; v_ids uuid[]; v_n int := 0;
        v_skipped jsonb := '[]'::jsonb; v_missing text;
begin
  if p_level not in (1, 2, 3) then raise exception 'Cấp duyệt không hợp lệ.'; end if;
  if p_decision not in ('approve', 'reject') then raise exception 'Quyết định không hợp lệ.'; end if;
  if not dntt_is_approver(p_level) then raise exception 'Bạn không thuộc cấp KT% trong cấu hình quy trình duyệt.', p_level; end if;
  select array_agg(distinct x) into v_ids from unnest(p_ids) x where x is not null;
  if v_ids is null then raise exception 'Chưa chọn ĐNTT nào.'; end if;

  v_from := case p_level when 1 then 'pending' when 2 then 'kt1' else 'kt2' end;
  v_to   := case when p_decision = 'reject' then 'rejected' else 'kt' || p_level end;

  perform 1 from payment_requests where id = any(v_ids) order by id for update;  -- khoá theo thứ tự id, tránh kẹt

  -- Từ chối: kiểm tra Note của mọi ĐNTT còn chờ cấp này TRƯỚC khi cập nhật (lỗi nhập liệu → không đổi gì)
  if p_decision = 'reject' then
    select string_agg(coalesce(request_no, '?'), ', ' order by request_no) into v_missing
    from payment_requests
    where id = any(v_ids) and status = v_from and nullif(trim(coalesce(p_notes ->> id::text, '')), '') is null;
    if v_missing is not null then
      raise exception 'ĐNTT % chưa nhập Note (bắt buộc khi Từ chối). Không ĐNTT nào được cập nhật.', v_missing;
    end if;
  end if;

  -- ĐNTT đã bị xoá
  select v_skipped || coalesce(jsonb_agg(jsonb_build_object('id', x, 'request_no', null, 'reason', 'ĐNTT không còn tồn tại')), '[]'::jsonb)
    into v_skipped
  from unnest(v_ids) x where not exists (select 1 from payment_requests where id = x);

  for r in select * from payment_requests where id = any(v_ids) order by request_no, id loop
    if r.status <> v_from then
      v_skipped := v_skipped || jsonb_build_array(jsonb_build_object('id', r.id, 'request_no', r.request_no,
        'reason', format('đang ở trạng thái "%s", không còn chờ KT%s phản hồi', dntt_status_label(r.status), p_level)));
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

-- ───────── 9. KT3 ghi nhận thanh toán (chốt công nợ KH tại thời điểm này) ─────────
create or replace function public.dntt_mark_paid(p_id uuid, p_paid_date date)
returns public.payment_requests
language plpgsql security definer set search_path = public as $$
declare r payment_requests; d customer_debts;
begin
  if not dntt_is_approver(3) then raise exception 'Chỉ Kế toán 3 (được cấu hình) mới ghi nhận thanh toán được.'; end if;
  if p_paid_date is null then raise exception 'Vui lòng chọn ngày thanh toán.'; end if;
  select * into r from payment_requests where id = p_id for update;
  if not found then raise exception 'Không tìm thấy ĐNTT.'; end if;
  if r.status <> 'kt3' then
    raise exception 'ĐNTT đang ở trạng thái "%", chưa / không thể ghi nhận thanh toán.', dntt_status_label(r.status);
  end if;
  select * into d from customer_debts where customer_id = r.customer_id;
  update payment_requests set
    status = 'paid', paid_date = p_paid_date, paid_by = auth.uid(), paid_at = now(), updated_at = now(),
    -- KH chưa có số công nợ → chốt 0 (BA chốt Q18)
    snap_debt_total = coalesce(d.debt_total, 0), snap_debt_overdue = coalesce(d.debt_overdue, 0),
    snap_tax_luz = coalesce(d.tax_debt_luz, 0), snap_tax_cts = coalesce(d.tax_debt_cts, 0),
    snap_has_debt = (d.customer_id is not null)
  where id = p_id returning * into r;
  perform _dntt_log(p_id, 'paid', 'kt3', 'paid', null);
  return r;
end $$;

-- ───────── 10. Danh sách màn Duyệt ĐNTT (không gồm Dự thảo) ─────────
create or replace function public.dntt_approval_list(p_created_date date default null)
returns table (
  id uuid, request_no text, created_at timestamptz, customer_id text, customer_name text, seller_id text,
  status text, classification text, cts_phai_thu numeric, da_thu numeric, chenh_lech numeric, paid_date date,
  debt_total numeric, debt_overdue numeric, tax_debt_luz numeric, tax_debt_cts numeric,
  kt1_by_name text, kt1_decision text, kt1_at timestamptz, kt1_note text,
  kt2_by_name text, kt2_decision text, kt2_at timestamptz, kt2_note text,
  kt3_by_name text, kt3_decision text, kt3_at timestamptz, kt3_note text,
  created_by uuid, sale_name text, sale_code text, sale_dept text)
language sql stable security definer set search_path = public as $$
  select r.id, r.request_no, r.created_at, r.customer_id,
         (select c.data ->> 'companyName' from customers c where c.customer_id = r.customer_id limit 1),
         r.seller_id, r.status, r.classification, r.cts_phai_thu, r.da_thu, r.chenh_lech, r.paid_date,
         -- KH chưa có số công nợ → 0 (BA chốt Q18)
         coalesce(case when r.status = 'paid' then r.snap_debt_total   else d.debt_total   end, 0),
         coalesce(case when r.status = 'paid' then r.snap_debt_overdue else d.debt_overdue end, 0),
         coalesce(case when r.status = 'paid' then r.snap_tax_luz      else d.tax_debt_luz end, 0),
         coalesce(case when r.status = 'paid' then r.snap_tax_cts      else d.tax_debt_cts end, 0),
         coalesce(nullif(trim(p1.full_name), ''), p1.email), r.kt1_decision, r.kt1_at, r.kt1_note,
         coalesce(nullif(trim(p2.full_name), ''), p2.email), r.kt2_decision, r.kt2_at, r.kt2_note,
         coalesce(nullif(trim(p3.full_name), ''), p3.email), r.kt3_decision, r.kt3_at, r.kt3_note,
         r.created_by, coalesce(nullif(trim(ps.full_name), ''), ps.email), ps.ma_sale,
         (select s.value -> ps.department_id ->> 'name' from app_storage s where s.key = 'departments')
  from payment_requests r
  left join customer_debts d on d.customer_id = r.customer_id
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

-- ───────── 11. Lịch sử 1 ĐNTT ─────────
create or replace function public.dntt_history(p_id uuid)
returns table (id bigint, action text, from_status text, to_status text, note text, actor_name text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select h.id, h.action, h.from_status, h.to_status, h.note, h.actor_name, h.created_at
  from payment_request_history h join payment_requests r on r.id = h.request_id
  where h.request_id = p_id and dntt_visible(r.created_by, r.customer_id)
  order by h.created_at, h.id
$$;

-- ───────── 12. Dòng ngoại tệ để xuất "thông tin tài khoản xưởng" (chỉ KT3) ─────────
create or replace function public.dntt_fx_lines(p_ids uuid[])
returns table (request_id uuid, request_no text, batch_id uuid, fx_content text, fx_account_name text, fx_account_no text,
               fx_qr jsonb, amount_cny numeric, exchange_rate numeric, customer_id text, sale_code text, sale_dept text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not dntt_is_approver(3) then raise exception 'Chỉ Kế toán 3 (được cấu hình) mới xuất được file này.'; end if;
  return query
    select r.id, r.request_no, b.id, b.fx_content, b.fx_account_name, b.fx_account_no, b.fx_qr, b.amount_cny,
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

-- ───────── 13. Import công nợ khách hàng (chỉ Admin) ─────────
-- p_rows: [{ "customer_id": "KH001", "debt_total": 100000, "debt_overdue": 0, "tax_debt_luz": 0, "tax_debt_cts": 0 }]
-- Kiểm tra lại ngay trong database (không tin web): trùng mã KH hoặc số không hợp lệ → từ chối cả file.
-- KH có trên file nhưng không có trên hệ thống → bỏ qua. KH không có trên file → giữ nguyên số cũ.
create or replace function public.dntt_import_debts(p_rows jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_total int; v_dup int; v_bad int; v_found int;
begin
  if not is_admin() then raise exception 'Chỉ Admin được import công nợ.'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then raise exception 'File không có dòng dữ liệu.'; end if;

  select count(*) into v_total from jsonb_array_elements(p_rows);
  select count(*) into v_dup from (
    select trim(coalesce(e ->> 'customer_id', '')) code, count(*) over (partition by trim(coalesce(e ->> 'customer_id', ''))) n
    from jsonb_array_elements(p_rows) e) x
  where x.code <> '' and x.n > 1;
  select count(*) into v_bad from jsonb_array_elements(p_rows) e
    where jsonb_typeof(e -> 'debt_total') is distinct from 'number' or jsonb_typeof(e -> 'debt_overdue') is distinct from 'number'
       or jsonb_typeof(e -> 'tax_debt_luz') is distinct from 'number' or jsonb_typeof(e -> 'tax_debt_cts') is distinct from 'number';
  if v_dup > 0 or v_bad > 0 then
    raise exception 'File không hợp lệ: % dòng trùng mã KH, % dòng sai định dạng số. Chưa cập nhật gì.', v_dup, v_bad;
  end if;

  insert into customer_debts (customer_id, debt_total, debt_overdue, tax_debt_luz, tax_debt_cts, updated_at, updated_by)
  select i.code, (i.e ->> 'debt_total')::numeric, (i.e ->> 'debt_overdue')::numeric,
         (i.e ->> 'tax_debt_luz')::numeric, (i.e ->> 'tax_debt_cts')::numeric, now(), auth.uid()
  from (select trim(coalesce(e ->> 'customer_id', '')) code, e from jsonb_array_elements(p_rows) e) i
  where i.code <> '' and exists (select 1 from customers c where c.customer_id = i.code)
  on conflict (customer_id) do update set
    debt_total = excluded.debt_total, debt_overdue = excluded.debt_overdue,
    tax_debt_luz = excluded.tax_debt_luz, tax_debt_cts = excluded.tax_debt_cts,
    updated_at = excluded.updated_at, updated_by = excluded.updated_by;
  get diagnostics v_found = row_count;
  return jsonb_build_object('total', v_total, 'updated', v_found, 'not_found', v_total - v_found);
end $$;

-- ───────── 14. Ảnh thanh toán + ảnh QR (bucket riêng, đường dẫn "<id ĐNTT>/<loại>/<file>") ─────────
-- Kho chỉ nhận ảnh JPG / PNG / WEBP, tối đa 2 MB/file (web đã nén ảnh còn ~50–200 KB trước khi tải lên;
-- giới hạn này chặn file lạ / file lớn lọt qua). Chạy lại → cập nhật lại đúng giới hạn, không đụng file đã có.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('dntt-files', 'dntt-files', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set file_size_limit = excluded.file_size_limit,
                               allowed_mime_types = excluded.allowed_mime_types;

create or replace function public._dntt_path_request(p_name text)
returns uuid language plpgsql immutable as $$
begin
  return split_part(p_name, '/', 1)::uuid;
exception when others then return null;
end $$;

-- Xem được file: xem được ĐNTT (hoặc các lô của ĐNTT chưa có dòng payment_requests)
create or replace function public.dntt_file_visible(p_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select case
    when _dntt_path_request(p_name) is null then false
    when exists (select 1 from payment_requests r where r.id = _dntt_path_request(p_name)) then
      exists (select 1 from payment_requests r where r.id = _dntt_path_request(p_name) and dntt_visible(r.created_by, r.customer_id))
    else exists (select 1 from cash_flow_batches b where b.request_id = _dntt_path_request(p_name)
                 and dntt_visible(b.created_by, b.customer_id))
  end
$$;

-- Thêm / xoá file: chỉ khi sửa được ĐNTT (Dự thảo / Từ chối, hoặc ĐNTT mới chưa lưu)
create or replace function public.dntt_file_editable(p_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and (is_admin() or is_approved()) and case
    when _dntt_path_request(p_name) is null then false
    when exists (select 1 from payment_requests r where r.id = _dntt_path_request(p_name)) then
      exists (select 1 from payment_requests r where r.id = _dntt_path_request(p_name)
              and r.status in ('draft', 'rejected') and dntt_can_edit_owner(r.created_by, r.customer_id))
    else not exists (select 1 from cash_flow_batches b where b.request_id = _dntt_path_request(p_name)
                     and not dntt_can_edit_owner(b.created_by, b.customer_id))
  end
$$;

drop policy if exists dntt_files_select on storage.objects;
create policy dntt_files_select on storage.objects for select
  using (bucket_id = 'dntt-files' and (owner = auth.uid() or dntt_file_visible(name)));
drop policy if exists dntt_files_insert on storage.objects;
create policy dntt_files_insert on storage.objects for insert
  with check (bucket_id = 'dntt-files' and dntt_file_editable(name));
drop policy if exists dntt_files_delete on storage.objects;
create policy dntt_files_delete on storage.objects for delete
  using (bucket_id = 'dntt-files' and dntt_file_editable(name));

-- ───────── 15. Ảnh thừa (cho script dọn định kỳ scripts/cleanup-dntt-orphans.mjs) ─────────
-- Ảnh thừa = file trong kho 'dntt-files' không còn dòng ngoại tệ (fx_qr) hay ĐNTT (payment_images) nào trỏ tới,
-- và đã tải lên quá p_min_age_hours giờ (tránh đụng ảnh người dùng đang soạn dở, chưa bấm Lưu).
-- Sinh ra khi: tải ảnh rồi đóng tab / mất mạng trước khi Lưu, xoá dòng ngoại tệ có QR ở Tổng hợp chung, lưu lỗi giữa chừng.
-- "empty_draft": ảnh thanh toán của ĐNTT Dự thảo / Từ chối đã bị xoá hết dòng — chỉ báo, script KHÔNG xoá.
-- Trả về 1 jsonb (không bị giới hạn 1000 dòng của API). Chỉ service_role gọi được (script chạy bằng service key).
create or replace function public.dntt_orphan_files(p_min_age_hours int default 24)
returns jsonb language sql stable security definer set search_path = public as $$
  with used as (
    select b.fx_qr->>'path' as path from cash_flow_batches b where b.fx_qr->>'path' is not null
    union
    select f->>'path' from payment_requests r, jsonb_array_elements(r.payment_images) f
  ),
  empty_draft as (
    select f->>'path' as path from payment_requests r, jsonb_array_elements(r.payment_images) f
    where r.status in ('draft', 'rejected')
      and not exists (select 1 from cash_flow_batches b where b.request_id = r.id)
  ),
  o as (
    select x.name, coalesce((x.metadata->>'size')::bigint, 0) as size, x.created_at,
           case when x.name in (select path from empty_draft) then 'empty_draft'
                when x.name in (select path from used) then 'used'
                when x.created_at > now() - make_interval(hours => greatest(coalesce(p_min_age_hours, 24), 1)) then 'too_new'
                else 'orphan' end as kind
    from storage.objects x where x.bucket_id = 'dntt-files'
  )
  select jsonb_build_object(
    'total', count(*), 'total_bytes', coalesce(sum(size), 0),
    'used', count(*) filter (where kind = 'used'),
    'too_new', count(*) filter (where kind = 'too_new'),
    'orphans', coalesce(jsonb_agg(jsonb_build_object('name', name, 'size', size, 'created_at', created_at)
                                  order by created_at) filter (where kind = 'orphan'), '[]'::jsonb),
    'empty_draft', coalesce(jsonb_agg(jsonb_build_object('name', name, 'size', size)) filter (where kind = 'empty_draft'), '[]'::jsonb)
  ) from o
$$;
revoke all on function public.dntt_orphan_files(int) from public, anon, authenticated;
grant execute on function public.dntt_orphan_files(int) to service_role;

-- ───────── 16. Kiểm tra sau khi chạy (tuỳ chọn) ─────────
-- select count(*) from payment_requests;                     -- 0 ngay sau khi chạy (ĐNTT cũ không bị đụng)
-- select proname from pg_proc where proname like 'dntt_%';   -- 16 hàm
