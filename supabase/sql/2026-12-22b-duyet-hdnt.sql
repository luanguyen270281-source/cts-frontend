-- =====================================================================================================
-- 2026-12-22b  DUYỆT HỢP ĐỒNG NGOẠI THƯƠNG (HĐNT) — DUYỆT THEO TỪNG LỆNH THANH TOÁN NGOẠI TỆ
--
-- Chạy trong SQL Editor của dự án **cts-contract** (KHÔNG phải "CTS CRM"). Chạy lại nhiều lần vẫn an toàn.
-- Chạy SAU 2026-12-22-hdnt-quyen-xem.sql và TRƯỚC khi gộp code "duyet-hdnt" lên web.
--
-- Không đổi dữ liệu cũ. Phiếu cũ (không có dòng trong fx_requests) sửa, Lưu và In như trước, không vào quy trình
-- duyệt (BA chốt điểm 3). Chạy xong file này web vẫn y như cũ: phần mới chỉ hiện khi bật công tắc ở
-- Cài đặt → Quy trình duyệt (app_storage 'hdnt_approval_rollout').
--
--   • fx_requests         : 1 dòng = 1 phiếu HĐNT mới (id = fx_contract_batches.request_id): thông tin chung, tỷ giá CNY, ảnh.
--   • fx_request_lines    : 1 dòng = 1 lệnh (id = id lô trong fx_contract_batches): số thứ tự cố định, trạng thái,
--                           tài khoản nhận, QR, phản hồi 3 cấp, ngày thanh toán, 4 số công nợ.
--   • fx_request_history  : lịch sử tạo / gửi / duyệt / từ chối / thanh toán, giữ nội dung + số tiền lúc thao tác.
--   • Phiếu mới vẫn ghi vào fx_contract_batches (mỗi lô là 1 dòng chứng từ HOẶC 1 lệnh) để các màn Theo dõi tiền,
--     Tổng hợp chung chạy như cũ.
--   • Người duyệt 3 cấp: dùng chung cấu hình 'dntt_approval_flow' với Thanh toán hộ.
--   • Kho ảnh riêng 'hdnt-files' (KHÔNG dùng chung 'dntt-files': phần dọn ảnh Thanh toán hộ sẽ coi ảnh HĐNT là ảnh thừa).
--
-- Web không ghi thẳng được vào các bảng mới; mọi thay đổi đi qua hàm hdnt_* (kiểm tra quyền + trạng thái trong database).
-- =====================================================================================================

begin;

-- ───────── 1. Bảng ─────────
create table if not exists public.fx_requests (
  id              uuid primary key,
  customer_id     text not null,
  branch_tax_code text,
  request_no      text not null,
  request_date    date not null,
  cny_rate        numeric not null check (cny_rate > 0),       -- 1 tỷ giá cho cả hợp đồng (BA chốt 2A)
  sale_name       text,
  sale_phone      text,
  note            text,
  payment_images  jsonb not null default '[]'::jsonb,          -- [{ path, mediaType, name }]
  last_line_no    int not null default 0,                      -- số lệnh lớn nhất đã cấp (xoá lệnh không cấp lại số)
  created_by      uuid not null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists fx_requests_created_at_idx on public.fx_requests (created_at desc);

create table if not exists public.fx_request_lines (
  id           uuid primary key references public.fx_contract_batches(id) on delete cascade,
  request_id   uuid not null references public.fx_requests(id) on delete cascade,
  line_no      int  not null,
  status       text not null default 'draft'
               check (status in ('draft', 'pending', 'rejected', 'kt1', 'kt2', 'kt3', 'paid')),
  account_name text,
  account_no   text,                                            -- dạng chữ: không mất số 0 đầu
  qr           jsonb,                                           -- { path, mediaType, name }
  submitted_at timestamptz, first_submitted_at timestamptz,     -- lần gửi gần nhất / lần đầu
  kt1_by uuid, kt1_decision text, kt1_at timestamptz, kt1_note text,
  kt2_by uuid, kt2_decision text, kt2_at timestamptz, kt2_note text,
  kt3_by uuid, kt3_decision text, kt3_at timestamptz, kt3_note text,
  paid_date date, paid_by uuid, paid_at timestamptz,
  debt_total numeric, debt_overdue numeric, tax_debt_luz numeric, tax_debt_cts numeric,   -- null = chưa nhập
  debt_edited_at timestamptz, debt_edited_by uuid,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (request_id, line_no)
);

create table if not exists public.fx_request_history (
  id          bigserial primary key,
  request_id  uuid not null references public.fx_requests(id) on delete cascade,
  line_id     uuid,                                             -- không ràng buộc: xoá lệnh vẫn giữ lịch sử
  line_no     int,
  action      text not null,                                    -- create | submit | kt1_approve | ... | paid
  from_status text,
  to_status   text,
  content     text,                                             -- nội dung + thành tiền của lệnh LÚC thao tác
  amount_vnd  numeric,
  note        text,
  actor       uuid,
  actor_name  text,
  created_at  timestamptz not null default now()
);
create index if not exists fx_request_history_req_idx on public.fx_request_history (request_id, id);

-- Không cho đọc / ghi thẳng, chỉ qua hàm
alter table public.fx_requests        enable row level security;
alter table public.fx_request_lines   enable row level security;
alter table public.fx_request_history enable row level security;
revoke all on public.fx_requests, public.fx_request_lines, public.fx_request_history from anon, authenticated;

-- ───────── 2. Công tắc bật dần ─────────
-- app_storage 'hdnt_approval_rollout' = { "enabled": bool, "started": bool, "testers": [uuid] }. Chỉ Admin ghi được.
--   enabled = mọi người dùng quy trình mới; testers = các tài khoản thử dùng trước; started = đã từng bật (tắt lại thì
--   vẫn thấy màn Duyệt để xử lý nốt phiếu dở).
create or replace function public.hdnt_is_on()
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and coalesce((
    select (s.value ->> 'enabled') = 'true'
        or (jsonb_typeof(s.value -> 'testers') = 'array' and (s.value -> 'testers') ? auth.uid()::text)
    from app_storage s where s.key = 'hdnt_approval_rollout'), false)
$$;

create or replace function public.hdnt_access()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'create', hdnt_is_on(),
    -- HCNS không xem màn Duyệt HĐNT (BA chốt 5A)
    'view', auth.uid() is not null and not is_hr() and (hdnt_is_on() or coalesce((
      select (s.value ->> 'started') = 'true' from app_storage s where s.key = 'hdnt_approval_rollout'), false)))
