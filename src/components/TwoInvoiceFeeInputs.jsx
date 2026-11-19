// File: src/components/TwoInvoiceFeeInputs.jsx
// 2 khối nhập phí (số tiền + thuế suất GTGT) cho khối "Hợp đồng vận chuyển (Mới)" — dùng ở form Tạo/Sửa
// Đơn Đặt Dịch Vụ và Biên Bản BG. Mỗi khối giữ đúng kiểu ô nhập cũ "Phí dịch vụ Logistics trọn gói".
// Bên dưới tự hiện bảng tính thuế từng hóa đơn + Tổng cộng (1 + 2).
import { TwoInvoiceFeeTable, buildTwoInvoiceGoods } from '../previews/TwoInvoiceFeeTable';

const VAT_OPTIONS = [0, 5, 8, 10];

const FeeInput = ({ label, value, onChange, vat, onVatChange }) => (
  <div className="mb-3">
    <label className="block text-xs font-medium text-gray-600 mb-2">{label}</label>
    <div className="flex gap-2">
      <input type="number" min="0" value={value} onChange={e => onChange(e.target.value)} placeholder="VD: 15000000"
        className="flex-1 border border-gray-300 rounded-lg px-3 py-2.5 text-base font-medium focus:outline-none focus:ring-2 focus:ring-blue-300" />
      <select value={vat} onChange={e => onVatChange(Number(e.target.value))}
        className="border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300 bg-white">
        {VAT_OPTIONS.map(r => <option key={r} value={r}>VAT {r}%</option>)}
      </select>
    </div>
  </div>
);

// tamTinh: true = Đơn đặt dịch vụ (giá tạm tính), false = Biên bản BG (giá quyết toán thực tế)
export const TwoInvoiceFeeInputs = ({ fee1, setFee1, vat1, setVat1, fee2, setFee2, vat2, setVat2, tamTinh = true }) => {
  const f1 = Number(fee1) || 0, f2 = Number(fee2) || 0;
  const tt = tamTinh ? ' tạm tính' : '';
  return (
    <div className="mb-5">
      <FeeInput label={`Cước vận chuyển quốc tế${tt} (Hóa đơn 1) (Vnđ)`} value={fee1} onChange={setFee1} vat={vat1} onVatChange={setVat1} />
      <FeeInput label={`Phí dịch vụ logistics trong nước${tt} (Hóa đơn 2) (Vnđ)`} value={fee2} onChange={setFee2} vat={vat2} onVatChange={setVat2} />
      <div className="text-xs text-gray-500 mb-2"><span className="text-red-500">*</span> Nhập ít nhất 1 trong 2 khoản phí.</div>
      {f1 + f2 > 0 ? (
        <div className="border border-gray-200 rounded-lg p-4 bg-gray-50">
          <TwoInvoiceFeeTable goods={buildTwoInvoiceGoods(f1, vat1, f2, vat2)} tamTinh={tamTinh} />
        </div>
      ) : (
        <div className="text-sm text-gray-400 italic">Nhập phí để tự động tính thuế GTGT từng hóa đơn và tổng cộng (1 + 2).</div>
      )}
    </div>
  );
};
