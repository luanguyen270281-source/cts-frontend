-- =====================================================================================================
-- 2026-12-15  BÀN GIAO DỮ LIỆU CỦA SALE ĐÃ NGHỈ SANG SALE MỚI (chỉ admin)
--
-- Chạy trong SQL Editor của dự án **cts-contract** (KHÔNG phải "CTS CRM"). Chạy lại nhiều lần vẫn an toàn.
-- Phải chạy file này TRƯỚC khi gộp code màn "Bàn giao sale" lên web.
--
-- Cách làm: KHÔNG sửa quy tắc phân quyền (RLS). Sale thấy được bản ghi vì mình là "người tạo" (created_by),
-- nên bàn giao = đổi created_by của các bản ghi DO SALE CŨ LÀM sang sale mới. Chuyển theo NGƯỜI LÀM, không theo
-- khách hàng: 1 khách thường có nhiều sale cùng làm HĐ — HĐ của sale khác (đang làm) KHÔNG bị đụng tới.
--
--   • customers           : created_by (nếu là sale cũ) + data.assignedSale/ma_sale (nếu Sale phụ trách là sale cũ)
--   • contracts           : created_by + ma_sale. Gồm HĐ sale cũ làm, và HĐ admin/tài khoản đã xoá làm nhưng đang
--                           "giao" cho sale cũ (ma_sale = sale cũ). HĐ của sale khác còn làm thì giữ nguyên.
--   • cash_flow_batches   : created_by (Thanh toán hộ). sale_name/sale_phone in trên ĐNTT đã lưu → GIỮ NGUYÊN.
--   • fx_contract_batches : created_by (HĐ ngoại thương)
--   • sales_contracts     : created_by
--
-- Mọi thay đổi ghi vào sale_handover_log (giá trị cũ) → hoàn tác được cả đợt bằng sale_handover_undo.
-- Số hợp đồng, số tiền, ngày, ảnh hoá đơn, liên kết HĐ cha-con: KHÔNG đổi.
-- =====================================================================================================

-- ───────── 1. Sổ lịch sử bàn giao ─────────
create table if not exists public.sale_handover_log (
  id                bigserial primary key,
  batch_id          uuid not null,                       -- 1 lần bấm "Bàn giao" = 1 đợt
  kind              text not null default 'ban_giao',    -- 'ban_giao' (theo sale) | 'giao_le' (1 hợp đồng)
  handed_at         timestamptz not null default now(),
  handed_by         uuid,                                -- admin bấm
  from_user         uuid,                                -- sale cũ
  to_user           uuid not null,                       -- sale mới
  table_name        text not null,
  record_id         uuid not null,
  customer_id       text,
  old_created_by    uuid,
  old_ma_sale       text,
  old_assigned_sale jsonb,
  changed_assigned  boolean not null default false,      -- customers: có đổi "Sale phụ trách" không
  undone_at         timestamptz
);
create index if not exists sale_handover_log_batch_idx on public.sale_handover_log (batch_id);
create index if not exists sale_handover_log_handed_at_idx on public.sale_handover_log (handed_at desc);

alter table public.sale_handover_log enable row level security;
drop policy if exists "Admin xem lich su ban giao" on public.sale_handover_log;
create policy "Admin xem lich su ban giao" on public.sale_handover_log for select using (is_admin());
-- Không có policy insert/update/delete: chỉ ghi được qua các hàm bên dưới.

-- ───────── 2. Hàm phụ (nội bộ, không gọi trực tiếp từ web) ─────────

-- Mã sale + họ tên (chữ thường, bỏ khoảng trắng 2 đầu) của sale cũ, dùng để dò khách hàng cũ chỉ lưu tên/mã
-- (chưa lưu accountId). Họ tên chỉ dùng khi KHÔNG trùng với người khác — tránh lấy nhầm khách của người trùng tên.
create or replace function public._handover_from_keys(p_from uuid)
returns table(v_code text, v_name text)
language sql stable set search_path = public as $$
  select lower(trim(coalesce(p.ma_sale, ''))),
         case when coalesce(trim(p.full_name), '') <> ''
               and (select count(*) from profiles q where lower(trim(q.full_name)) = lower(trim(p.full_name))) = 1
              then lower(trim(p.full_name)) else '' end
  from (select p_from as id) x left join profiles p on p.id = x.id
