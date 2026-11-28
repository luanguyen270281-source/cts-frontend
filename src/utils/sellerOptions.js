// File: src/utils/sellerOptions.js
// Dựng danh sách option cho SearchableSelect "Công ty bên bán" — xếp theo "Ngày ký / Ngày hiệu lực"
// (lưu ở trường shortName) GẦN NHẤT lên trên. Công ty chưa có ngày xuống cuối; cùng ngày thì mã mới hơn lên trên.

// Đổi shortName về dạng YYYY-MM-DD để so sánh. Hỗ trợ: YYYY-MM-DD (ô chọn ngày), dữ liệu cũ dạng
// DD/MM/YYYY, DD/MM/YY, MM/YY, MM/YYYY. Không nhận ra được thì trả '' (xếp xuống cuối).
export function sellerDateKey(val) {
  const v = String(val || '').trim();
  if (!v) return '';
  let m = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  const yr = (y) => (y.length === 2 ? `20${y}` : y);
  m = v.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/);
  if (m) return `${yr(m[3])}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  m = v.match(/^(\d{1,2})[/.-](\d{2}|\d{4})$/);
  if (m) return `${yr(m[2])}-${m[1].padStart(2, '0')}-00`;
  return '';
}

export function buildSellerOptions(sellers) {
  return Object.entries(sellers)
    .sort(([idA, a], [idB, b]) => {
      const ka = sellerDateKey(a.shortName), kb = sellerDateKey(b.shortName);
      if (ka !== kb) return ka < kb ? 1 : -1;
      return idB.localeCompare(idA, undefined, { numeric: true });
    })
    .map(([id, s]) => ({ value: id, label: `${s.shortName ? `[${s.shortName}] ` : ''}${s.companyName}` }));
}
