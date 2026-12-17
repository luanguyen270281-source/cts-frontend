# Báo cáo cập nhật: Quy trình duyệt ĐNTT Thanh toán hộ

| | |
|---|---|
| **Ngày** | 17/12/2026 |
| **Phân hệ** | Thanh toán hộ → ĐNTT, Duyệt ĐNTT, Tổng hợp chung; Cài đặt |
| **Tài liệu gốc** | `CTS_CONTRACT_SRS.md`, `CTS_CONTRACT_TEST.md` (106 test case, Q01–Q26) |
| **Nhánh code** | `duyet-dntt` (chưa gộp vào `main`) |
| **SQL** | `supabase/sql/2026-12-17-duyet-dntt.sql`: **đã chạy trên cts-contract** (17/12/2026) |
| **Trạng thái** | Đã làm xong. Đã kiểm thử trên môi trường giả lập và trên hệ thống thật (dữ liệu thử, đã xoá sau khi test). Code chưa gộp vào `main`. |

---

## 1. Thay đổi cho người dùng

| Ở đâu | Thay đổi |
|---|---|
| **Cài đặt → Quy trình duyệt ĐNTT** (Admin) | Bảng giải thích 7 trạng thái. Chọn người duyệt cho **Kế toán 1 / 2 / 3**: chỉ chọn được Admin, mỗi cấp chọn được nhiều người. Có nút Lưu và Hủy. |
| **Thanh toán hộ → Duyệt ĐNTT** (menu mới, HCNS không thấy) | Bảng 27 cột gồm thông tin ĐNTT, công nợ khách và phản hồi của KT1/KT2/KT3. Lọc theo Số ĐNTT, Ngày tạo (mặc định hôm nay), Công ty bán, Khách hàng, Sale, Trạng thái, Ngày thanh toán (từ – đến, mặc định hôm nay; bấm "Bỏ" để thấy ĐNTT chưa thanh toán). Nút **Phản hồi** theo từng cấp. Tick nhiều dòng cùng cấp để **duyệt / từ chối hàng loạt**, mỗi dòng có Note riêng; ĐNTT nào đã được người khác phản hồi trước thì bị bỏ qua và được báo rõ, các ĐNTT còn lại vẫn cập nhật. KT3 có nút **Thanh toán** (chọn ngày, rồi xác nhận lần 2) và 2 nút **xuất Excel**. |
| **Duyệt ĐNTT → tab Công nợ khách hàng** | Xem 4 số công nợ của từng khách. Admin **Import công nợ** từ Excel: tải file mẫu, file được kiểm tra trước (4 chỉ số) rồi mới cho Import. Ô tiền để trống tính là 0; khách chưa có số công nợ hiện 0. |
| **Màn ĐNTT Thanh toán hộ** | Dòng **Trạng thái duyệt** dưới tiêu đề. Ô **Phân loại** bắt buộc: Đơn hàng mới / Công nợ cũ. Phần **Ảnh thanh toán** nhận nhiều ảnh. Mỗi dòng ngoại tệ có thêm **Tên chủ TK, STK, Mã QR**; 3 trường này không in ra giấy. Nút cũ "Lưu và In" thay bằng 3 nút: **In** (chỉ in), **Lưu**, **Lưu và gửi duyệt**. Từ lúc gửi duyệt, ĐNTT bị **khoá** cho tới khi bị Từ chối. Cuối trang có phần **Lịch sử duyệt**. |
| **Tổng hợp chung** (Thanh toán hộ) | Cột mới **Trạng thái duyệt** ngay sau Số ĐNTT, bộ lọc theo trạng thái, và cột này có trong file xuất Excel. Ký hiệu công thức trên tiêu đề (J = K×L …) đã dời theo cột mới. |

**Không thay đổi:**
- Màn "Đề nghị TT - HĐNT" (ngoại thương): vẫn nút "Lưu và In" như cũ, không có trường mới.
- Cách tính tiền, giấy in ĐNTT, dữ liệu lưu của các dòng chứng từ / ngoại tệ.
- ĐNTT cũ (tạo trước khi lên web): giữ nguyên cách dùng cũ, nút "Lưu và In", không vào quy trình duyệt.

### Quyết định đã chốt (17/12/2026, BA xác nhận cùng ngày)

| Mã | Quyết định |
|---|---|
| Q07 | Quy trình duyệt **chỉ áp dụng cho ĐNTT tạo sau khi bản này lên web**. ĐNTT cũ hiện chữ "(ĐNTT cũ — không áp dụng quy trình duyệt)", vẫn sửa và bấm "Lưu và In" như trước, không có Phân loại / ảnh / Tên chủ TK–STK–QR, và không bao giờ vào màn Duyệt ĐNTT. |
| Q10 | **Sale** chỉ xem ĐNTT của mình hoặc của khách mình phụ trách. **HCNS không được xem** màn Duyệt ĐNTT (menu ẩn, database cũng không trả dữ liệu). |
| Q04 | Chỉ người được cấu hình **KT3** thấy và dùng **cả 2 nút xuất**. |
| Q14 | Xuất tài khoản xưởng lấy **các dòng đang tick**; không tick dòng nào thì lấy **theo bộ lọc**. |

