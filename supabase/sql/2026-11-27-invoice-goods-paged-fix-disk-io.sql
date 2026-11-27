-- Fix cảnh báo "Disk IO Budget" của Supabase.
-- Nguyên nhân: list_invoice_goods_paged ở bản 2026-09-29 có CTE `counted` làm
--     select b.*, count(*) over() ... order by ... limit/offset
-- → Postgres phải gom TOÀN BỘ dòng khớp bộ lọc (kèm cột goods jsonb nặng) vào bộ nhớ để đếm + sắp xếp,
-- vượt work_mem nên ghi ra file tạm trên đĩa. Mỗi lần gọi ghi ~6 MB file tạm; pg_stat_statements đo được
-- 19.365 lần gọi ≈ 116 GB file tạm (gần hết 132 GB temp của cả DB).
-- Cách sửa: đếm và sắp xếp/phân trang chỉ trên cột hẹp (id, ngày, số HĐ) — không kéo cột goods theo,
-- rồi mới join lại invoice_goods để lấy đủ cột cho đúng các dòng của trang (50 dòng).
-- Giữ nguyên chữ ký + kiểu trả về + thứ tự sắp xếp → FE không phải sửa gì.
-- Chạy trong Supabase SQL Editor.

create or replace function public.list_invoice_goods_paged(
  p_search text default null,
  p_seller text default null,
  p_sale text default null,
  p_date_from date default null,
  p_date_to date default null,
  p_accounting_received boolean default null,
  p_limit integer default 50,
  p_offset integer default 0
)
returns table(
  id uuid, invoice_no text, invoice_date date, customer_code text, customer_name text,
  seller_name text, seller_tax_code text, goods jsonb, total numeric, sale_name text,
  note text, total_count bigint
)
language sql
stable
as $function$
  with sale_customers as (
    select customer_id, lower(trim(data->>'companyName')) as name_norm
    from customers
    where p_sale is not null and p_sale <> ''
      and (data->'assignedSale'->>'name') = p_sale
  ),
  matched_ids as (
    select ig.id
    from invoice_goods ig
    join sale_customers sc on sc.customer_id = ig.customer_code
    where p_sale is not null and p_sale <> ''
    union
    select ig.id
    from invoice_goods ig
    join sale_customers sc on sc.name_norm = lower(trim(ig.customer_name))
    where p_sale is not null and p_sale <> ''
  ),
  -- Chỉ cột hẹp. NOT MATERIALIZED để Postgres nhúng thẳng vào 2 chỗ dùng bên dưới:
  -- count(*) không cần sắp xếp, còn phân trang dùng được index (invoice_date, invoice_no) + top-N sort.
  base as not materialized (
    select ig.id, ig.invoice_date, ig.invoice_no
    from invoice_goods ig
    where
      (p_search is null or p_search = '' or
        ig.invoice_no ilike '%'||p_search||'%' or
        ig.customer_name ilike '%'||p_search||'%' or
        ig.customer_code ilike '%'||p_search||'%')
      and (p_seller is null or p_seller = '' or ig.seller_name = p_seller)
      and (p_date_from is null or ig.invoice_date >= p_date_from)
      and (p_date_to is null or ig.invoice_date <= p_date_to)
      and (p_accounting_received is null or ig.accounting_received = p_accounting_received)
      and (
        p_sale is null or p_sale = ''
        or ig.id in (select mi.id from matched_ids mi)
      )
  ),
  total as (
    select count(*) as n from base
  ),
  page_ids as (
    select b.id
    from base b
    order by b.invoice_date desc nulls last, b.invoice_no desc, b.id
    limit p_limit offset p_offset
  ),
  -- Lúc này mới lấy đủ cột (kể cả goods) — chỉ cho các dòng của trang
  counted as materialized (
    select ig.*, t.n as total_count
    from page_ids p
    join invoice_goods ig on ig.id = p.id
    cross join total t
  ),
  -- Chỉ những khách có Sale phụ trách và xuất hiện trong trang này → quét customers 1 lần duy nhất.
  cust as (
    select cu.customer_id,
           lower(trim(cu.data->>'companyName')) as name_norm,
           cu.data->'assignedSale'->>'name' as sale_name
    from customers cu
    where cu.data->'assignedSale'->>'name' is not null
      and (cu.customer_id in (select x.customer_code from counted x)
           or lower(trim(cu.data->>'companyName')) in (select lower(trim(y.customer_name)) from counted y))
  ),
  by_code as (
    select distinct on (customer_id) customer_id, sale_name from cust order by customer_id
  ),
  by_name as (
    select distinct on (name_norm) name_norm, sale_name from cust order by name_norm
  )
  select c.id, c.invoice_no, c.invoice_date, c.customer_code, c.customer_name,
         c.seller_name, c.seller_tax_code, c.goods, c.total,
         coalesce(bc.sale_name, bn.sale_name) as sale_name,
         c.note,
         c.total_count
  from counted c
  left join by_code bc on bc.customer_id = c.customer_code
  left join by_name bn on bn.name_norm = lower(trim(c.customer_name))
  order by c.invoice_date desc nulls last, c.invoice_no desc, c.id
$function$;

-- Bản cũ 7 tham số (chưa có p_accounting_received) vẫn mang lỗi tràn file tạm và không còn được FE gọi
-- (FE luôn gửi p_accounting_received) → xóa, tránh trùng overload (gọi thiếu tham số sẽ báo "is not unique").
drop function if exists public.list_invoice_goods_paged(text, text, text, date, date, integer, integer);

-- Index này đã tạo ở bản 2026-09-29; để lại cho chắc (if not exists → không tạo trùng).
create index if not exists idx_invoice_goods_date_no
  on public.invoice_goods (invoice_date desc nulls last, invoice_no desc);

-- invoice_goods chưa từng được autovacuum (last_autovacuum = null, ~6.700 dòng chết) → dọn 1 lần.
-- VACUUM không chạy được trong transaction → SAU KHI chạy xong file này, chạy RIÊNG dòng dưới (bỏ dấu --):
-- vacuum (analyze) public.invoice_goods;

-- ───── Kiểm tra sau khi chạy ─────
-- 1) Reset thống kê để đo lại từ đầu:
--    select extensions.pg_stat_statements_reset();
--    select pg_stat_reset();
-- 2) Thử 1 lần gọi, xem dòng "temp written" phải KHÔNG còn (hoặc ~0):
--    explain (analyze, buffers) select * from public.list_invoice_goods_paged(p_limit => 50, p_offset => 0);
