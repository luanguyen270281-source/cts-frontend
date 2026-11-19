// File: src/previews/PartyBlockVCM.jsx
// Khối thông tin 1 bên — dùng riêng cho khối "Hợp đồng vận chuyển (Mới)", theo bố cục của các file mẫu T11.26:
//   BÊN THUÊ DỊCH VỤ: <tên> (BÊN A)
//   Địa chỉ / Mã số thuế / Điện thoại | Email nhận hồ sơ / Số tài khoản / Người đại diện | Chức vụ
// Dùng <table> (không viền) thay vì flex/grid để khi xuất Word 2 cột vẫn nằm ngang đúng như mẫu.
const cell = { border: 'none', padding: '1px 0', verticalAlign: 'top' };

// compact: bản rút gọn của mẫu Phụ lục HĐ — chỉ Địa chỉ / Mã số thuế / Người đại diện | Chức vụ.
export const PartyBlockVCM = ({ heading, side, p = {}, compact = false }) => (
  <div className="mb-3 text-sm">
    <div className="font-bold">{heading}: {p.companyName || '………………………………'} ({side})</div>
    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
      <tbody>
        <tr><td style={cell} colSpan={2}>Địa chỉ: {p.address}</td></tr>
        <tr><td style={cell} colSpan={2}>Mã số thuế: {p.taxCode}</td></tr>
        {!compact && <tr>
          <td style={{ ...cell, width: '45%' }}>Điện thoại: {p.phone}</td>
          <td style={cell}>Email nhận hồ sơ: {p.email}</td>
        </tr>}
        {!compact && <tr><td style={cell} colSpan={2}>Số tài khoản: {p.bankAccount}{p.bankName ? ` tại ${p.bankName}` : ''}</td></tr>}
        <tr>
          <td style={{ ...cell, width: '45%' }}>Người đại diện: <strong>{p.representative}</strong></td>
          <td style={cell}>Chức vụ: {p.position}</td>
        </tr>
      </tbody>
    </table>
  </div>
);