## 2. Thiết kế dữ liệu

- Bảng mới `payment_requests`: mỗi dòng là một ĐNTT, dùng lại `request_id` đang có. Bảng lưu trạng thái, phân loại, tổng tiền, ảnh, phản hồi KT1/KT2/KT3, ngày thanh toán và công nợ chốt lúc thanh toán.
- Bảng mới `payment_request_history` (lịch sử duyệt) và `customer_debts` (công nợ khách hàng).
- `cash_flow_batches` có thêm 3 cột: `fx_account_name`, `fx_account_no`, `fx_qr`.
- Web **không ghi thẳng** vào các bảng mới. Mọi thao tác đi qua hàm `dntt_*` trong database; hàm tự kiểm tra quyền và trạng thái. Duyệt hàng loạt bỏ qua ĐNTT không còn chờ cấp đó và báo lại; import công nợ làm "tất cả hoặc không".
- Trigger `dntt_guard_batches` chặn sửa, xoá hoặc thêm dòng của ĐNTT đang bị khoá, kể cả khi thao tác từ Tổng hợp chung hoặc gọi thẳng API. Các cột riêng của Tổng hợp chung (Ghi chú, Lần 2, Báo giá…) vẫn sửa được.
- Người duyệt lưu trong `app_storage`, khoá `dntt_approval_flow`.
- Ảnh lưu ở Storage, bucket riêng `dntt-files`. Quyền xem ảnh giống quyền xem ĐNTT. Chỉ thêm hoặc xoá ảnh khi ĐNTT còn sửa được.

### Lưu file và tiết kiệm dung lượng (gói Free 1 GB, hiện đã dùng ~500 MB cho ảnh hoá đơn VAT)

| Việc | Chi tiết |
|---|---|
| **Nén ảnh mạnh hơn** | Ảnh thanh toán và ảnh QR được thu nhỏ còn tối đa **1400px**, lưu JPEG 75% (ảnh hoá đơn VAT vẫn giữ 2000px / 80%, không đổi). Ảnh định dạng khác (BMP, GIF…) được đổi sang JPEG. Đã thử 7 kiểu ảnh QR thật hay gặp (chụp màn hình VietQR / Alipay / WeChat, chụp bằng camera bị nghiêng, QR dày chụp xa, ảnh đã cắt sẵn, màn hình máy tính), mỗi kiểu 3 lần, với 2 bộ đọc QR (jsQR, ZXing): **tất cả quét được**. Trên kho thật: ảnh camera 4000×3000 nặng 5,4 MB lưu lại còn **96 KB**. Ảnh chụp màn hình còn khoảng 50–100 KB. |
| **Không để lại ảnh thừa** | Ảnh tải lên mà chưa Lưu sẽ bị xoá khỏi kho ngay khi: bấm ✕, thay ảnh QR, xoá dòng ngoại tệ, bấm "+ Tạo ĐNTT mới", hoặc rời màn hình. Ảnh **đã Lưu** thì chỉ bị xoá khi bấm Lưu (không Lưu thì vẫn giữ nguyên như cũ). Chọn nhiều ảnh mà có 1 file hỏng: các ảnh còn lại vẫn được giữ, chỉ báo lỗi file hỏng. |
| **Giới hạn ngay trong kho** | Kho `dntt-files` chỉ nhận ảnh **JPG / PNG / WEBP, tối đa 2 MB/file** (chặn ở Supabase, kể cả khi gọi thẳng API). Web báo lỗi dễ hiểu trước khi tải lên. Kho ảnh VAT không đổi. |
| **Script dọn định kỳ** | `scripts/cleanup-dntt-orphans.mjs` (không chứa khoá bí mật) dọn ảnh còn sót do đóng tab giữa chừng, mất mạng, xoá dòng có QR ở Tổng hợp chung. Danh sách ảnh thừa do database tính (hàm `dntt_orphan_files`, chỉ service key gọi được); chỉ xoá ảnh không còn dòng hay ĐNTT nào dùng **và** đã tải lên quá 24 giờ; sao lưu ra Desktop trước khi xoá; nếu hơn 50% ảnh bị coi là thừa thì dừng. Ảnh thanh toán của ĐNTT Dự thảo đã bị xoá hết dòng: chỉ báo, không xoá. **Nên chạy đầu mỗi tháng** (cách chạy ghi ở đầu file). |

Ước tính sau khi tối ưu: ảnh ĐNTT tăng khoảng **50–120 MB/tháng** (trước khi tối ưu ước tính 180–330 MB/tháng).

**File code:** `src/pages/DnttApprovalPage.jsx`, `src/pages/DnttApprovalSettings.jsx`, `src/utils/dntt.js`, `src/utils/dnttExport.js`, `scripts/cleanup-dntt-orphans.mjs` (mới); `src/pages/PaymentRequestPrint.jsx`, `src/pages/CashFlowPage.jsx`, `src/App.jsx`, `src/components/Sidebar.jsx`, `src/lib/api.js`, `src/lib/compressImage.js`, `package.json` (thêm thư viện `exceljs`, chỉ tải khi bấm xuất).

