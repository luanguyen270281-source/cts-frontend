// File: src/components/GoodsTableUSD.jsx
import { calcUTTotalUSD, fmtNum, newFreightUSD } from '../helpers';

// Bảng hàng hóa định giá bằng USD (không tính VAT theo dòng) + tỷ giá quy đổi sang VNĐ.
// Dùng cho Đơn Đặt Dịch Vụ Ủy Thác Nhập Khẩu.
// freight: dòng "Cước vận chuyển quốc tế" (luôn nằm cuối bảng, cộng vào tổng); undefined = đơn cũ không có cước.
// onRemoveFreight: chỉ truyền khi được phép bỏ dòng cước (sửa đơn cũ) — đơn mẫu mới thì dòng cước cố định.
export const GoodsTableUSD = ({ goods, onChange, exchangeRate, onExchangeRateChange, freight, onFreightChange, onRemoveFreight }) => {
  const calcRow = (row, f) => {
    if (f === 'soLuong' || f === 'donGia') {
      row.thanhTien = (Number(row.soLuong) || 0) * (Number(row.donGia) || 0);
    }
    return row;
  };
  const upd = (i, f, v) => {
    const rows = goods.map((g, idx) => (idx !== i ? g : calcRow({ ...g, [f]: v }, f)));
    onChange(rows);
  };
  const updFreight = (f, v) => onFreightChange(calcRow({ ...freight, [f]: v }, f));

  const addRow = () => onChange([...goods, { stt: goods.length + 1, tenHang: '', dvt: '', soLuong: 0, donGia: 0, thanhTien: 0 }]);
  const del = (i) => onChange(goods.filter((_, idx) => idx !== i).map((g, idx) => ({ ...g, stt: idx + 1 })));
  const totalUsd = calcUTTotalUSD(goods, freight);
  const rate = Number(exchangeRate) || 0;
  const totalVnd = Math.round(totalUsd * rate);
  const inCls = 'w-full bg-transparent focus:outline-none focus:bg-blue-50 rounded px-1 py-0.5 text-sm';
  const freightMissingPrice = freight && (freight.donGia === '' || freight.donGia == null);

  return (
    <div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm border-collapse border border-gray-300">
          <thead>
            <tr className="bg-gray-100 text-gray-600 text-xs">
              <th className="border border-gray-300 px-2 py-2 w-8">STT</th>
              <th className="border border-gray-300 px-2 py-2">Tên hàng hóa</th>
              <th className="border border-gray-300 px-2 py-2 w-14">ĐVT</th>
              <th className="border border-gray-300 px-2 py-2 w-20">Số lượng</th>
              <th className="border border-gray-300 px-2 py-2 w-28">Đơn giá (USD)</th>
              <th className="border border-gray-300 px-2 py-2 w-28">Thành tiền (USD)</th>
              <th className="border border-gray-300 px-1 py-2 w-8 no-print"></th>
            </tr>
          </thead>
          <tbody>
            {goods.length === 0 && (
              <tr>
                <td colSpan="7" className="border border-gray-300 p-4 text-center text-gray-400 italic text-sm">Chưa có hàng hóa</td>
              </tr>
            )}
            {goods.map((g, i) => (
              <tr key={i} className="hover:bg-blue-50/30">
                <td className="border border-gray-300 px-2 py-1 text-center text-gray-500">{i + 1}</td>
                <td className="border border-gray-300 px-1 py-1"><input value={g.tenHang} onChange={e => upd(i, 'tenHang', e.target.value)} className={inCls} /></td>
                <td className="border border-gray-300 px-1 py-1"><input value={g.dvt} onChange={e => upd(i, 'dvt', e.target.value)} className={inCls + ' text-center'} /></td>
                <td className="border border-gray-300 px-1 py-1"><input type="number" min="0" value={g.soLuong} onChange={e => upd(i, 'soLuong', e.target.value)} className={inCls + ' text-right'} /></td>
                <td className="border border-gray-300 px-1 py-1"><input type="number" min="0" step="0.01" value={g.donGia} onChange={e => upd(i, 'donGia', e.target.value)} className={inCls + ' text-right'} /></td>
                <td className="border border-gray-300 px-2 py-1 text-right">{fmtNum(g.thanhTien)}</td>
                <td className="border border-gray-300 px-1 py-1 text-center no-print">
                  <button onClick={() => del(i)} className="text-red-400 hover:text-red-600 text-xs">✕</button>
                </td>
              </tr>
            ))}
            {freight && (
              <tr className="bg-amber-50/60">
                <td className="border border-gray-300 px-2 py-1 text-center text-gray-500">{goods.length + 1}</td>
                <td className="border border-gray-300 px-2 py-1 font-medium text-gray-700" title="Dòng cước cố định theo mẫu đơn đặt dịch vụ ủy thác">{freight.tenHang}</td>
                <td className="border border-gray-300 px-1 py-1"><input value={freight.dvt} onChange={e => updFreight('dvt', e.target.value)} className={inCls + ' text-center'} /></td>
                <td className="border border-gray-300 px-1 py-1"><input type="number" min="0" value={freight.soLuong} onChange={e => updFreight('soLuong', e.target.value)} className={inCls + ' text-right'} /></td>
                <td className="border border-gray-300 px-1 py-1">
                  <input type="number" min="0" step="0.01" value={freight.donGia} onChange={e => updFreight('donGia', e.target.value)} placeholder="Nhập cước"
                    className={inCls + ' text-right' + (freightMissingPrice ? ' ring-1 ring-amber-400 bg-white' : '')} />
                </td>
                <td className="border border-gray-300 px-2 py-1 text-right">{fmtNum(freight.thanhTien)}</td>
                <td className="border border-gray-300 px-1 py-1 text-center no-print">
                  {onRemoveFreight && <button onClick={onRemoveFreight} title="Bỏ dòng cước" className="text-red-400 hover:text-red-600 text-xs">✕</button>}
                </td>
              </tr>
            )}
          </tbody>
          <tfoot>
            <tr className="bg-gray-50">
              <td colSpan="5" className="border border-gray-300 px-3 py-1.5 text-right text-sm">Tổng giá trị tiền hàng theo tờ khai tạm tính (USD):</td>
              <td className="border border-gray-300 px-2 py-1.5 text-right text-sm font-medium">{fmtNum(totalUsd)}</td>
              <td className="border border-gray-300 no-print"></td>
            </tr>
          </tfoot>
        </table>
      </div>
      <div className="flex items-center justify-between mt-2 flex-wrap gap-2">
        <div className="flex items-center gap-4 no-print">
          <button onClick={addRow} className="text-blue-600 hover:text-blue-800 text-sm">+ Thêm dòng</button>
          {!freight && onFreightChange && (
            <button onClick={() => onFreightChange(newFreightUSD())} className="text-amber-600 hover:text-amber-800 text-sm">+ Thêm dòng cước vận chuyển quốc tế</button>
          )}
        </div>
        <div className="flex items-center gap-2 text-sm">
          <label className="text-gray-600">Tỷ giá thỏa thuận (VNĐ/USD): <span className="text-red-500">*</span></label>
          <input type="number" min="0" value={exchangeRate} onChange={e => onExchangeRateChange(e.target.value)} placeholder="VD: 26000"
            className={'w-28 border rounded-lg px-2 py-1 text-sm text-right focus:outline-none focus:ring-2 focus:ring-blue-300 ' + (rate > 0 ? 'border-gray-300' : 'border-amber-400 ring-1 ring-amber-400')} />
        </div>
      </div>
      <div className="mt-2 bg-blue-50 border border-blue-200 rounded-lg px-3 py-2 text-sm flex justify-between">
        <span className="text-blue-700">Tổng giá trị tiền hàng theo tỷ giá thỏa thuận tạm tính (VNĐ):</span>
        {rate > 0
          ? <span className="font-bold text-blue-800">{fmtNum(totalVnd)} đ</span>
          : <span className="font-medium text-amber-600">⚠️ Chưa nhập tỷ giá</span>}
      </div>
    </div>
  );
};
