-- Chạy trong SQL Editor của dự án **cts-contract** (KHÔNG phải CTS CRM). Chạy lại nhiều lần vẫn an toàn.
-- Trang "Hàng hóa hóa đơn" hay vượt giới hạn 8 giây → lỗi 500 (28/12/2026: 129/604 lượt tải trong 24 giờ).
-- Chỉ thêm index + chỉnh lịch tự dọn bảng. Không sửa / xoá dữ liệu, không đổi hàm, không cần sửa code web.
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

-- 4) CHẠY RIÊNG 1 LẦN (VACUUM không chạy chung với lệnh khác được) — đã chạy trên cts-contract ngày 28/12/2026:
-- vacuum (analyze) public.invoice_goods;
