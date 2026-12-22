// Xuất Excel ở màn Duyệt ĐNTT — dùng exceljs (cần ảnh nhúng, dropdown, công thức; thư viện xlsx đang dùng không làm được).
// exceljs được tải riêng (dynamic import) chỉ khi bấm nút xuất, không làm nặng lúc mở web.
import { WORKSHOP_SOURCES, joinAccount, dnttStatusLabel, fmtDateTimeVN, fmtDateOnlyVN, decisionLabel, levelName } from './dntt';

// Các hàm dưới đây dùng chung với file xuất của HĐNT (hdntExport.js)
export const loadExcel = async () => (await import('exceljs')).default;

export const downloadWorkbook = async (wb, fileName) => {
  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = fileName;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export const todayStamp = () => {
  const d = new Date();
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
};

export const numOrBlank = (v) => (v === null || v === undefined || v === '' ? null : Number(v));
export const actorText = (name, decision) => (name ? `${name}${decision ? ` — ${decisionLabel(decision)}` : ''}` : '');

// 22 cột dữ liệu = bảng màn duyệt bỏ checkbox + 3 cột Thao tác của 3 cấp duyệt + cột Thanh toán (Q23 theo đề xuất)
export const APPROVAL_EXPORT_COLUMNS = [
  { group: 'Thông tin ĐNTT', header: 'STT', width: 6, get: (_r, i) => i + 1 },
  { group: 'Thông tin ĐNTT', header: 'Số ĐNTT', width: 24, get: (r) => r.request_no || '' },
  { group: 'Thông tin ĐNTT', header: 'Ngày tạo', width: 12, get: (r) => fmtDateOnlyVN(r.created_at) },
  { group: 'Thông tin ĐNTT', header: 'Ngày gửi duyệt', width: 17, get: (r) => fmtDateTimeVN(r.submitted_at) },
  { group: 'Thông tin ĐNTT', header: 'Mã KH', width: 12, get: (r) => r.customer_id || '' },
  { group: 'Thông tin ĐNTT', header: 'CTS phải thu', width: 16, num: true, get: (r) => numOrBlank(r.cts_phai_thu) },
  { group: 'Thông tin ĐNTT', header: 'Đã thu', width: 16, num: true, get: (r) => numOrBlank(r.da_thu) },
  { group: 'Thông tin ĐNTT', header: 'Chênh lệch', width: 16, num: true, get: (r) => numOrBlank(r.chenh_lech) },
  { group: 'Thông tin ĐNTT', header: 'Ngày TT', width: 12, get: (r) => fmtDateOnlyVN(r.paid_date) },
  { group: 'Thông tin ĐNTT', header: 'Trạng thái duyệt', width: 16, get: (r) => dnttStatusLabel(r.status) },
  { group: 'Công nợ khách hàng', header: 'Số nợ', width: 16, num: true, get: (r) => numOrBlank(r.debt_total) },
  { group: 'Công nợ khách hàng', header: 'Nợ quá hạn', width: 16, num: true, get: (r) => numOrBlank(r.debt_overdue) },
  { group: 'Công nợ khách hàng', header: 'Công nợ thuế LUZ', width: 16, num: true, get: (r) => numOrBlank(r.tax_debt_luz) },
  { group: 'Công nợ khách hàng', header: 'Công nợ thuế CTS', width: 16, num: true, get: (r) => numOrBlank(r.tax_debt_cts) },
  ...[1, 2, 3].flatMap(l => [
    { group: levelName(l), header: 'KT thực hiện', width: 22, get: (r) => actorText(r[`kt${l}_by_name`], r[`kt${l}_decision`]) },
    { group: levelName(l), header: 'Thời gian', width: 17, get: (r) => fmtDateTimeVN(r[`kt${l}_at`]) },
    { group: levelName(l), header: 'Note', width: 30, get: (r) => r[`kt${l}_note`] || '' },
  ]),
];

export const styleHeader = (row) => {
  row.font = { bold: true };
  row.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  row.eachCell(c => {
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE5E7EB' } };
    c.border = { top: { style: 'thin' }, left: { style: 'thin' }, bottom: { style: 'thin' }, right: { style: 'thin' } };
  });
};

// rows: dữ liệu đang hiện theo bộ lọc (dntt_approval_list)
export async function exportApprovalList(rows) {
  const ExcelJS = await loadExcel();
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Danh sach DNTT');
  const cols = APPROVAL_EXPORT_COLUMNS;
  ws.columns = cols.map(c => ({ width: c.width }));
  // Hàng 1: tiêu đề nhóm (gộp ô), hàng 2: tên cột
  ws.addRow(cols.map(c => c.group));
  ws.addRow(cols.map(c => c.header));
  let start = 0;
  for (let i = 1; i <= cols.length; i++) {
    if (i === cols.length || cols[i].group !== cols[start].group) {
      if (i - 1 > start) ws.mergeCells(1, start + 1, 1, i);
      start = i;
    }
  }
  styleHeader(ws.getRow(1)); styleHeader(ws.getRow(2));
  rows.forEach((r, i) => {
    const row = ws.addRow(cols.map(c => c.get(r, i)));
    cols.forEach((c, ci) => { if (c.num) row.getCell(ci + 1).numFmt = '#,##0'; });
  });
  ws.views = [{ state: 'frozen', ySplit: 2 }];
  await downloadWorkbook(wb, `Danh_sach_DNTT_${todayStamp()}.xlsx`);
}

// Ảnh → { image: buffer cho exceljs, size: kích thước thật (px) để giữ đúng tỉ lệ khi chèn }.
// exceljs chỉ nhận jpeg/png/gif; webp... đổi sang png bằng canvas.
export async function imageForExcel(blob, mediaType) {
  const ext = { 'image/jpeg': 'jpeg', 'image/jpg': 'jpeg', 'image/png': 'png', 'image/gif': 'gif' }[mediaType || blob.type];
  const bmp = await createImageBitmap(blob).catch(e => { if (!ext) throw e; return null; });
  const size = bmp ? { w: bmp.width, h: bmp.height } : null;
  if (ext) { bmp?.close?.(); return { image: { buffer: await blob.arrayBuffer(), extension: ext }, size }; }
  const canvas = document.createElement('canvas');
  canvas.width = bmp.width; canvas.height = bmp.height;
  canvas.getContext('2d').drawImage(bmp, 0, 0);
  bmp.close?.();
  const png = await new Promise(res => canvas.toBlob(res, 'image/png'));
  return { image: { buffer: await png.arrayBuffer(), extension: 'png' }, size };
}

// Vị trí ảnh QR trong 1 ô: thu nhỏ GIỮ NGUYÊN TỈ LỆ cho vừa ô (chừa lề pad px) và đặt giữa ô.
// Ghi thẳng toạ độ gốc của Excel (EMU, 1px = 9525): nếu đưa số lẻ kiểu { col: 4.9 } thì exceljs đổi sai đơn vị
// (lấy độ rộng cột × 10000 thay vì EMU thật) → ảnh bị bóp thành dải hẹp ~16px, méo.
// Ô Excel (font mặc định Calibri 11): cột rộng n ký tự ≈ n × 7 px; dòng cao h pt = h × 4/3 px.
// size = { w, h } px của ảnh; không biết kích thước thì coi như ảnh vuông.
const EMU_PER_PX = 9525;
export function qrImageRange(col0, row0, colChars, rowPt, size, pad = 4) {
  const cellW = Math.trunc(colChars * 7);
  const cellH = Math.round((rowPt * 4) / 3);
  const iw = size?.w > 0 ? size.w : 1;
  const ih = size?.h > 0 ? size.h : 1;
  const scale = Math.min((cellW - 2 * pad) / iw, (cellH - 2 * pad) / ih);
  const w = Math.max(1, Math.round(iw * scale));
  const h = Math.max(1, Math.round(ih * scale));
  const x = Math.floor((cellW - w) / 2);
  const y = Math.floor((cellH - h) / 2);
  return {
    tl: { nativeCol: col0, nativeColOff: x * EMU_PER_PX, nativeRow: row0, nativeRowOff: y * EMU_PER_PX },
    br: { nativeCol: col0, nativeColOff: (x + w) * EMU_PER_PX, nativeRow: row0, nativeRowOff: (y + h) * EMU_PER_PX },
    editAs: 'oneCell',
  };
}

// lines: kết quả dntt_fx_lines (mỗi dòng ngoại tệ = 1 dòng Excel), thêm sale_name (web gắn từ danh sách duyệt).
// downloadImage(path) → Blob. Cột theo file mẫu Thong_tin_tai_khoan_xuong_20261218 (18/12/2026; mỗi dòng ghi số ĐNTT
// riêng, không gộp ô):
// A STT | B SỐ ĐNTT | C PHÂN LOẠI | D STK NGÂN HÀNG (Nội dung ↵ Tên chủ TK - STK) | E Mã QR | F SỐ TIỀN | G TỶ GIÁ | H Thành Tiền (= F × G)
// | I MÃ KHÁCH | J MÃ SALE | K Tên sale | L TEAM | M Nguồn thanh toán | N đã thanh toán | O # (= Tỷ giá,Mã khách,Team)
export const WORKSHOP_HEADERS = ['STT', 'SỐ ĐNTT', 'PHÂN LOẠI', 'STK NGÂN HÀNG', 'Mã QR', 'SỐ TIỀN', 'TỶ GIÁ', 'Thành Tiền',
  'MÃ KHÁCH', 'MÃ SALE', 'Tên sale', 'TEAM', 'Nguồn thanh toán', 'đã thanh toán', '#'];
const WORKSHOP_WIDTHS = [6, 22, 12, 34, 18, 14, 10, 16, 12, 12, 22, 16, 22, 22, 26];
const QR_COL = 5; // cột E (đếm từ 1)

// Giá trị + công thức của 1 dòng (không gồm ảnh QR) — tách riêng để kiểm tra được bằng node
export const workshopRowCells = (l, i) => {
  const r = i + 2;
  const amount = numOrBlank(l.amount_cny);
  const rate = numOrBlank(l.exchange_rate);
  const team = l.sale_dept || '';
  return {
    stt: i + 1,
    requestNo: l.request_no || '',
    // STK NGÂN HÀNG = 2 dòng trong 1 ô: "Nội dung" xuống dòng "Tên chủ TK - STK" (thiếu phần nào thì bỏ phần đó)
    account: [String(l.fx_content ?? '').trim(), joinAccount(l.fx_account_name, l.fx_account_no)].filter(Boolean).join('\n'),
    amount, rate,
    // Thiếu Số tiền hoặc Tỷ giá → để trống (không ghi 0 gây hiểu nhầm)
    total: { formula: `IF(OR(F${r}="",G${r}=""),"",F${r}*G${r})`, result: amount == null || rate == null ? '' : amount * rate },
    customer: l.customer_id || '',
    saleCode: l.sale_code || '',
    saleName: l.sale_name || '',
    team,
    key: { formula: `CONCATENATE(G${r},",",I${r},",",L${r})`, result: `${rate ?? ''},${l.customer_id || ''},${team}` },
  };
};

export async function exportWorkshopAccounts(lines, downloadImage) {
  const ExcelJS = await loadExcel();
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Tai khoan xuong');
  ws.columns = WORKSHOP_WIDTHS.map(w => ({ width: w }));
  ws.addRow(WORKSHOP_HEADERS);
  styleHeader(ws.getRow(1));
  const listFormula = `"${WORKSHOP_SOURCES.join(',')}"`;
  const failed = [];

  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const r = i + 2;
    const c = workshopRowCells(l, i);
    const row = ws.getRow(r);
    row.getCell(1).value = c.stt;
    row.getCell(2).value = c.requestNo;
    row.getCell(2).numFmt = '@'; // giữ nguyên số ĐNTT dạng chữ (không mất số 0 đầu)
    row.getCell(3).value = null; // PHÂN LOẠI: để trống theo mẫu
    row.getCell(4).value = c.account; // chữ → không mất số 0 đầu
    row.getCell(4).numFmt = '@';
    row.getCell(4).alignment = { wrapText: true, vertical: 'middle' };
    // Đủ cao để thấy hết các dòng chữ của ô STK (cột rộng 34 ≈ 38 ký tự/dòng); dòng có ảnh QR được nâng lên 90 ở dưới
    const textLines = c.account.split('\n').reduce((n, t) => n + Math.max(1, Math.ceil(t.length / 38)), 0);
    if (textLines > 1) row.height = 15 * textLines;
    row.getCell(6).value = c.amount;
    row.getCell(6).numFmt = '#,##0.##';
    row.getCell(7).value = c.rate;
    row.getCell(8).value = c.total;
    row.getCell(8).numFmt = '#,##0';
    row.getCell(9).value = c.customer;
    row.getCell(10).value = c.saleCode;
    row.getCell(11).value = c.saleName;
    row.getCell(12).value = c.team;
    for (const col of [13, 14]) {
      row.getCell(col).dataValidation = { type: 'list', allowBlank: true, formulae: [listFormula] };
    }
    row.getCell(15).value = c.key;
    if (l.fx_qr?.path) {
      try {
        const blob = await downloadImage(l.fx_qr.path);
        const { image, size } = await imageForExcel(blob, l.fx_qr.mediaType);
        const id = wb.addImage(image);
        row.height = Math.max(row.height || 0, 90);
        // Neo 2 góc (twoCellAnchor) trong ô Mã QR, giữ tỉ lệ ảnh (xem qrImageRange).
        // Không dùng tl+ext (oneCellAnchor): ExcelJS ghi kèm thuộc tính editAs sai chuẩn, một số trình đọc không nhận ảnh.
        ws.addImage(id, qrImageRange(QR_COL - 1, r - 1, WORKSHOP_WIDTHS[QR_COL - 1], row.height, size));
      } catch (e) {
        failed.push(`${l.request_no || ''}: ${e.message}`);
      }
    }
  }
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  await downloadWorkbook(wb, `Thong_tin_tai_khoan_xuong_${todayStamp()}.xlsx`);
  return { failed };
}