## 3. Cách kiểm thử

Đợt A–D chạy trên máy, không đụng hệ thống thật. Đợt E–F chạy trên Supabase thật (cts-contract) với tài khoản và dữ liệu thử có tên "ZZ TEST", được người dùng cho phép; không dùng dữ liệu hay tài khoản ngân hàng thật.

| Đợt | Cách kiểm | Kết quả |
|---|---|---|
| **A. Database** | Chạy đúng file SQL trên Postgres chạy ngay trên máy (PGlite), giả lập vai trò và quy tắc phân quyền (RLS) của Supabase. Chạy file SQL 2 lần để chắc chạy lại vẫn an toàn. Dữ liệu giả: 5 Admin, 2 Sale, 1 HCNS, 2 khách. Thêm **thử đột biến**: gỡ trigger khoá và gỡ kiểm tra người duyệt thì 5 test về quyền / khoá phải FAIL, và kết quả đúng như vậy, chứng tỏ test có tác dụng. | **57/57 PASS** |
| **B. Giao diện** | Chạy web thật (vite) trỏ vào một Supabase giả trên máy (PGlite + đúng file SQL). Dùng Playwright bấm như người dùng với 8 vai: Sale S1/S2/S3, KT1, KT2, KT3, Admin, HCNS. Các file Excel xuất ra được đọc lại bằng ExcelJS và openpyxl (ảnh, dropdown, công thức). Mọi request tới `*.supabase.co` bị chặn và kiểm tra là không có request nào. Chạy lại nhiều lần, kết quả ổn định. | **99/99 PASS** |
| **C. Hồi quy** | Cùng một kịch bản nhập ĐNTT (Thanh toán hộ + HĐNT) chạy trên bản `main` hiện tại (daf7e39) và trên nhánh mới, rồi so bản in và dữ liệu lưu. | **Giống hệt** (ngoài 3 nút mới theo SRS) |
| **D. Build** | `npm run build` | Thành công |
| **E. Chạy thử SQL trên hệ thống thật** | Trước khi áp dụng thật: chạy cả file SQL kèm 56 bài kiểm tra trong một giao dịch rồi cố ý huỷ toàn bộ, nên không để lại gì. Đóng vai từng người dùng: khoá, quyền KT1/KT2/KT3, import, chốt công nợ, quyền xem theo vai, quyền ảnh, ĐNTT cũ. Đo tốc độ: danh sách duyệt khoảng 5 ms, cập nhật dòng qua trigger khoảng 38 ms. | **56/56 PASS** |
| **F. Bấm thử trên dữ liệu thật** | Áp dụng SQL thật, tạo 7 tài khoản thử (4 Admin, 2 Sale, 1 HCNS), 2 khách và 3 ĐNTT thử. Chạy web (bản nhánh) trỏ vào Supabase thật rồi bấm cả vòng: cài người duyệt → Sale lập và gửi ĐNTT (có ảnh, QR) → KT1 từ chối / duyệt → KT2 duyệt hàng loạt → import công nợ → KT3 thanh toán, chốt công nợ → 2 file xuất Excel (ảnh QR lấy từ Storage thật) → Tổng hợp chung (cột và lọc mới, chặn xoá dòng đã khoá) → quyền xem của Sale khác và HCNS. Xong thì **xoá sạch** dữ liệu thử (ảnh, ĐNTT, lịch sử, công nợ, dòng Tổng hợp chung, khách, tài khoản, cấu hình người duyệt) và đối chiếu lại: Tổng hợp chung 3905 dòng, 117 tài khoản, 1972 khách, đúng như trước khi test. | **Tất cả PASS** |

**Kiểm thử phần lưu file (17/12/2026, sau khi BA chốt):**

| Đợt | Kết quả |
|---|---|
| Đọc QR sau khi nén (7 kiểu ảnh × 3 lần × 2 bộ đọc) | Mức 1400px / 75%: **quét được tất cả** |
| A. Database trên máy (đã thêm cột / vai trò giống Supabase thật) | 57/57 PASS |
| B. Giao diện trên máy, thêm 10 ca STO: nén ảnh camera, đổi BMP sang JPEG, chặn file không phải ảnh, chọn nhiều file có 1 file hỏng, xoá ảnh chưa Lưu khi bấm ✕ / thay QR / xoá dòng / Tạo ĐNTT mới / rời màn, ảnh đã Lưu không bị xoá khi chưa bấm Lưu | **109/109 PASS** |
| Script dọn trên Supabase giả: người thường không gọi được, chạy thử không xoá, `--apply` chỉ xoá đúng ảnh thừa và có sao lưu, chạy lại không còn gì, dừng khi bất thường | 6/6 PASS |
| Hàm `dntt_orphan_files` trên cts-contract, chạy trong giao dịch rồi huỷ: phân loại đúng ảnh đang dùng / thừa / mới < 24h / ĐNTT dự thảo hết dòng; chỉ service key gọi được | PASS |
| Bấm thử trên kho thật (1 tài khoản Sale thử): kho chặn file text, PDF, ảnh 2,5 MB; nhận ảnh đã nén (5,4 MB → 96 KB, 1400×1050); bấm ✕ và rời màn đều xoá ảnh chưa Lưu | **8/8 PASS**. Đã xoá tài khoản, khách thử; số liệu về đúng như trước (3905 / 117 / 1972, 1445 ảnh VAT, 0 ảnh ĐNTT) |
| Build | Thành công |

