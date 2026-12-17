// File: src/pages/DnttApprovalPage.jsx
// Thanh toán hộ → Duyệt ĐNTT: tab "Duyệt ĐNTT" (KT1/KT2/KT3 phản hồi, KT3 ghi nhận thanh toán, xuất Excel)
// và tab "Công nợ khách hàng" (xem + import). Mọi quyền được database kiểm tra lại (hàm dntt_*), nút trên màn
// hình chỉ để dễ dùng.
import { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { api } from '../lib/api';
import { fmtNum } from '../helpers';
import { SearchableSelect } from '../components/SearchableSelect';
import { Pagination } from '../components/Pagination';
import { buildSellerOptions } from '../utils/sellerOptions';
import {
  DNTT_STATUSES, dnttStatusLabel, dnttStatusCls, LEVEL_FOR_STATUS, fmtDateTimeVN, fmtDateOnlyVN, localDateISO,
  decisionLabel, DEBT_TEMPLATE_HEADERS, DEBT_FIELDS, analyzeDebtRows,
} from '../utils/dntt';

const money = (v) => (v === null || v === undefined || v === '' ? '' : fmtNum(v));
const APPROVAL_STATUSES = DNTT_STATUSES.filter(s => s.value !== 'draft');

const Modal = ({ title, children, onClose, wide }) => (
  <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4" onMouseDown={onClose}>
    <div className={`bg-white rounded-xl shadow-xl w-full ${wide ? 'max-w-3xl' : 'max-w-md'} max-h-[90vh] flex flex-col`} onMouseDown={e => e.stopPropagation()}>
      <div className="px-5 py-3 border-b border-gray-200 flex items-center justify-between">
        <h3 className="font-bold text-gray-800">{title}</h3>
        <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-xl leading-none">×</button>
      </div>
      <div className="p-5 overflow-y-auto">{children}</div>
    </div>
  </div>
);

// Popup KTn phản hồi — dùng chung cho 1 hoặc nhiều ĐNTT
const RespondModal = ({ level, rows, onClose, onDone }) => {
  const [decision, setDecision] = useState('approve');
  // Lần phản hồi trước của cùng cấp: điền sẵn Note cũ, sửa được
  const [notes, setNotes] = useState(() => Object.fromEntries(rows.map(r => [r.id, r[`kt${level}_note`] || ''])));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const missing = decision === 'reject' ? rows.filter(r => !notes[r.id]?.trim()) : [];
  const confirm = async () => {
    if (missing.length) { setErr(`Từ chối bắt buộc nhập Note cho từng ĐNTT (còn ${missing.length} ĐNTT chưa có Note).`); return; }
    setBusy(true); setErr('');
    try {
      const res = await api.dnttRespond(rows.map(r => r.id), level, decision, notes);
      // ĐNTT không còn chờ cấp này (vd. người cùng cấp đã phản hồi trước) bị bỏ qua, các ĐNTT khác vẫn cập nhật (BA chốt Q24)
      const skipped = res?.skipped || [];
      if (skipped.length) {
        const noOf = (x) => x.request_no || rows.find(r => r.id === x.id)?.request_no || '(không rõ số)';
        alert(`Đã ${decision === 'reject' ? 'từ chối' : 'duyệt'} ${res.updated} ĐNTT. Bỏ qua ${skipped.length} ĐNTT:\n`
          + skipped.map(x => `• ${noOf(x)}: ${x.reason}`).join('\n'));
      }
      onDone();
    } catch (e) { setErr(e.message); setBusy(false); }
  };
  return (
    <Modal title={`KT${level} phản hồi`} onClose={busy ? () => {} : onClose} wide>
      <div className="flex items-center gap-6 mb-4 text-sm">
        <span className="font-medium text-gray-700">Quyết định:</span>
        <label className="flex items-center gap-1.5"><input type="radio" checked={decision === 'approve'} onChange={() => setDecision('approve')} /> Duyệt</label>
        <label className="flex items-center gap-1.5"><input type="radio" checked={decision === 'reject'} onChange={() => setDecision('reject')} /> Từ chối</label>
      </div>
      <table className="w-full text-sm border-collapse">
        <thead><tr className="bg-gray-50 text-xs text-gray-600 uppercase">
          <th className="border border-gray-200 px-2 py-1.5 w-12">STT</th>
          <th className="border border-gray-200 px-2 py-1.5 text-left w-56">Số ĐNTT</th>
          <th className="border border-gray-200 px-2 py-1.5 text-left">Note{decision === 'reject' && <span className="text-red-500"> *</span>}</th>
        </tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.id}>
              <td className="border border-gray-200 px-2 py-1 text-center">{i + 1}</td>
              <td className="border border-gray-200 px-2 py-1">{r.request_no}</td>
              <td className="border border-gray-200 p-1">
                <textarea rows={2} value={notes[r.id]} onChange={e => setNotes(n => ({ ...n, [r.id]: e.target.value }))}
                  className={`w-full border rounded px-2 py-1 text-sm ${decision === 'reject' && !notes[r.id]?.trim() ? 'border-red-300 bg-red-50/40' : 'border-gray-200'}`} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {err && <div className="mt-3 text-sm text-red-600">{err}</div>}
      <div className="flex justify-end gap-2 mt-4">
        <button onClick={onClose} disabled={busy} className="px-4 py-2 rounded-lg text-sm border border-gray-300 hover:bg-gray-50">Hủy</button>
        <button onClick={confirm} disabled={busy} className="px-4 py-2 rounded-lg text-sm bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50">
          {busy ? '⏳ Đang lưu...' : 'Quyết định'}
        </button>
      </div>
    </Modal>
  );
};

