# Báo cáo cập nhật: Thêm dòng "Cước vận chuyển quốc tế" vào Đơn Đặt Dịch Vụ Ủy Thác

| | |
|---|---|
| **Ngày** | 11/12/2026 |
| **Phân hệ** | Hợp đồng ủy thác → Đơn Đặt Dịch Vụ |
| **Mẫu áp dụng** | `UT. ĐHUTNK..xls` |
| **Phiên bản code** | commit `c2b6589` (đã đưa lên hệ thống) |
| **Trạng thái** | Hoàn thành, đã kiểm thử |

---

## 1. Yêu cầu

> "Thêm dòng cước vận chuyển quốc tế vào đơn đặt hàng. Cái cũ giữ nguyên, cái tạo mới thì thêm dòng cước vận chuyển quốc tế."

Mẫu mới có thêm dòng **3 – Cước vận chuyển quốc tế – Gói – 1 – 50 USD** ở bảng 1.1. Dòng này được cộng vào tổng: 1.210 + 1.308 + 50 = **2.568 USD**, nhân tỷ giá 26.300 ra **67.538.400 đ**.

## 2. Kết quả

| Trường hợp | Cách hoạt động |
|---|---|
| **Đơn tạo mới** | Luôn có dòng cước ở cuối bảng 1.1 (Gói, SL 1). Bắt buộc nhập đơn giá, không có cước thì nhập 0. Không xóa được. Cước cộng vào tổng USD và VNĐ. |
| **Đơn cũ: xem / in** | Giữ nguyên 100% như trước, không có dòng cước. |
| **Đơn cũ: sửa** | Không tự thêm cước. Có nút "+ Thêm dòng cước vận chuyển quốc tế" khi cần, thêm nhầm thì bỏ được. |
| **AI đọc invoice** | Chỉ thay các dòng hàng, không làm mất số cước đã nhập. Không báo lệch tổng vì cước. |
| **In / Tải PDF / Tải Word** | Có dòng cước và tổng đã cộng cước (với đơn có cước). |

**Không ảnh hưởng:**
- Phí dịch vụ ủy thác, thuế GTGT (mục 1.2).
- Cột "Tổng tiền" ở danh sách đơn.
- Biên bản bàn giao ủy thác.
- Các loại hợp đồng khác.

**Không cần thay đổi cơ sở dữ liệu.**

## 3. Kiểm thử

| Đợt | Cách kiểm | Kết quả |
|---|---|---|
| Kiểm thử chức năng | Chạy tự động trên code thật, giả lập trình duyệt. So bản in đơn cũ với phiên bản trước khi sửa. | **64/64 đạt** |
| Kiểm thử giao diện | Trình duyệt Chrome thật: gõ phím, bấm chuột như người dùng, in, tải PDF, tải Word, màn hình nhỏ 1024px. | **55/55 đạt** |

Một số điểm chính đã xác nhận:
- Tổng tiền khớp chính xác file mẫu Excel: 2.568 USD / 67.538.400 đ.
- Bản in đơn cũ **trùng khớp từng ký tự** với phiên bản trước khi sửa.
- File PDF và Word tải về đều có dòng cước.
- Không phát sinh lỗi trên trang.

**Giới hạn:** khi kiểm thử, phần đăng nhập và lưu dữ liệu được giả lập, để không ghi dữ liệu thử vào hệ thống thật. Đề nghị tạo thử 1 đơn trên hệ thống thật để xác nhận lần cuối.

## 4. Ghi nhận thêm (chưa xử lý)

- Với đơn có nội dung dài như mẫu, phần chữ ký Bên A/B in sang trang riêng (trang 3). Hiện tượng này **có từ trước**, không do lần cập nhật này. Có thể xử lý riêng nếu cần.
- File mẫu Excel có vài chỗ khác bản in hiện tại: đặt "Kính gửi: Bên B" lên trước, Điều 3 ghi "điểm 2.1" (đúng ra là 1.1). Các chỗ này giữ nguyên vì nằm ngoài phạm vi yêu cầu.

## 5. Bổ sung 12/12/2026: Tổng VNĐ in ra "0 đ"

- **Hiện tượng:** đơn 261212/CTS29/002/ĐHUT/TMVDVL-HKDHM8 in ra "Tổng giá trị tiền hàng theo tỷ giá thỏa thuận tạm tính (VNĐ): 0 đ".
- **Nguyên nhân:** đơn chưa nhập **tỷ giá thỏa thuận**. Tổng VNĐ = tổng USD × tỷ giá, nên tỷ giá trống thì ra 0. Lỗi có từ trước, vì form chưa từng bắt buộc nhập tỷ giá. Không liên quan dòng cước.
- **Đã sửa:**
  - Bắt buộc nhập tỷ giá khi lưu (đơn mới và khi sửa đơn).
  - Ô tỷ giá có dấu * và viền vàng khi còn trống.
  - Form báo "⚠️ Chưa nhập tỷ giá" thay cho 0 đ.
  - Bản in để chấm trống thay vì ghi "0 đ".
- **Việc cần làm:** các đơn đã lưu mà thiếu tỷ giá, mở **Sửa**, nhập tỷ giá, lưu rồi in lại.
- **Kiểm thử lại:** chức năng 74/74, giao diện Chrome 62/62 đạt.

## 6. Tài liệu kèm theo

- Hướng dẫn sử dụng cho người dùng: [docs/huong-dan/don-dat-dich-vu-uy-thac-cuoc-van-chuyen.md](../huong-dan/don-dat-dich-vu-uy-thac-cuoc-van-chuyen.md)
