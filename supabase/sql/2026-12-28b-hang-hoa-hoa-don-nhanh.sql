-- Chạy trong SQL Editor của dự án **cts-contract** (KHÔNG phải CTS CRM). Chạy lại nhiều lần vẫn an toàn.
-- Trang "Hàng hóa hóa đơn" hay vượt giới hạn 8 giây → lỗi 500 (28/12/2026: 129/604 lượt tải trong 24 giờ).
-- Thêm index, chỉnh lịch tự dọn bảng, sửa 1 từ trong list_invoice_goods_paged. Không sửa / xoá dữ liệu, không cần sửa code web.
-- Chạy SAU file 2026-12-28-so-dem-nhanh-va-quyen-xem-hoa-don.sql.
--
-- Các số đo dưới đây là lượt gọi ĐẦU TIÊN trên kết nối database mới (chậm nhất, web gặp thường xuyên).

-- 1) Bảng invoice_goods chưa từng được tự dọn (autovacuum): ngưỡng mặc định là 20% số dòng (~7.300 dòng sửa/xóa).
--    Vì vậy count(*) phải đọc lại cả bảng thay vì chỉ đọc index: ~1,4 giây → ~0,18 giây sau khi VACUUM.
--    Hạ ngưỡng để bảng tự dọn thường xuyên, không chậm dần trở lại.
alter table public.invoice_goods set (
  autovacuum_vacuum_scale_factor = 0.01,
  autovacuum_vacuum_threshold = 200,
  autovacuum_vacuum_insert_scale_factor = 0.01,
  autovacuum_vacuum_insert_threshold = 200
);

-- 2) list_invoice_goods_paged — xuất Excel từ dòng ~20.000 trở đi phải sắp xếp cả bảng (~3,7 giây/lô).
--    Index đúng thứ tự sắp xếp của hàm, có cả id → chỉ cần đọc index.
create index if not exists idx_invoice_goods_date_no_id
  on public.invoice_goods (invoice_date desc nulls last, invoice_no desc, id);

-- 3) invoice_goods_hdnt_numbers (cột Số HĐNT) — phải mở cột data của cả ~19k hợp đồng (~5 giây).
--    2 index chỉ gồm HĐNT mua bán, theo mã khách và theo tên khách. Điều kiện + biểu thức phải viết GIỐNG HỆT
--    trong hàm thì Postgres mới dùng được; sửa hàm thì phải sửa index theo.
create index if not exists idx_contracts_hdnt_customer_id
  on public.contracts ((data->>'customerId'))
  where (doc_type = 'hd_nguyen_tac' or data->>'type' = 'HDNT');

create index if not exists idx_contracts_hdnt_customer_name
  on public.contracts ((lower(trim(coalesce(data->'customerSnapshot'->>'companyName', data->>'customerName')))))
  where (doc_type = 'hd_nguyen_tac' or data->>'type' = 'HDNT');

analyze public.contracts;

-- 4) list_invoice_goods_paged — "total" phải là MATERIALIZED (chỉ đếm 1 lần). Trước đây khi Postgres đoán thiếu số dòng
--    (xuất Excel có tìm kiếm, hoặc các lô cuối), nó đếm lại cả bảng cho TỪNG dòng của lô → vượt 8 giây.
--    Phần còn lại của hàm giữ nguyên như 2026-11-27-invoice-goods-paged-fix-disk-io.sql.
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
  total as materialized (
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

-- 5) CHẠY RIÊNG 1 LẦN (VACUUM không chạy chung với lệnh khác được) — đã chạy trên cts-contract ngày 28/12/2026:
-- vacuum (analyze) public.invoice_goods;
