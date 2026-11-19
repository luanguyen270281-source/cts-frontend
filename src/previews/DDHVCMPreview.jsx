// File: src/previews/DDHVCMPreview.jsx
// Đơn Đặt Dịch Vụ — khối "Hợp đồng vận chuyển (Mới)", dựng theo mẫu "VC. Đơn đặt hàng T11.26 (2 hoá đơn)".
// Phí tách 2 hóa đơn: (1) Cước vận chuyển quốc tế, (2) Phí dịch vụ logistics trong nước.
import { SignatureBlock } from './SignatureBlock';
import { fmtDate } from '../helpers';
import { TwoInvoiceFeeTable } from './TwoInvoiceFeeTable';
import { EditableClause } from './EditableClause';
import { PartyBlockVCM } from './PartyBlockVCM';
import { basisHdnt } from '../utils/vcmBasis';

export const DEFAULT_PAYMENT_TERMS_DDH_VCM =
`Chuyển khoản 100% giá trị dịch vụ thực tế vào tài khoản của Bên B dựa theo thông báo thanh toán được Bên B gửi cho Bên A theo hình thức tin nhắn/email/điện thoại.
Chứng từ thanh toán: Đơn đặt dịch vụ/biên bản bàn giao, nghiệm thu và quyết toán giá trị thực tế.`;

// "dd/mm/yyyy" — dòng "Số: … - Ngày …/…/…" của mẫu
const fmtDMY = (d) => {
  if (!d) return '……/……/……';
  const [y, m, day] = d.split('-');
  return `${day}/${m}/${y}`;
};

const justify = { textAlign: 'justify' };

export const DDHVCMPreview = ({ c, seller, customer, onChangePaymentTerms }) => {
  // BÊN A = Bên thuê dịch vụ (Khách hàng) | BÊN B = Bên cung cấp dịch vụ (Công ty bên bán)
  const ben_A = customer || {}, ben_B = seller || {};
  // Căn cứ: HĐNT mới, hoặc HĐNT cũ kèm Phụ lục hợp đồng
  const rc = c.relatedContracts || {}, rd = c.relatedDates || {};
  const { no: hdntNo, date: hdntDate } = basisHdnt(rc, rd);
  return (
    <div className="contract-paper">
      <div className="text-center mb-5">
        <div className="font-bold text-sm">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</div>
        <div className="font-bold text-sm">Độc lập - Tự do - Hạnh phúc</div>
        <div className="my-1">---------------</div>
        <div className="text-base font-bold mt-3 uppercase">Đơn Đặt Dịch Vụ Logistics</div>
        <div className="text-sm">Số: <strong>{c.contractId}</strong> - Ngày {fmtDMY(c.date)}</div>
      </div>

      <PartyBlockVCM heading="BÊN THUÊ DỊCH VỤ" side="BÊN A" p={ben_A} />
      <PartyBlockVCM heading="BÊN CUNG CẤP DỊCH VỤ" side="BÊN B" p={ben_B} />

      <p className="mb-4 text-sm" style={justify}>
        Căn cứ vào hợp đồng nguyên tắc dịch vụ số: <strong>{hdntNo || '…….'}</strong> {hdntDate ? fmtDate(hdntDate) : 'ngày ….. tháng ….. năm ……'}{rc.pl_vcm && <> và Phụ lục hợp đồng số: <strong>{rc.pl_vcm}</strong> {rd.pl_vcm ? fmtDate(rd.pl_vcm) : 'ngày ….. tháng ….. năm ……'}</>} ký giữa Quý công ty (Bên B) và chúng tôi (Bên A). Chúng tôi xin gửi Quý công ty đơn đặt dịch vụ logistics nhập khẩu với điều khoản sau:
      </p>

      <div className="mb-3 text-sm">
        <div className="font-bold uppercase">Điều 1: Đối tượng dịch vụ</div>
        <div>Bên B cung cấp cho Bên A các dịch vụ sau:</div>
        <div style={justify}>(1) Vận chuyển quốc tế: Từ địa điểm nhận hàng tại nước ngoài đến cửa khẩu nhập khẩu đầu tiên tại Việt Nam.</div>
        <div className="mb-2" style={justify}>(2) Dịch vụ logistics trong nước: Từ cửa khẩu nhập khẩu đầu tiên đến địa điểm giao hàng, gồm hỗ trợ thủ tục hải quan, kiểm đếm, đóng gói, bốc xếp, nâng hạ, kho bãi, vận chuyển nội địa và các chi phí khác (nếu có); không bao gồm phí lưu kho, lưu xe do lỗi của Bên A trong việc nhận hàng hoặc chi phí kiểm hóa (nếu có).</div>
        <div className="font-semibold mb-1">Phí dịch vụ tạm tính:</div>
        <TwoInvoiceFeeTable goods={c.goods} tamTinh />
        <div style={justify}>Giá trên là giá trị tạm tính. Trong quá trình triển khai nếu có phát sinh tăng hay giảm giá trị theo đơn đặt dịch vụ này thì Bên B thông báo cho Bên A qua email, tin nhắn, điện thoại. Sau khi nhận được thông báo, Bên A được xem đã đồng ý với nội dung điều chỉnh của Bên B trừ khi có phản hồi bằng văn bản và/hoặc (email, Zalo) trong 02 ngày làm việc. Tại thời điểm giao hàng, hai bên ký biên bản bàn giao, nghiệm thu và quyết toán giá trị thực tế. Bên B lập 02 hóa đơn GTGT (Hóa đơn 1 và Hóa đơn 2 nêu trên): Hóa đơn 1 được xuất khi hàng hóa đến cửa khẩu nhập khẩu đầu tiên, trước thời điểm Bên A khai báo hải quan; Hóa đơn 2 được xuất theo giá trị quyết toán thực tế.</div>
      </div>

      <div className="mb-3 text-sm">
        <div className="font-bold uppercase">Điều 2: Địa điểm và thời hạn giao hàng</div>
        <div>Địa điểm giao hàng: Tại kho của Bên B hoặc địa điểm khác theo thỏa thuận.</div>
        <div style={justify}>Thời gian: Trong vòng 15 ngày kể từ ngày hàng hóa được thông quan và bàn giao cho đơn vị vận chuyển do Bên B chỉ định, trừ trường hợp bất khả kháng.</div>
      </div>

      <div className="mb-3 text-sm">
        <EditableClause
          heading="Điều 3: Thời hạn và phương thức thanh toán"
          value={c.paymentTerms || DEFAULT_PAYMENT_TERMS_DDH_VCM}
          onSave={onChangePaymentTerms}
          style={justify}
        />
      </div>

      <div className="mb-3 text-sm">
        <div className="font-bold uppercase">Điều 4: Hiệu lực</div>
        <div style={justify}>Đơn đặt dịch vụ này là một phần không tách rời Hợp đồng nguyên tắc hai bên đã ký. Các điều khoản của đơn đặt dịch vụ này được áp dụng theo điều khoản trong hợp đồng nguyên tắc, có hiệu lực từ ngày ký. Đơn đặt dịch vụ được tự động thanh lý khi các bên đã hoàn thành toàn bộ nghĩa vụ theo đơn đặt dịch vụ này.</div>
      </div>

      <SignatureBlock marginTop="32px" leftTitle="Bên thuê dịch vụ" rightTitle="Bên cung cấp dịch vụ" />
    </div>
  );
};
