// Xuất Excel ở màn Duyệt HĐNT (chỉ KT thanh toán QT). Dùng lại phần tạo file + chèn ảnh QR của dnttExport.js.
import { dnttStatusLabel, fmtDateTimeVN, fmtDateOnlyVN, levelName } from './dntt';
import { hdntStatusLabel, saleLabel } from './hdnt';
import { actorText, downloadWorkbook, imageForExcel, loadExcel, numOrBlank, qrImageRange, styleHeader, todayStamp } from './dnttExport';

const blank = () => null;
const CNY = '#,##0.##', VND = '#,##0';
const INFO = 'Thông tin hợp đồng / lệnh', DEBT = 'Công nợ khách hàng';
// 26 cột dữ liệu của màn duyệt (bỏ ô chọn, 3 nút Phản hồi, nút Thanh toán).
// contract: ô của dòng hợp đồng, line: ô của dòng lệnh; ô không có dữ liệu ở cấp đó để trống.
export const HDNT_LIST_COLUMNS = [
  { group: INFO, header: 'STT', width: 6, contract: (_c, i) => i + 1, line: blank },
  { group: INFO, header: 'Số ĐNTT - HĐNT', width: 30, contract: c => c.request_no || '', line: l => `L${l.line_no}: ${l.content || ''}` },
  { group: INFO, header: 'Ngày tạo', width: 12, contract: c => fmtDateOnlyVN(c.created_at), line: blank },
  { group: INFO, header: 'Ngày gửi duyệt', width: 17, contract: blank, line: l => fmtDateTimeVN(l.submitted_at) },
  { group: INFO, header: 'Mã KH', width: 12, contract: c => c.customer_id || '', line: blank },
  { group: INFO, header: 'Sale', width: 24, contract: saleLabel, line: blank },
  { group: INFO, header: 'CTS phải thu (CNY)', width: 16, fmt: CNY, contract: c => numOrBlank(c.phai_thu), line: blank },
  { group: INFO, header: 'Đã thu (CNY)', width: 16, fmt: CNY, contract: c => numOrBlank(c.da_thu), line: blank },
  { group: INFO, header: 'Chênh lệch (CNY)', width: 16, fmt: CNY, contract: c => numOrBlank(c.chenh_lech), line: blank },
  { group: INFO, header: 'Thành tiền CNY', width: 16, fmt: CNY, contract: blank, line: l => numOrBlank(l.amount) },
  { group: INFO, header: 'Thành tiền VND', width: 16, fmt: VND, contract: blank, line: l => numOrBlank(l.amount_vnd) },
  { group: INFO, header: 'Ngày TT', width: 12, contract: blank, line: l => fmtDateOnlyVN(l.paid_date) },
  { group: INFO, header: 'Trạng thái duyệt', width: 20, contract: c => hdntStatusLabel(c.status), line: l => dnttStatusLabel(l.status) },
  ...[['debt_total', 'Số nợ'], ['debt_overdue', 'Nợ quá hạn'], ['tax_debt_luz', 'Công nợ thuế LUZ'], ['tax_debt_cts', 'Công nợ thuế CTS']]
    .map(([k, header]) => ({ group: DEBT, header, width: 16, fmt: VND, contract: blank, line: l => numOrBlank(l[k]) })),
  ...[1, 2, 3].flatMap(n => [
    { group: levelName(n), header: 'KT thực hiện', width: 22, contract: blank, line: l => actorText(l[`kt${n}_by_name`], l[`kt${n}_decision`]) },
    { group: levelName(n), header: 'Thời gian', width: 17, contract: blank, line: l => fmtDateTimeVN(l[`kt${n}_at`]) },
    { group: levelName(n), header: 'Note', width: 30, contract: blank, line: l => l[`kt${n}_note`] || '' },
  ]),
];

