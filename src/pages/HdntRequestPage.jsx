// File: src/pages/HdntRequestPage.jsx
// Đề nghị TT - HĐNT theo quy trình duyệt mới: mỗi dòng ngoại tệ là 1 LỆNH, gửi duyệt riêng từng lệnh.
// Mọi thay đổi đi qua hàm hdnt_* trong database (kiểm tra quyền + trạng thái ở đó); khoá trên màn hình chỉ để dễ dùng.
// Phiếu cũ vẫn dùng PaymentRequestPrint như trước (App.jsx chọn form theo phiếu).
import { useEffect, useRef, useState } from 'react';
import { api, HDNT_BUCKET } from '../lib/api';
import { fmtNum } from '../helpers';
import { SearchableSelect } from '../components/SearchableSelect';
import { buildCustomerOptions, parseCustomerOptionValue, encodeCustomerOptionValue } from '../utils/customerOptions';
import { DNTT_EDITABLE, dnttStatusLabel, dnttStatusCls, fmtDateTimeVN, fmtDateOnlyVN } from '../utils/dntt';
import { ALLOW_APPEND, HDNT_ACTION_LABEL, calcCnyRate, cnyToWords, fmtCny, fmtRate, hdntStatusCls, hdntStatusLabel, lineVnd } from '../utils/hdnt';
import { DnttThumb, ImagePreview, MoneyInput, PasteZone, PaymentRequestPaper, printInto, todayISO } from './PaymentRequestPrint';

const DOC_LABEL = 'Hợp Đồng Ngoại Thương';
const str = (v) => (v === null || v === undefined ? '' : String(v));
const num = (v) => Number(v) || 0;
const numOrNull = (v) => (v === '' || v === null || v === undefined ? null : Number(v));
const newVoucher = () => ({ id: crypto.randomUUID(), isNew: true, goods_desc: '', usd_rate: '', usd_amount: '', paid_cny: '' });
const newLine = () => ({ id: crypto.randomUUID(), isNew: true, status: 'draft', content: '', account_name: '', account_no: '', qr: null, amount: '' });

// Phần được gửi lên database của từng dòng — cũng dùng để biết dòng có bị sửa hay không
const voucherData = (v) => ({ id: v.id, goods_desc: v.goods_desc.trim(), usd_rate: numOrNull(v.usd_rate), usd_amount: numOrNull(v.usd_amount), paid_cny: numOrNull(v.paid_cny) });
const lineData = (l) => ({ id: l.id, content: l.content.trim(), account_name: l.account_name.trim(), account_no: l.account_no.trim(), qr: l.qr || null, amount: numOrNull(l.amount) });
const hasVoucher = (v) => !!(v.goods_desc.trim() || v.usd_rate !== '' || v.usd_amount !== '' || v.paid_cny !== '');
const hasLine = (l) => !!(l.content.trim() || l.account_name.trim() || l.account_no.trim() || l.qr || l.amount !== '');
// Số tệ còn lại = tổng Đã thu khách − tổng Số tệ của mọi lệnh (kể cả nháp / bị từ chối). Làm tròn TỪNG dòng về 2 số lẻ
// như database lúc Lưu, để gõ 3 số lẻ cũng không lọt quá 0,01 tệ; cộng bằng xu (số nguyên) nên không có sai số.
const cents = (v) => Math.round(Number((num(v) * 100).toFixed(4)));
const remainingCny = (vouchers, lines) => (vouchers.reduce((s, v) => s + cents(v.paid_cny), 0) - lines.reduce((s, l) => s + cents(l.amount), 0)) / 100;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const fromServer = (r) => ({
  general: { customer_id: r.customer_id, branch_tax_code: str(r.branch_tax_code), request_no: r.request_no, request_date: r.request_date,
    cny_rate: str(r.cny_rate), sale_name: str(r.sale_name), sale_phone: str(r.sale_phone), note: str(r.note) },
  vouchers: r.vouchers.map(v => ({ id: v.id, goods_desc: str(v.goods_desc), usd_rate: str(v.usd_rate), usd_amount: str(v.usd_amount), paid_cny: str(v.paid_cny) })),
  lines: r.lines.map(l => ({ id: l.id, line_no: l.line_no, status: l.status, content: str(l.content), account_name: str(l.account_name),
    account_no: str(l.account_no), qr: l.qr || null, amount: str(l.amount), amount_vnd: l.amount_vnd, paid_date: l.paid_date })),
  images: r.payment_images || [],
});

const box = 'w-full border border-gray-300 rounded-lg px-2 py-1.5 text-sm disabled:bg-gray-100 disabled:text-gray-500';
const calc = 'border border-gray-200 rounded-lg px-2 py-1.5 text-sm text-right bg-gray-50 text-gray-600 whitespace-nowrap';
const field = 'w-full border border-gray-300 rounded-lg px-3 py-2 text-sm disabled:bg-gray-100 disabled:text-gray-500';