$$;

-- Khách hàng có "Sale phụ trách" là sale cũ không (ưu tiên accountId; khách cũ chưa có accountId thì so mã, rồi tên)
create or replace function public._handover_assigned_matches(p_data jsonb, p_from uuid, p_code text, p_name text)
returns boolean language sql immutable as $$
  select coalesce(p_data->'assignedSale'->>'accountId', '') = p_from::text
      or (coalesce(p_data->'assignedSale'->>'accountId', '') = ''
          and ((coalesce(p_code, '') <> '' and lower(trim(coalesce(p_data->'assignedSale'->>'code', ''))) = p_code)
            or (coalesce(p_name, '') <> '' and lower(trim(coalesce(p_data->'assignedSale'->>'name', ''))) = p_name)))
$$;

-- Hợp đồng thuộc sale cũ: do sale cũ làm; hoặc đang "giao" cho sale cũ (ma_sale) mà người làm là admin / tài khoản
-- đã xoá hồ sơ. KHÔNG lấy HĐ người làm là 1 sale khác đang còn hồ sơ.
create or replace function public._handover_contract_matches(p_created_by uuid, p_ma_sale text, p_from uuid, p_code text)
returns boolean language sql stable set search_path = public as $$
  select p_created_by = p_from
      or ((p_ma_sale = p_from::text or (coalesce(p_code, '') <> '' and lower(trim(coalesce(p_ma_sale, ''))) = p_code))
          and not exists (select 1 from profiles cp where cp.id = p_created_by and cp.role is distinct from 'admin'))
$$;

-- Tên hiển thị của 1 tài khoản (hồ sơ đã xoá thì lấy email đăng nhập)
create or replace function public._handover_user_label(p_user uuid)
returns text language sql stable set search_path = public as $$
  select coalesce(
    (select nullif(trim(p.full_name), '') from profiles p where p.id = p_user),
    (select u.email::text from auth.users u where u.id = p_user),
    p_user::text)
$$;

revoke all on function public._handover_from_keys(uuid) from public, anon, authenticated;
revoke all on function public._handover_assigned_matches(jsonb, uuid, text, text) from public, anon, authenticated;
revoke all on function public._handover_contract_matches(uuid, text, uuid, text) from public, anon, authenticated;
revoke all on function public._handover_user_label(uuid) from public, anon, authenticated;

-- ───────── 3. Danh sách tài khoản có thể bàn giao (kể cả tài khoản đã xoá hồ sơ nhưng còn dữ liệu) ─────────
create or replace function public.sale_handover_sources()
returns table(user_id uuid, name text, ma_sale text, role text, has_profile boolean,
              n_customers int, n_contracts int, n_cash_flow int, n_fx int, n_sales_contracts int)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not is_admin() then raise exception 'Chỉ admin mới được bàn giao dữ liệu sale'; end if;
  return query
  with cu as (
    select v.u, count(distinct c.id)::int n
    from customers c
    cross join lateral (values (c.created_by),
      (case when (c.data->'assignedSale'->>'accountId') ~ '^[0-9a-fA-F-]{36}$'
            then (c.data->'assignedSale'->>'accountId')::uuid end)) v(u)
    where v.u is not null group by v.u),
  hd as (select k.created_by u, count(*)::int n from contracts k where k.created_by is not null group by 1),
  cf as (select b.created_by u, count(*)::int n from cash_flow_batches b where b.created_by is not null group by 1),
  fx as (select b.created_by u, count(*)::int n from fx_contract_batches b where b.created_by is not null group by 1),
  sc as (select s.created_by u, count(*)::int n from sales_contracts s where s.created_by is not null group by 1),
  users as (
    select p.id u from profiles p
    union select u from cu union select u from hd union select u from cf union select u from fx union select u from sc)
  select us.u, _handover_user_label(us.u), p.ma_sale, p.role, (p.id is not null),
         coalesce(cu.n, 0), coalesce(hd.n, 0), coalesce(cf.n, 0), coalesce(fx.n, 0), coalesce(sc.n, 0)
  from users us
  left join profiles p on p.id = us.u
  left join cu on cu.u = us.u left join hd on hd.u = us.u left join cf on cf.u = us.u
  left join fx on fx.u = us.u left join sc on sc.u = us.u
  -- tài khoản đã xoá hồ sơ chỉ hiện khi còn dữ liệu
  where p.id is not null or coalesce(cu.n, 0) + coalesce(hd.n, 0) + coalesce(cf.n, 0) + coalesce(fx.n, 0) + coalesce(sc.n, 0) > 0
  order by (p.id is null) desc, 2;