**Kiểm thử lại sau khi BA chốt (17/12/2026):**

| Đợt | Kết quả |
|---|---|
| A. Database trên máy | 57/57 PASS |
| B. Giao diện trên máy | 99/99 PASS |
| C. So sánh với bản đang chạy (`main` daf7e39) | Bản in, dữ liệu lưu, tổng tiền: **giống hệt** (Thanh toán hộ + HĐNT); chỉ khác các nút / ô nhập mới theo SRS |
| D. Build | Thành công |
| E. Chạy thử SQL trên cts-contract rồi huỷ | **65/65 PASS** (thêm các ca Q10, Q18, Q24); kiểm tra lại không còn dữ liệu test |
| F. Bấm thử trên dữ liệu thật | **29/29 PASS**: thêm ca duyệt hàng loạt có ĐNTT bị duyệt ở tab khác (Q24), lọc Ngày TT mặc định hôm nay (Q09), import ô trống (Q19), khách chưa có công nợ hiện 0 (Q18), HCNS không thấy màn (Q10), ĐNTT cũ giữ "Lưu và In" (Q07). Đã xoá sạch dữ liệu thử, số liệu về đúng như trước (3905 / 117 / 1972). |

Trong lúc kiểm thử đã phát hiện và sửa 3 lỗi nhỏ:
1. Sau khi duyệt hàng loạt, các dòng vẫn còn tick trong lúc danh sách đang tải lại. Đã sửa để bỏ chọn ngay.
2. Ảnh QR trong file xuất tài khoản xưởng được ghi theo kiểu ExcelJS mà một số trình đọc Excel không nhận. Đã đổi sang kiểu neo ảnh chuẩn. openpyxl giờ đọc đủ 6/6 ảnh, mỗi ảnh đúng dòng.
3. (Phát hiện khi chạy trên hệ thống thật) Bấm "Lưu và gửi duyệt" thì thông báo "Đã gửi duyệt" hiện ra trước khi form kịp khoá, nên có một lúc ngắn vẫn sửa được trên màn hình (database vẫn chặn). Đã sửa: tải lại trạng thái xong mới báo. Chạy lại đợt B sau khi sửa: 95/95 PASS.

## 4. Kết quả từng test case

Cột Nguồn: **DB** = đợt A, **UI** = đợt B, **HQ** = đợt C. "Theo đề xuất" = làm theo đề xuất trong SRS và test theo cách đó, nhưng chị Ly chưa xác nhận (xem mục 5).

