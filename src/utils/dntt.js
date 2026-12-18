// Tiện ích dùng chung cho quy trình duyệt ĐNTT (Thanh toán hộ) — không phụ thuộc React/Supabase để test được bằng node.

// Tên 3 cấp duyệt hiển thị cho người dùng (đổi 18/12/2026). Mã trong database vẫn giữ kt1 / kt2 / kt3.
export const LEVEL_NAMES = { 1: 'KT thanh toán', 2: 'KT trưởng', 3: 'KT thanh toán QT' };
export const levelName = (l) => LEVEL_NAMES[l] || `KT${l}`;

// 7 trạng thái, đúng thứ tự trong tài liệu nghiệp vụ
export const DNTT_STATUSES = [
  { value: 'draft', label: 'Dự thảo', desc: 'Sale vừa tạo / đang sửa, chưa gửi duyệt. Sale sửa, Lưu, gửi duyệt được.', cls: 'bg-gray-100 text-gray-700' },
  { value: 'pending', label: 'Chờ duyệt', desc: `Sale đã gửi duyệt, chờ ${LEVEL_NAMES[1]} phản hồi. Sale không sửa được.`, cls: 'bg-amber-100 text-amber-800' },
  { value: 'rejected', label: 'Từ chối', desc: 'Một cấp Kế toán đã từ chối (kèm Note). Sale sửa lại rồi gửi duyệt lại.', cls: 'bg-red-100 text-red-700' },
  { value: 'kt1', label: `${LEVEL_NAMES[1]} duyệt`, desc: `${LEVEL_NAMES[1]} đã duyệt, chờ ${LEVEL_NAMES[2]} phản hồi.`, cls: 'bg-sky-100 text-sky-800' },
  { value: 'kt2', label: `${LEVEL_NAMES[2]} duyệt`, desc: `${LEVEL_NAMES[2]} đã duyệt, chờ ${LEVEL_NAMES[3]} phản hồi.`, cls: 'bg-indigo-100 text-indigo-800' },
  { value: 'kt3', label: `${LEVEL_NAMES[3]} duyệt`, desc: `${LEVEL_NAMES[3]} đã duyệt, chờ ${LEVEL_NAMES[3]} ghi nhận thanh toán.`, cls: 'bg-violet-100 text-violet-800' },
  { value: 'paid', label: 'Đã thanh toán', desc: `${LEVEL_NAMES[3]} đã ghi nhận thanh toán. Khoá, không sửa được nữa.`, cls: 'bg-emerald-100 text-emerald-800' },
];
export const DNTT_STATUS_LABEL = Object.fromEntries(DNTT_STATUSES.map(s => [s.value, s.label]));
export const dnttStatusLabel = (s) => DNTT_STATUS_LABEL[s] || '';
export const dnttStatusCls = (s) => DNTT_STATUSES.find(x => x.value === s)?.cls || 'bg-gray-50 text-gray-400';
// ĐNTT còn sửa được (Lưu / Lưu và gửi duyệt) ở các trạng thái này
export const DNTT_EDITABLE = ['draft', 'rejected'];
export const LEGACY_LABEL = '(ĐNTT cũ — không áp dụng quy trình duyệt)';

export const DNTT_CLASSIFICATIONS = [
  { value: 'new_order', label: 'Đơn hàng mới' },
  { value: 'old_debt', label: 'Công nợ cũ' },
];
export const classificationLabel = (v) => DNTT_CLASSIFICATIONS.find(c => c.value === v)?.label || '';

// Cấp KT đang được chờ phản hồi ở trạng thái hiện tại (null = không cấp nào)
export const LEVEL_FOR_STATUS = { pending: 1, kt1: 2, kt2: 3 };