const PayModal = ({ row, onClose, onDone }) => {
  const [date, setDate] = useState(localDateISO());
  const [step, setStep] = useState('date');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const confirm = async () => {
    setBusy(true); setErr('');
    try { await api.dnttMarkPaid(row.id, date); onDone(); }
    catch (e) { setErr(e.message); setBusy(false); }
  };
  return (
    <Modal title={`Thanh toán — ĐNTT ${row.request_no || ''}`} onClose={busy ? () => {} : onClose}>
      {step === 'date' ? (
        <>
          <label className="block text-xs text-gray-500 mb-1">Ngày thanh toán</label>
          <input type="date" value={date} onChange={e => setDate(e.target.value)} className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" />
          <div className="flex justify-end gap-2 mt-4">
            <button onClick={onClose} className="px-4 py-2 rounded-lg text-sm border border-gray-300 hover:bg-gray-50">Hủy</button>
            <button onClick={() => date ? setStep('confirm') : setErr('Vui lòng chọn ngày thanh toán.')} className="px-4 py-2 rounded-lg text-sm bg-emerald-600 text-white hover:bg-emerald-700">Tiếp tục</button>
          </div>
        </>
      ) : (
        <>
          <p className="text-sm text-gray-800">ĐNTT này sẽ được ghi nhận Đã thanh toán. Bạn có chắc chắn?</p>
          <p className="text-xs text-gray-500 mt-1">Ngày thanh toán: {fmtDateOnlyVN(date)}</p>
          <div className="flex justify-end gap-2 mt-4">
            <button onClick={onClose} disabled={busy} className="px-4 py-2 rounded-lg text-sm border border-gray-300 hover:bg-gray-50">Hủy</button>
            <button onClick={confirm} disabled={busy} className="px-4 py-2 rounded-lg text-sm bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50">
              {busy ? '⏳ Đang lưu...' : 'Đồng ý'}
            </button>
          </div>
        </>
      )}
      {err && <div className="mt-3 text-sm text-red-600">{err}</div>}
    </Modal>
  );
};