| TC | Nội dung | File chính | Nguồn | Kết quả |
|---|---|---|---|---|
| TC-001 | Menu Cài đặt + giải thích 7 trạng thái | DnttApprovalSettings.jsx | UI | PASS |
| TC-002 | Sale / HCNS không sửa được cấu hình | SQL (`app_storage`) | DB | PASS |
| TC-003 | Dropdown chỉ Admin, chọn nhiều | DnttApprovalSettings.jsx | UI | PASS |
| TC-004 | Cấu hình rỗng: không bỏ qua cấp | SQL `dntt_is_approver` | DB | PASS theo đề xuất Q03 |
| TC-005 | Lưu rồi tải lại vẫn đúng | DnttApprovalSettings.jsx | UI | PASS |
| TC-006 | Hủy không lưu | DnttApprovalSettings.jsx | UI | PASS |
| TC-007 | Admin không thuộc cấp nào thì không duyệt được | SQL `dntt_respond` | DB | PASS |
| TC-008 | Luồng đủ 6 bước tới Đã thanh toán | SQL | DB | PASS |
| TC-009 | Từ chối ở KT1/KT2/KT3 → gửi lại → Chờ duyệt | SQL, PaymentRequestPrint.jsx | DB + UI | PASS |
| TC-010 | Lưu không gửi: giữ trạng thái | SQL `dntt_save_header` | DB | PASS |
| TC-011 | Ma trận quyền (245 tổ hợp) + nút theo quyền | SQL, DnttApprovalPage.jsx | DB + UI | PASS |
| TC-012 | Một người 2 cấp (A4 = KT1 + KT2) | SQL | DB | PASS |
| TC-013 | Không duyệt / thanh toán vượt cấp | SQL | DB | PASS |
| TC-014 | Tab duyệt không có Dự thảo | SQL `dntt_approval_list` | DB + UI | PASS |
| TC-015 | ĐNTT mới gửi duyệt → Chờ duyệt | PaymentRequestPrint.jsx | UI | PASS |
| TC-016 | Sale chỉ của mình; HCNS không thấy menu, database không trả ĐNTT nào | SQL, Sidebar.jsx, DnttApprovalPage.jsx | DB + UI | PASS (Q10 BA chốt) |
| TC-017 | Ngày tạo mặc định hôm nay | DnttApprovalPage.jsx | DB + UI | PASS |
| TC-018 | Từng bộ lọc, KH / Sale tìm theo tên và mã | DnttApprovalPage.jsx | UI | PASS |
| TC-019 | Lọc trạng thái: 6 lựa chọn | DnttApprovalPage.jsx | UI | PASS |
| TC-020 | Kết hợp 6 bộ lọc | DnttApprovalPage.jsx | UI | PASS |
| TC-021 | Bảng 27 cột, 7 nhóm tiêu đề | DnttApprovalPage.jsx | UI | PASS |
| TC-022 | CTS phải thu / Đã thu / Chênh lệch | PaymentRequestPrint.jsx, SQL | UI | PASS |
| TC-023 | Ngày TT là ngày thanh toán, không phải ngày duyệt | SQL, DnttApprovalPage.jsx | UI | PASS |
| TC-024 | Chỉ tick được dòng cùng cấp mình | DnttApprovalPage.jsx | UI | PASS theo đề xuất Q05 |
| TC-025 | Popup từ các dòng tick, xong thì bỏ chọn | DnttApprovalPage.jsx | UI | PASS (sau khi sửa lỗi 1) |
| TC-026 | Chưa TT: hiện công nợ hiện tại cả 4 trường | SQL | DB | PASS |
| TC-027 | Đã TT: giữ công nợ lúc thanh toán | SQL `dntt_mark_paid` | DB + UI | PASS |
| TC-028 | 2 ĐNTT cùng KH chốt ở 2 thời điểm | SQL | DB | PASS |
| TC-029 | Cột phản hồi: tên, quyết định, giờ, Note | DnttApprovalPage.jsx | UI | PASS |
| TC-030 | Popup Note chỉ xem | DnttApprovalPage.jsx | UI | PASS |
| TC-031 | Phản hồi mới ghi đè đúng cấp | SQL, DnttApprovalPage.jsx | DB + UI | PASS theo đề xuất Q11 |
| TC-032 | Popup phản hồi 1 dòng, mặc định Duyệt | DnttApprovalPage.jsx | UI | PASS |
| TC-033 | Popup nhiều dòng, Note riêng | DnttApprovalPage.jsx | UI | PASS |
| TC-034 | Hủy popup không đổi gì | DnttApprovalPage.jsx | UI | PASS |
| TC-035 | Duyệt không cần Note | SQL | DB | PASS |
| TC-036 | Từ chối bắt buộc Note | SQL, DnttApprovalPage.jsx | DB + UI | PASS |
| TC-037 | Từ chối hàng loạt thiếu 1 Note → không dòng nào đổi | SQL | DB | PASS |
| TC-038 | Điền sẵn Note lần trước | DnttApprovalPage.jsx | UI | PASS |
| TC-039 | Hàng loạt: Note cũ / mới đúng từng dòng | DnttApprovalPage.jsx | UI | PASS |
| TC-040 | Duyệt hàng loạt | SQL, DnttApprovalPage.jsx | DB + UI | PASS |
| TC-041 | Từ chối hàng loạt | SQL | DB | PASS |
| TC-042 | Bấm xác nhận khi dòng đã bị người khác duyệt | SQL, DnttApprovalPage.jsx | DB + UI | PASS (ĐNTT đó bị bỏ qua, không ghi đè; được báo rõ — Q24) |
| TC-043 | Ngày TT mặc định hôm nay + câu xác nhận | DnttApprovalPage.jsx, SQL | DB + UI | PASS |
| TC-044 | Hủy ở bước xác nhận | DnttApprovalPage.jsx | UI | PASS |
| TC-045 | Xác nhận thanh toán thành công | SQL, DnttApprovalPage.jsx | DB + UI | PASS |
| TC-046 | Không thanh toán được lần 2 | SQL | DB | PASS |
| TC-047 | Trái quyền / sai trạng thái không thanh toán được | SQL | DB | PASS |
| TC-048 | Admin: tab công nợ + import | DnttApprovalPage.jsx | UI | PASS |
| TC-049 | Sale chỉ xem KH của mình, không import | SQL, DnttApprovalPage.jsx | DB + UI | PASS |
| TC-050 | HCNS không xem được công nợ (không vào được màn Duyệt ĐNTT) | SQL, Sidebar.jsx | DB + UI | PASS |
| TC-051 | Bảng công nợ 8 cột + tìm kiếm | DnttApprovalPage.jsx | UI | PASS |
| TC-052 | Thời gian cập nhật đúng KH được import | SQL | DB | PASS |
| TC-053 | Popup + tải file mẫu | DnttApprovalPage.jsx | UI | PASS theo đề xuất Q08 |
| TC-054 | Thống kê file hợp lệ | dntt.js, SQL | DB + UI | PASS |
| TC-055 | Trùng mã KH → chặn | dntt.js, SQL | DB | PASS |
| TC-056 | Sai kiểu số từng trường | dntt.js, SQL | DB | PASS theo đề xuất Q19 |
| TC-057 | Nhiều loại lỗi cùng lúc | DnttApprovalPage.jsx | UI | PASS |
| TC-058 | Kiểm tra xong chưa Import thì chưa đổi | DnttApprovalPage.jsx | UI | PASS |
| TC-059 | Chỉ cập nhật KH có trên file, không tạo KH mới | SQL | UI | PASS |
| TC-060 | Import số 0 | SQL | DB + UI | PASS |
| TC-061 | Import lại không cộng dồn | SQL | DB | PASS |
| TC-062 | Cột Trạng thái duyệt ở Tổng hợp chung | CashFlowPage.jsx | UI | PASS |
| TC-063 | Cùng trạng thái ở chi tiết / duyệt / Tổng hợp chung | App.jsx, CashFlowPage.jsx | UI | PASS (Chờ duyệt, Đã thanh toán: cả 3 màn; Từ chối: màn duyệt + màn chi tiết) |
| TC-064 | Lọc theo trạng thái ở Tổng hợp chung | CashFlowPage.jsx | UI | PASS |
| TC-065 | Xuất Excel Tổng hợp chung có cột trạng thái | CashFlowPage.jsx | UI | PASS |
| TC-066 | Trạng thái dưới tiêu đề, mặc định Dự thảo | PaymentRequestPrint.jsx | UI | PASS |
| TC-067 | Mở lại hiện đúng trạng thái | PaymentRequestPrint.jsx | UI | PASS |
| TC-068 | Phân loại: trống + 2 lựa chọn | PaymentRequestPrint.jsx | UI | PASS |
| TC-069 | Phân loại bắt buộc | PaymentRequestPrint.jsx, SQL | DB + UI | PASS |
| TC-070 | Lưu Phân loại | PaymentRequestPrint.jsx | UI | PASS |
| TC-071 | Nhiều ảnh thanh toán + xem | PaymentRequestPrint.jsx | UI | PASS |
| TC-072 | Không có ảnh vẫn gửi duyệt được | PaymentRequestPrint.jsx | UI | PASS |
| TC-073 | Khoá ảnh theo trạng thái | SQL (storage) | DB | PASS |
| TC-074 | 3 nút In / Lưu / Lưu và gửi duyệt | PaymentRequestPrint.jsx | UI | PASS |
| TC-075 | Khoá nội dung khi đã gửi | PaymentRequestPrint.jsx, SQL trigger | DB + UI | PASS |
| TC-076 | Từ chối thì sửa được | PaymentRequestPrint.jsx, SQL | DB + UI | PASS |
| TC-077 | In riêng: không lưu, không đổi trạng thái | PaymentRequestPrint.jsx | UI | PASS theo đề xuất Q22 |
| TC-078 | Thứ tự 3 trường mới, không bắt buộc | PaymentRequestPrint.jsx | UI | PASS |
| TC-079 | Tên / STK / QR lưu riêng từng dòng | PaymentRequestPrint.jsx | DB + UI | PASS |
| TC-080 | 3 trường mới không in ra | PaymentRequestPrint.jsx | UI | PASS |
| TC-081 | Thành tiền ngoại tệ không đổi | PaymentRequestPrint.jsx | UI | PASS |
| TC-082 | Xoá dòng không lẫn QR | PaymentRequestPrint.jsx | UI | PASS |
| TC-083 | Tạo mới + lưu nhiều lần: 1 sự kiện | SQL | DB + UI | PASS |
| TC-084 | Chuỗi sự kiện lịch sử | SQL | DB | PASS theo đề xuất Q16 |
| TC-085 | Note trong lịch sử không bị ghi đè | SQL | DB | PASS |
| TC-086 | Hủy / thất bại không ghi lịch sử | SQL | DB + UI | PASS |
| TC-087 | 2 nút xuất | DnttApprovalPage.jsx | UI | PASS (Q04 đã chốt) |
| TC-088 | Xuất danh sách theo bộ lọc, 22 cột | dnttExport.js | UI | PASS theo đề xuất Q23 |
| TC-089 | Dữ liệu từng cột | dnttExport.js | UI | PASS |
| TC-090 | Tài khoản xưởng 12 cột, mỗi dòng ngoại tệ 1 dòng | dnttExport.js, SQL | DB + UI | PASS (Q14 đã chốt) |
| TC-091 | Cột E là số tệ, không phải VNĐ | dnttExport.js | UI | PASS |
| TC-092 | Ảnh QR thật nhúng đúng dòng | dnttExport.js | UI | PASS |
| TC-093 | STK dài / số 0 đầu giữ nguyên | dnttExport.js | DB + UI | PASS theo đề xuất Q15 |
| TC-094 | Dropdown J/K đủ 13 lựa chọn | dnttExport.js | UI | PASS theo đề xuất Q20 |
| TC-095 | Công thức L | dnttExport.js | UI | PASS |
| TC-096 | Team trống → `3974,K3,` | dnttExport.js | UI | PASS |
| TC-097 | 2 KT cùng duyệt 1 ĐNTT | SQL (`for update`) | DB | PASS (*) (người sau bị bỏ qua, không ghi đè) |
| TC-098 | 2 lần bấm thanh toán | SQL (`for update`) | DB | PASS (*) |
| TC-099 | Lỗi giữa giao dịch → huỷ toàn bộ | SQL | DB | PASS |
| TC-100 | Bấm gửi duyệt 2 lần | SQL | DB | PASS |
| TC-101 | Gọi thẳng hàm import bỏ qua màn kiểm tra | SQL | DB | PASS |
| TC-102 | Ảnh và export trái quyền | SQL | DB | PASS |
| TC-103 | File xuất mở được, 6 QR khác nhau | dnttExport.js | UI | PASS (**) |
| TC-104 | Chức năng cũ không bị phá | — | HQ + UI | PASS |
| TC-105 | Không vượt khoá từ Tổng hợp chung | SQL trigger, CashFlowPage.jsx | DB + UI | PASS |
| TC-106 | Cách tính tiền không đổi | — | HQ | PASS |