$$;

-- ───────── 3. Hàm phụ ─────────
-- Trạng thái hợp đồng, tính từ TOÀN BỘ lệnh
create or replace function public._hdnt_status(p_id uuid)
returns text language sql stable security definer set search_path = public as $$
  select case
    when count(*) = 0 then 'draft'
    when bool_or(status = 'rejected') then 'rejected'
    when bool_and(status = 'draft') then 'draft'
    when bool_and(status = 'paid') then 'paid'
    when bool_and(status in ('kt3', 'paid')) then 'approved'
    else 'pending' end
  from fx_request_lines where request_id = p_id
$$;

-- Thông tin chung + chứng từ + ảnh cũ chỉ sửa được khi MỌI lệnh là nháp hoặc bị từ chối (BA chốt 1A, 12A)
create or replace function public._hdnt_open(p_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select not exists (select 1 from fx_request_lines where request_id = p_id and status not in ('draft', 'rejected'))
$$;

-- Khách chuyển tiền đợt sau: đã có lệnh được duyệt xong / đã trả VÀ đang có lệnh nháp / bị từ chối → được THÊM dòng
-- chứng từ mới + ảnh mới (dòng cũ, ảnh cũ, tỷ giá vẫn khoá). Đây là phương án đề xuất, BA CHƯA trả lời.
-- BA chọn khoá hẳn thì đổi thân hàm thành:  select false
create or replace function public._hdnt_can_append(p_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from fx_request_lines where request_id = p_id and status in ('kt3', 'paid'))
     and exists (select 1 from fx_request_lines where request_id = p_id and status in ('draft', 'rejected'))
$$;

-- Thành tiền VNĐ của lệnh: làm tròn đến đồng
create or replace function public._hdnt_vnd(p_amount numeric, p_rate numeric)
returns numeric language sql immutable as $$ select round(p_amount * p_rate) $$;

create or replace function public._hdnt_log(p_line uuid, p_action text, p_from text, p_to text, p_note text)
returns void language sql security definer set search_path = public as $$
  insert into fx_request_history (request_id, line_id, line_no, action, from_status, to_status, content, amount_vnd, note, actor, actor_name)
  select l.request_id, l.id, l.line_no, p_action, p_from, p_to, b.fx_content, _hdnt_vnd(b.amount_cny, b.fx_exchange_rate),
         p_note, auth.uid(), _dntt_my_name()
  from fx_request_lines l join fx_contract_batches b on b.id = l.id where l.id = p_line
$$;

-- Sale quản lý khách (theo họ tên ghi ở khách hàng); khách chưa có Sale thì lấy người tạo phiếu
create or replace function public._hdnt_sale(p_customer_id text, p_created_by uuid)
returns table (sale_code text, sale_name text, sale_dept text)
language sql stable security definer set search_path = public as $$
  with a as (
    select nullif(trim(c.data -> 'assignedSale' ->> 'name'), '') as name
    from customers c where c.customer_id = p_customer_id and nullif(trim(c.data -> 'assignedSale' ->> 'name'), '') is not null
    order by c.updated_at desc nulls last limit 1),
  p as (
    select pr.* from profiles pr
    where case when exists (select 1 from a) then pr.full_name = (select name from a) else pr.id = p_created_by end
    order by pr.approved desc, pr.created_at limit 1)
  select p.ma_sale, coalesce((select name from a), nullif(trim(p.full_name), ''), p.email),
         (select s.value -> p.department_id ->> 'name' from app_storage s where s.key = 'departments')
  from (select 1) one left join p on true
$$;

-- ───────── 4. Chặn sửa phiếu mới từ màn khác / gọi thẳng API ─────────
-- 'new' = phiếu theo quy trình mới; 'old' = phiếu cũ đã có dữ liệu; 'none' = chưa có gì
create or replace function public.hdnt_batch_rule(p_request_id uuid)
returns text language sql stable security definer set search_path = public as $$
  select case
    when p_request_id is null then 'none'
    when exists (select 1 from fx_requests where id = p_request_id) then 'new'
    when exists (select 1 from fx_contract_batches where request_id = p_request_id) then 'old'
    else 'none' end
$$;

-- KHÔNG đặt security definer: cần biết ai đang ghi. Web ghi thẳng = role 'authenticated'; hàm hdnt_*, bàn giao sale và
-- SQL Editor chạy bằng role khác nên được đi qua.
create or replace function public.hdnt_guard_batches()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return case when tg_op = 'DELETE' then old else new end;
  end if;

  if tg_op = 'INSERT' then
    if hdnt_batch_rule(new.request_id) = 'new' then
      raise exception 'Phiếu này theo quy trình duyệt mới, chỉ thêm dòng ở màn Đề nghị TT - HĐNT.';
    end if;
    -- Đã bật quy trình mới: không tạo thêm phiếu kiểu cũ (vd. trang web mở từ trước khi bật). Phiếu cũ vẫn thêm dòng được.
    -- Thêm dòng vào phiếu cũ phải đúng khách + đúng số phiếu đó (bản web trước 22/12 từng cho 2 phiếu lưu liên tiếp dùng chung mã).
    if hdnt_is_on() and (hdnt_batch_rule(new.request_id) = 'none' or not exists (
         select 1 from fx_contract_batches b where b.request_id = new.request_id
           and b.customer_id is not distinct from new.customer_id and b.payment_request_no is not distinct from new.payment_request_no)) then
      raise exception 'Đã áp dụng quy trình duyệt mới. Hãy tải lại trang (F5) rồi tạo phiếu lại.';
    end if;
    return new;
  end if;

  if hdnt_batch_rule(old.request_id) = 'new' then
    if tg_op = 'DELETE' then
      raise exception 'Phiếu % theo quy trình duyệt mới, chỉ xoá được ở màn Đề nghị TT - HĐNT.', coalesce(old.payment_request_no, '');
    end if;
    -- Các cột tự nhập ở Tổng hợp chung (Báo giá, Ngày chuyển xưởng, Tổng tiền tệ quy đổi, Ghi chú) vẫn sửa được
    if (new.customer_id, new.branch_tax_code, new.payment_request_no, new.goods_desc, new.deposit_vnd, new.customer_paid_total,
        new.customer_paid_date, new.order_date, new.exchange_rate, new.amount_cny, new.cny_transferred, new.request_id,
        new.fx_content, new.fx_exchange_rate, new.voucher_exchange_rate, new.voucher_amount_fx, new.sale_name, new.sale_phone, new.created_by)
       is distinct from
       (old.customer_id, old.branch_tax_code, old.payment_request_no, old.goods_desc, old.deposit_vnd, old.customer_paid_total,
        old.customer_paid_date, old.order_date, old.exchange_rate, old.amount_cny, old.cny_transferred, old.request_id,
        old.fx_content, old.fx_exchange_rate, old.voucher_exchange_rate, old.voucher_amount_fx, old.sale_name, old.sale_phone, old.created_by) then
      raise exception 'Phiếu % theo quy trình duyệt mới, chỉ sửa được ở màn Đề nghị TT - HĐNT.', coalesce(old.payment_request_no, '');
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then return old; end if;
  if new.request_id is distinct from old.request_id and hdnt_batch_rule(new.request_id) = 'new' then
    raise exception 'Không chuyển dòng cũ vào phiếu theo quy trình duyệt mới được.';
  end if;
  return new;
end $$;

drop trigger if exists hdnt_guard_batches on public.fx_contract_batches;
create trigger hdnt_guard_batches before insert or update or delete on public.fx_contract_batches
  for each row execute function public.hdnt_guard_batches();

-- ───────── 5. Đọc 1 phiếu (null = phiếu cũ / chưa có) ─────────
create or replace function public.hdnt_get(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r fx_requests; v_edit boolean;
begin
  select * into r from fx_requests where id = p_id;
  if not found then return null; end if;
  if not dntt_visible(r.created_by, r.customer_id) then raise exception 'Bạn không có quyền xem phiếu này.'; end if;
  v_edit := dntt_can_edit_owner(r.created_by, r.customer_id);
  return to_jsonb(r) || jsonb_build_object(
    'status', _hdnt_status(p_id),
    'can_edit', v_edit,
    'general_open', v_edit and _hdnt_open(p_id),
    'can_append', v_edit and not _hdnt_open(p_id) and _hdnt_can_append(p_id),
    'can_delete', v_edit and not exists (select 1 from fx_request_history h where h.request_id = p_id and h.action <> 'create'),
    'vouchers', coalesce((
      select jsonb_agg(jsonb_build_object('id', b.id, 'goods_desc', b.goods_desc, 'usd_rate', b.voucher_exchange_rate,
                                          'usd_amount', b.voucher_amount_fx, 'paid_cny', b.customer_paid_total)
                       order by b.payment_code, b.id)
      from fx_contract_batches b where b.request_id = p_id and not exists (select 1 from fx_request_lines l where l.id = b.id)), '[]'::jsonb),
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object('id', l.id, 'line_no', l.line_no, 'status', l.status, 'content', b.fx_content,
                                          'account_name', l.account_name, 'account_no', l.account_no, 'qr', l.qr,
                                          'rate', b.fx_exchange_rate, 'amount', b.amount_cny,
                                          'amount_vnd', _hdnt_vnd(b.amount_cny, b.fx_exchange_rate), 'paid_date', l.paid_date)
                       order by l.line_no)
      from fx_request_lines l join fx_contract_batches b on b.id = l.id where l.request_id = p_id), '[]'::jsonb),
    'history', coalesce((
      select jsonb_agg(jsonb_build_object('id', h.id, 'line_no', h.line_no, 'action', h.action, 'content', h.content,
                                          'amount_vnd', h.amount_vnd, 'note', h.note, 'actor_name', h.actor_name, 'created_at', h.created_at)
                       order by h.id)
      from fx_request_history h where h.request_id = p_id), '[]'::jsonb));