end $$;

-- ───────── 4. Xem trước: dữ liệu của sale cũ, gom theo khách hàng ─────────
create or replace function public.sale_handover_preview(p_from uuid)
returns table(customer_id text, customer_name text, current_sale text,
              n_customers int, n_contracts int, n_cash_flow int, n_fx int, n_sales_contracts int)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare v_code text; v_name text;
begin
  if not is_admin() then raise exception 'Chỉ admin mới được bàn giao dữ liệu sale'; end if;
  select f.v_code, f.v_name into v_code, v_name from _handover_from_keys(p_from) f;
  return query
  with cu as (
    select c.customer_id k, count(*)::int n from customers c
    where c.created_by = p_from or _handover_assigned_matches(c.data, p_from, v_code, v_name) group by 1),
  hd as (
    select k.data->>'customerId' k, count(*)::int n,
           max(coalesce(k.data->'customerSnapshot'->>'companyName', k.data->>'customerName')) nm
    from contracts k where _handover_contract_matches(k.created_by, k.ma_sale, p_from, v_code) group by 1),
  cf as (select b.customer_id k, count(*)::int n from cash_flow_batches b where b.created_by = p_from group by 1),
  fx as (select b.customer_id k, count(*)::int n from fx_contract_batches b where b.created_by = p_from group by 1),
  sc as (select s.buyer_customer_id k, count(*)::int n from sales_contracts s where s.created_by = p_from group by 1),
  keys as (select k from cu union select k from hd union select k from cf union select k from fx union select k from sc),
  info as (
    select c.customer_id k, max(c.data->>'companyName') nm,
           string_agg(distinct nullif(trim(c.data->'assignedSale'->>'name'), ''), ', ') sale
    from customers c where c.customer_id in (select k from keys) group by 1)
  select coalesce(keys.k, ''), coalesce(info.nm, hd.nm, ''), coalesce(info.sale, ''),
         coalesce(cu.n, 0), coalesce(hd.n, 0), coalesce(cf.n, 0), coalesce(fx.n, 0), coalesce(sc.n, 0)
  from keys
  left join info on info.k = keys.k
  left join cu on cu.k = keys.k left join hd on hd.k = keys.k left join cf on cf.k = keys.k
  left join fx on fx.k = keys.k left join sc on sc.k = keys.k
  order by 2, 1;
end $$;

