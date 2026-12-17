// Xuất Excel ở màn Duyệt ĐNTT — dùng exceljs (cần ảnh nhúng, dropdown, công thức; thư viện xlsx đang dùng không làm được).
// exceljs được tải riêng (dynamic import) chỉ khi bấm nút xuất, không làm nặng lúc mở web.
import { WORKSHOP_SOURCES, joinAccount, dnttStatusLabel, fmtDateTimeVN, fmtDateOnlyVN, decisionLabel } from './dntt';

const loadExcel = async () => (await import('exceljs')).default;

const downloadWorkbook = async (wb, fileName) => {
  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = fileName;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

const todayStamp = () => {
  const d = new Date();
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
};

const numOrBlank = (v) => (v === null || v === undefined || v === '' ? null : Number(v));
const actorText = (name, decision) => (name ? `${name}${decision ? ` — ${decisionLabel(decision)}` : ''}` : '');

// 22 cột dữ liệu = bảng màn duyệt bỏ checkbox + 3 cột Thao tác KT1/2/3 + cột Thanh toán (Q23 theo đề xuất)
export const APPROVAL_EXPORT_COLUMNS = [
  { group: 'Thông tin ĐNTT', header: 'STT', width: 6, get: (_r, i) => i + 1 },
  { group: 'Thông tin ĐNTT', header: 'Số ĐNTT', width: 24, get: (r) => r.request_no || '' },
  { group: 'Thông tin ĐNTT', header: 'Ngày tạo', width: 12, get: (r) => fmtDateOnlyVN(r.created_at) },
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
    { group: `Kế toán ${l}`, header: 'KT thực hiện', width: 22, get: (r) => actorText(r[`kt${l}_by_name`], r[`kt${l}_decision`]) },
    { group: `Kế toán ${l}`, header: 'Thời gian', width: 17, get: (r) => fmtDateTimeVN(r[`kt${l}_at`]) },
    { group: `Kế toán ${l}`, header: 'Note', width: 30, get: (r) => r[`kt${l}_note`] || '' },
  ]),
];

const styleHeader = (row) => {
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

// Ảnh → buffer cho exceljs (chỉ nhận jpeg/png/gif; webp... đổi sang png bằng canvas)
async function imageForExcel(blob, mediaType) {
  const ext = { 'image/jpeg': 'jpeg', 'image/jpg': 'jpeg', 'image/png': 'png', 'image/gif': 'gif' }[mediaType || blob.type];
  if (ext) return { buffer: await blob.arrayBuffer(), extension: ext };
  const bmp = await createImageBitmap(blob);
  const canvas = document.createElement('canvas');
  canvas.width = bmp.width; canvas.height = bmp.height;
  canvas.getContext('2d').drawImage(bmp, 0, 0);
  const png = await new Promise(res => canvas.toBlob(res, 'image/png'));
  return { buffer: await png.arrayBuffer(), extension: 'png' };
}

// lines: kết quả dntt_fx_lines (mỗi dòng ngoại tệ = 1 dòng Excel). downloadImage(path) → Blob.
export async function exportWorkshopAccounts(lines, downloadImage) {
  const ExcelJS = await loadExcel();
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Tai khoan xuong');
  const headers = ['STT', 'PHÂN LOẠI', 'STK NGÂN HÀNG', 'Mã QR', 'SỐ TIỀN', 'TỶ GIÁ', 'MÃ KHÁCH', 'SALE', 'TEAM', 'Nguồn thanh toán', 'đã thanh toán', '#'];
  ws.columns = [6, 12, 34, 18, 14, 10, 12, 12, 16, 22, 22, 26].map(w => ({ width: w }));
  ws.addRow(headers);
  styleHeader(ws.getRow(1));
  const listFormula = `"${WORKSHOP_SOURCES.join(',')}"`;
  const failed = [];

  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const r = i + 2;
    const rate = numOrBlank(l.exchange_rate);
    const team = l.sale_dept || '';
    const row = ws.getRow(r);
    row.getCell(1).value = i + 1;
    row.getCell(2).value = null; // PHÂN LOẠI: để trống theo mẫu
    row.getCell(3).value = joinAccount(l.fx_account_name, l.fx_account_no); // chữ → không mất số 0 đầu
    row.getCell(3).numFmt = '@';
    row.getCell(3).alignment = { wrapText: true, vertical: 'middle' };
    row.getCell(5).value = numOrBlank(l.amount_cny);
    row.getCell(5).numFmt = '#,##0.##';
    row.getCell(6).value = rate;
    row.getCell(7).value = l.customer_id || '';
    row.getCell(8).value = l.sale_code || '';
    row.getCell(9).value = team;
    for (const c of [10, 11]) {
      row.getCell(c).dataValidation = { type: 'list', allowBlank: true, formulae: [listFormula] };
    }
    row.getCell(12).value = {
      formula: `CONCATENATE(F${r},",",G${r},",",I${r})`,
      result: `${rate ?? ''},${l.customer_id || ''},${team}`,
    };
    if (l.fx_qr?.path) {
      try {
        const blob = await downloadImage(l.fx_qr.path);
        const img = await imageForExcel(blob, l.fx_qr.mediaType);
        const id = wb.addImage(img);
        row.height = 90;
        // Neo 2 góc (twoCellAnchor) trong ô D — cột D rộng 18 (~131px), dòng cao 90pt (~120px) → ảnh gần vuông ~110px.
        // Không dùng tl+ext (oneCellAnchor): ExcelJS ghi kèm thuộc tính editAs sai chuẩn, một số trình đọc không nhận ảnh.
        ws.addImage(id, { tl: { col: 3.05, row: r - 1 + 0.05 }, br: { col: 3.9, row: r - 1 + 0.95 }, editAs: 'oneCell' });
      } catch (e) {
        failed.push(`${l.request_no || ''}: ${e.message}`);
      }
    }
  }
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  await downloadWorkbook(wb, `Thong_tin_tai_khoan_xuong_${todayStamp()}.xlsx`);
  return { failed };
}