end $$;

-- ───────── 6. Lưu phiếu (tất cả hoặc không) ─────────
-- p_data chỉ chứa phần có sửa:
--   base_updated_at : updated_at lúc mở phiếu — phiếu đã bị sửa ở nơi khác thì từ chối, không ghi đè
--   general         : { customer_id, branch_tax_code, request_no, request_date, cny_rate, sale_name, sale_phone, note }
--   vouchers        : [{ id, goods_desc, usd_rate, usd_amount, paid_cny }]   removed_vouchers : [id]
--   lines           : [{ id, content, amount, account_name, account_no, qr }]  removed_lines  : [id]
--   images          : danh sách ảnh đầy đủ sau khi sửa
create or replace function public.hdnt_save(p_id uuid, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r fx_requests; g jsonb := p_data -> 'general'; e jsonb; l fx_request_lines; b fx_contract_batches;
  v_new boolean := false; v_open boolean; v_append boolean; v_id uuid; v_no int; v_paid numeric; v_amount numeric;
  v_seq int; v_new_images jsonb := p_data -> 'images';
begin
  if auth.uid() is null or not (is_admin() or is_approved()) then
    raise exception 'Tài khoản chưa được duyệt, không lưu được phiếu.';
  end if;
  if p_id is null then raise exception 'Thiếu mã phiếu.'; end if;
  if jsonb_typeof(g) = 'null' then g := null; end if;
  if jsonb_typeof(v_new_images) = 'null' then v_new_images := null; end if;

  select * into r from fx_requests where id = p_id for update;
  if not found then
    if not hdnt_is_on() then raise exception 'Quy trình duyệt HĐNT chưa bật cho tài khoản này. Hãy tải lại trang (F5).'; end if;
    if g is null then raise exception 'Thiếu thông tin chung của phiếu.'; end if;
    if exists (select 1 from fx_contract_batches where request_id = p_id) then
      raise exception 'Đây là phiếu cũ, không đưa vào quy trình duyệt mới được.';
    end if;
    v_new := true; v_open := true;
  else
    if not dntt_can_edit_owner(r.created_by, r.customer_id) then raise exception 'Bạn không có quyền sửa phiếu này.'; end if;
    if (p_data ->> 'base_updated_at')::timestamptz is distinct from r.updated_at then
      raise exception 'Phiếu vừa được sửa ở nơi khác. Hãy tải lại phiếu rồi sửa tiếp.';
    end if;
    v_open := _hdnt_open(p_id);
  end if;

  -- Thông tin chung
  if g is not null then
    if not v_open then
      raise exception 'Đã có lệnh gửi duyệt nên không sửa được thông tin chung và bảng chứng từ. Hãy tải lại phiếu.';
    end if;
    if nullif(trim(g ->> 'customer_id'), '') is null then raise exception 'Vui lòng chọn khách hàng.'; end if;
    if nullif(trim(g ->> 'request_no'), '') is null then raise exception 'Vui lòng nhập Số đề nghị TT.'; end if;
    if nullif(g ->> 'request_date', '') is null then raise exception 'Vui lòng chọn Ngày làm đề nghị.'; end if;
    if coalesce((g ->> 'cny_rate')::numeric, 0) <= 0 then raise exception 'Vui lòng nhập Tỷ giá CNY ở bảng chứng từ.'; end if;
    insert into fx_requests (id, customer_id, branch_tax_code, request_no, request_date, cny_rate, sale_name, sale_phone, note, created_by)
    values (p_id, trim(g ->> 'customer_id'), nullif(g ->> 'branch_tax_code', ''), trim(g ->> 'request_no'), (g ->> 'request_date')::date,
            (g ->> 'cny_rate')::numeric, g ->> 'sale_name', g ->> 'sale_phone', nullif(g ->> 'note', ''), auth.uid())
    on conflict (id) do update set
      customer_id = excluded.customer_id, branch_tax_code = excluded.branch_tax_code, request_no = excluded.request_no,
      request_date = excluded.request_date, cny_rate = excluded.cny_rate, sale_name = excluded.sale_name,
      sale_phone = excluded.sale_phone, note = excluded.note
    returning * into r;
    -- Mọi lô của phiếu đi theo thông tin chung (lúc này mọi lệnh đều còn sửa được)
    update fx_contract_batches x set
      customer_id = r.customer_id, branch_tax_code = r.branch_tax_code, payment_request_no = r.request_no,
      order_date = r.request_date, customer_paid_date = r.request_date, sale_name = r.sale_name, sale_phone = r.sale_phone,
      note = case when x.note is distinct from r.note and (g ->> 'note_changed') = 'true' then r.note else x.note end,
      fx_exchange_rate = case when exists (select 1 from fx_request_lines y where y.id = x.id) then r.cny_rate end,
      updated_at = now()
    where x.request_id = p_id;
  end if;

  -- Lệnh: bỏ
  for v_id in select value::uuid from jsonb_array_elements_text(coalesce(p_data -> 'removed_lines', '[]'::jsonb)) loop
    select * into l from fx_request_lines where id = v_id and request_id = p_id;
    if not found then continue; end if;
    if l.status not in ('draft', 'rejected') then
      raise exception 'Lệnh L% đang ở trạng thái "%", không xoá được.', l.line_no, dntt_status_label(l.status);
    end if;
    delete from fx_contract_batches where id = v_id;   -- kéo theo fx_request_lines
  end loop;

  -- Lệnh: thêm / sửa
  for e in select value from jsonb_array_elements(coalesce(p_data -> 'lines', '[]'::jsonb)) loop
    v_id := (e ->> 'id')::uuid;
    if v_id is null then raise exception 'Thiếu mã lệnh.'; end if;
    v_amount := round((e ->> 'amount')::numeric, 2);
    if v_amount < 0 then raise exception 'Số tệ của lệnh không được âm.'; end if;
    if e -> 'qr' ->> 'path' is not null and split_part(e -> 'qr' ->> 'path', '/', 1) <> p_id::text then
      raise exception 'Ảnh QR không thuộc phiếu này.';
    end if;
    select * into l from fx_request_lines where id = v_id;
    if found then
      if l.request_id <> p_id then raise exception 'Lệnh không thuộc phiếu này.'; end if;
      if l.status not in ('draft', 'rejected') then
        raise exception 'Lệnh L% đang ở trạng thái "%", không sửa được. Hãy tải lại phiếu.', l.line_no, dntt_status_label(l.status);
      end if;
      update fx_contract_batches set fx_content = nullif(trim(e ->> 'content'), ''), amount_cny = v_amount, cny_transferred = v_amount,
        updated_at = now() where id = v_id;
      update fx_request_lines set account_name = nullif(trim(e ->> 'account_name'), ''), account_no = nullif(trim(e ->> 'account_no'), ''),
        qr = case when e -> 'qr' ->> 'path' is not null then e -> 'qr' end, updated_at = now() where id = v_id;
    else
      if exists (select 1 from fx_contract_batches where id = v_id) then raise exception 'Mã lệnh đã được dùng.'; end if;
      insert into fx_contract_batches (id, request_id, customer_id, branch_tax_code, payment_request_no, order_date, customer_paid_date,
                                       sale_name, sale_phone, note, fx_content, amount_cny, cny_transferred, fx_exchange_rate, created_by)
      values (v_id, p_id, r.customer_id, r.branch_tax_code, r.request_no, r.request_date, r.request_date,
              r.sale_name, r.sale_phone, r.note, nullif(trim(e ->> 'content'), ''), v_amount, v_amount, r.cny_rate, r.created_by);
      update fx_requests set last_line_no = last_line_no + 1 where id = p_id returning last_line_no into v_no;
      insert into fx_request_lines (id, request_id, line_no, account_name, account_no, qr)
      values (v_id, p_id, v_no, nullif(trim(e ->> 'account_name'), ''), nullif(trim(e ->> 'account_no'), ''),
              case when e -> 'qr' ->> 'path' is not null then e -> 'qr' end);
      perform _hdnt_log(v_id, 'create', null, 'draft', null);
    end if;
  end loop;

  -- Bảng chứng từ + ảnh. Đang khoá thì chỉ được THÊM, và chỉ khi _hdnt_can_append cho phép (xét sau khi đã thêm lệnh).
  v_append := v_open or _hdnt_can_append(p_id);
  if jsonb_array_length(coalesce(p_data -> 'removed_vouchers', '[]'::jsonb)) > 0 then
    if not v_open then raise exception 'Bảng chứng từ đang khoá, không xoá dòng được.'; end if;
    delete from fx_contract_batches x where x.request_id = p_id
      and x.id in (select value::uuid from jsonb_array_elements_text(p_data -> 'removed_vouchers'))
      and not exists (select 1 from fx_request_lines y where y.id = x.id);
  end if;
  -- payment_code (không dùng ở HĐNT) giữ thứ tự dòng chứng từ
  select coalesce(max(payment_code), 0) into v_seq from fx_contract_batches where request_id = p_id;
  for e in select value from jsonb_array_elements(coalesce(p_data -> 'vouchers', '[]'::jsonb)) loop
    v_id := (e ->> 'id')::uuid;
    if v_id is null then raise exception 'Thiếu mã dòng chứng từ.'; end if;
    v_paid := round((e ->> 'paid_cny')::numeric, 2);
    select * into b from fx_contract_batches where id = v_id;
    if found then
      if b.request_id is distinct from p_id or exists (select 1 from fx_request_lines where id = v_id) then
        raise exception 'Dòng chứng từ không thuộc phiếu này.';
      end if;
      if not v_open then raise exception 'Bảng chứng từ đang khoá, không sửa dòng cũ được. Hãy tải lại phiếu.'; end if;
      update fx_contract_batches set
        goods_desc = nullif(trim(e ->> 'goods_desc'), ''), exchange_rate = (e ->> 'usd_rate')::numeric,
        voucher_exchange_rate = (e ->> 'usd_rate')::numeric, voucher_amount_fx = (e ->> 'usd_amount')::numeric,
        -- "Tổng tiền tệ quy đổi" sửa tay được ở Tổng hợp chung → chỉ ghi lại khi số đã thu đổi
        fx_converted_total = case when customer_paid_total is distinct from v_paid then v_paid else fx_converted_total end,
        customer_paid_total = v_paid, updated_at = now()
      where id = v_id;
    else
      if not v_append then raise exception 'Bảng chứng từ đang khoá, không thêm dòng được.'; end if;
      v_seq := v_seq + 1;
      insert into fx_contract_batches (id, request_id, customer_id, branch_tax_code, payment_request_no, order_date, customer_paid_date,
                                       sale_name, sale_phone, note, goods_desc, exchange_rate, voucher_exchange_rate, voucher_amount_fx,
                                       customer_paid_total, fx_converted_total, payment_code, created_by)
      values (v_id, p_id, r.customer_id, r.branch_tax_code, r.request_no, r.request_date, r.request_date,
              r.sale_name, r.sale_phone, r.note, nullif(trim(e ->> 'goods_desc'), ''), (e ->> 'usd_rate')::numeric, (e ->> 'usd_rate')::numeric,
              (e ->> 'usd_amount')::numeric, v_paid, v_paid, v_seq, r.created_by);
    end if;
  end loop;

  if v_new_images is not null then
    if jsonb_typeof(v_new_images) <> 'array' or exists (
         select 1 from jsonb_array_elements(v_new_images) f where split_part(coalesce(f ->> 'path', ''), '/', 1) <> p_id::text) then
      raise exception 'Danh sách ảnh không hợp lệ.';
    end if;
    if not v_open then
      if not v_append then raise exception 'Đã có lệnh gửi duyệt nên không đổi được ảnh thanh toán.'; end if;
      if exists (select 1 from jsonb_array_elements(r.payment_images) o
                 where not exists (select 1 from jsonb_array_elements(v_new_images) n where n ->> 'path' = o ->> 'path')) then
        raise exception 'Ảnh cũ đang khoá, chỉ được thêm ảnh mới.';
      end if;
    end if;
    update fx_requests set payment_images = v_new_images where id = p_id;
  end if;

  if not exists (select 1 from fx_contract_batches where request_id = p_id) then
    raise exception 'Phiếu chưa có dòng chứng từ hoặc lệnh nào.';
  end if;

  -- CTS phải thu (CNY) = tổng Số tệ các lệnh, ghi ở mọi dòng chứng từ như phiếu cũ
  update fx_contract_batches x set deposit_vnd = t.total
  from (select coalesce(sum(y.amount_cny), 0) total from fx_contract_batches y join fx_request_lines z on z.id = y.id where z.request_id = p_id) t
  where x.request_id = p_id and not exists (select 1 from fx_request_lines z where z.id = x.id) and x.deposit_vnd is distinct from t.total;

  update fx_requests set updated_at = clock_timestamp() where id = p_id;
  return hdnt_get(p_id);
end $$;

-- ───────── 7. Gửi duyệt 1 lệnh ─────────
create or replace function public.hdnt_submit_line(p_line_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare l fx_request_lines; b fx_contract_batches; r fx_requests; v_from text;
begin
  select q.* into r from fx_requests q join fx_request_lines x on x.request_id = q.id where x.id = p_line_id for update of q;
  if not found then raise exception 'Không tìm thấy lệnh (hãy Lưu trước).'; end if;
  if not dntt_can_edit_owner(r.created_by, r.customer_id) then raise exception 'Bạn không có quyền gửi duyệt lệnh này.'; end if;
  select * into l from fx_request_lines where id = p_line_id for update;
  if l.status not in ('draft', 'rejected') then
    raise exception 'Lệnh L% đang ở trạng thái "%", không gửi duyệt được.', l.line_no, dntt_status_label(l.status);
  end if;
  select * into b from fx_contract_batches where id = p_line_id;
  if nullif(trim(b.fx_content), '') is null then raise exception 'Lệnh L% chưa có Nội dung / tài khoản nhận.', l.line_no; end if;
  if coalesce(b.amount_cny, 0) <= 0 then raise exception 'Lệnh L% chưa có Số tệ.', l.line_no; end if;
  v_from := l.status;
  update fx_request_lines set status = 'pending', submitted_at = now(), first_submitted_at = coalesce(first_submitted_at, now()), updated_at = now()
  where id = p_line_id;
  perform _hdnt_log(p_line_id, 'submit', v_from, 'pending', null);
  return hdnt_get(r.id);
end $$;

-- ───────── 8. Xoá phiếu chưa từng gửi duyệt ─────────
create or replace function public.hdnt_delete_request(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare r fx_requests;
begin
  select * into r from fx_requests where id = p_id for update;
  if not found then raise exception 'Không tìm thấy phiếu.'; end if;
  if not dntt_can_edit_owner(r.created_by, r.customer_id) then raise exception 'Bạn không có quyền xoá phiếu này.'; end if;
  if exists (select 1 from fx_request_history where request_id = p_id and action <> 'create') then
    raise exception 'Phiếu đã có lệnh từng gửi duyệt nên không xoá được cả phiếu.';
  end if;
  delete from fx_contract_batches where request_id = p_id;
  delete from fx_requests where id = p_id;
end $$;

-- ───────── 9. Phản hồi 1 hoặc nhiều lệnh cùng cấp ─────────
-- p_notes: { "<id lệnh>": "note" }. Từ chối bắt buộc Note từng lệnh (thiếu → không lệnh nào đổi). Lệnh không còn chờ cấp
-- này → bỏ qua, vẫn xử lý lệnh khác và báo lại (BA chốt 14A). Trả về { "updated": n, "skipped": [{ "id", "label", "reason" }] }
create or replace function public.hdnt_respond(p_ids uuid[], p_level int, p_decision text, p_notes jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare x record; v_from text; v_to text; v_note text; v_ids uuid[]; v_n int := 0; v_skipped jsonb := '[]'::jsonb; v_missing text;
begin
  if p_level is null or p_level not in (1, 2, 3) then raise exception 'Cấp duyệt không hợp lệ.'; end if;
  if p_decision is null or p_decision not in ('approve', 'reject') then raise exception 'Quyết định không hợp lệ.'; end if;
  if not dntt_is_approver(p_level) then
    raise exception 'Bạn không thuộc cấp % trong cấu hình quy trình duyệt.', dntt_level_name(p_level);
  end if;
  select array_agg(distinct i) into v_ids from unnest(p_ids) i where i is not null;
  if v_ids is null then raise exception 'Chưa chọn lệnh nào.'; end if;
  v_from := case p_level when 1 then 'pending' when 2 then 'kt1' else 'kt2' end;
  v_to   := case when p_decision = 'reject' then 'rejected' else 'kt' || p_level end;

  -- Luôn khoá phiếu trước, lệnh sau, theo thứ tự id (giống lúc Lưu / Gửi) để không kẹt nhau
  perform 1 from fx_requests where id in (select request_id from fx_request_lines where id = any(v_ids)) order by id for update;
  perform 1 from fx_request_lines where id = any(v_ids) order by id for update;

  if p_decision = 'reject' then
    select string_agg(format('%s (L%s)', q.request_no, l.line_no), ', ' order by q.request_no, l.line_no) into v_missing
    from fx_request_lines l join fx_requests q on q.id = l.request_id
    where l.id = any(v_ids) and l.status = v_from and nullif(trim(coalesce(p_notes ->> l.id::text, '')), '') is null;
    if v_missing is not null then
      raise exception 'Lệnh % chưa nhập Note (bắt buộc khi Từ chối). Không lệnh nào được cập nhật.', v_missing;
    end if;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('id', i, 'label', null, 'reason', 'lệnh không còn tồn tại')), '[]'::jsonb) into v_skipped
  from unnest(v_ids) i where not exists (select 1 from fx_request_lines where id = i);

  for x in select l.id, l.status, l.line_no, q.request_no from fx_request_lines l join fx_requests q on q.id = l.request_id
           where l.id = any(v_ids) order by q.request_no, l.line_no loop
    if x.status <> v_from then
      v_skipped := v_skipped || jsonb_build_array(jsonb_build_object('id', x.id, 'label', format('%s (L%s)', x.request_no, x.line_no),
        'reason', format('đang ở trạng thái "%s", không còn chờ %s phản hồi', dntt_status_label(x.status), dntt_level_name(p_level))));
      continue;
    end if;
    v_note := nullif(trim(coalesce(p_notes ->> x.id::text, '')), '');
    update fx_request_lines set
      status = v_to, updated_at = now(),
      kt1_by       = case when p_level = 1 then auth.uid() else kt1_by end,
      kt1_decision = case when p_level = 1 then p_decision else kt1_decision end,
      kt1_at       = case when p_level = 1 then now()      else kt1_at end,
      kt1_note     = case when p_level = 1 then v_note     else kt1_note end,
      kt2_by       = case when p_level = 2 then auth.uid() else kt2_by end,
      kt2_decision = case when p_level = 2 then p_decision else kt2_decision end,
      kt2_at       = case when p_level = 2 then now()      else kt2_at end,
      kt2_note     = case when p_level = 2 then v_note     else kt2_note end,
      kt3_by       = case when p_level = 3 then auth.uid() else kt3_by end,
      kt3_decision = case when p_level = 3 then p_decision else kt3_decision end,
      kt3_at       = case when p_level = 3 then now()      else kt3_at end,
      kt3_note     = case when p_level = 3 then v_note     else kt3_note end
    where id = x.id;
    perform _hdnt_log(x.id, 'kt' || p_level || '_' || p_decision, v_from, v_to, v_note);
    v_n := v_n + 1;
  end loop;
  return jsonb_build_object('updated', v_n, 'skipped', v_skipped);
end $$;

-- ───────── 10. Ghi nhận thanh toán 1 lệnh ─────────
create or replace function public.hdnt_mark_paid(p_line_id uuid, p_paid_date date)
returns void language plpgsql security definer set search_path = public as $$
declare l fx_request_lines;
begin
  if not dntt_is_approver(3) then raise exception 'Chỉ % (được cấu hình) mới ghi nhận thanh toán được.', dntt_level_name(3); end if;
  if p_paid_date is null then raise exception 'Vui lòng chọn ngày thanh toán.'; end if;
  perform 1 from fx_requests where id = (select request_id from fx_request_lines where id = p_line_id) for update;
  select * into l from fx_request_lines where id = p_line_id for update;
  if not found then raise exception 'Không tìm thấy lệnh.'; end if;
  if l.status <> 'kt3' then
    raise exception 'Lệnh L% đang ở trạng thái "%", không ghi nhận thanh toán được.', l.line_no, dntt_status_label(l.status);
  end if;
  update fx_request_lines set status = 'paid', paid_date = p_paid_date, paid_by = auth.uid(), paid_at = now(), updated_at = now() where id = p_line_id;
  perform _hdnt_log(p_line_id, 'paid', 'kt3', 'paid', null);
end $$;

-- ───────── 11. Nhập 4 số công nợ của 1 lệnh ─────────
-- Chỉ KT thanh toán (cấp 1) nhập (BA chốt điểm 10). Khoá khi Dự thảo / Từ chối / Đã thanh toán. Số âm được.
create or replace function public.hdnt_set_debts(p_line_id uuid, p_debt_total numeric, p_debt_overdue numeric,
                                                 p_tax_debt_luz numeric, p_tax_debt_cts numeric)
returns void language plpgsql security definer set search_path = public as $$
declare l fx_request_lines;
begin
  if not dntt_is_approver(1) then raise exception 'Chỉ % (được cấu hình) mới nhập được công nợ.', dntt_level_name(1); end if;
  if p_debt_total is null or p_debt_overdue is null or p_tax_debt_luz is null or p_tax_debt_cts is null then
    raise exception 'Phải nhập đủ 4 số công nợ (không có nợ thì nhập 0).';
  end if;
  select * into l from fx_request_lines where id = p_line_id for update;
  if not found then raise exception 'Không tìm thấy lệnh.'; end if;
  if l.status in ('draft', 'rejected', 'paid') then
    raise exception 'Lệnh L% đang ở trạng thái "%", không nhập công nợ được.', l.line_no, dntt_status_label(l.status);
  end if;
  update fx_request_lines set debt_total = round(p_debt_total), debt_overdue = round(p_debt_overdue),
    tax_debt_luz = round(p_tax_debt_luz), tax_debt_cts = round(p_tax_debt_cts), debt_edited_at = now(), debt_edited_by = auth.uid()
  where id = p_line_id;
end $$;

-- ───────── 12. Danh sách màn Duyệt HĐNT (không gồm phiếu Dự thảo) ─────────
-- Trả 1 jsonb (không bị giới hạn 1000 dòng của API): [{ ...phiếu, lines: [...] }], phiếu mới tạo trước.
create or replace function public.hdnt_approval_list()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id, 'request_no', r.request_no, 'created_at', r.created_at, 'customer_id', r.customer_id,
    'customer_name', (select c.data ->> 'companyName' from customers c where c.customer_id = r.customer_id limit 1),
    'sale_code', s.sale_code, 'sale_name', s.sale_name, 'status', r.status,
    'phai_thu', t.phai_thu, 'da_thu', t.da_thu, 'chenh_lech', t.da_thu - t.phai_thu, 'lines', t.lines) order by r.created_at desc, r.id), '[]'::jsonb)
  from (select q.*, _hdnt_status(q.id) as status from fx_requests q
        where not is_hr() and dntt_visible(q.created_by, q.customer_id)) r
  cross join lateral _hdnt_sale(r.customer_id, r.created_by) s
  cross join lateral (
    select
      (select coalesce(sum(b.amount_cny), 0) from fx_contract_batches b join fx_request_lines l on l.id = b.id where l.request_id = r.id) as phai_thu,
      (select coalesce(sum(b.customer_paid_total), 0) from fx_contract_batches b where b.request_id = r.id) as da_thu,
      (select jsonb_agg(jsonb_build_object(
          'id', l.id, 'line_no', l.line_no, 'status', l.status, 'content', b.fx_content, 'submitted_at', l.submitted_at,
          'first_submitted_at', l.first_submitted_at, 'amount', b.amount_cny, 'amount_vnd', _hdnt_vnd(b.amount_cny, b.fx_exchange_rate),
          'paid_date', l.paid_date, 'debt_total', l.debt_total, 'debt_overdue', l.debt_overdue, 'tax_debt_luz', l.tax_debt_luz,
          'tax_debt_cts', l.tax_debt_cts, 'debt_edited_at', l.debt_edited_at,
          'debt_edited_by_name', (select coalesce(nullif(trim(p.full_name), ''), p.email) from profiles p where p.id = l.debt_edited_by),
          'kt1_by_name', (select coalesce(nullif(trim(p.full_name), ''), p.email) from profiles p where p.id = l.kt1_by),
          'kt1_decision', l.kt1_decision, 'kt1_at', l.kt1_at, 'kt1_note', l.kt1_note,
          'kt2_by_name', (select coalesce(nullif(trim(p.full_name), ''), p.email) from profiles p where p.id = l.kt2_by),
          'kt2_decision', l.kt2_decision, 'kt2_at', l.kt2_at, 'kt2_note', l.kt2_note,
          'kt3_by_name', (select coalesce(nullif(trim(p.full_name), ''), p.email) from profiles p where p.id = l.kt3_by),
          'kt3_decision', l.kt3_decision, 'kt3_at', l.kt3_at, 'kt3_note', l.kt3_note) order by l.line_no)
        from fx_request_lines l join fx_contract_batches b on b.id = l.id where l.request_id = r.id) as lines) t
  where r.status <> 'draft'
