-- =====================================================================================================
-- 2026-12-22  HỢP ĐỒNG NGOẠI THƯƠNG — QUYỀN XEM / SỬA / XOÁ GIỐNG THANH TOÁN HỘ
--
-- Chạy trong SQL Editor của dự án **cts-contract** (KHÔNG phải "CTS CRM"). Chạy lại nhiều lần vẫn an toàn.
-- Không kèm code, không đổi dữ liệu. Chạy file này TRƯỚC file 2026-12-22b-duyet-hdnt.sql.
--
-- Sau khi chạy, trên bảng fx_contract_batches (BA chốt 5A, 22/12/2026):
--   • Admin : xem / sửa / xoá hết.
--   • Sale  : xem / sửa / xoá phiếu mình tạo và phiếu của khách mình quản lý (Sale phụ trách khách).
--   • Tạo mới: tài khoản đã duyệt, người tạo phải là chính mình.
-- Dùng đúng hàm quyền của Thanh toán hộ (dntt_can_edit_owner) để 2 phân hệ luôn giống nhau.
--
-- Nên báo trước cho Sale: ai đang làm hộ phiếu của người khác sẽ không thấy phiếu đó nữa.
-- =====================================================================================================

begin;

alter table public.fx_contract_batches enable row level security;

-- Bỏ các quyền cũ (tên cũ có dấu và tên mới không dấu)
drop policy if exists fx_contract_batches_all_authenticated on public.fx_contract_batches;
drop policy if exists "Sale xem của mình, admin xem hết"    on public.fx_contract_batches;
drop policy if exists "Sale sửa của mình, admin sửa hết"    on public.fx_contract_batches;
drop policy if exists "Sale xóa của mình, admin xóa hết"    on public.fx_contract_batches;
drop policy if exists "Sale tạo cho mình"                   on public.fx_contract_batches;

drop policy if exists fx_batches_select on public.fx_contract_batches;
create policy fx_batches_select on public.fx_contract_batches for select to authenticated
  using (dntt_can_edit_owner(created_by, customer_id));

drop policy if exists fx_batches_update on public.fx_contract_batches;
create policy fx_batches_update on public.fx_contract_batches for update to authenticated
  using (dntt_can_edit_owner(created_by, customer_id));

drop policy if exists fx_batches_delete on public.fx_contract_batches;
create policy fx_batches_delete on public.fx_contract_batches for delete to authenticated
  using (dntt_can_edit_owner(created_by, customer_id));

drop policy if exists fx_batches_insert on public.fx_contract_batches;
create policy fx_batches_insert on public.fx_contract_batches for insert to authenticated
  with check (created_by = auth.uid() and (is_admin() or is_approved()));

commit;

-- ───────── Kiểm tra sau khi chạy ─────────
-- Phải ra đúng 4 dòng fx_batches_*, không còn dòng nào khác. Còn dòng lạ thì dừng lại và báo.
select policyname, cmd from pg_policies
where schemaname = 'public' and tablename = 'fx_contract_batches' order by policyname;

-- ───────── Nếu có trục trặc: mở XEM tạm trong lúc xử lý (sửa / xoá giữ nguyên) ─────────
-- create policy fx_batches_select_tam on public.fx_contract_batches for select to authenticated using (true);
-- Bỏ phần tạm:  drop policy if exists fx_batches_select_tam on public.fx_contract_batches;