// ───────── Tab Duyệt ĐNTT ─────────
const ApprovalTab = ({ profile, isAdmin, customers, sellers, onOpenRequest }) => {
  const [flow, setFlow] = useState({ kt1: [], kt2: [], kt3: [] });
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState('');
  const [reqNo, setReqNo] = useState('');
  const [createdDate, setCreatedDate] = useState(localDateISO());
  const [sellerId, setSellerId] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [saleId, setSaleId] = useState('');
  const [status, setStatus] = useState('');
  // Lọc Ngày thanh toán theo khoảng Từ – Đến, mặc định hôm nay (BA chốt Q09). Lưu ý: khi đang lọc, ĐNTT chưa thanh toán
  // (chưa có ngày TT) bị ẩn — bấm "Bỏ" để xem ĐNTT đang chờ duyệt.
  const [paidFrom, setPaidFrom] = useState(localDateISO());
  const [paidTo, setPaidTo] = useState(localDateISO());
  const [selected, setSelected] = useState(new Set());
  const [respond, setRespond] = useState(null); // { level, rows }
  const [paying, setPaying] = useState(null);
  const [viewNote, setViewNote] = useState(null); // { level, row }
  const [exporting, setExporting] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const myLevels = useMemo(() => (isAdmin ? [1, 2, 3].filter(l => (flow[`kt${l}`] || []).includes(profile?.id)) : []), [flow, isAdmin, profile]);
  const isKT3 = myLevels.includes(3);

  useEffect(() => { api.getDnttApprovalFlow().then(setFlow).catch(() => {}); }, [reloadKey]);
  useEffect(() => {
    let cancelled = false;
    setLoading(true); setLoadErr('');
    api.dnttApprovalList(createdDate)
      .then(r => { if (!cancelled) { setRows(r); setSelected(new Set()); } })
      .catch(e => { if (!cancelled) setLoadErr(e.message); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [createdDate, reloadKey]);
  const reload = () => setReloadKey(k => k + 1);

  const filtered = rows.filter(r =>
    (!reqNo.trim() || (r.request_no || '').toLowerCase().includes(reqNo.trim().toLowerCase()))
    && (!sellerId || r.seller_id === sellerId)
    && (!customerId || r.customer_id === customerId)
    && (!saleId || r.created_by === saleId)
    && (!status || r.status === status)
    && (!paidFrom || (r.paid_date && String(r.paid_date).slice(0, 10) >= paidFrom))
    && (!paidTo || (r.paid_date && String(r.paid_date).slice(0, 10) <= paidTo)));

  // Cấp mà người dùng có thể phản hồi cho 1 dòng (null nếu không)
  const levelFor = (r) => { const l = LEVEL_FOR_STATUS[r.status]; return l && myLevels.includes(l) ? l : null; };
  const selectedRows = filtered.filter(r => selected.has(r.id));
  const selectedLevel = selectedRows.length ? levelFor(selectedRows[0]) : null;
  // Mỗi dòng xét theo cấp đang chờ của ĐNTT (cấp thấp nhất chưa duyệt). Người có quyền nhiều cấp chỉ tick được các dòng
  // cùng cấp với dòng tick đầu tiên (BA chốt Q05).
  const canTick = (r) => { const l = levelFor(r); return !!l && (!selectedLevel || l === selectedLevel); };
  const toggle = (id) => setSelected(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

  const customerOptions = useMemo(() => Object.entries(customers).map(([id, c]) => ({ value: id, label: `${id} — ${c.companyName || ''}` })), [customers]);
  const saleOptions = useMemo(() => {
    const m = new Map();
    rows.forEach(r => { if (r.created_by && !m.has(r.created_by)) m.set(r.created_by, `${r.sale_code ? r.sale_code + ' — ' : ''}${r.sale_name || ''}`); });
    return [...m.entries()].map(([value, label]) => ({ value, label }));
  }, [rows]);
  const sellerOptions = buildSellerOptions(sellers);

  const doExportList = async () => {
    setExporting('list');
    try { const { exportApprovalList } = await import('../utils/dnttExport'); await exportApprovalList(filtered); }
    catch (e) { alert('Không xuất được file: ' + e.message); }
    setExporting('');
  };
  const doExportWorkshop = async () => {
    const ids = (selectedRows.length ? selectedRows : filtered).map(r => r.id);
    if (!ids.length) return alert('Không có ĐNTT nào để xuất.');
    setExporting('workshop');
    try {
      const lines = await api.dnttFxLines(ids);
      if (!lines.length) { alert('Các ĐNTT đã chọn không có dòng thanh toán ngoại tệ nào.'); return; }
      const { exportWorkshopAccounts } = await import('../utils/dnttExport');
      const { failed } = await exportWorkshopAccounts(lines, api.downloadDnttFile);
      if (failed.length) alert(`Đã xuất file nhưng ${failed.length} ảnh QR không tải được:\n${failed.join('\n')}`);
    } catch (e) { alert('Không xuất được file: ' + e.message); }
    finally { setExporting(''); }
  };

  const th = 'px-2 py-2 border-r border-b border-gray-200 font-medium text-left whitespace-nowrap';
  const td = 'px-2 py-1.5 border-r border-b border-gray-100 whitespace-nowrap';
  const groups = [
    { label: '', span: 1 }, { label: 'Thông tin ĐNTT', span: 9, cls: 'bg-sky-100 text-sky-900' },
    { label: 'Công nợ khách hàng', span: 4, cls: 'bg-amber-100 text-amber-900' },
    { label: 'Kế toán 1', span: 4, cls: 'bg-indigo-100 text-indigo-900' }, { label: 'Kế toán 2', span: 4, cls: 'bg-violet-100 text-violet-900' },
    { label: 'Kế toán 3', span: 4, cls: 'bg-fuchsia-100 text-fuchsia-900' }, { label: 'Thanh toán', span: 1, cls: 'bg-emerald-100 text-emerald-900' },
  ];
  const levelCells = (r, l) => {
    const active = levelFor(r) === l;
    const name = r[`kt${l}_by_name`];
    const note = r[`kt${l}_note`];
    return [
      <td key={`a${l}`} className={td}>
        <button disabled={!active} onClick={() => setRespond({ level: l, rows: [r] })}
          className={`px-2 py-1 rounded text-xs font-medium ${active ? 'bg-blue-600 text-white hover:bg-blue-700' : 'bg-gray-100 text-gray-400 cursor-not-allowed'}`}>
          Phản hồi
        </button>
      </td>,
      <td key={`b${l}`} className={td}>{name ? <>{name} — <span className={r[`kt${l}_decision`] === 'reject' ? 'text-red-600' : 'text-emerald-700'}>{decisionLabel(r[`kt${l}_decision`])}</span></> : ''}</td>,
      <td key={`c${l}`} className={td}>{fmtDateTimeVN(r[`kt${l}_at`])}</td>,
      <td key={`d${l}`} className={`${td} max-w-[180px]`}>
        {note ? <button onClick={() => setViewNote({ level: l, row: r })} className="text-blue-600 hover:underline truncate block max-w-[170px] text-left" title="Bấm để xem">{note}</button> : ''}
      </td>,
    ];
  };

  return (
    <div>
      <div className="flex items-end gap-3 flex-wrap mb-3">
        <div>
          <label className="block text-xs text-gray-500 mb-1">Số ĐNTT</label>
          <input value={reqNo} onChange={e => setReqNo(e.target.value)} placeholder="🔍 Nhập số ĐNTT" className="border border-gray-300 rounded-lg px-3 py-2 text-sm w-48" />
        </div>
        <div>
          <label className="block text-xs text-gray-500 mb-1">Ngày tạo ĐNTT</label>
          <div className="flex items-center gap-1">
            <input type="date" value={createdDate} onChange={e => setCreatedDate(e.target.value)} className="border border-gray-300 rounded-lg px-3 py-2 text-sm" />
            {createdDate && <button onClick={() => setCreatedDate('')} className="text-xs text-gray-400 hover:text-gray-600 underline" title="Xem mọi ngày">Mọi ngày</button>}
          </div>
        </div>
        <div className="w-56"><SearchableSelect label="Công ty bán" value={sellerId} onChange={setSellerId} placeholder="-- Tất cả --" options={[{ value: '', label: '-- Tất cả --' }, ...sellerOptions]} /></div>
        <div className="w-56"><SearchableSelect label="Khách hàng" value={customerId} onChange={setCustomerId} placeholder="-- Tất cả --" options={[{ value: '', label: '-- Tất cả --' }, ...customerOptions]} /></div>
        <div className="w-52"><SearchableSelect label="Sale" value={saleId} onChange={setSaleId} placeholder="-- Tất cả --" options={[{ value: '', label: '-- Tất cả --' }, ...saleOptions]} /></div>
        <div>
          <label className="block text-xs text-gray-500 mb-1">Trạng thái duyệt</label>
          <select value={status} onChange={e => setStatus(e.target.value)} className="border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white">
            <option value="">-- Tất cả --</option>
            {APPROVAL_STATUSES.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-xs text-gray-500 mb-1">Ngày thanh toán (từ – đến)</label>
          <div className="flex items-center gap-1">
            <input type="date" value={paidFrom} max={paidTo || undefined} onChange={e => setPaidFrom(e.target.value)} title="Từ ngày" className="border border-gray-300 rounded-lg px-3 py-2 text-sm" />
            <span className="text-gray-400">–</span>
            <input type="date" value={paidTo} min={paidFrom || undefined} onChange={e => setPaidTo(e.target.value)} title="Đến ngày" className="border border-gray-300 rounded-lg px-3 py-2 text-sm" />
            {(paidFrom || paidTo) && <button onClick={() => { setPaidFrom(''); setPaidTo(''); }} className="text-xs text-gray-400 hover:text-gray-600 underline">Bỏ</button>}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 mb-3 flex-wrap">
        {selectedRows.length > 0 && selectedLevel && (
          <button onClick={() => setRespond({ level: selectedLevel, rows: selectedRows })}
            className="bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-blue-700">
            ✅ Duyệt / từ chối hàng loạt ({selectedRows.length})
          </button>
        )}
        {isKT3 && (
          <>
            <button onClick={doExportList} disabled={!!exporting} className="bg-emerald-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-emerald-700 disabled:opacity-50">
              {exporting === 'list' ? '⏳ Đang xuất...' : '📥 Xuất danh sách ĐNTT'}
            </button>
            <button onClick={doExportWorkshop} disabled={!!exporting} className="bg-teal-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-teal-700 disabled:opacity-50"
              title="Mỗi dòng ngoại tệ 1 dòng Excel. Đang tick ĐNTT nào thì chỉ xuất các ĐNTT đó, không tick thì xuất theo bộ lọc.">
              {exporting === 'workshop' ? '⏳ Đang xuất...' : `📥 Xuất thông tin tài khoản xưởng${selectedRows.length ? ` (${selectedRows.length} đã chọn)` : ''}`}
            </button>
          </>
        )}
        <button onClick={reload} className="text-sm text-gray-500 hover:text-gray-700 underline">↻ Tải lại</button>
        <span className="text-xs text-gray-400">{loading ? 'Đang tải...' : `${filtered.length} ĐNTT`}</span>
        {!myLevels.length && <span className="text-xs text-gray-400">Bạn chỉ xem — không thuộc cấp duyệt nào.</span>}
      </div>
      {loadErr && <div className="mb-3 text-sm text-red-600">Không tải được danh sách: {loadErr}</div>}

      <div className="bg-white border border-gray-200 rounded-lg overflow-auto" style={{ maxHeight: '70vh' }}>
        <table className="text-sm border-collapse">
          <thead className="sticky top-0 z-10">
            <tr className="text-xs uppercase">
              {groups.map((g, i) => <th key={i} colSpan={g.span} className={`px-2 py-1.5 border-r-2 border-b border-gray-300 text-center font-semibold ${g.cls || 'bg-gray-100'}`}>{g.label}</th>)}
            </tr>
            <tr className="bg-gray-50 text-gray-600 text-xs">
              <th className={th}></th>
              {['STT', 'Số ĐNTT', 'Ngày tạo', 'Mã KH', 'CTS phải thu', 'Đã thu', 'Chênh lệch', 'Ngày TT', 'Trạng thái duyệt',
                'Số nợ', 'Nợ quá hạn', 'Công nợ thuế LUZ', 'Công nợ thuế CTS',
                ...[1, 2, 3].flatMap(l => [`Thao tác KT${l}`, 'KT thực hiện', 'Thời gian', 'Note']), 'Thanh toán'].map((h, i) => <th key={i} className={th}>{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {!loading && filtered.length === 0 && (
              <tr><td colSpan={27} className="px-4 py-8 text-center text-gray-400">Không có ĐNTT nào phù hợp bộ lọc
                {createdDate ? ' (đang lọc theo Ngày tạo — bấm "Mọi ngày" để xem tất cả)' : ''}
                {(paidFrom || paidTo) ? ' (đang lọc theo Ngày thanh toán, ĐNTT chưa thanh toán bị ẩn — bấm "Bỏ" cạnh Ngày thanh toán)' : ''}.</td></tr>
            )}
            {filtered.map((r, i) => (
              <tr key={r.id} className="hover:bg-gray-50">
                <td className={td}><input type="checkbox" disabled={!canTick(r)} checked={selected.has(r.id)} onChange={() => toggle(r.id)} /></td>
                <td className={`${td} text-center`}>{i + 1}</td>
                <td className={td}><button onClick={() => onOpenRequest?.(r)} className="text-blue-600 hover:underline font-medium" title="Mở chi tiết ĐNTT">{r.request_no || '—'}</button></td>
                <td className={td}>{fmtDateOnlyVN(r.created_at)}</td>
                <td className={td} title={r.customer_name || ''}>{r.customer_id}</td>
                <td className={`${td} text-right`}>{money(r.cts_phai_thu)}</td>
                <td className={`${td} text-right`}>{money(r.da_thu)}</td>
                <td className={`${td} text-right`}>{money(r.chenh_lech)}</td>
                <td className={td}>{fmtDateOnlyVN(r.paid_date)}</td>
                <td className={td}><span className={`px-2 py-0.5 rounded text-xs font-medium ${dnttStatusCls(r.status)}`}>{dnttStatusLabel(r.status)}</span></td>
                <td className={`${td} text-right`}>{money(r.debt_total)}</td>
                <td className={`${td} text-right`}>{money(r.debt_overdue)}</td>
                <td className={`${td} text-right`}>{money(r.tax_debt_luz)}</td>
                <td className={`${td} text-right`}>{money(r.tax_debt_cts)}</td>
                {levelCells(r, 1)}{levelCells(r, 2)}{levelCells(r, 3)}
                <td className={td}>
                  {(() => {
                    const can = isKT3 && r.status === 'kt3';
                    return (
                      <button disabled={!can} onClick={() => setPaying(r)}
                        className={`px-2 py-1 rounded text-xs font-medium ${can ? 'bg-emerald-600 text-white hover:bg-emerald-700' : 'bg-gray-100 text-gray-400 cursor-not-allowed'}`}>
                        {r.status === 'paid' ? 'Đã TT' : 'Thanh toán'}
                      </button>
                    );
                  })()}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {respond && <RespondModal level={respond.level} rows={respond.rows} onClose={() => setRespond(null)} onDone={() => { setRespond(null); setSelected(new Set()); reload(); }} />}
      {paying && <PayModal row={paying} onClose={() => setPaying(null)} onDone={() => { setPaying(null); reload(); }} />}
      {viewNote && (
        <Modal title={`Note KT${viewNote.level} — ĐNTT ${viewNote.row.request_no || ''}`} onClose={() => setViewNote(null)}>
          <div className="text-xs text-gray-500 mb-2">{viewNote.row[`kt${viewNote.level}_by_name`]} — {decisionLabel(viewNote.row[`kt${viewNote.level}_decision`])} — {fmtDateTimeVN(viewNote.row[`kt${viewNote.level}_at`])}</div>
          <div className="text-sm text-gray-800 whitespace-pre-wrap border border-gray-100 bg-gray-50 rounded-lg p-3">{viewNote.row[`kt${viewNote.level}_note`]}</div>
        </Modal>
      )}
    </div>
  );
};

// ───────── Tab Công nợ khách hàng ─────────
const ImportDebtModal = ({ customers, onClose, onDone }) => {
  const [fileName, setFileName] = useState('');
  const [analysis, setAnalysis] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const downloadTemplate = () => {
    const ws = XLSX.utils.aoa_to_sheet([DEBT_TEMPLATE_HEADERS]);
    ws['!cols'] = DEBT_TEMPLATE_HEADERS.map(() => ({ wch: 18 }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Cong no');
    XLSX.writeFile(wb, 'Mau_import_cong_no_khach_hang.xlsx');
  };
  const onFile = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setFileName(f.name); setMsg(''); setAnalysis(null);
    try {
      const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' });
      const aoa = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: null });
      setAnalysis(analyzeDebtRows(aoa.slice(1), new Set(Object.keys(customers))));
    } catch (err) { setMsg('Không đọc được file: ' + err.message); }
  };
  const doImport = async () => {
    setBusy(true); setMsg('');
    try {
      const res = await api.dnttImportDebts(analysis.rows);
      onDone(`✅ Đã cập nhật công nợ cho ${res.updated} khách hàng (${res.not_found} mã không có trên hệ thống — bỏ qua).`);
    } catch (err) { setMsg('❌ ' + err.message); setBusy(false); }
  };
  const Stat = ({ label, value, bad }) => (
    <div className="flex justify-between py-1 border-b border-gray-100 text-sm"><span className="text-gray-600">{label}</span><b className={bad && value > 0 ? 'text-red-600' : 'text-gray-800'}>{value}</b></div>
  );
  return (
    <Modal title="Import công nợ khách hàng" onClose={busy ? () => {} : onClose}>
      <p className="text-xs text-gray-500 mb-3">File gồm 5 cột: {DEBT_TEMPLATE_HEADERS.join(' | ')}. Dòng 1 là tiêu đề. 4 cột tiền phải là số; ô để trống được tính là 0.
        Khách có trên file sẽ được ghi đè 4 số mới; khách không có trên file giữ nguyên.</p>
      <div className="flex items-center gap-2 mb-4">
        <button onClick={downloadTemplate} className="px-3 py-2 rounded-lg text-sm border border-gray-300 hover:bg-gray-50">📄 Tải file mẫu</button>
        <label className="px-3 py-2 rounded-lg text-sm bg-blue-600 text-white hover:bg-blue-700 cursor-pointer">
          📤 Chọn file dữ liệu
          <input type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={onFile} />
        </label>
        {fileName && <span className="text-xs text-gray-500 truncate">{fileName}</span>}
      </div>
      {analysis && (
        <div className="mb-3">
          <Stat label="Tổng số KH trên file" value={analysis.totalRows} />
          <Stat label="Số KH không tìm được trên hệ thống" value={analysis.notFound} />
          <Stat label="Số dòng trùng mã KH" value={analysis.duplicateRows} bad />
          <Stat label="Số dòng công nợ sai định dạng number" value={analysis.badNumberRows} bad />
          {!analysis.canImport && <div className="text-xs text-red-600 mt-2">Chưa import được: file phải không có dòng trùng mã KH và không có dòng sai định dạng số.</div>}
        </div>
      )}
      {msg && <div className="text-sm mb-3">{msg}</div>}
      <div className="flex justify-end gap-2">
        <button onClick={onClose} disabled={busy} className="px-4 py-2 rounded-lg text-sm border border-gray-300 hover:bg-gray-50">Hủy</button>
        <button onClick={doImport} disabled={busy || !analysis?.canImport} className="px-4 py-2 rounded-lg text-sm bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50">
          {busy ? '⏳ Đang import...' : 'Import'}
        </button>
      </div>
    </Modal>
  );
};

const DebtTab = ({ isAdmin, customers }) => {
  const [debts, setDebts] = useState({});
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [importing, setImporting] = useState(false);
  const [notice, setNotice] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const PAGE = 50;

  useEffect(() => {
    setLoading(true);
    api.listCustomerDebts()
      .then(rows => setDebts(Object.fromEntries(rows.map(r => [r.customer_id, r]))))
      .catch(e => setErr(e.message))
      .finally(() => setLoading(false));
  }, [reloadKey]);
  useEffect(() => { setPage(1); }, [search]);

  const q = search.trim().toLowerCase();
  const list = Object.entries(customers)
    .map(([id, c]) => ({ id, name: c.companyName || '', d: debts[id] }))
    .filter(x => !q || x.id.toLowerCase().includes(q) || x.name.toLowerCase().includes(q))
    .sort((a, b) => (b.d?.updated_at || '').localeCompare(a.d?.updated_at || '') || a.id.localeCompare(b.id));
  const maxPage = Math.max(1, Math.ceil(list.length / PAGE));
  const paged = list.slice((Math.min(page, maxPage) - 1) * PAGE, Math.min(page, maxPage) * PAGE);
  const td = 'px-3 py-1.5 border-b border-gray-100';

  return (
    <div>
      <div className="flex items-center gap-3 mb-3 flex-wrap">
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="🔍 Tìm theo mã KH hoặc tên KH"
          className="flex-1 min-w-[240px] max-w-md border border-gray-300 rounded-lg px-4 py-2 text-sm" />
        {isAdmin && (
          <button onClick={() => { setNotice(''); setImporting(true); }} className="bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-blue-700">
            📤 IMPORT CÔNG NỢ
          </button>
        )}
        <span className="text-xs text-gray-400">{loading ? 'Đang tải...' : `${list.length} khách hàng`}</span>
      </div>
      {notice && <div className="mb-3 text-sm text-emerald-700">{notice}</div>}
      {err && <div className="mb-3 text-sm text-red-600">Không tải được công nợ: {err}</div>}
      <div className="bg-white border border-gray-200 rounded-lg overflow-auto">
        <table className="text-sm w-full border-collapse">
          <thead><tr className="bg-gray-50 text-gray-600 text-xs uppercase">
            {['STT', 'Mã KH', 'Tên KH', 'Số nợ', 'Nợ quá hạn', 'Công nợ thuế LUZ', 'Công nợ thuế CTS', 'Thời gian cập nhật'].map(h => <th key={h} className="px-3 py-2 text-left border-b border-gray-200">{h}</th>)}
          </tr></thead>
          <tbody>
            {paged.map((x, i) => (
              <tr key={x.id} className="hover:bg-gray-50">
                <td className={td}>{(Math.min(page, maxPage) - 1) * PAGE + i + 1}</td>
                <td className={td}>{x.id}</td>
                <td className={td}>{x.name}</td>
                {DEBT_FIELDS.map(f => <td key={f} className={`${td} text-right`}>{money(x.d?.[f] ?? 0)}</td>)}
                <td className={td}>{fmtDateTimeVN(x.d?.updated_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pagination page={Math.min(page, maxPage)} maxPage={maxPage} onChange={setPage} />
      {importing && <ImportDebtModal customers={customers} onClose={() => setImporting(false)}
        onDone={(m) => { setImporting(false); setNotice(m); setReloadKey(k => k + 1); }} />}
    </div>
  );
};

export const DnttApprovalPage = ({ profile, isAdmin, isHR, customers, sellers, onOpenRequest }) => {
  const [tab, setTab] = useState('approval');
  // HCNS không được xem màn này (BA chốt Q10) — menu đã ẩn, chặn thêm ở đây phòng mở thẳng
  if (isHR) return <div className="text-sm text-gray-500">Bạn không có quyền xem màn Duyệt ĐNTT.</div>;
  return (
    <div className="-mx-2">
      <h1 className="text-2xl font-bold text-gray-800 mb-4">✅ Duyệt ĐNTT — Thanh toán hộ</h1>
      <div className="flex gap-1 border-b border-gray-200 mb-4">
        {[['approval', 'Duyệt ĐNTT'], ['debts', 'Công nợ khách hàng']].map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)}
            className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px ${tab === k ? 'border-blue-600 text-blue-700' : 'border-transparent text-gray-500 hover:text-gray-700'}`}>{l}</button>
        ))}
      </div>
      {tab === 'approval' && <ApprovalTab profile={profile} isAdmin={isAdmin} customers={customers} sellers={sellers} onOpenRequest={onOpenRequest} />}
      {tab === 'debts' && <DebtTab isAdmin={isAdmin} customers={customers} />}
    </div>
  );
};
