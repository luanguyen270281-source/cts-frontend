// File: src/previews/PLVCMPreview.jsx
// Phụ Lục Hợp Đồng — khối "Hợp đồng vận chuyển (Mới)", dựng theo mẫu "VC-Phụ lục HDNT T11.26".
// Dùng khi khách KHÔNG làm mới hợp đồng: phụ lục kèm theo HĐ Nguyên Tắc vận chuyển CŨ (HDNT_VC),
// sửa phạm vi dịch vụ + xuất 01 hóa đơn GTGT gồm 02 dòng. Bên A / Bên B lấy từ HĐNT cũ đó.
import { SignatureBlock } from './SignatureBlock';
import { PartyBlockVCM } from './PartyBlockVCM';

const justify = { textAlign: 'justify' };
// "dd/mm/yyyy" — đúng kiểu ngày "……/……/……" của file mẫu
const dmy = (d) => {
  if (!d) return '……/……/………';
  const [y, m, day] = d.split('-');
  return `${day}/${m}/${y}`;
};

export const PLVCMPreview = ({ c, seller, customer }) => {
  const ben_A = customer || {}, ben_B = seller || {};
  const hdntNo = c.relatedContracts?.hdnt_vc || '………';
  const hdntDate = dmy(c.relatedDates?.hdnt_vc);
  return (
    <div className="contract-paper">
      <div className="text-center mb-5">
        <div className="font-bold text-sm">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</div>
        <div className="font-bold text-sm">Độc lập – Tự do – Hạnh phúc</div>
        <div className="text-base font-bold mt-4 uppercase">Phụ lục hợp đồng số: {c.contractId}</div>
        <div className="text-sm italic">(V/v sửa đổi phạm vi dịch vụ và phương thức xuất hóa đơn)</div>
        <div className="text-sm">Kèm theo Hợp đồng nguyên tắc cung cấp dịch vụ logistics số: <strong>{hdntNo}</strong> ngày {hdntDate}</div>
      </div>

      <div className="mb-3 text-sm italic" style={justify}>
        <div>- Căn cứ Bộ luật Dân sự 2015, Luật Thương mại 2005 và các văn bản hướng dẫn thi hành;</div>
        <div>- Căn cứ Hợp đồng nguyên tắc cung cấp dịch vụ logistics số: {hdntNo} ngày {hdntDate} (sau đây gọi là “Hợp đồng”);</div>
        <div>- Căn cứ nhu cầu thực tế và thỏa thuận của Các Bên.</div>
      </div>

      <p className="mb-3 text-sm">Hôm nay, ngày {dmy(c.date)}, tại Hà Nội, chúng tôi gồm:</p>

      <PartyBlockVCM heading="BÊN THUÊ DỊCH VỤ" side="BÊN A" p={ben_A} compact />
      <PartyBlockVCM heading="BÊN CUNG CẤP DỊCH VỤ" side="BÊN B" p={ben_B} compact />

      <p className="mb-3 text-sm" style={justify}>Các Bên thống nhất ký Phụ lục hợp đồng này để sửa đổi, bổ sung một số nội dung của Hợp đồng như sau:</p>

      <div className="mb-3 text-sm">
        <div className="font-bold">Điều 1. Phạm vi dịch vụ</div>
        <div style={justify}>Dịch vụ Bên B cung cấp cho Bên A theo khoản 1.5 Điều 1 Hợp đồng gồm: (i) vận chuyển quốc tế từ địa điểm nhận hàng tại nước ngoài đến cửa khẩu nhập khẩu đầu tiên tại Việt Nam; và (ii) dịch vụ logistics trong nước từ cửa khẩu nhập khẩu đầu tiên đến địa điểm giao hàng theo thỏa thuận của Các Bên (kho của Bên B hoặc kho của Bên A), gồm hỗ trợ thủ tục hải quan, kiểm đếm, đóng gói, bốc xếp, nâng hạ, kho bãi và vận chuyển nội địa.</div>
      </div>

      <div className="mb-3 text-sm">
        <div className="font-bold">Điều 2. Sửa đổi phương thức xuất hóa đơn GTGT</div>
        <div style={justify}>Nội dung “Bên B lập hóa đơn GTGT theo giá trị quyết toán thực tế” tại khoản 2.1 Điều 2 Hợp đồng được sửa đổi như sau:</div>
        <div style={justify}>Đối với mỗi lô hàng, Bên B lập 01 (một) hóa đơn GTGT gồm 02 (hai) dòng như sau:</div>
        <div style={justify}>a) Dòng 1 – Cước vận chuyển quốc tế: Cước vận chuyển hàng hóa từ địa điểm nhận hàng tại nước ngoài đến cửa khẩu nhập khẩu đầu tiên tại Việt Nam, theo giá cước thỏa thuận tại Đơn đặt dịch vụ. Thuế suất GTGT: 0%.</div>
        <div style={justify}>b) Dòng 2 – Phí dịch vụ logistics trong nước: Phí các dịch vụ quy định tại điểm (ii) Điều 1 Phụ lục này. Thuế suất GTGT: 8% (hoặc theo thuế suất hiện hành tại thời điểm xuất hóa đơn).</div>
        <div style={justify}>Khi hàng hóa đến cửa khẩu nhập khẩu đầu tiên, Bên B gửi cho Bên A Thông báo cước vận chuyển quốc tế (Debit note) để Bên A khai báo trên tờ khai hải quan, trước thời điểm Bên A khai báo hải quan. Thông báo cước không có giá trị như hóa đơn. Tại thời điểm giao hàng, hai Bên ký biên bản bàn giao, nghiệm thu và quyết toán giá trị thực tế; Bên B xuất 01 (một) hóa đơn GTGT gồm cước vận chuyển quốc tế và phí dịch vụ logistics trong nước theo giá trị quyết toán thực tế tại biên bản này. Phương thức và thời hạn thanh toán giữ nguyên theo Hợp đồng.</div>
      </div>

      <div className="mb-3 text-sm">
        <div className="font-bold">Điều 3. Hiệu lực và điều khoản chung</div>
        <div style={justify}>1. Phụ lục này có hiệu lực kể từ ngày ký và áp dụng cho các lô hàng có Đơn đặt dịch vụ phát sinh từ ngày {dmy(c.applyFrom)} trở đi. Các lô hàng phát sinh trước ngày này tiếp tục thực hiện theo Hợp đồng.</div>
        <div style={justify}>2. Các nội dung khác của Hợp đồng không được sửa đổi tại Phụ lục này giữ nguyên hiệu lực. Phụ lục này là phần không tách rời của Hợp đồng.</div>
        <div style={justify}>3. Phụ lục được lập thành 02 bản bằng tiếng Việt, mỗi Bên giữ 01 bản, có giá trị pháp lý như nhau.</div>
      </div>

      <SignatureBlock marginTop="32px" leftTitle="Bên thuê dịch vụ" rightTitle="Bên cung cấp dịch vụ" />
    </div>
  );
};
