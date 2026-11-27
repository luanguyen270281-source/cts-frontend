-- Fix Disk IO / chậm của list_contracts_paged (danh sách hợp đồng — ContractListPage, đếm VCM ở App.jsx).
-- Cùng lỗi với list_invoice_goods_paged (xem 2026-11-27-invoice-goods-paged-fix-disk-io.sql):
--   select c.data, count(*) over() ... order by c.data->>'date' limit/offset
-- → gom TOÀN BỘ hợp đồng khớp bộ lọc KÈM cột data jsonb (có cả goods) để đếm + sắp xếp → tràn ra file tạm.
-- Ngoài ra lọc theo data->>'type' không có index → mỗi lần gọi phải đọc + giải nén data của cả 16k hợp đồng.
-- pg_stat_statements: 77.582 lần gọi, tổng ~5,8 giờ chạy.
--
-- Cách sửa:
--   1) Đếm + sắp xếp/phân trang chỉ trên (id, ngày); lấy data đầy đủ cho đúng các dòng của trang.
--   2) Index biểu thức (type, date desc, id) → lọc loại + sắp xếp bằng index, không phải đọc data mọi dòng.
--   3) is_admin() / auth.uid() bọc trong (select ...) → chỉ tính 1 lần/lần gọi thay vì mỗi dòng.
--   4) Thêm c.id vào ORDER BY để phân trang ổn định (trước đây các hợp đồng trùng ngày có thể bị
--      lặp/sót giữa các lô khi xuất Excel).
-- Giữ nguyên chữ ký + kiểu trả về + SECURITY DEFINER → FE không phải sửa.
-- Chạy trong Supabase SQL Editor.

create or replace function public.list_contracts_paged(
  p_type text,
  p_search text default null::text,
  p_seller text default null::text,
  p_date_from text default null::text,
  p_date_to text default null::text,
  p_limit integer default 30,
  p_offset integer default 0
)
returns table(
  id uuid, contract_id text, category text, doc_type text, created_by uuid,
  ma_sale text, data jsonb, total numeric, total_count bigint
)
language sql
stable
security definer
as $function$
  with base as not materialized (
    select c.id, c.data->>'date' as d
    from contracts c
    where ((select is_admin()) or c.created_by = (select auth.uid()))
      and c.data->>'type' = p_type
      and (p_search is null or p_search = '' or
           c.contract_id ilike '%'||p_search||'%' or
           c.data->>'customerName' ilike '%'||p_search||'%' or
           c.data->'customerSnapshot'->>'companyName' ilike '%'||p_search||'%')
      and (p_seller is null or p_seller = '' or c.data->>'sellerId' = p_seller)
      and (p_date_from is null or p_date_from = '' or c.data->>'date' >= p_date_from)
      and (p_date_to is null or p_date_to = '' or c.data->>'date' <= p_date_to)
  ),
  total as (
    select count(*) as n from base
  ),
  page_ids as (
    select b.id, b.d
    from base b
    order by b.d desc, b.id
    limit p_limit offset p_offset
  )
  select
    c.id, c.contract_id, c.category, c.doc_type, c.created_by, c.ma_sale,
    (c.data - 'vatInvoiceImage' - 'goods') as data,
    contract_goods_total(c.data->'goods') as total,
    t.n as total_count
  from page_ids p
  join contracts c on c.id = p.id
  cross join total t
  order by p.d desc, p.id
$function$;

-- Index lọc theo loại + sắp xếp theo ngày (bảng ~16k dòng → tạo mất vài giây).
create index if not exists idx_contracts_type_date
  on public.contracts ((data->>'type'), (data->>'date') desc, id);

analyze public.contracts;

-- ───── Kiểm tra sau khi chạy ─────
-- Hàm dùng auth.uid()/is_admin() nên chạy thử trong SQL Editor (không đăng nhập) sẽ ra 0 dòng nếu
-- is_admin() = false — kiểm tra thật bằng cách mở trang danh sách hợp đồng trên app.
-- Xem kế hoạch chạy (không còn "temp written", có dùng idx_contracts_type_date):
--   explain (analyze, buffers) select * from public.list_contracts_paged('HDNT', p_limit => 30);
