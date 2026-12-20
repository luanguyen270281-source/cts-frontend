-- =====================================================================================================
-- 2026-12-21  DUYỆT ĐNTT — THÊM CỘT "NGÀY GỬI DUYỆT"
--
-- Chạy trong SQL Editor của dự án **cts-contract** (KHÔNG phải "CTS CRM"). Chạy lại nhiều lần vẫn an toàn.
-- Phải chạy SAU file 2026-12-18-dntt-gop-y.sql và TRƯỚC khi gộp code "dntt-ngay-gui-duyet" lên web.
--
-- Danh sách màn Duyệt ĐNTT (dntt_approval_list) trả thêm 2 cột cuối, lấy từ lịch sử duyệt (payment_request_history):
--   • submitted_at       : lần Sale bấm "Lưu và gửi duyệt" GẦN NHẤT (ĐNTT bị từ chối rồi gửi lại → lấy lần gửi lại)
--   • first_submitted_at : lần gửi duyệt ĐẦU TIÊN
-- Không đổi dữ liệu, không đổi quyền. Thêm cột = đổi kiểu trả về nên phải xoá hàm cũ rồi tạo lại (trong 1 giao dịch,
-- web không lúc nào thấy thiếu hàm). Web cũ vẫn chạy bình thường (bỏ qua cột thừa).
-- =====================================================================================================

begin;

drop function if exists public.dntt_approval_list(date);
create function public.dntt_approval_list(p_created_date date default null)
returns table (
  id uuid, request_no text, created_at timestamptz, customer_id text, customer_name text, seller_id text,
  status text, classification text, cts_phai_thu numeric, da_thu numeric, chenh_lech numeric, paid_date date,
  debt_total numeric, debt_overdue numeric, tax_debt_luz numeric, tax_debt_cts numeric,
  kt1_by_name text, kt1_decision text, kt1_at timestamptz, kt1_note text,
  kt2_by_name text, kt2_decision text, kt2_at timestamptz, kt2_note text,
  kt3_by_name text, kt3_decision text, kt3_at timestamptz, kt3_note text,
  created_by uuid, sale_name text, sale_code text, sale_dept text,
  debt_edited_at timestamptz, debt_edited_by_name text,
  submitted_at timestamptz, first_submitted_at timestamptz)
language sql stable security definer set search_path = public as $$
  select r.id, r.request_no, r.created_at, r.customer_id,
         (select c.data ->> 'companyName' from customers c where c.customer_id = r.customer_id limit 1),
         r.seller_id, r.status, r.classification, r.cts_phai_thu, r.da_thu, r.chenh_lech, r.paid_date,
         coalesce(case when r.debt_edited_at is not null then r.edit_debt_total
                       when r.status = 'paid' then r.snap_debt_total else d.debt_total end, 0),
         coalesce(case when r.debt_edited_at is not null then r.edit_debt_overdue
                       when r.status = 'paid' then r.snap_debt_overdue else d.debt_overdue end, 0),
         coalesce(case when r.debt_edited_at is not null then r.edit_tax_luz
                       when r.status = 'paid' then r.snap_tax_luz else d.tax_debt_luz end, 0),
         coalesce(case when r.debt_edited_at is not null then r.edit_tax_cts
                       when r.status = 'paid' then r.snap_tax_cts else d.tax_debt_cts end, 0),
         coalesce(nullif(trim(p1.full_name), ''), p1.email), r.kt1_decision, r.kt1_at, r.kt1_note,
         coalesce(nullif(trim(p2.full_name), ''), p2.email), r.kt2_decision, r.kt2_at, r.kt2_note,
         coalesce(nullif(trim(p3.full_name), ''), p3.email), r.kt3_decision, r.kt3_at, r.kt3_note,
         r.created_by, coalesce(nullif(trim(ps.full_name), ''), ps.email), ps.ma_sale,
         (select s.value -> ps.department_id ->> 'name' from app_storage s where s.key = 'departments'),
         r.debt_edited_at,
         case when r.debt_edited_at is not null then coalesce(nullif(trim(pe.full_name), ''), pe.email) end,
         sb.last_at, sb.first_at
  from payment_requests r
  left join customer_debts d on d.customer_id = r.customer_id
  left join profiles pe on pe.id = r.debt_edited_by
  left join profiles p1 on p1.id = r.kt1_by
  left join profiles p2 on p2.id = r.kt2_by
  left join profiles p3 on p3.id = r.kt3_by
  left join profiles ps on ps.id = r.created_by
  left join lateral (
    select max(h.created_at) as last_at, min(h.created_at) as first_at
    from payment_request_history h
    where h.request_id = r.id and h.action = 'submit'
  ) sb on true
  where r.status <> 'draft'
    and dntt_visible(r.created_by, r.customer_id)
    and exists (select 1 from cash_flow_batches b where b.request_id = r.id)
    and (p_created_date is null or (r.created_at at time zone 'Asia/Ho_Chi_Minh')::date = p_created_date)
  order by r.created_at desc
$$;

commit;