-- ───────── 5. Bàn giao (tất cả hoặc không — lỗi giữa chừng thì không có gì bị đổi) ─────────
-- p_assignments: [{ "customer_id": "KH001", "to_user": "<uuid sale mới>" }, ...]  — chia mỗi khách cho 1 sale mới.
create or replace function public.sale_handover_apply(p_from uuid, p_assignments jsonb)
returns jsonb
language plpgsql volatile security definer set search_path = public as $$
#variable_conflict use_column
declare v_code text; v_name text; v_batch uuid := gen_random_uuid(); v_bad text; v_result jsonb;
begin
  if not is_admin() then raise exception 'Chỉ admin mới được bàn giao dữ liệu sale'; end if;
  if p_from is null then raise exception 'Chưa chọn sale cũ'; end if;
  if p_assignments is null or jsonb_typeof(p_assignments) <> 'array' or jsonb_array_length(p_assignments) = 0 then
    raise exception 'Chưa chọn khách hàng nào để bàn giao';
  end if;

  drop table if exists _ho_map;
  create temp table _ho_map on commit drop as
    select distinct on (a.customer_id) a.customer_id, a.to_user
    from jsonb_to_recordset(p_assignments) as a(customer_id text, to_user uuid)
    where a.customer_id is not null;

  select string_agg(m.customer_id, ', ') into v_bad from _ho_map m
  where m.to_user is null or m.to_user = p_from or not exists (select 1 from profiles p where p.id = m.to_user);
  if v_bad is not null then
    raise exception 'Sale mới không hợp lệ (chưa chọn, trùng sale cũ hoặc không tồn tại) ở khách: %', v_bad;
  end if;

  select f.v_code, f.v_name into v_code, v_name from _handover_from_keys(p_from) f;

  -- Khách hàng
  insert into sale_handover_log (batch_id, handed_by, from_user, to_user, table_name, record_id, customer_id,
                                 old_created_by, old_ma_sale, old_assigned_sale, changed_assigned)
  select v_batch, auth.uid(), p_from, m.to_user, 'customers', c.id, c.customer_id,
         c.created_by, c.ma_sale, c.data->'assignedSale', _handover_assigned_matches(c.data, p_from, v_code, v_name)
  from customers c join _ho_map m on m.customer_id = c.customer_id
  where c.created_by = p_from or _handover_assigned_matches(c.data, p_from, v_code, v_name);

  update customers c set
    created_by = case when c.created_by = p_from then l.to_user else c.created_by end,
    data = case when l.changed_assigned
                then jsonb_set(c.data, '{assignedSale}', jsonb_build_object(
                       'code', coalesce(p.ma_sale, ''), 'name', coalesce(p.full_name, ''), 'accountId', p.id::text))
                else c.data end,
    ma_sale = case when l.changed_assigned then nullif(p.ma_sale, '') else c.ma_sale end
  from sale_handover_log l join profiles p on p.id = l.to_user
  where l.batch_id = v_batch and l.table_name = 'customers' and l.record_id = c.id;

  -- Hợp đồng (HĐNT / ĐĐH / BBBG / PL của mọi loại)
  insert into sale_handover_log (batch_id, handed_by, from_user, to_user, table_name, record_id, customer_id,
                                 old_created_by, old_ma_sale)
  select v_batch, auth.uid(), p_from, m.to_user, 'contracts', k.id, k.data->>'customerId', k.created_by, k.ma_sale
  from contracts k join _ho_map m on m.customer_id = k.data->>'customerId'
  where _handover_contract_matches(k.created_by, k.ma_sale, p_from, v_code);

  update contracts k set created_by = l.to_user, ma_sale = coalesce(nullif(p.ma_sale, ''), p.id::text)
  from sale_handover_log l join profiles p on p.id = l.to_user
  where l.batch_id = v_batch and l.table_name = 'contracts' and l.record_id = k.id;

  -- Thanh toán hộ
  insert into sale_handover_log (batch_id, handed_by, from_user, to_user, table_name, record_id, customer_id, old_created_by)
  select v_batch, auth.uid(), p_from, m.to_user, 'cash_flow_batches', b.id, b.customer_id, b.created_by
  from cash_flow_batches b join _ho_map m on m.customer_id = b.customer_id where b.created_by = p_from;

  update cash_flow_batches b set created_by = l.to_user
  from sale_handover_log l
  where l.batch_id = v_batch and l.table_name = 'cash_flow_batches' and l.record_id = b.id;

  -- HĐ ngoại thương
  insert into sale_handover_log (batch_id, handed_by, from_user, to_user, table_name, record_id, customer_id, old_created_by)
  select v_batch, auth.uid(), p_from, m.to_user, 'fx_contract_batches', b.id, b.customer_id, b.created_by
  from fx_contract_batches b join _ho_map m on m.customer_id = b.customer_id where b.created_by = p_from;

  update fx_contract_batches b set created_by = l.to_user
  from sale_handover_log l
  where l.batch_id = v_batch and l.table_name = 'fx_contract_batches' and l.record_id = b.id;

  -- Sales Contract
  insert into sale_handover_log (batch_id, handed_by, from_user, to_user, table_name, record_id, customer_id, old_created_by)
  select v_batch, auth.uid(), p_from, m.to_user, 'sales_contracts', s.id, s.buyer_customer_id, s.created_by
  from sales_contracts s join _ho_map m on m.customer_id = s.buyer_customer_id where s.created_by = p_from;

  update sales_contracts s set created_by = l.to_user
  from sale_handover_log l
  where l.batch_id = v_batch and l.table_name = 'sales_contracts' and l.record_id = s.id;

  select jsonb_build_object('batch_id', v_batch) || coalesce(jsonb_object_agg(t.table_name, t.n), '{}'::jsonb)
  into v_result
  from (select table_name, count(*) n from sale_handover_log where batch_id = v_batch group by 1) t;
  return v_result;