const pad = (n) => String(n).padStart(2, '0');
// hh:mm dd/mm/yyyy theo giờ máy người dùng (VN)
export const fmtDateTimeVN = (v) => {
  if (!v) return '';
  const d = new Date(v);
  if (isNaN(d)) return '';
  return `${pad(d.getHours())}:${pad(d.getMinutes())} ${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
};
// Cột kiểu date ('YYYY-MM-DD') giữ nguyên ngày; thời điểm (timestamptz) thì đổi sang ngày theo giờ máy (VN),
// không cắt chuỗi UTC (trước 7h sáng VN, ngày UTC vẫn là hôm trước).
export const fmtDateOnlyVN = (v) => {
  if (!v) return '';
  const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  const d = new Date(v);
  return isNaN(d) ? '' : `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
};
// Ngày (YYYY-MM-DD) theo giờ địa phương của 1 thời điểm — để so với ô lọc ngày
export const localDateISO = (v = new Date()) => {
  const d = new Date(v);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export const HISTORY_ACTION_LABEL = {
  create: 'Tạo mới ĐNTT', submit: 'Gửi duyệt',
  ...Object.fromEntries([1, 2, 3].flatMap(l => [[`kt${l}_approve`, `${LEVEL_NAMES[l]} duyệt`], [`kt${l}_reject`, `${LEVEL_NAMES[l]} từ chối`]])),
  paid: 'Đã thanh toán',
  debt_edit: 'Sửa công nợ', debt_reset: 'Bỏ công nợ sửa tay',
  images_cleaned: 'Dọn ảnh',
};
export const decisionLabel = (d) => (d === 'approve' ? 'Duyệt' : d === 'reject' ? 'Từ chối' : '');

// ───────── Import công nợ khách hàng ─────────
// Mẫu: 5 cột theo thứ tự — Mã KH | Số nợ | Nợ quá hạn | Công nợ thuế LUZ | Công nợ thuế CTS (Q08, BA đã đồng ý).
export const DEBT_TEMPLATE_HEADERS = ['Mã KH', 'Số nợ', 'Nợ quá hạn', 'Công nợ thuế LUZ', 'Công nợ thuế CTS'];
export const DEBT_FIELDS = ['debt_total', 'debt_overdue', 'tax_debt_luz', 'tax_debt_cts'];

// Ô tiền hợp lệ: ô kiểu số của Excel, hoặc chữ chỉ gồm số (có thể có dấu âm, phần thập phân bằng dấu chấm).
// Ô trống → 0 (BA: KH không có số thì ghi 0). Chữ như "abc" / "1.000.000" (dấu chấm hàng nghìn) → sai định dạng.
// Chỉ 4 cột tiền bị kiểm tra định dạng (BA chốt Q19).
export const parseDebtNumber = (v) => {
  if (v === null || v === undefined) return 0;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  const s = v.trim();
  if (s === '') return 0;
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  return Number(s);
};

// Ô sửa tay công nợ ở màn Duyệt ĐNTT: chuỗi thô ("-1500000") → số nguyên. Trống / chỉ có dấu "-" → null (bắt nhập,
// không tự hiểu là 0 để tránh lưu nhầm khi lỡ xoá ô).
export const parseDebtInput = (v) => {
  const s = String(v ?? '').trim();
  if (!/^-?\d+$/.test(s)) return null;
  return Number(s);
};

// Cảnh báo số mới lệch bất thường so với số cũ (thừa / thiếu số 0, đổi dấu) — chỉ nhắc, vẫn cho lưu.
export const debtChangeWarning = (oldV, newV) => {
  const o = Math.round(Number(oldV) || 0);
  const n = newV;
  if (n == null || n === o || o === 0 || n === 0) return '';
  if (Math.sign(n) !== Math.sign(o)) return 'đổi dấu so với số cũ';
  if (Math.abs(n) >= Math.abs(o) * 10) return 'gấp từ 10 lần số cũ trở lên — kiểm tra thừa số 0';
  if (Math.abs(n) * 10 <= Math.abs(o)) return 'chỉ bằng 1/10 số cũ trở xuống — kiểm tra thiếu số 0';
  return '';
};

// rows: mảng các dòng dữ liệu (mỗi dòng là mảng ô, KHÔNG gồm dòng tiêu đề); existingCodes: Set mã KH trên hệ thống.
// Bỏ qua dòng trống hoàn toàn. Trả về thống kê + danh sách dòng sạch để gửi import.
export const analyzeDebtRows = (rows, existingCodes) => {
  const data = rows.filter(r => Array.isArray(r) && r.some(c => c !== null && c !== undefined && String(c).trim() !== ''));
  const codeOf = (r) => String(r[0] ?? '').trim();
  const countByCode = {};
  data.forEach(r => { const c = codeOf(r); if (c) countByCode[c] = (countByCode[c] || 0) + 1; });
  let duplicateRows = 0, badNumberRows = 0, notFound = 0;
  const clean = [];
  data.forEach(r => {
    const code = codeOf(r);
    if (code && countByCode[code] > 1) duplicateRows++;
    const nums = DEBT_FIELDS.map((_, i) => parseDebtNumber(r[i + 1]));
    if (nums.some(n => n === null)) badNumberRows++;
    if (!code || !existingCodes.has(code)) notFound++;
    clean.push({ customer_id: code, ...Object.fromEntries(DEBT_FIELDS.map((f, i) => [f, nums[i]])) });
  });
  return {
    totalRows: data.length,
    notFound, duplicateRows, badNumberRows,
    canImport: data.length > 0 && duplicateRows === 0 && badNumberRows === 0,
    rows: clean,
  };
};

// ───────── Xuất "thông tin tài khoản xưởng" ─────────
// 13 lựa chọn dropdown cột J/K — đúng thứ tự trong mẫu Excel
export const WORKSHOP_SOURCES = [
  'anh Lập', 'chị Thuật', 'chị Lệ', 'anh Hòa', 'anh Hiệu', 'HANGFU ANH NINH', 'Đại Châu', 'Anh Thao (CN An Phát)',
  '1688 ANH LẬP (CN AP)', 'anh Ninh', 'anh Ninh (CN An Phát)', 'QUỸ KHO BẰNG TƯỜNG', '1688 a hiệu (CN AP)',
];
// Cột C: Tên chủ TK + STK (Q15, BA đã đồng ý): "Tên - STK", thiếu 1 trong 2 thì chỉ ghi cái còn lại
export const joinAccount = (name, no) => [String(name ?? '').trim(), String(no ?? '').trim()].filter(Boolean).join(' - ');