**Tổng:** 106/106 test case đã chạy và đều PASS. Trong đó 10 ca PASS "theo đề xuất" (chờ chị Ly xác nhận) và 3 ca theo quyết định đã chốt 17/12 (xem mục 5).

(*) Database giả chỉ có 1 kết nối, nên 2 request "cùng lúc" thực chất chạy nối tiếp. Trên Supabase thật, hàm dùng khoá dòng (`select … for update`), nên request thứ hai phải chờ request đầu xong rồi mới thấy trạng thái đã đổi.
(**) File được đọc lại bằng 2 thư viện (ExcelJS, openpyxl); chưa mở bằng Microsoft Excel thật. Nên mở thử 1 file thật trước khi nghiệm thu.

## 5. Các điểm chưa rõ (Q01–Q26)

| Mã | Cách đã làm | Trạng thái |
|---|---|---|
| Q01 | Dropdown 6 trạng thái theo đúng tên chuẩn | Theo đề xuất |
| Q02 | Dữ liệu KT1 / KT2 lấy đúng cấp của mình | Theo đề xuất |
| Q03 | Cấp nào chưa có người thì ĐNTT dừng ở cấp đó, không tự bỏ qua | **BA đồng ý** |
| Q04 | Chỉ KT3, cả 2 nút | Đã chốt |
| Q05 | Không trộn cấp: mỗi dòng xét theo cấp đang chờ (thấp nhất); người có quyền 2 cấp chỉ tick được các dòng cùng cấp với dòng tick đầu tiên | **BA chốt** (đúng cách đang làm) |
| Q06 | Sau KT3 duyệt không có nút từ chối | **BA đồng ý** |
| Q07 | Chỉ áp dụng cho ĐNTT tạo sau khi lên web; ĐNTT cũ giữ cách cũ | **BA chốt — đã sửa** |
| Q08 | File mẫu 5 cột: Mã KH, Số nợ, Nợ quá hạn, Công nợ thuế LUZ, Công nợ thuế CTS | **BA đồng ý** |
| Q09 | Bộ lọc Ngày thanh toán theo khoảng Từ – Đến, mặc định hôm nay | **BA chốt — đã sửa** |
| Q10 | Sale: của mình; HCNS không xem màn Duyệt ĐNTT | **BA chốt — đã sửa** |
| Q11 | Mỗi cấp giữ phản hồi mới nhất, lịch sử giữ đủ | **BA đồng ý** |
| Q12 | Kiểm tra quyền lúc bấm xác nhận | **BA đồng ý** |
| Q13 | Cột SALE trong file xưởng là mã Sale | Theo đề xuất |
| Q14 | Dòng đang tick, không tick thì theo bộ lọc | Đã chốt |
| Q15 | Ghép `Tên - STK`; thiếu 1 trong 2 thì chỉ ghi phần có | **BA đồng ý** |
| Q16 | Lịch sử ghi Tạo mới + mọi lần đổi trạng thái; Lưu không đổi trạng thái thì không ghi | Theo đề xuất |
| Q17 | Ngày thanh toán không giới hạn | **BA đồng ý** |
| Q18 | KH chưa có công nợ thì ghi 0 (màn hình, file xuất, số chốt lúc thanh toán) | **BA chốt — đã sửa** |
| Q19 | Chỉ 4 cột tiền bị kiểm tra định dạng: chữ là sai; ô trống tính là 0 | **BA chốt — đã sửa** |
| Q20 | Tiêu đề cột J: "Nguồn thanh toán" | Theo đề xuất |
| Q21 | Checkbox chỉ dùng cho phản hồi, không có thanh toán hàng loạt | **BA đồng ý** |
| Q22 | In: in đúng nội dung đang hiện, không lưu; Tên chủ TK, STK, ảnh (thanh toán + QR) không in | **BA đồng ý** |
| Q23 | Bỏ checkbox → 22 cột | Theo đề xuất |
| Q24 | Duyệt / từ chối hàng loạt: ĐNTT đã được người khác phản hồi (hoặc đã bị xoá) thì bỏ qua và báo rõ số ĐNTT + lý do, các ĐNTT còn lại vẫn cập nhật. Từ chối thiếu Note vẫn chặn cả lượt. Import công nợ vẫn "tất cả hoặc không" (đã kiểm tra file trước khi cho Import) | **BA chốt — đã sửa** |
| Q25 | Không sửa tay công nợ, chỉ qua import | Theo đề xuất |
| Q26 | Dòng của ĐNTT đã khoá không sửa / xoá / Bỏ gộp được ở Tổng hợp chung, kể cả Admin; cột riêng của Tổng hợp chung vẫn sửa được | **BA đồng ý** |