end $$;

-- ───────── 6. Hoàn tác 1 đợt ─────────
-- Chỉ trả lại những bản ghi VẪN đang thuộc sale mới (nếu sau đó đã giao tiếp cho người khác thì để nguyên).
create or replace function public.sale_handover_undo(p_batch uuid)
returns jsonb
language plpgsql volatile security definer set search_path = public as $$
#variable_conflict use_column
declare n_cu int; n_hd int; n_cf int; n_fx int; n_sc int;
begin
  if not is_admin() then raise exception 'Chỉ admin mới được hoàn tác bàn giao'; end if;
  if not exists (select 1 from sale_handover_log where batch_id = p_batch) then
    raise exception 'Không tìm thấy đợt bàn giao này';
  end if;
  if exists (select 1 from sale_handover_log where batch_id = p_batch and undone_at is not null) then
    raise exception 'Đợt bàn giao này đã được hoàn tác rồi';
  end if;

  with u as (
    update customers c set
      created_by = case when c.created_by = l.to_user
                         and (l.old_created_by is null or exists (select 1 from auth.users x where x.id = l.old_created_by))
                        then l.old_created_by else c.created_by end,
      data = case when l.changed_assigned and c.data->'assignedSale'->>'accountId' = l.to_user::text
                  then case when l.old_assigned_sale is null then c.data - 'assignedSale'
                            else jsonb_set(c.data, '{assignedSale}', l.old_assigned_sale) end
                  else c.data end,
      ma_sale = case when l.changed_assigned and c.data->'assignedSale'->>'accountId' = l.to_user::text
                     then l.old_ma_sale else c.ma_sale end
    from sale_handover_log l
    where l.batch_id = p_batch and l.table_name = 'customers' and l.record_id = c.id
    returning 1)
  select count(*) into n_cu from u;

  with u as (
    update contracts k set created_by = l.old_created_by, ma_sale = l.old_ma_sale
    from sale_handover_log l
    where l.batch_id = p_batch and l.table_name = 'contracts' and l.record_id = k.id and k.created_by = l.to_user
      and (l.old_created_by is null or exists (select 1 from auth.users x where x.id = l.old_created_by))
    returning 1)
  select count(*) into n_hd from u;

  with u as (
    update cash_flow_batches b set created_by = l.old_created_by
    from sale_handover_log l
    where l.batch_id = p_batch and l.table_name = 'cash_flow_batches' and l.record_id = b.id and b.created_by = l.to_user
      and (l.old_created_by is null or exists (select 1 from auth.users x where x.id = l.old_created_by))
    returning 1)
  select count(*) into n_cf from u;

  with u as (
    update fx_contract_batches b set created_by = l.old_created_by
    from sale_handover_log l
    where l.batch_id = p_batch and l.table_name = 'fx_contract_batches' and l.record_id = b.id and b.created_by = l.to_user
    returning 1)
  select count(*) into n_fx from u;

  with u as (
    update sales_contracts s set created_by = l.old_created_by
    from sale_handover_log l
    where l.batch_id = p_batch and l.table_name = 'sales_contracts' and l.record_id = s.id and s.created_by = l.to_user
      and (l.old_created_by is null or exists (select 1 from auth.users x where x.id = l.old_created_by))
    returning 1)
  select count(*) into n_sc from u;

  update sale_handover_log set undone_at = now() where batch_id = p_batch;
  return jsonb_build_object('customers', n_cu, 'contracts', n_hd, 'cash_flow_batches', n_cf,
                            'fx_contract_batches', n_fx, 'sales_contracts', n_sc);