// contracts: các hợp đồng đang hiện theo bộ lọc; mỗi hợp đồng 1 dòng đậm, dưới là đủ các lệnh của nó
export async function exportHdntList(contracts) {
  const ExcelJS = await loadExcel();
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Danh sach HDNT');
  const cols = HDNT_LIST_COLUMNS;
  ws.columns = cols.map(c => ({ width: c.width }));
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
  const add = (values) => {
    const row = ws.addRow(values);
    cols.forEach((c, i) => { if (c.fmt) row.getCell(i + 1).numFmt = c.fmt; });
    return row;
  };
  contracts.forEach((c, i) => {
    const row = add(cols.map(col => col.contract(c, i)));
    row.font = { bold: true };
    row.eachCell({ includeEmpty: true }, cell => { cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF3F4F6' } }; });
    c.lines.forEach(l => add(cols.map(col => col.line(l))));
  });
  ws.views = [{ state: 'frozen', ySplit: 2 }];
  await downloadWorkbook(wb, `Danh_sach_HDNT_${todayStamp()}.xlsx`);
}

// File thông tin tài khoản xưởng: mỗi lệnh 1 dòng, 13 cột đúng mẫu, không công thức, không danh sách chọn.
export const HDNT_WORKSHOP_HEADERS = ['STT', 'SỐ ĐNTT', 'PHÂN LOẠI', 'STK NGÂN HÀNG', 'Mã QR', 'SỐ TIỀN', 'TỶ GIÁ', 'Thành Tiền',
  'MÃ KHÁCH', 'MÃ SALE', 'Tên sale', 'TEAM', 'Thứ tự thanh toán'];
const WIDTHS = [6, 24, 12, 38, 18, 14, 10, 18, 12, 12, 22, 16, 18];
const QR_COL = 5; // cột E

// STK NGÂN HÀNG = "Nội dung - Tên chủ TK - STK", thiếu phần nào thì bỏ phần đó (người dùng chốt 23/12/2026, thay 11B)
const accountText = (l) => [l.content, l.account_name, l.account_no].map(x => String(x ?? '').trim()).filter(Boolean).join(' - ');
export const hdntWorkshopRow = (l, i) => [
  i + 1, l.request_no || '', null, // PHÂN LOẠI để trống theo mẫu
  accountText(l),
  null, numOrBlank(l.amount), numOrBlank(l.rate), numOrBlank(l.amount_vnd), // Thành tiền ghi bằng đồng (BA chốt 7A)
  l.customer_id || '', l.sale_code || '', l.sale_name || '', l.sale_dept || '', `L${l.line_no}`,
];

// lines: kết quả hdnt_export_lines, thêm content (web gắn từ danh sách duyệt); downloadImage(path) → Blob
export async function exportHdntWorkshop(lines, downloadImage) {
  const ExcelJS = await loadExcel();
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Tai khoan xuong HDNT');
  ws.columns = WIDTHS.map(w => ({ width: w }));
  styleHeader(ws.addRow(HDNT_WORKSHOP_HEADERS));
  const failed = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const row = ws.addRow(hdntWorkshopRow(l, i));
    [2, 4, 10].forEach(c => { row.getCell(c).numFmt = '@'; }); // chữ: không mất số 0 đầu
    row.getCell(4).alignment = { wrapText: true, vertical: 'middle' };
    const textLines = Math.ceil(accountText(l).length / 38); // đủ cao để thấy hết chữ của ô STK
    if (textLines > 1) row.height = 15 * textLines;
    row.getCell(6).numFmt = CNY;
    row.getCell(8).numFmt = VND;
    if (l.qr?.path) {
      try {
        const { image, size } = await imageForExcel(await downloadImage(l.qr.path), l.qr.mediaType);
        row.height = Math.max(row.height || 0, 90);
        ws.addImage(wb.addImage(image), qrImageRange(QR_COL - 1, i + 1, WIDTHS[QR_COL - 1], row.height, size));
      } catch (e) { failed.push(`${l.request_no || ''} (L${l.line_no}): ${e.message}`); }
    }
  }
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  await downloadWorkbook(wb, `Thong_tin_tai_khoan_xuong_HDNT_${todayStamp()}.xlsx`);
  return { failed };
}