## 6. Việc cần làm để đưa lên web

1. ~~Chạy SQL~~: **đã chạy trên cts-contract ngày 17/12/2026** (gồm cả giới hạn kho `dntt-files` và hàm `dntt_orphan_files`). Web hiện tại (code cũ) không dùng các bảng và cột mới nên vẫn chạy bình thường. File chạy lại nhiều lần vẫn an toàn.
2. Gộp code vào `main`; Vercel tự đưa lên web.
3. Admin vào **Cài đặt → Quy trình duyệt ĐNTT**, chọn người KT1 / KT2 / KT3. Chưa chọn thì không ai duyệt được (cấu hình dùng để test đã bị xoá).
4. Admin import công nợ lần đầu (tab Công nợ khách hàng → Tải file mẫu → điền → Import).
5. Thử 1 vòng với 1 ĐNTT thử: Sale gửi → KT1 → KT2 → KT3 → Thanh toán. Mở 1 file xuất tài khoản xưởng bằng Excel thật, quét thử 1 mã QR trong file bằng điện thoại.
6. Đầu mỗi tháng, người giữ service key chạy `node scripts/cleanup-dntt-orphans.mjs` (chạy thử), xem số liệu rồi chạy lại với `--apply`.

## 7. Rủi ro và lưu ý