// requestId: phiếu cần mở (null = phiếu mới). onSaved(phiếu): báo App để cập nhật địa chỉ web + trạng thái ở các màn theo dõi.
export const HdntRequestPage = ({ requestId = null, customers = {}, myName = '', myPhone = '', onSaved, onClose, onNew }) => {
  const [id] = useState(() => requestId || crypto.randomUUID()); // có mã từ đầu để tải ảnh lên đúng thư mục trước khi Lưu
  const blankGeneral = () => ({ customer_id: '', branch_tax_code: '', request_no: '', request_date: todayISO(), cny_rate: '', sale_name: myName, sale_phone: myPhone, note: '' });
  const [server, setServer] = useState(null); // phiếu đang lưu trong database (null = chưa Lưu lần nào)
  const [loading, setLoading] = useState(!!requestId);
  const [loadErr, setLoadErr] = useState('');
  const [general, setGeneral] = useState(blankGeneral);
  const [vouchers, setVouchers] = useState(() => [newVoucher()]);
  const [lines, setLines] = useState(() => [newLine()]);
  const [images, setImages] = useState([]);
  const [busy, setBusy] = useState('');
  const [uploading, setUploading] = useState(false);
  const [flash, setFlash] = useState('');
  const [preview, setPreview] = useState(null);

  // Ảnh đã tải lên kho nhưng chưa Lưu vào phiếu: bỏ khỏi form / rời màn hình thì xoá luôn. Ảnh phiếu đang dùng thì
  // database không cho xoá, nên không sợ xoá nhầm.
  const pendingFiles = useRef(new Set());
  const discard = (paths) => {
    const list = paths.filter(p => p && pendingFiles.current.delete(p));
    if (list.length) api.removeDnttFiles(list, HDNT_BUCKET);
  };
  useEffect(() => () => discard([...pendingFiles.current]), []);

  const apply = (r) => {
    const s = fromServer(r);
    setServer(r);
    setGeneral(s.general);
    setVouchers(s.vouchers.length || !r.general_open ? s.vouchers : [newVoucher()]);
    setLines(s.lines);
    setImages(s.images);
  };
  const load = async () => {
    setLoading(true); setLoadErr('');
    try {
      const r = await api.hdntGet(id);
      if (r) apply(r); else setLoadErr('Không tìm thấy phiếu này (có thể phiếu đã bị xoá).');
    } catch (e) { setLoadErr(e.message); }
    setLoading(false);
  };
  useEffect(() => { if (requestId) load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  // ── Quyền sửa từng phần ──
  const canEdit = !server || server.can_edit;
  const generalOpen = !server || server.general_open;           // thông tin chung + bảng chứng từ (BA chốt 1A)
  const lineOpen = (l) => canEdit && DNTT_EDITABLE.includes(l.status);
  const canAppend = canEdit && !generalOpen && ALLOW_APPEND
    && lines.some(l => ['kt3', 'paid'].includes(l.status)) && lines.some(l => DNTT_EDITABLE.includes(l.status));
  // Hết số tệ còn lại thì nút "+ Thêm lệnh" bị ẩn, nên khách chuyển tiền đợt sau phải thêm được dòng chứng từ TRƯỚC, rồi mới
  // thêm lệnh. Database vẫn đòi có lệnh nháp / bị từ chối khi Lưu (xem save).
  const canAppendVoucher = canEdit && !generalOpen && ALLOW_APPEND && lines.some(l => ['kt3', 'paid'].includes(l.status));
  const voucherOpen = (v) => generalOpen || (canAppendVoucher && v.isNew);
  const imageOpen = (f) => generalOpen || (canAppend && pendingFiles.current.has(f.path));

  const customer = customers[general.customer_id];
  const branchIndex = general.branch_tax_code ? (customer?.branches || []).findIndex(b => b.id === general.branch_tax_code) : -1;
  const customerName = (branchIndex >= 0 ? customer.branches[branchIndex].companyName : '') || customer?.companyName || '';
  const setG = (key, v) => setGeneral(g => ({ ...g, [key]: v }));
  const pickCustomer = (value) => {
    const { customerId, branchIndex: bi } = parseCustomerOptionValue(value);
    setGeneral(g => ({ ...g, customer_id: customerId || '', branch_tax_code: str(bi == null ? '' : customers[customerId]?.branches?.[bi]?.id) }));
  };
  const setV = (vid, key, v) => setVouchers(rows => rows.map(r => (r.id === vid ? { ...r, [key]: v } : r)));
  const setL = (lid, key, v) => setLines(rows => rows.map(r => (r.id === lid ? { ...r, [key]: v } : r)));

  // Tỷ giá CNY tự tính, không nhập tay; mọi lệnh dùng chung. Đã có lệnh gửi duyệt thì giữ đúng tỷ giá đã lưu. Phiếu cũ
  // không có Tiền hàng $ (không tính được) thì giữ tỷ giá đã lưu cho tới khi số liệu chứng từ bị sửa.
  const figures = (list) => list.filter(hasVoucher).map(v => [numOrNull(v.usd_rate), numOrNull(v.usd_amount), numOrNull(v.paid_cny)]);
  const savedRate = str(server?.cny_rate);
  const cnyRate = !(canEdit && generalOpen) ? savedRate
    : calcCnyRate(vouchers) || (server && same(figures(vouchers), figures(fromServer(server).vouchers)) ? savedRate : '');

  // ── Phần đã sửa so với bản đang lưu ──
  const changes = () => {
    const base = server ? fromServer(server) : { general: null, vouchers: [], lines: [], images: [] };
    const old = (list, x) => list.find(o => o.id === x.id);
    const d = {
      vouchers: vouchers.filter(v => voucherOpen(v) && (old(base.vouchers, v) ? !same(voucherData(v), voucherData(old(base.vouchers, v))) : hasVoucher(v))).map(voucherData),
      removed_vouchers: base.vouchers.filter(o => !old(vouchers, o)).map(o => o.id),
      lines: lines.filter(l => lineOpen(l) && (old(base.lines, l) ? !same(lineData(l), lineData(old(base.lines, l))) : hasLine(l))).map(lineData),
      removed_lines: base.lines.filter(o => !old(lines, o)).map(o => o.id),
    };
    const g = { ...general, cny_rate: cnyRate };
    if (generalOpen && !same(g, base.general)) {
      d.general = { ...g, cny_rate: numOrNull(cnyRate), note_changed: !!server && general.note !== base.general.note };
    }
    if (!same(images.map(f => f.path), base.images.map(f => f.path))) d.images = images;
    return d;
  };
  const isDirty = (d) => !!(d.general || d.images || d.vouchers.length || d.removed_vouchers.length || d.lines.length || d.removed_lines.length);
  const dirty = server ? isDirty(changes()) : true;

  const save = async () => {
    if (!general.customer_id) { alert('Vui lòng chọn khách hàng trước khi lưu.'); return null; }
    if (!general.request_no.trim()) { alert('Vui lòng nhập Số đề nghị TT trước khi lưu.'); return null; }
    if (!general.request_date) { alert('Vui lòng chọn Ngày làm đề nghị.'); return null; }
    if (!(num(cnyRate) > 0)) { alert('Chưa tính được Tỷ giá CNY. Vui lòng nhập đủ Tỉ giá $, Tiền hàng $ và Đã thu khách (CNY) ở bảng chứng từ.'); return null; }
    if (uploading) { alert('Ảnh đang tải lên, vui lòng đợi xong rồi Lưu.'); return null; }
    const d = changes();
    if (server && !isDirty(d)) return server;
    // Phiếu đã âm từ trước khi có quy định này: vẫn cho Lưu nếu không âm thêm, để còn sửa dần được
    if (conLai < 0 && !(server && conLai >= remainingCny(server.vouchers, server.lines))) { alert(overMessage); return null; }
    if (d.vouchers.length && !generalOpen && !lines.some(l => lineOpen(l) && (!l.isNew || hasLine(l)))) {
      alert('Bạn vừa thêm dòng chứng từ. Hãy thêm lệnh thanh toán cho số tiền này rồi Lưu cùng lúc.'); return null;
    }
    if (!server && !d.vouchers.length && !d.lines.length) { alert('Chưa có dòng chứng từ hoặc lệnh thanh toán nào để lưu.'); return null; }
    const before = server ? [...server.payment_images.map(f => f.path), ...server.lines.map(l => l.qr?.path)] : [];
    const r = await api.hdntSave(id, { base_updated_at: server?.updated_at ?? null, ...d });
    // Chỉ dọn ảnh SAU KHI lưu xong: ảnh cũ vừa bị bỏ + ảnh tải thử nhưng không dùng
    const used = new Set([...r.payment_images.map(f => f.path), ...r.lines.map(l => l.qr?.path)]);
    const unused = [...new Set([...before, ...pendingFiles.current])].filter(p => p && !used.has(p));
    pendingFiles.current = new Set();
    api.removeDnttFiles(unused, HDNT_BUCKET);
    apply(r);
    onSaved?.(r);
    return r;
  };

  // Chạy 1 thao tác: khoá nút trong lúc chờ, báo lỗi dễ hiểu, dữ liệu đang gõ giữ nguyên nếu lỗi
  const run = async (name, fn, errPrefix) => {
    if (busy) return;
    setBusy(name); setFlash('');
    try { await fn(); } catch (e) { alert(errPrefix + e.message); }
    setBusy('');
  };
  const handleSave = () => run('save', async () => { if (await save()) setFlash('✅ Đã lưu.'); }, 'Không lưu được: ');
  const handleSubmitLine = (l) => {
    if (!l.content.trim()) return alert('Lệnh chưa có Nội dung / tài khoản nhận.');
    if (!(num(l.amount) > 0)) return alert('Lệnh chưa có Số tệ.');
    if (conLai < 0) return alert(overMessage);
    if (!confirm('Bạn có chắc chắn muốn gửi dòng lệnh ĐNTT này cho bộ phận kế toán duyệt?')) return;
    run(`submit-${l.id}`, async () => {
      if (!(await save())) return; // lưu cả phiếu trước để database có đúng số đang hiện trên màn hình
      const r = await api.hdntSubmitLine(l.id);
      apply(r);
      onSaved?.(r);
      setFlash(`✅ Đã gửi duyệt lệnh "${l.content.trim()}". Lệnh bị khoá cho tới khi Kế toán phản hồi.`);
    }, 'Chưa gửi duyệt được: ');
  };
  const handleRemoveLine = (l) => {
    if (!l.isNew && !confirm(`Xóa lệnh L${l.line_no} "${l.content}"?\nLệnh chỉ bị xoá hẳn khi bạn bấm Lưu.`)) return;
    if (l.qr) discard([l.qr.path]);
    setLines(rows => rows.filter(r => r.id !== l.id));
  };
  const handleRemoveVoucher = (v) => setVouchers(rows => {
    const next = rows.filter(r => r.id !== v.id);
    return next.length || !generalOpen ? next : [newVoucher()];
  });
  const handleDelete = () => {
    if (!confirm(`Xóa cả phiếu ${server.request_no}? Thao tác không thể hoàn tác.`)) return;
    run('delete', async () => {
      const paths = [...server.payment_images.map(f => f.path), ...server.lines.map(l => l.qr?.path), ...pendingFiles.current].filter(Boolean);
      // Xoá ảnh sau khi phiếu đã xoá xong (ảnh đang được phiếu dùng thì database không cho xoá)
      await api.hdntDeleteRequest(id);
      pendingFiles.current = new Set();
      await api.removeDnttFiles(paths, HDNT_BUCKET);
      onSaved?.({ id, status: null });
      onNew?.();
    }, 'Không xoá được: ');
  };
  const handleReload = () => {
    if (dirty && !confirm('Các thay đổi chưa Lưu sẽ mất. Tải lại phiếu?')) return;
    discard([...pendingFiles.current]);
    setFlash('');
    load();
  };
  const handlePrint = () => {
    const w = window.open('', '_blank');
    if (!w) return alert('Trình duyệt đang chặn cửa sổ bật lên (popup). Cho phép popup cho trang này rồi bấm lại.');
    printInto(w, document.getElementById('dntt-print-zone').innerHTML);
  };

  // ── Ảnh: tải lên ngay khi chọn, chỉ có hiệu lực khi bấm Lưu ──
  const upload = async (kind, files) => {
    setUploading(true);
    const added = [], errors = [];
    for (const f of files) {
      try {
        const up = await api.uploadDnttFile(id, kind, f, HDNT_BUCKET);
        pendingFiles.current.add(up.path);
        added.push(up);
      } catch (e) { errors.push(e.message); }
    }
    setUploading(false);
    if (errors.length) alert(errors.join('\n'));
    return added;
  };
  const addImages = async (files) => { if (files?.length) { const up = await upload('pay', files); setImages(list => [...list, ...up]); } };
  const removeImage = (f) => { setImages(list => list.filter(x => x.path !== f.path)); discard([f.path]); };
  const setQr = async (l, file) => {
    if (!file) return;
    const [qr] = await upload('qr', [file]);
    if (qr) { discard([l.qr?.path]); setL(l.id, 'qr', qr); }
  };
  const removeQr = (l) => { discard([l.qr?.path]); setL(l.id, 'qr', null); };

  // ── Số tổng (CNY) ──
  const phaiThu = lines.reduce((s, l) => s + num(l.amount), 0);
  const daThu = vouchers.reduce((s, v) => s + num(v.paid_cny), 0);
  const chenhLech = daThu - phaiThu;
  // Dòng "Còn lại" dưới bảng lệnh: hết thì ẩn nút thêm lệnh, âm thì không cho Lưu / Gửi duyệt
  const conLai = remainingCny(vouchers, lines);
  const overMessage = `Tổng Số tệ của các lệnh đang vượt ${fmtCny(-conLai)} tệ so với số tệ đã thu của khách. Hãy giảm Số tệ của lệnh${generalOpen ? ' hoặc kiểm tra lại "Đã thu khách"' : ''}.`;
  const conLaiVnd = lineVnd(conLai, cnyRate);
  const vndOf = (l) => (lineOpen(l) || l.amount_vnd == null ? lineVnd(l.amount, cnyRate) : l.amount_vnd);

  if (loading) return <div className="p-8 text-center text-gray-500">⏳ Đang tải phiếu...</div>;
  if (loadErr) return (
    <div className="bg-white border border-gray-200 rounded-xl p-8 text-center text-gray-600">
      <div className="mb-3">Không mở được phiếu: {loadErr}</div>
      <button onClick={load} className="text-blue-600 underline mr-4">Thử lại</button>
      {onClose && <button onClick={onClose} className="text-blue-600 underline">← Quay lại</button>}
    </div>
  );

  const status = server?.status || 'draft';
  const ready = !!general.customer_id;
  const th = 'px-1.5 pb-1 text-left text-xs font-normal text-gray-500 align-bottom';
  const td = 'px-1 py-1 align-middle';
  return (
    <div>
      <div className="flex items-center justify-between mb-2 flex-wrap gap-3 no-print">
        <div className="flex items-center gap-3">
          {onClose && <button onClick={onClose} className="text-gray-500 hover:text-gray-700">← Quay lại</button>}
          <h1 className="text-xl font-bold text-gray-800">🧾 Giấy Đề Nghị Thanh Toán ({DOC_LABEL}){server ? ` #${server.request_no}` : ''}{customerName ? ` — ${customerName}` : ''}</h1>
        </div>
        <div className="flex gap-2">
          {server && onNew && <button onClick={() => { if (!dirty || confirm('Phiếu này còn thay đổi chưa Lưu. Vẫn tạo phiếu mới?')) onNew(); }} disabled={!!busy}
            className="border border-gray-300 text-gray-700 px-4 py-2 rounded-lg text-sm hover:bg-gray-50">+ Tạo phiếu mới</button>}
          {server?.can_delete && <button onClick={handleDelete} disabled={!!busy}
            className="border border-red-200 text-red-600 px-4 py-2 rounded-lg text-sm hover:bg-red-50 disabled:opacity-50">🗑️ Xóa phiếu</button>}
          <button onClick={handlePrint} disabled={!ready}
            className="border border-gray-300 text-gray-700 px-4 py-2 rounded-lg text-sm hover:bg-gray-50 disabled:opacity-50 font-medium">🖨️ In</button>
          <button onClick={handleSave} disabled={!!busy || uploading || !ready || !canEdit || !dirty}
            className="bg-blue-600 text-white px-4 py-2 rounded-lg text-sm hover:bg-blue-700 disabled:opacity-50 font-medium">
            {busy === 'save' ? '⏳ Đang lưu...' : '💾 Lưu'}
          </button>
        </div>
      </div>

      <div className="mb-4 flex items-center gap-2 flex-wrap text-sm no-print">
        <span className="text-gray-500">Trạng thái hợp đồng:</span>
        <span data-testid="hdnt-status" className={`px-2 py-0.5 rounded font-medium ${hdntStatusCls(status)}`}>{hdntStatusLabel(status)}</span>
        {server && <button onClick={handleReload} disabled={!!busy} className="text-xs text-gray-500 hover:text-gray-700 underline">↻ Tải lại phiếu</button>}
        {server && !canEdit && <span className="text-xs text-gray-500">🔒 Bạn chỉ xem được phiếu này.</span>}
        {server && canEdit && !generalOpen && <span className="text-xs text-gray-500">🔒 Đã có lệnh gửi duyệt nên thông tin chung, tỷ giá và bảng chứng từ bị khoá.
          {canAppendVoucher ? ' Khách chuyển tiền thêm thì thêm dòng chứng từ mới trước, rồi thêm lệnh.' : ''}</span>}
        {server && canEdit && dirty && <span className="text-xs text-amber-700">● Có thay đổi chưa Lưu</span>}
        {flash && <span className="text-xs text-emerald-700">{flash}</span>}
      </div>

      <div className="bg-white border border-gray-200 rounded-xl p-6 space-y-5 no-print min-w-0 w-full">
        <div className="grid grid-cols-3 gap-4 items-end">
          {generalOpen ? (
            <SearchableSelect label="Tên xuất hóa đơn" required value={encodeCustomerOptionValue(general.customer_id, branchIndex >= 0 ? branchIndex : null)}
              onChange={pickCustomer} placeholder="-- Chọn khách hàng --" options={buildCustomerOptions(customers)} />
          ) : (
            <div><label className="block text-xs text-gray-500 mb-1">Tên xuất hóa đơn</label>
              <input disabled value={`${general.customer_id} — ${customerName}`} className={field} /></div>
          )}
          {ready && <>
            <div>
              <label className="block text-xs text-gray-500 mb-1">Số đề nghị TT (DDMMYY - Mã khách - STT / Cty bán)</label>
              <input value={general.request_no} disabled={!generalOpen} onChange={e => setG('request_no', e.target.value)} placeholder="Nhập số đề nghị" className={field} />
            </div>
            <div>
              <label className="block text-xs text-gray-500 mb-1">Ngày làm đề nghị</label>
              <input type="date" value={general.request_date} disabled={!generalOpen} onChange={e => setG('request_date', e.target.value)} className={field} />
            </div>
          </>}
        </div>

        {ready && <>
          <div className="grid grid-cols-2 gap-4">
            <div><label className="block text-xs text-gray-500 mb-1">Tên Sale</label>
              <input value={general.sale_name} disabled={!generalOpen} onChange={e => setG('sale_name', e.target.value)} className={field} /></div>
            <div><label className="block text-xs text-gray-500 mb-1">Số điện thoại Sale</label>
              <input value={general.sale_phone} disabled={!generalOpen} onChange={e => setG('sale_phone', e.target.value)} className={field} /></div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-semibold text-gray-600 uppercase">Bảng chứng từ</label>
              {(generalOpen || canAppendVoucher) && <button onClick={() => setVouchers(r => [...r, newVoucher()])} className="text-blue-600 hover:text-blue-800 text-sm">+ Thêm dòng chứng từ</button>}
            </div>
            <table className="w-full table-fixed">
              <thead><tr>
                <th className={`${th} w-[20%]`}>Diễn giải</th><th className={`${th} w-[10%]`}>Tỉ giá $</th><th className={`${th} w-[12%]`}>Tiền hàng $</th>
                <th className={`${th} w-[14%]`}>Tổng tiền Việt</th><th className={`${th} w-[11%]`}>Tỷ giá CNY (tự tính)</th>
                <th className={`${th} w-[14%]`}>CTS phải thu (CNY)</th><th className={`${th} w-[15%]`}>Đã thu khách (CNY)</th><th className="w-[4%]"></th>
              </tr></thead>
              <tbody>
                {vouchers.map(v => {
                  const open = voucherOpen(v);
                  return (
                    <tr key={v.id}>
                      <td className={td}><input value={v.goods_desc} disabled={!open} onChange={e => setV(v.id, 'goods_desc', e.target.value)} className={box} /></td>
                      <td className={td}><fieldset disabled={!open}><MoneyInput value={v.usd_rate} onChange={x => setV(v.id, 'usd_rate', x)} allowDecimal className={`${box} text-right`} /></fieldset></td>
                      <td className={td}><fieldset disabled={!open}><MoneyInput value={v.usd_amount} onChange={x => setV(v.id, 'usd_amount', x)} allowDecimal className={`${box} text-right`} /></fieldset></td>
                      <td className={td}><div className={calc} title="Tự tính = Tỉ giá $ × Tiền hàng $">{fmtNum(num(v.usd_rate) * num(v.usd_amount))}</div></td>
                      {/* Cả hợp đồng dùng 1 tỷ giá CNY (BA chốt 2A) nên mọi dòng hiện cùng một số */}
                      <td className={td}><div className={calc} data-testid="hdnt-ty-gia" title="Tự tính = Tổng tiền Việt ÷ Đã thu khách (CNY). Nhiều dòng chứng từ thì lấy tổng chia tổng">{fmtRate(cnyRate) || '—'}</div></td>
                      <td className={td}><div className={calc} title="Tự tính = tổng Số tệ của các lệnh">{fmtCny(phaiThu)}</div></td>
                      <td className={td}><fieldset disabled={!open}><MoneyInput value={v.paid_cny} onChange={x => setV(v.id, 'paid_cny', x)} allowDecimal maxDecimals={2} className={`${box} text-right`} /></fieldset></td>
                      <td className={`${td} text-center`}>{open && <button onClick={() => handleRemoveVoucher(v)} title="Bỏ dòng chứng từ này" className="text-red-500 hover:text-red-700 text-sm">✕</button>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="text-xs text-gray-400 mt-2">
              I - Tổng phải thu: <b>{fmtCny(phaiThu)}</b> &nbsp;|&nbsp; II - Tổng thu khách: <b>{fmtCny(daThu)}</b> &nbsp;|&nbsp; III - Chênh lệch: <b>{fmtCny(chenhLech)}</b>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-semibold text-gray-600 uppercase">Thanh toán ngoại tệ cho khách — mỗi dòng là 1 lệnh, gửi duyệt riêng từng lệnh</label>
              {canEdit && (conLai > 0
                ? <button onClick={() => setLines(r => [...r, newLine()])} className="text-blue-600 hover:text-blue-800 text-sm">+ Thêm lệnh</button>
                : <span className="text-xs text-gray-400">{daThu > 0 ? 'Đã hết số tệ còn lại' : 'Nhập "Đã thu khách" trước để thêm lệnh'}</span>)}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full table-fixed min-w-[1080px]">
                <thead><tr>
                  <th className={`${th} w-[13%]`}>Trạng thái duyệt lệnh</th><th className={`${th} w-[18%]`}>Nội dung / tài khoản nhận <span className="text-red-500">*</span></th>
                  <th className={`${th} w-[11%]`}>Tên chủ TK</th><th className={`${th} w-[12%]`}>STK</th><th className={`${th} w-[8%]`}>Mã QR</th>
                  <th className={`${th} w-[7%]`}>Tỷ giá</th><th className={`${th} w-[10%]`}>Số tệ <span className="text-red-500">*</span></th>
                  <th className={`${th} w-[10%]`}>Thành tiền (tự tính)</th><th className="w-[11%]"></th>
                </tr></thead>
                <tbody>
                  {lines.length === 0 && <tr><td colSpan={9} className="text-sm text-gray-400 py-2">Chưa có lệnh nào.</td></tr>}
                  {lines.map(l => {
                    const open = lineOpen(l);
                    const paid = l.status === 'paid';
                    return (
                      <tr key={l.id} data-line={l.line_no || 'new'} className={paid ? 'bg-gray-100 opacity-60' : ''}>
                        <td className={td}>
                          <div className="flex items-center gap-1 flex-wrap">
                            {l.line_no && <span className="text-xs text-gray-400" title="Thứ tự lệnh trong hợp đồng">L{l.line_no}</span>}
                            <span className={`px-1.5 py-0.5 rounded text-xs font-medium ${dnttStatusCls(l.status)}`}>{dnttStatusLabel(l.status)}</span>
                          </div>
                          {paid && l.paid_date && <div className="text-[11px] text-gray-500">{fmtDateOnlyVN(l.paid_date)}</div>}
                        </td>
                        <td className={td}><input value={l.content} disabled={!open} onChange={e => setL(l.id, 'content', e.target.value)} className={box} title={l.content} /></td>
                        <td className={td}><input value={l.account_name} disabled={!open} onChange={e => setL(l.id, 'account_name', e.target.value)} className={box} /></td>
                        <td className={td}><input value={l.account_no} disabled={!open} onChange={e => setL(l.id, 'account_no', e.target.value)} inputMode="numeric" className={box} /></td>
                        <td className={td}>
                          <div className="text-xs flex items-center gap-1 min-w-0">
                            {l.qr ? <>
                              <DnttThumb file={l.qr} bucket={HDNT_BUCKET} className="h-14 w-14" onOpen={setPreview} />
                              {open && <button onClick={() => removeQr(l)} className="text-red-400 hover:text-red-600" title="Bỏ ảnh QR">✕</button>}
                            </> : open && (
                              <PasteZone disabled={uploading} onFiles={fs => setQr(l, fs[0])} className="w-full px-1 py-0.5 text-center leading-tight"
                                title="Bấm vào ô này rồi Ctrl+V để dán ảnh QR, hoặc kéo thả ảnh vào">
                                {uploading ? <span className="text-gray-400">...</span> : <>
                                  <div className="text-gray-500 whitespace-nowrap"><span className="group-focus:hidden">📋 Dán</span><span className="hidden group-focus:inline text-blue-700 font-medium">Ctrl+V</span></div>
                                  <label className="text-blue-600 hover:underline cursor-pointer whitespace-nowrap" onClick={e => e.stopPropagation()}>
                                    + Chọn
                                    <input type="file" accept="image/*" className="hidden" onChange={e => { setQr(l, e.target.files?.[0]); e.target.value = ''; }} />
                                  </label>
                                </>}
                              </PasteZone>
                            )}
                          </div>
                        </td>
                        <td className={td}><div className={calc} title="Tự lấy từ Tỷ giá CNY ở bảng chứng từ">{fmtRate(cnyRate)}</div></td>
                        <td className={td}><fieldset disabled={!open}><MoneyInput value={l.amount} onChange={x => setL(l.id, 'amount', x)} allowDecimal className={`${box} text-right ${open && conLai < 0 && num(l.amount) > 0 ? '!border-red-500' : ''}`} /></fieldset></td>
                        <td className={td}><div className={calc} title="Số tệ × Tỷ giá CNY (VNĐ)">{fmtNum(vndOf(l))}</div></td>
                        <td className={`${td} whitespace-nowrap text-right`}>
                          {open && <>
                            <button onClick={() => handleRemoveLine(l)} disabled={!!busy} className="px-2 py-1 rounded text-xs border border-red-200 text-red-600 hover:bg-red-50 disabled:opacity-50 mr-1">Xóa</button>
                            <button onClick={() => handleSubmitLine(l)} disabled={!!busy || uploading} className="px-2 py-1 rounded text-xs bg-green-600 text-white hover:bg-green-700 disabled:opacity-50">
                              {busy === `submit-${l.id}` ? '⏳' : 'Gửi duyệt'}</button>
                          </>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr data-testid="hdnt-con-lai" className="font-semibold">
                    <td colSpan={5} className="px-2 pt-2 pb-1 text-sm text-right text-gray-700">Còn lại</td>
                    <td className={`${td} pt-2`}><div className={calc}>{fmtRate(cnyRate) || '0'}</div></td>
                    <td className={`${td} pt-2`}><div className={`${calc} ${conLai < 0 ? '!text-red-600' : ''}`} title="Tổng Đã thu khách (bảng chứng từ) − Tổng Số tệ của các lệnh">{fmtCny(conLai)}</div></td>
                    <td className={`${td} pt-2`}><div className={`${calc} ${conLai < 0 ? '!text-red-600' : ''}`} title="Số tệ còn lại × Tỷ giá CNY (VNĐ)">{fmtNum(conLaiVnd)}</div></td>
                    <td></td>
                  </tr>
                  {conLai < 0 && <tr><td colSpan={9} data-testid="hdnt-vuot" className="px-2 pt-1 text-sm text-right text-red-600">⚠️ {overMessage}</td></tr>}
                </tfoot>
              </table>
            </div>
          </div>

          <div>
            <label className="block text-xs text-gray-500 mb-1">Ghi chú</label>
            <input value={general.note} disabled={!generalOpen} onChange={e => setG('note', e.target.value)} className={field} />
          </div>

          <div>
            <label className="block text-xs text-gray-500 mb-1">Ảnh thanh toán (không bắt buộc, được nhiều ảnh; bấm vào ảnh để phóng to)</label>
            <div className="flex items-start gap-3 flex-wrap">
              {images.map((f, i) => (
                <div key={f.path} className="relative w-36 border border-gray-200 rounded-lg p-1 bg-gray-50">
                  <DnttThumb file={f} bucket={HDNT_BUCKET} className="h-32 w-full" onOpen={setPreview} />
                  <div className="text-[11px] text-gray-500 truncate mt-0.5 px-0.5" title={f.name || ''}>{f.name || `Ảnh ${i + 1}`}</div>
                  {imageOpen(f) && <button onClick={() => removeImage(f)} className="absolute top-1 right-1 bg-white/90 rounded-full w-5 h-5 text-xs text-red-500 hover:text-red-700 shadow" title="Bỏ ảnh này">✕</button>}
                </div>
              ))}
              {images.length === 0 && !generalOpen && !canAppend && <span className="text-xs text-gray-400">Không có ảnh</span>}
              {(generalOpen || canAppend) && (
                <PasteZone multiple disabled={uploading} onFiles={addImages} className="w-36 h-[164px] p-2 flex flex-col items-center justify-center text-center text-xs gap-1.5"
                  title="Bấm vào ô này rồi Ctrl+V để dán ảnh, hoặc kéo thả ảnh vào">
                  {uploading ? <span className="text-gray-500">⏳ Đang tải ảnh...</span> : <>
                    <span className="text-2xl">📋</span>
                    <span className="text-gray-500 group-focus:hidden">Bấm vào đây rồi <b>Ctrl+V</b> để dán ảnh, hoặc kéo thả ảnh vào</span>
                    <span className="hidden group-focus:inline text-blue-700 font-medium">Nhấn Ctrl+V để dán ảnh</span>
                    <label className="text-sm text-blue-600 hover:underline cursor-pointer" onClick={e => e.stopPropagation()}>
                      + Chọn ảnh
                      <input type="file" accept="image/*" multiple className="hidden" onChange={e => { addImages([...(e.target.files || [])]); e.target.value = ''; }} />
                    </label>
                  </>}
                </PasteZone>
              )}
            </div>
          </div>
        </>}
      </div>

      {ready && (
        <PaymentRequestPaper isFx docLabel={DOC_LABEL} requestNo={general.request_no} requestDate={general.request_date} customerId={general.customer_id}
          customerName={customerName} saleName={general.sale_name} salePhone={general.sale_phone} note={general.note}
          voucherRows={vouchers.filter(hasVoucher).map(v => ({ dienGiai: v.goods_desc, tyGiaRow: v.usd_rate, tienHangRow: v.usd_amount, daThuKhach: v.paid_cny }))}
          fxRows={lines.filter(hasLine).map(l => ({ noiDung: l.content, tyGia: cnyRate, tyGiaText: fmtRate(cnyRate), soTe: l.amount }))}
          ctsPhaiThuFor={() => phaiThu} totalPhaiThu={phaiThu} totalThuKhach={daThu} chenhLech={chenhLech}
          phaiThuKhach={chenhLech < 0 ? -chenhLech : 0} phaiTraKhach={chenhLech > 0 ? -chenhLech : 0}
          totalTienChuyen={lines.reduce((s, l) => s + vndOf(l), 0)} soTienBangChu={cnyToWords(phaiThu || chenhLech)} />
      )}

      {server && server.history.length > 0 && (
        <div className="bg-white border border-gray-200 rounded-xl p-6 mt-6 no-print" data-testid="hdnt-history">
          <h2 className="text-sm font-semibold text-gray-700 uppercase mb-3">🕘 Lịch sử duyệt</h2>
          <ul className="space-y-1.5 text-sm">
            {server.history.map(h => (
              <li key={h.id} className="text-gray-700">
                <span className="text-gray-500 font-mono text-xs">{fmtDateTimeVN(h.created_at)}</span>{' '}
                <b>{h.actor_name || '—'}</b>, {HDNT_ACTION_LABEL[h.action] || h.action}
                {h.line_no ? ` L${h.line_no}` : ''}{h.content ? ` "${h.content}"` : ''}
                {h.amount_vnd != null ? `, ${fmtNum(h.amount_vnd)} đ` : ''}
                {h.note ? <span className="text-gray-600">, Note: <i className="whitespace-pre-wrap">{h.note}</i></span> : ''}
              </li>
            ))}
          </ul>
        </div>
      )}
      {preview && <ImagePreview image={preview} onClose={() => setPreview(null)} />}
    </div>
  );
};