end $$;

-- ───────── 7. Lịch sử các đợt ─────────
create or replace function public.sale_handover_history(p_limit int default 100)
returns table(batch_id uuid, kind text, handed_at timestamptz, handed_by_name text, from_name text, to_names text,
              n_customers int, n_contracts int, n_cash_flow int, n_fx int, n_sales_contracts int, undone_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not is_admin() then raise exception 'Chỉ admin mới xem được lịch sử bàn giao'; end if;
  return query
  select l.batch_id, min(l.kind), min(l.handed_at),
         _handover_user_label((array_agg(l.handed_by))[1]),
         _handover_user_label((array_agg(l.from_user))[1]),
         (select string_agg(distinct _handover_user_label(x.to_user), ', ') from sale_handover_log x where x.batch_id = l.batch_id),
         (count(*) filter (where l.table_name = 'customers'))::int,
         (count(*) filter (where l.table_name = 'contracts'))::int,
         (count(*) filter (where l.table_name = 'cash_flow_batches'))::int,
         (count(*) filter (where l.table_name = 'fx_contract_batches'))::int,
         (count(*) filter (where l.table_name = 'sales_contracts'))::int,
         max(l.undone_at)
  from sale_handover_log l
  group by l.batch_id
  order by min(l.handed_at) desc
  limit greatest(coalesce(p_limit, 100), 1);
end $$;

-- ───────── 8. Giao lẻ 1 hợp đồng (nút "Giao" ở màn Xem / cột Sale) — đổi người làm thật, sale mới thấy ngay ─────────
create or replace function public.assign_contract_owner(p_contract uuid, p_to uuid)
returns table(id uuid, created_by uuid, ma_sale text)
language plpgsql volatile security definer set search_path = public as $$
#variable_conflict use_column
declare v_batch uuid := gen_random_uuid();
begin
  if not is_admin() then raise exception 'Chỉ admin mới được giao hợp đồng cho sale khác'; end if;
  if not exists (select 1 from profiles p where p.id = p_to) then raise exception 'Sale được giao không tồn tại'; end if;
  if not exists (select 1 from contracts k where k.id = p_contract) then raise exception 'Không tìm thấy hợp đồng'; end if;

  insert into sale_handover_log (batch_id, kind, handed_by, from_user, to_user, table_name, record_id, customer_id,
                                 old_created_by, old_ma_sale)
  select v_batch, 'giao_le', auth.uid(), k.created_by, p_to, 'contracts', k.id, k.data->>'customerId', k.created_by, k.ma_sale
  from contracts k where k.id = p_contract;

  return query
  with u as (
    update contracts k set created_by = p_to, ma_sale = coalesce(nullif(p.ma_sale, ''), p.id::text)
    from profiles p
    where p.id = p_to and k.id = p_contract
    returning k.id, k.created_by, k.ma_sale)
  select u.id, u.created_by, u.ma_sale from u;
end $$;

-- Chỉ tài khoản đã đăng nhập mới gọi được (trong hàm còn kiểm tra là admin)
revoke all on function public.sale_handover_sources() from public, anon;
revoke all on function public.sale_handover_preview(uuid) from public, anon;
revoke all on function public.sale_handover_apply(uuid, jsonb) from public, anon;
revoke all on function public.sale_handover_undo(uuid) from public, anon;
revoke all on function public.sale_handover_history(int) from public, anon;
revoke all on function public.assign_contract_owner(uuid, uuid) from public, anon;
grant execute on function public.sale_handover_sources() to authenticated;
grant execute on function public.sale_handover_preview(uuid) to authenticated;
grant execute on function public.sale_handover_apply(uuid, jsonb) to authenticated;
grant execute on function public.sale_handover_undo(uuid) to authenticated;
grant execute on function public.sale_handover_history(int) to authenticated;
grant execute on function public.assign_contract_owner(uuid, uuid) to authenticated;
