// File: src/previews/BBBGVCMPreview.jsx
// Biên Bản Bàn Giao — khối "Hợp đồng vận chuyển (Mới)", dựng theo mẫu "VC - BBBG T11.26 (2 hoá đơn)".
// Giá trị quyết toán tách 2 hóa đơn: (1) Cước vận chuyển quốc tế, (2) Phí dịch vụ logistics trong nước.
import { SignatureBlock } from './SignatureBlock';
import { fmtDate } from '../helpers';
import { TwoInvoiceFeeTable } from './TwoInvoiceFeeTable';
import { PartyBlockVCM } from './PartyBlockVCM';

const justify = { textAlign: 'justify' };
const signedOn = (d) => (d ? `ký ${fmtDate(d)}` : 'ký ngày … tháng … năm 20…');

export const BBBGVCMPreview = ({ c, seller, customer }) => {
  // BÊN A = Bên thuê dịch vụ (Khách hàng) | BÊN B = Bên cung cấp dịch vụ (Công ty bên bán)
  const ben_A = customer || {}, ben_B = seller || {};
  const rc = c.relatedContracts || {}, rd = c.relatedDates || {};
  return (
    <div className="contract-paper">
      <div className="text-center mb-4">
        <div className="font-bold text-sm">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</div>
        <div className="font-bold text-sm">Độc lập - Tự do - Hạnh phúc</div>
        <div className="my-1">---------------</div>
        <div className="text-base font-bold mt-3 uppercase">Biên Bản Bàn Giao, Nghiệm Thu<br />và Quyết Toán Giá Trị Thực Tế</div>
      </div>

      <div className="text-sm mb-2">
        <div>Theo Hợp đồng nguyên tắc số: <strong>{rc.hdnt_vcm || '………'}</strong> {signedOn(rd.hdnt_vcm)};</div>
        {/* Phụ lục HĐNT: mục Phụ Lục Hợp Đồng chưa triển khai — tạm giữ dòng trống như file mẫu */}
        <div>PLHĐNT số ……./PLHĐNT-………. ký ngày … tháng ….. năm 20…</div>
        <div>Và Đơn đặt dịch vụ số: <strong>{rc.ddh_vcm || '………………'}</strong> {signedOn(rd.ddh_vcm)}</div>
      </div>

      <p className="mb-3 text-sm">Căn cứ vào tình hình phát sinh thực tế. Hôm nay, {fmtDate(c.date)}, chúng tôi gồm:</p>

      <PartyBlockVCM heading="BÊN THUÊ DỊCH VỤ" side="BÊN A" p={ben_A} />
      <PartyBlockVCM heading="BÊN CUNG CẤP DỊCH VỤ" side="BÊN B" p={ben_B} />

      <p className="mb-3 text-sm">Hai bên tiến hành bàn giao, nghiệm thu và quyết toán giá trị thực tế với điều khoản sau:</p>

      <div className="mb-3 text-sm">
        <div className="font-bold uppercase">1. Hàng hóa bàn giao và giá trị dịch vụ quyết toán thực tế</div>
        <div className="mb-2">
          <div className="font-semibold mb-1">Hàng hóa bàn giao:</div>
          <div className="pl-4">- Số tờ khai hải quan: {c.declarationNo || '………'}</div>
          <div className="pl-4">- Số kiện/thùng: {c.packageInfo || '………'}</div>
          <div className="pl-4">- Thông tin khác: {c.otherInfo || '………'}</div>
        </div>
        <div className="font-semibold mb-1">Giá trị nghiệm thu, quyết toán:</div>
        <TwoInvoiceFeeTable goods={c.goods} tamTinh={false} />
      </div>

      <div className="mb-5 text-sm">
        <div className="font-bold uppercase">2. Cam kết</div>
        <div style={justify}>Hai bên cùng nhau xác nhận đã giao nhận đủ số lượng hàng hóa và giá trị nghiệm thu quyết toán dịch vụ tại mục 1, đáp ứng các điều kiện quy định theo hợp đồng/đơn đặt dịch vụ, cùng ký biên bản này để làm cơ sở hoàn thành trách nhiệm và quyền lợi theo hợp đồng/đơn đặt dịch vụ của hai bên. Biên bản được lập thành 02 bản gốc có giá trị pháp lý như nhau, mỗi bên giữ 01 bản.</div>
      </div>

      <SignatureBlock marginTop="24px" leftTitle="Đại diện Bên A" rightTitle="Đại diện Bên B" />
    </div>
  );
};
