-- Chạy trong SQL Editor của dự án **cts-contract** (KHÔNG phải CTS CRM). Chạy lại nhiều lần vẫn an toàn.
-- Không sửa / xoá dữ liệu, không cần sửa code web.
--
-- 1) Bảng invoice_goods (hàng hóa theo hóa đơn): policy cũ "Ai cung xem duoc" cho đọc mà KHÔNG cần đăng nhập
--    (using true cho mọi role, kể cả anon — khóa anon nằm công khai trong web).
--    → Chỉ tài khoản đã được duyệt (hoặc admin) mới đọc được, giống app_storage. Không dùng "chỉ cần đăng nhập"
--    vì web có form tự đăng ký. Quyền thêm / sửa / xóa giữ nguyên.
--
-- 2) contracts_dashboard_stats (số đếm Sidebar/Dashboard + 8 hợp đồng gần nhất): hay vượt giới hạn 8 giây → lỗi 500.
--    Cũ: is_admin() chạy lại cho TỪNG hợp đồng, và phải mở cột data (jsonb nặng) của cả ~19k hợp đồng.
--    Trên kết nối database MỚI (web mở kết nối mới thường xuyên) riêng việc mở cột data đã mất 3–5 giây.
--    Mới: is_admin() tính 1 lần. Admin → đếm bằng index theo loại, 8 hợp đồng gần nhất bằng index theo ngày.
--    Sale → chỉ đọc hợp đồng của mình (index created_by).
--    enable_seqscan = off chỉ có tác dụng TRONG hàm này: Postgres không tính chi phí mở cột data nên hay chọn nhầm
--    cách quét cả bảng.
--    Tên hàm, tham số, cột trả về giữ nguyên. Các hợp đồng TRÙNG NGÀY giờ xếp theo id cho ổn định (trước đây tùy ý).

begin;

-- ───── 1) Quyền xem bảng hàng hóa hóa đơn ─────
drop policy if exists "Ai cung xem duoc" on public.invoice_goods;
drop policy if exists "Tai khoan da duyet xem duoc" on public.invoice_goods;
create policy "Tai khoan da duyet xem duoc" on public.invoice_goods
  for select to authenticated
  using ((select public.is_approved()));

-- ───── 2) Số đếm trang chủ ─────
create index if not exists idx_contracts_date
  on public.contracts ((data->>'date') desc, id);

create or replace function public.contracts_dashboard_stats()
returns table(
  hdnt integer, ddh integer, bbbg integer,
  hdnt_vc integer, ddh_vc integer, bbbg_vc integer,
  hdnt_ut integer, ddh_ut integer, bbbg_ut integer,
  recent jsonb
)
language plpgsql
stable
security definer
set search_path to 'public'
set enable_seqscan to off
as $function$
declare
  v_uid uuid := auth.uid();
begin
  if is_admin() then
    return query select
      (select count(*) from contracts c where c.data->>'type' = 'HDNT')::int,
      (select count(*) from contracts c where c.data->>'type' = 'DDH')::int,
      (select count(*) from contracts c where c.data->>'type' = 'BBBG')::int,
      (select count(*) from contracts c where c.data->>'type' = 'HDNT_VC')::int,
      (select count(*) from contracts c where c.data->>'type' = 'DDH_VC')::int,
      (select count(*) from contracts c where c.data->>'type' = 'BBBG_VC')::int,
      (select count(*) from contracts c where c.data->>'type' = 'HDNT_UT')::int,
      (select count(*) from contracts c where c.data->>'type' = 'DDH_UT')::int,
      (select count(*) from contracts c where c.data->>'type' = 'BBBG_UT')::int,
      (
        select coalesce(jsonb_agg(jsonb_build_object(
                 'contract_id', c2.contract_id,
                 'type', c2.data->>'type',
                 'date', p.d,
                 'status', c2.data->>'status',
                 'customer_label', coalesce(c2.data->'customerSnapshot'->>'companyName', c2.data->>'customerName', c2.data->>'customerId')
               ) order by p.d desc, p.id), '[]'::jsonb)
        from (select c.id, c.data->>'date' as d from contracts c order by c.data->>'date' desc, c.id limit 8) p
        join contracts c2 on c2.id = p.id
      );
  else
    return query
    with base as materialized (
      select c.id, c.data->>'type' as t, c.data->>'date' as d
      from contracts c
      where c.created_by = v_uid
    )
    select
      (count(*) filter (where b.t = 'HDNT'))::int,
      (count(*) filter (where b.t = 'DDH'))::int,
      (count(*) filter (where b.t = 'BBBG'))::int,
      (count(*) filter (where b.t = 'HDNT_VC'))::int,
      (count(*) filter (where b.t = 'DDH_VC'))::int,
      (count(*) filter (where b.t = 'BBBG_VC'))::int,
      (count(*) filter (where b.t = 'HDNT_UT'))::int,
      (count(*) filter (where b.t = 'DDH_UT'))::int,
      (count(*) filter (where b.t = 'BBBG_UT'))::int,
      (
        select coalesce(jsonb_agg(jsonb_build_object(
                 'contract_id', c2.contract_id,
                 'type', c2.data->>'type',
                 'date', p.d,
                 'status', c2.data->>'status',
                 'customer_label', coalesce(c2.data->'customerSnapshot'->>'companyName', c2.data->>'customerName', c2.data->>'customerId')
               ) order by p.d desc, p.id), '[]'::jsonb)
        from (select x.id, x.d from base x order by x.d desc, x.id limit 8) p
        join contracts c2 on c2.id = p.id
      )
    from base b;
  end if;
end;
$function$;

commit;

-- ───── Kiểm tra sau khi chạy ─────
-- Phải ra đúng 1 dòng "Tai khoan da duyet xem duoc" / {authenticated}:
select policyname, roles, qual
from pg_policies
where schemaname = 'public' and tablename = 'invoice_goods' and cmd = 'SELECT';

-- ───── Quay lại như cũ nếu trang Hàng hóa hóa đơn không hiện dữ liệu (sẽ mở lại chỗ hở) ─────
-- drop policy if exists "Tai khoan da duyet xem duoc" on public.invoice_goods;
-- create policy "Ai cung xem duoc" on public.invoice_goods for select using (true);
