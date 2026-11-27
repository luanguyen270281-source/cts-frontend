-- Ảnh hóa đơn VAT dùng chung file giữa nhiều hợp đồng (BBBG dùng lại file ảnh của ĐĐH thay vì copy).
-- Trước đây mỗi BBBG tạo từ ĐĐH đều upload 1 bản copy ảnh riêng → 2413 file nhưng chỉ 1298 nội dung khác nhau,
-- 396 MB / 845 MB Storage là bản trùng.
--
-- Khi đã dùng chung, chỉ được xóa file khi KHÔNG còn hợp đồng nào khác trỏ tới. Người dùng thường không thấy
-- hợp đồng của người khác (RLS) → phải kiểm tra qua hàm SECURITY DEFINER này (chạy với quyền chủ hàm).
-- Chỉ trả về true/false, không lộ nội dung hợp đồng.
--
-- CHẠY FILE NÀY TRƯỚC khi deploy FE mới. (FE mới gọi hàm lỗi → coi như "không chắc" → không xóa file, vẫn an toàn.)

create or replace function public.vat_invoice_path_in_use(p_path text, p_exclude_contract uuid default null)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from contracts c
    where c.vat_invoice_image ->> 'path' = p_path
      and (p_exclude_contract is null or c.id <> p_exclude_contract)
  );
$$;

revoke execute on function public.vat_invoice_path_in_use(text, uuid) from public, anon;
grant execute on function public.vat_invoice_path_in_use(text, uuid) to authenticated;

-- Dùng index idx_contracts_vat_invoice_path (đã tạo đợt chuyển ảnh sang Storage 2026-09).
-- Kiểm tra:
--   select public.vat_invoice_path_in_use('khong-ton-tai.png');   -- false
