# Hướng dẫn: Dòng "Cước vận chuyển quốc tế" trong Đơn Đặt Dịch Vụ Ủy Thác

*Áp dụng từ ngày 11/12/2026, theo mẫu đơn mới "UT. ĐHUTNK".*

---

## 1. Có gì mới?

Bảng **"1.1. Giá trị tiền hàng nhập khẩu"** của Đơn Đặt Dịch Vụ Ủy Thác có thêm một dòng cuối cùng tên là **"Cước vận chuyển quốc tế"**.

- Tiền cước tính bằng **USD**, giống các dòng hàng.
- Tiền cước **được cộng vào** "Tổng giá trị tiền hàng" (cả USD và VNĐ theo tỷ giá).
- **Đơn tạo mới:** luôn có dòng này.
- **Đơn đã tạo trước đây:** giữ nguyên như cũ, không có dòng cước, trừ khi anh/chị tự thêm vào.

Ví dụ theo mẫu:

| STT | Tên hàng | ĐVT | Số lượng | Đơn giá (USD) | Thành tiền (USD) |
|---|---|---|---|---|---|
| 1 | Bát ăn mì, chất liệu bằng thép không gỉ | Cái | 100 | 12,1 | 1.210 |
| 2 | Ca ăn mì, chất liệu bằng thép không gỉ | Cái | 100 | 13,08 | 1.308 |
| **3** | **Cước vận chuyển quốc tế** | **Gói** | **1** | **50** | **50** |
| | **Tổng giá trị tiền hàng (USD)** | | | | **2.568** |

Với tỷ giá 26.300 thì tổng tiền hàng là **67.538.400 đ** (2.568 × 26.300).

---

## 2. Tạo đơn mới

1. Ở menu bên trái, vào **🤝 Hợp đồng ủy thác → Đơn Đặt Dịch Vụ**, bấm **"+ Tạo mới"**.
2. Chọn khách hàng, công ty bên bán, nhập STT như bình thường.
3. Nhập các dòng hàng như trước: upload ảnh invoice cho AI đọc, dán ảnh (Ctrl + V), hoặc bấm "+ Thêm dòng" để nhập tay.
4. Ở **dòng cuối "Cước vận chuyển quốc tế"**, nhập **đơn giá cước (USD)** vào ô có viền vàng **"Nhập cước"**.
   - Số lượng mặc định là **1**, đơn vị tính là **Gói**. Anh/chị sửa được nếu cần.
   - **Không có cước thì nhập số 0.**
5. Nhập **tỷ giá thỏa thuận (bắt buộc)** và phí dịch vụ ủy thác, rồi bấm **"✓ Lưu đơn đặt dịch vụ"**.

![Đơn mới đã nhập cước 50 USD](images/ddh-ut-don-moi-co-cuoc.png)

> **Lưu ý:**
> - Dòng cước luôn nằm **cuối bảng**. Số thứ tự của dòng cước tự nhảy theo số dòng hàng.
> - Ở đơn mới, dòng cước **không xóa được**, vì mẫu đơn mới bắt buộc có dòng này.
> - Nếu quên nhập đơn giá cước, lúc bấm Lưu phần mềm sẽ nhắc: *"Vui lòng nhập đơn giá Cước vận chuyển quốc tế (nhập 0 nếu không có cước)"*.

---

## 3. Sửa đơn cũ (tạo trước ngày 11/12/2026)

Khi mở sửa một đơn cũ, bảng hàng hóa **vẫn y như trước**, không tự có dòng cước. Anh/chị lưu lại đơn thì nội dung đơn cũng không thay đổi gì.

**Nếu muốn thêm cước vào đơn cũ:**

1. Bấm nút chữ cam **"+ Thêm dòng cước vận chuyển quốc tế"** nằm ngay dưới bảng hàng.

   ![Nút thêm dòng cước ở đơn cũ](images/ddh-ut-don-cu-nut-them-cuoc.png)

2. Dòng cước hiện ra ở cuối bảng. Nhập đơn giá cước vào ô **"Nhập cước"**.

   ![Đơn cũ vừa thêm dòng cước](images/ddh-ut-don-cu-da-them-cuoc.png)

3. Bấm **"✓ Lưu thay đổi"**.

Lỡ thêm nhầm thì bấm dấu **✕** đỏ ở cuối dòng cước để bỏ đi (chỉ có ở đơn cũ).

---

## 4. In và tải đơn

Phần in đơn không có gì thay đổi. Ở màn xem đơn, các nút **🖨️ In / PDF**, **📥 Tải PDF**, **📄 Tải Word** đều in ra dòng cước và tổng tiền đã cộng cước.

---

## 5. Câu hỏi thường gặp

**Lô hàng không có cước vận chuyển quốc tế thì làm sao?**
Nhập **0** vào ô đơn giá cước. Dòng cước vẫn in ra với số tiền 0, đúng theo mẫu.

**Upload lại ảnh invoice (hoặc dán ảnh lại) thì có mất số cước đã nhập không?**
Không. Upload lại chỉ thay các dòng hàng, số cước anh/chị đã nhập vẫn giữ nguyên.

**Phần mềm có báo "Tổng AI tính không khớp với invoice" vì cộng cước không?**
Không. Khi kiểm tra với invoice, phần mềm chỉ so các dòng hàng, không tính cước.

**Cước có làm thay đổi phí dịch vụ ủy thác, thuế GTGT hay cột "Tổng tiền" ở danh sách đơn không?**
Không. Cước chỉ cộng vào **tổng giá trị tiền hàng (mục 1.1)**. Phí dịch vụ, thuế GTGT (mục 1.2) và cột "Tổng tiền" ở danh sách vẫn như cũ.

**Những đơn cũ đã in, đã ký có bị đổi nội dung không?**
Không. Đơn cũ hiển thị và in ra y hệt như trước khi cập nhật.

**Bản in ghi "Tổng giá trị tiền hàng theo tỷ giá thỏa thuận tạm tính (VNĐ): 0 đ" là sao?**
Đơn đó chưa nhập **tỷ giá thỏa thuận**. Từ ngày 12/12/2026, phần mềm bắt buộc nhập tỷ giá khi lưu. Với đơn đã lưu trước đó mà thiếu tỷ giá, bản in sẽ để chấm trống thay vì ghi 0 đ. Anh/chị mở **✏️ Sửa**, nhập tỷ giá ở ô viền vàng dưới bảng hàng, bấm Lưu rồi in lại.

**Ô "Nhập cước" có viền vàng là sao?**
Viền vàng để nhắc anh/chị **chưa nhập đơn giá cước**. Nhập xong (kể cả số 0) thì viền vàng mất.

---

*Cần hỗ trợ thêm, vui lòng liên hệ bộ phận quản trị phần mềm.*