$$;

-- { "<id phiếu>": trạng thái } của các phiếu mới — cho Tổng hợp chung / Theo dõi tiền, và để biết phiếu nào mở bằng form mới
create or replace function public.hdnt_statuses()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(q.id, _hdnt_status(q.id)), '{}'::jsonb)
  from fx_requests q where dntt_visible(q.created_by, q.customer_id)
$$;

-- ───────── 13. Dữ liệu file "thông tin tài khoản xưởng" (chỉ KT thanh toán QT) ─────────
-- Bỏ lệnh nháp và lệnh bị từ chối (BA chốt điểm 6). Trả theo đúng thứ tự p_ids.
create or replace function public.hdnt_export_lines(p_ids uuid[])
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not dntt_is_approver(3) then raise exception 'Chỉ % (được cấu hình) mới xuất được file này.', dntt_level_name(3); end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', l.id, 'request_no', r.request_no, 'line_no', l.line_no, 'account_name', l.account_name, 'account_no', l.account_no, 'qr', l.qr,
      'amount', b.amount_cny, 'rate', b.fx_exchange_rate, 'amount_vnd', _hdnt_vnd(b.amount_cny, b.fx_exchange_rate),
      'customer_id', r.customer_id, 'sale_code', s.sale_code, 'sale_name', s.sale_name, 'sale_dept', s.sale_dept) order by i.ord), '[]'::jsonb)
    from unnest(p_ids) with ordinality i(id, ord)
    join fx_request_lines l on l.id = i.id
    join fx_contract_batches b on b.id = l.id
    join fx_requests r on r.id = l.request_id
    cross join lateral _hdnt_sale(r.customer_id, r.created_by) s
    where l.status not in ('draft', 'rejected'));