- **Đã có từ trước, không thuộc thay đổi này:** ĐNTT Thanh toán hộ có nhiều dòng chứng từ thì trên giấy in, cột "CTS phải thu" lặp lại tổng ở mỗi dòng. Số liệu ở màn Duyệt ĐNTT lấy từ tổng của ĐNTT (lưu 1 lần) nên không bị nhân. Vấn đề này vẫn chờ chị Ly xác nhận như ghi chú cũ.
- Ô số trên màn ĐNTT hiểu dấu chấm là phân cách hàng nghìn (gõ `3976.5` thành 39.765). Cách này giống hệt bản cũ, không đổi.
- Trong 1 ĐNTT, thứ tự các dòng ngoại tệ trong file xuất xưởng không cố định, vì bảng chưa có cột thời gian tạo dòng. Các dòng của cùng 1 ĐNTT vẫn nằm liền nhau.
- ĐNTT cũ (tạo trước khi lên web) không bao giờ có trong màn Duyệt ĐNTT. Đây là đúng quyết định Q07. Hệ thống nhận biết ĐNTT cũ bằng cách: đã có dòng ở Tổng hợp chung nhưng chưa có dòng quy trình.
- **Dung lượng:** tối ưu xong vẫn cộng thêm khoảng 50–120 MB/tháng vào kho đang dùng 500/1000 MB. Muốn giữ dung lượng ổn định lâu dài, cần BA / chị Ly chốt **thời hạn giữ ảnh** (ví dụ ĐNTT đã thanh toán quá N tháng thì xoá ảnh QR), hoặc công ty cân nhắc nâng gói Supabase Pro.
- **Q09, lọc Ngày thanh toán mặc định hôm nay (BA đã chốt sau khi được giải thích):** mở màn Duyệt ĐNTT chỉ thấy ĐNTT *đã thanh toán hôm nay*. Muốn xem ĐNTT đang chờ duyệt, KT1/KT2/KT3 bấm **"Bỏ"** cạnh ô Ngày thanh toán. Khi bảng trống, màn hình có dòng nhắc việc này. Cần nói rõ khi hướng dẫn Kế toán.

**Kết luận:** BA đã chốt đủ 15 điểm (17/12/2026). Các điểm BA muốn đổi đã sửa xong: Q07, Q09, Q10, Q18, Q19, Q24 (Q05 đúng như đang làm). Đã thêm tối ưu lưu file (nén 1400px, xoá ảnh chưa Lưu, giới hạn kho, script dọn định kỳ). Test lại: database 57/57, giao diện 109/109, script dọn 6/6, kho thật 8/8. Phần SQL thay đổi (4 hàm: dntt_visible, dntt_mark_paid, dntt_approval_list, dntt_respond; giới hạn kho `dntt-files`; hàm `dntt_orphan_files`) đã cập nhật lên cts-contract, đúng với file SQL trong repo. Sẵn sàng gộp code để đưa lên web.
