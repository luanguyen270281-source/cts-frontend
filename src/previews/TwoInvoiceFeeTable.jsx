// File: src/previews/TwoInvoiceFeeTable.jsx
// Bảng phí tách 2 hóa đơn — dùng cho Đơn Đặt Dịch Vụ và Biên Bản BG của khối "Hợp đồng vận chuyển (Mới)".
//   1. Cước vận chuyển quốc tế (Hóa đơn 1)       — goods[0]
//   2. Phí dịch vụ logistics trong nước (Hóa đơn 2) — goods[1]
//   Tổng cộng giá trị sau thuế (1 + 2) + Bằng chữ
// goods giữ đúng cấu trúc goods chung của hệ thống (thanhTien, vatRate) để tái dùng calcTotals và để
// cột "Tổng tiền" ở danh sách (tính phía server từ goods) vẫn ra đúng tổng 2 hóa đơn.
import { calcTotals, fmtNum, numberToWords } from '../helpers';

export const INVOICE_LINE_NAMES = ['Cước vận chuyển quốc tế', 'Phí dịch vụ logistics trong nước'];

// Dựng mảng goods 2 dòng từ số tiền + thuế suất của từng hóa đơn (luôn đủ 2 dòng, số tiền có thể = 0).
export const buildTwoInvoiceGoods = (fee1, vat1, fee2, vat2) => [
  { stt: 1, invoiceNo: 1, tenHang: INVOICE_LINE_NAMES[0], dvt: 'Trọn gói', soLuong: 1, donGia: fee1, thanhTien: fee1, vatRate: vat1 },
  { stt: 2, invoiceNo: 2, tenHang: INVOICE_LINE_NAMES[1], dvt: 'Trọn gói', soLuong: 1, donGia: fee2, thanhTien: fee2, vatRate: vat2 },
];

const td = { border: 'none', padding: '2px 0', verticalAlign: 'top' };
const tdNum = { ...td, textAlign: 'right', whiteSpace: 'nowrap', paddingLeft: '12px' };

// tamTinh: true = Đơn đặt dịch vụ (nhãn có "tạm tính", tổng có "(Vnd)"); false = Biên bản quyết toán.
export const TwoInvoiceFeeTable = ({ goods = [], tamTinh = true }) => {
  const lines = [0, 1].map(i => {
    const g = goods[i] || {};
    const { subtotal, vat, total } = calcTotals(g.thanhTien !== undefined ? [g] : []);
    return { rate: g.vatRate !== undefined ? Number(g.vatRate) : (i === 0 ? 0 : 8), subtotal, vat, total };
  });
  const grand = lines[0].total + lines[1].total;
  const tt = tamTinh ? ' tạm tính' : '';
  const money = (n) => `${fmtNum(n)} VND`;
  return (
    <div className="mb-3">
      <table className="text-sm mb-2" style={{ width: '100%', borderCollapse: 'collapse' }}>
        <tbody>
          {lines.map((l, i) => (
            <FeeRows key={i} no={i + 1} label={`${INVOICE_LINE_NAMES[i]}${tt} (Hóa đơn ${i + 1})`} line={l} money={money} />
          ))}
          <tr className="font-bold">
            <td style={{ ...td, paddingTop: '4px' }}>Tổng cộng giá trị sau thuế (1 + 2){tamTinh ? ' (Vnd)' : ''}:</td>
            <td style={{ ...tdNum, paddingTop: '4px' }}>{money(grand)}</td>
          </tr>
        </tbody>
      </table>
      <div className="text-sm"><strong>Bằng chữ:</strong> {numberToWords(grand)}./</div>
    </div>
  );
};

const FeeRows = ({ no, label, line, money }) => (
  <>
    <tr className="font-semibold">
      <td style={td}>{no}. {label}:</td>
      <td style={tdNum}>{money(line.subtotal)}</td>
    </tr>
    <tr>
      <td style={{ ...td, paddingLeft: '20px' }}>Thuế GTGT {line.rate}%:</td>
      <td style={tdNum}>{money(line.vat)}</td>
    </tr>
    <tr>
      <td style={{ ...td, paddingLeft: '20px' }}>Cộng giá trị hóa đơn {no}:</td>
      <td style={tdNum}>{money(line.total)}</td>
    </tr>
  </>
);