end $$;

-- ───────── 14. Kho ảnh 'hdnt-files', đường dẫn "<id phiếu>/<pay|qr>/<file>" ─────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('hdnt-files', 'hdnt-files', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create or replace function public.hdnt_file_visible(p_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from fx_requests r where r.id = _dntt_path_request(p_name) and dntt_visible(r.created_by, r.customer_id))
$$;

-- Tải lên: phiếu chưa lưu lần nào, hoặc phiếu mình sửa được. Ảnh chỉ có hiệu lực khi hdnt_save ghi vào phiếu / lệnh.
create or replace function public.hdnt_file_addable(p_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and (is_admin() or is_approved()) and _dntt_path_request(p_name) is not null
    and not exists (select 1 from fx_requests r where r.id = _dntt_path_request(p_name) and not dntt_can_edit_owner(r.created_by, r.customer_id))
$$;

-- Xoá: chỉ ảnh KHÔNG còn phiếu / lệnh nào dùng → ảnh đã khoá không xoá được bằng bất kỳ cách nào từ web
create or replace function public.hdnt_file_removable(p_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select hdnt_file_addable(p_name)
    and not exists (select 1 from fx_request_lines l where l.qr ->> 'path' = p_name)
    and not exists (select 1 from fx_requests r, jsonb_array_elements(r.payment_images) f
                    where r.id = _dntt_path_request(p_name) and f ->> 'path' = p_name)
$$;

drop policy if exists hdnt_files_select on storage.objects;
create policy hdnt_files_select on storage.objects for select to authenticated
  using (bucket_id = 'hdnt-files' and (owner = auth.uid() or hdnt_file_visible(name)));
drop policy if exists hdnt_files_insert on storage.objects;
create policy hdnt_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'hdnt-files' and hdnt_file_addable(name));
drop policy if exists hdnt_files_delete on storage.objects;
create policy hdnt_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'hdnt-files' and (owner = auth.uid() or hdnt_file_visible(name)) and hdnt_file_removable(name));

-- ───────── 15. Quyền gọi hàm: người chưa đăng nhập không gọi được; hàm _hdnt_* chỉ dùng nội bộ ─────────
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p
           where p.pronamespace = 'public'::regnamespace and (p.proname like 'hdnt\_%' or p.proname like '\_hdnt\_%') loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
    if f.proname like 'hdnt\_%' then execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop;
end $$;

commit;

-- ───────── Kiểm tra sau khi chạy ─────────
-- Phải ra: so_ham = 23, phieu_moi = 0 (lần chạy đầu), cong_tac trống (= đang tắt)
select (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and (proname like 'hdnt\_%' or proname like '\_hdnt\_%')) as so_ham,
       (select count(*) from fx_requests) as phieu_moi,
       (select value from app_storage where key = 'hdnt_approval_rollout') as cong_tac;
