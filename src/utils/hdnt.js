// Tiện ích cho quy trình duyệt Hợp đồng ngoại thương (HĐNT) — không phụ thuộc React/Supabase để test được bằng node.
// Đơn vị duyệt là 1 LỆNH (1 dòng thanh toán ngoại tệ); trạng thái hợp đồng tính từ các lệnh (database tính, xem _hdnt_status).
import { formatThousands, numberToWords } from '../helpers';
import { localDateISO, HISTORY_ACTION_LABEL } from './dntt';

// 5 trạng thái hợp đồng. Trạng thái lệnh dùng chung 7 trạng thái của ĐNTT (dntt.js).
export const HDNT_STATUSES = [
  { value: 'draft', label: 'Dự thảo', cls: 'bg-gray-100 text-gray-700' },
  { value: 'pending', label: 'Chờ duyệt', cls: 'bg-amber-100 text-amber-800' },
  { value: 'rejected', label: 'Từ chối', cls: 'bg-red-100 text-red-700' },
  { value: 'approved', label: 'Đã duyệt', cls: 'bg-violet-100 text-violet-800' },
  { value: 'paid', label: 'Đã thanh toán', cls: 'bg-emerald-100 text-emerald-800' },
];
export const hdntStatusLabel = (s) => HDNT_STATUSES.find(x => x.value === s)?.label || '';
export const hdntStatusCls = (s) => HDNT_STATUSES.find(x => x.value === s)?.cls || 'bg-gray-50 text-gray-400';

// Đang khoá mà khách chuyển tiền đợt sau: cho thêm dòng chứng từ mới + ảnh mới (phương án đề xuất, BA CHƯA trả lời).
// BA chọn khoá hẳn thì đổi thành false và đổi hàm _hdnt_can_append trong database.
export const ALLOW_APPEND = true;

// Số tệ: giữ tối đa 2 số lẻ (fmtNum làm tròn về số nguyên nên không dùng cho tiền tệ)
export const fmtCny = (v) => (v === null || v === undefined || v === '' ? '' : formatThousands(v, 2));
// Làm tròn đến đồng, khớp với database (toFixed bỏ sai số nhị phân của phép nhân trước khi làm tròn)
export const lineVnd = (amount, rate) => Math.round(Number(((Number(amount) || 0) * (Number(rate) || 0)).toFixed(4)));

// Tỷ giá CNY của phiếu = tổng Tổng tiền Việt ÷ tổng Đã thu khách (CNY), 2 số lẻ, số lẻ thứ 3 từ 5 trở lên thì làm tròn lên
// (12,125 → 12,13). Tính bằng số nguyên (đồng và xu) nên không lệch do sai số nhị phân. Chưa đủ số để tính → ''.
export const calcCnyRate = (vouchers) => {
  const vnd = vouchers.reduce((s, v) => s + lineVnd(v.usd_amount, v.usd_rate), 0);
  const cents = vouchers.reduce((s, v) => s + Math.round(Number(((Number(v.paid_cny) || 0) * 100).toFixed(4))), 0);
  if (!(vnd > 0 && cents > 0)) return '';
  const rate = Math.floor((vnd * 20000 + cents) / (2 * cents)) / 100;
  return rate > 0 ? String(rate) : '';
};
// Luôn hiện ít nhất 2 số lẻ (3.919,60); phiếu cũ đã khoá có tỷ giá nhiều số lẻ hơn thì hiện đủ
export const fmtRate = (v) => {
  const [int, dec = ''] = formatThousands(v, 6).split(',');
  return int && `${int},${dec.padEnd(2, '0')}`;
};

// 166428.66 → "Một trăm sáu mươi sáu nghìn bốn trăm hai mươi tám phẩy sáu mươi sáu tệ"
export const cnyToWords = (v) => {
  const cents = Math.round(Math.abs(Number(v) || 0) * 100);
  const whole = Math.floor(cents / 100);
  const frac = cents % 100;
  if (!frac) return numberToWords(whole, 'tệ');
  const word = (n) => numberToWords(n, '').trim().toLowerCase();
  // 5 → "không năm", 50 → "năm", 66 → "sáu mươi sáu"
  const fracWords = frac % 10 === 0 ? word(frac / 10) : frac < 10 ? `không ${word(frac)}` : word(frac);
  return `${numberToWords(whole, '').trim()} phẩy ${fracWords} tệ`;
};

const inRange = (day, from, to) => (!from && !to) || (!!day && (!from || day >= from) && (!to || day <= to));
export const hasLineFilter = (f) => !!(f.status || f.submitFrom || f.submitTo || f.paidFrom || f.paidTo);

// Lọc danh sách duyệt. Bộ lọc trạng thái / ngày gửi / ngày thanh toán xét trên TỪNG LỆNH và phải khớp CÙNG một lệnh;
// hợp đồng có ít nhất 1 lệnh khớp thì được giữ. Trả về [{ contract, matched: Set id lệnh khớp }].
export const filterContracts = (contracts, f) => {
  const no = (f.requestNo || '').trim().toLowerCase();
  const byLine = hasLineFilter(f);
  return contracts.flatMap(c => {
    if (no && !(c.request_no || '').toLowerCase().includes(no)) return [];
    if (f.customerId && c.customer_id !== f.customerId) return [];
    if (f.sale && saleLabel(c) !== f.sale) return [];
    if (!inRange(c.created_at && localDateISO(c.created_at), f.createdFrom, f.createdTo)) return [];
    const matched = (c.lines || []).filter(l => (!f.status || l.status === f.status)
      && inRange(l.submitted_at && localDateISO(l.submitted_at), f.submitFrom, f.submitTo)
      && inRange(l.paid_date && String(l.paid_date).slice(0, 10), f.paidFrom, f.paidTo));
    return byLine && !matched.length ? [] : [{ contract: c, matched: new Set(matched.map(l => l.id)) }];
  });
};
export const saleLabel = (c) => [c.sale_code, c.sale_name].filter(Boolean).join(' - ');

// Lệnh đưa vào file tài khoản xưởng: đúng các lệnh khớp bộ lọc (không kéo theo lệnh khác của cùng hợp đồng),
// bỏ lệnh nháp và lệnh bị từ chối (BA chốt điểm 6)
export const workshopLineIds = (items) => items.flatMap(({ contract, matched }) =>
  contract.lines.filter(l => matched.has(l.id) && !['draft', 'rejected'].includes(l.status)).map(l => l.id));

export const HDNT_ACTION_LABEL = { ...HISTORY_ACTION_LABEL, create: 'Tạo lệnh', submit: 'Gửi duyệt' };
// Link mở 1 phiếu ở tab mới (App.jsx đọc ?hdnt=<id> lúc mở trang)
export const hdntUrl = (id) => `${window.location.pathname}?hdnt=${encodeURIComponent(id)}`;
