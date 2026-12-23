// File: src/pages/HdntApprovalPage.jsx
// Hợp đồng ngoại thương → Duyệt HĐNT: mỗi hợp đồng 1 dòng, bấm mũi tên xổ ra các lệnh; 3 cấp phản hồi trên TỪNG LỆNH.
// Mọi quyền được database kiểm tra lại (hàm hdnt_*), nút trên màn hình chỉ để dễ dùng. Trạng thái hợp đồng do database tính.
import { Fragment, useEffect, useMemo, useState } from 'react';
import { api, HDNT_BUCKET } from '../lib/api';
import { fmtNum } from '../helpers';
import { SearchableSelect } from '../components/SearchableSelect';
import { Pagination } from '../components/Pagination';
import {
  DNTT_STATUSES, dnttStatusLabel, dnttStatusCls, LEVEL_FOR_STATUS, fmtDateTimeVN, fmtDateOnlyVN, localDateISO,
  decisionLabel, DEBT_TEMPLATE_HEADERS, DEBT_FIELDS, levelName, parseDebtInput, debtChangeWarning,
} from '../utils/dntt';
import { filterContracts, fmtCny, hasLineFilter, hdntStatusCls, hdntStatusLabel, hdntUrl, saleLabel, workshopLineIds } from '../utils/hdnt';
import { DebtInput, Modal } from './DnttApprovalPage';

const vnd = (v) => (v === null || v === undefined || v === '' ? '' : fmtNum(v));
const LINE_STATUSES = DNTT_STATUSES.filter(s => s.value !== 'draft');
const DEBT_LABELS = DEBT_TEMPLATE_HEADERS.slice(1);
const NO_FILTER = { requestNo: '', customerId: '', sale: '', status: '', createdFrom: '', createdTo: '', submitFrom: '', submitTo: '', paidFrom: '', paidTo: '' };
const PAGE = 50;
const btn = 'px-4 py-2 rounded-lg text-sm disabled:opacity-50';
const lineName = (l) => `${l.contract.request_no} (L${l.line_no})`;

// Popup phản hồi 1 hoặc nhiều lệnh cùng cấp
const RespondModal = ({ level, lines, onClose, onDone }) => {
  const [decision, setDecision] = useState('approve');
  const [notes, setNotes] = useState(() => Object.fromEntries(lines.map(l => [l.id, l[`kt${level}_note`] || '']))); // điền sẵn Note lần trước của cấp này
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const reject = decision === 'reject';
  const confirm = async () => {
    const missing = reject ? lines.filter(l => !notes[l.id].trim()).length : 0;
    if (missing) { setErr(`Từ chối bắt buộc nhập Note cho từng lệnh (còn ${missing} lệnh chưa có Note).`); return; }
    setBusy(true); setErr('');
    try {
      const { updated, skipped } = await api.hdntRespond(lines.map(l => l.id), level, decision, notes);
      if (skipped.length) {
        const nameOf = (x) => { const l = lines.find(y => y.id === x.id); return x.label || (l ? lineName(l) : 'Lệnh'); };
        alert(`Đã ${reject ? 'từ chối' : 'duyệt'} ${updated} lệnh. Bỏ qua ${skipped.length} lệnh:\n` + skipped.map(x => `• ${nameOf(x)}: ${x.reason}`).join('\n'));
      }
      onDone();
    } catch (e) { setErr(e.message); setBusy(false); }
  };
  const cell = 'border border-gray-200 px-2 py-1';
  return (
    <Modal title={`${levelName(level)} phản hồi`} onClose={busy ? () => {} : onClose} wide>
      <div className="flex items-center gap-6 mb-4 text-sm">
        <span className="font-medium text-gray-700">Quyết định:</span>
        <label className="flex items-center gap-1.5"><input type="radio" checked={!reject} onChange={() => setDecision('approve')} /> Duyệt</label>
        <label className="flex items-center gap-1.5"><input type="radio" checked={reject} onChange={() => setDecision('reject')} /> Từ chối</label>
      </div>
      {level === 3 && !reject && (
        <div className="mb-3 px-3 py-2 rounded-lg bg-amber-50 border border-amber-300 text-sm text-amber-900">
          ⚠️ <b>Duyệt xong sẽ không sửa lại được.</b> Hãy kiểm tra kỹ số tệ và tài khoản nhận trước khi bấm Quyết định.
        </div>
      )}
      <table className="w-full text-sm border-collapse">
        <thead><tr className="bg-gray-50 text-xs text-gray-600 uppercase">
          <th className={`${cell} w-12`}>STT</th><th className={`${cell} text-left w-40`}>Số HĐNT</th><th className={`${cell} text-left w-52`}>Số ĐNTT</th>
          <th className={`${cell} text-left`}>Note{reject && <span className="text-red-500"> *</span>}</th>
        </tr></thead>
        <tbody>
          {lines.map((l, i) => (
            <tr key={l.id}>
              <td className={`${cell} text-center`}>{i + 1}</td>
              <td className={cell}>{l.contract.request_no}</td>
              <td className={cell}>{l.content}<div className="text-xs text-gray-500">L{l.line_no}, {fmtCny(l.amount)} tệ</div></td>
              <td className={cell}>
                <textarea rows={2} value={notes[l.id]} onChange={e => setNotes(n => ({ ...n, [l.id]: e.target.value }))}
                  className={`w-full border rounded px-2 py-1 text-sm ${reject && !notes[l.id].trim() ? 'border-red-300 bg-red-50/40' : 'border-gray-200'}`} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {err && <div className="mt-3 text-sm text-red-600">{err}</div>}
      <div className="flex justify-end gap-2 mt-4">
        <button onClick={onClose} disabled={busy} className={`${btn} border border-gray-300 hover:bg-gray-50`}>Hủy</button>
        <button onClick={confirm} disabled={busy} className={`${btn} bg-blue-600 text-white hover:bg-blue-700`}>{busy ? '⏳ Đang lưu...' : 'Quyết định'}</button>
      </div>
    </Modal>
  );
};

const PayModal = ({ line, onClose, onDone }) => {
  const [date, setDate] = useState(localDateISO());
  const [step, setStep] = useState('date');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const confirm = async () => {
    setBusy(true); setErr('');
    try { await api.hdntMarkPaid(line.id, date); onDone(); }
    catch (e) { setErr(e.message); setBusy(false); }
  };
  return (
    <Modal title={`Thanh toán — ${lineName(line)}`} onClose={busy ? () => {} : onClose}>
      <p className="text-sm text-gray-600 mb-3">{line.content}: <b>{fmtCny(line.amount)} tệ</b> ({vnd(line.amount_vnd)} đ)</p>
      {step === 'date' ? <>
        <label className="block text-xs text-gray-500 mb-1">Ngày thanh toán</label>
        <input type="date" value={date} onChange={e => setDate(e.target.value)} className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" />
      </> : <>
        <p className="text-sm text-gray-800">Lệnh ĐNTT này sẽ được ghi nhận Đã thanh toán. Bạn có chắc chắn?</p>
        <p className="text-xs text-gray-500 mt-1">Ngày thanh toán: {fmtDateOnlyVN(date)}</p>
      </>}
      {err && <div className="mt-3 text-sm text-red-600">{err}</div>}
      <div className="flex justify-end gap-2 mt-4">
        <button onClick={onClose} disabled={busy} className={`${btn} border border-gray-300 hover:bg-gray-50`}>Hủy</button>
        {step === 'date'
          ? <button onClick={() => { if (date) { setErr(''); setStep('confirm'); } else setErr('Vui lòng chọn ngày thanh toán.'); }} className={`${btn} bg-emerald-600 text-white hover:bg-emerald-700`}>Tiếp tục</button>
          : <button onClick={confirm} disabled={busy} className={`${btn} bg-emerald-600 text-white hover:bg-emerald-700`}>{busy ? '⏳ Đang lưu...' : 'Đồng ý'}</button>}
      </div>
    </Modal>
  );
};

// Popup nhập 4 số công nợ của 1 lệnh (chỉ KT thanh toán). Phải nhập đủ 4 ô, không có nợ thì gõ 0.
const DebtModal = ({ line, onClose, onDone }) => {
  const old = DEBT_FIELDS.map(f => (line[f] == null ? null : Math.round(Number(line[f]))));
  const [vals, setVals] = useState(old.map(v => (v == null ? '' : String(v))));
  const [saving, setSaving] = useState(false);
  const parsed = vals.map(parseDebtInput);
  const ok = parsed.every(v => v != null) && parsed.some((v, i) => v !== old[i]);
  const save = async () => {
    setSaving(true);
    try { await api.hdntSetDebts(line.id, Object.fromEntries(DEBT_FIELDS.map((f, i) => [f, parsed[i]]))); onDone(); }
    catch (e) { alert('Không lưu được công nợ: ' + e.message); setSaving(false); }
  };
  return (
    <Modal title={`Công nợ — ${lineName(line)}`} onClose={saving ? () => {} : onClose}>
      <p className="text-sm text-gray-600 mb-3">Khách hàng <b>{line.contract.customer_id}</b>. Số nhập ở đây chỉ áp dụng cho lệnh này.</p>
      <div className="space-y-2">
        {DEBT_FIELDS.map((f, i) => {
          const warn = debtChangeWarning(old[i], parsed[i]);
          return (
            <div key={f} className="flex items-start gap-3 text-sm">
              <label className="w-40 pt-1">{DEBT_LABELS[i]}</label>
              <div>
                <DebtInput value={vals[i]} autoFocus={i === 0} invalid={parsed[i] == null} onChange={v => setVals(vs => vs.map((x, j) => (j === i ? v : x)))} />
                {parsed[i] == null && <div className="text-xs text-red-600 mt-0.5">Chưa nhập — không có nợ thì gõ 0</div>}
                {warn && <div className="text-xs text-amber-700 mt-0.5">⚠️ Số mới {warn}</div>}
              </div>
            </div>
          );
        })}
      </div>
      <div className="flex justify-end gap-2 mt-4">
        <button onClick={onClose} disabled={saving} className={`${btn} border border-gray-300 hover:bg-gray-50`}>Hủy</button>
        <button onClick={save} disabled={!ok || saving} className={`${btn} bg-blue-600 text-white hover:bg-blue-700`}>{saving ? 'Đang lưu...' : 'Lưu'}</button>
      </div>
    </Modal>
  );
};

const DateRange = ({ label, from, to, onChange }) => {
  const cls = 'border border-gray-300 rounded-lg px-2 py-2 text-sm';
  return (
    <div>
      <label className="block text-xs text-gray-500 mb-1">{label}</label>
      <div className="flex items-center gap-1">
        <input type="date" aria-label={`${label} từ`} value={from} max={to || undefined} onChange={e => onChange(e.target.value, to)} className={cls} />
        <span className="text-gray-400">–</span>
        <input type="date" aria-label={`${label} đến`} value={to} min={from || undefined} onChange={e => onChange(from, e.target.value)} className={cls} />
      </div>
    </div>
  );
};

export const HdntApprovalPage = ({ profile, isAdmin, isHR }) => {
  const [flow, setFlow] = useState({ kt1: [], kt2: [], kt3: [] });
  const [contracts, setContracts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState('');
  const [filter, setFilter] = useState(NO_FILTER);
  const [page, setPage] = useState(1);
  const [toggled, setToggled] = useState(new Set()); // hợp đồng bị bấm mũi tên (đảo so với mặc định mở / đóng)
  const [selected, setSelected] = useState(new Set());
  const [modal, setModal] = useState(null); // { type: 'respond' | 'pay' | 'debt' | 'note', ... }
  const [exporting, setExporting] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (isHR) return undefined;
    let off = false;
    setLoading(true); setLoadErr('');
    Promise.all([api.hdntApprovalList(), api.getDnttApprovalFlow()])
      .then(([list, f]) => { if (!off) { setContracts(list || []); setFlow(f); } })
      .catch(e => { if (!off) setLoadErr(e.message); })
      .finally(() => { if (!off) setLoading(false); });
    return () => { off = true; };
  }, [reloadKey, isHR]);

  const byLine = hasLineFilter(filter);
  const items = useMemo(() => filterContracts(contracts, filter), [contracts, filter]);
  const changeFilter = (patch) => {
    const next = { ...filter, ...patch };
    if (hasLineFilter(next) !== byLine) setToggled(new Set()); // đang lọc theo lệnh thì tự xổ ra, bỏ lọc thì tự thu lại
    setFilter(next); setPage(1);
  };
  const customerOptions = useMemo(() => {
    const m = new Map(contracts.map(c => [c.customer_id, `${c.customer_id} — ${c.customer_name || ''}`]));
    return [{ value: '', label: '-- Tất cả --' }, ...[...m].map(([value, label]) => ({ value, label })).sort((a, b) => a.value.localeCompare(b.value))];
  }, [contracts]);
  const saleOptions = useMemo(() => [{ value: '', label: '-- Tất cả --' },
    ...[...new Set(contracts.map(saleLabel).filter(Boolean))].sort().map(s => ({ value: s, label: s }))], [contracts]);

  if (isHR) return <div className="text-sm text-gray-500">Bạn không có quyền xem màn Duyệt HĐNT.</div>;

  const myLevels = isAdmin ? [1, 2, 3].filter(l => (flow[`kt${l}`] || []).includes(profile?.id)) : [];
  const levelFor = (l) => { const lv = LEVEL_FOR_STATUS[l.status]; return lv && myLevels.includes(lv) ? lv : null; };
  // Lựa chọn giữ nguyên khi chuyển trang; lệnh bị bộ lọc ẩn đi hoặc không còn chờ mình thì tự bỏ khỏi lựa chọn
  const selectedLines = items.flatMap(({ contract }) => contract.lines.filter(l => selected.has(l.id) && levelFor(l)).map(l => ({ ...l, contract })));
  const selectedLevel = selectedLines.length ? levelFor(selectedLines[0]) : null;
  const canTick = (l) => { const lv = levelFor(l); return !!lv && (!selectedLevel || lv === selectedLevel); };
  const flip = (setter) => (id) => setter(s => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; });
  const toggleSelect = flip(setSelected), toggleOpen = flip(setToggled);
  const isOpen = (id) => (byLine ? !toggled.has(id) : toggled.has(id));
  const done = (clearSelection) => { setModal(null); if (clearSelection) setSelected(new Set()); setReloadKey(k => k + 1); };

  const maxPage = Math.max(1, Math.ceil(items.length / PAGE));
  const cur = Math.min(page, maxPage);
  const doExport = async (kind) => {
    setExporting(kind);
    try {
      const x = await import('../utils/hdntExport');
      if (kind === 'list') await x.exportHdntList(items.map(i => i.contract));
      else {
        const ids = workshopLineIds(items);
        const contentOf = new Map(items.flatMap(i => i.contract.lines.map(l => [l.id, l.content])));
        const lines = (ids.length ? await api.hdntExportLines(ids) : []).map(l => ({ ...l, content: contentOf.get(l.id) }));
        if (!lines.length) alert('Không có lệnh nào để xuất (file này không lấy lệnh Dự thảo và lệnh bị Từ chối).');
        else {
          const { failed } = await x.exportHdntWorkshop(lines, (path) => api.downloadDnttFile(path, HDNT_BUCKET));
          if (failed.length) alert(`Đã xuất file nhưng ${failed.length} ảnh QR không tải được:\n${failed.join('\n')}`);
        }
      }
    } catch (e) { alert('Không xuất được file: ' + e.message); }
    setExporting('');
  };

  const th = 'px-2 py-2 border-r border-b border-gray-200 font-medium text-left whitespace-nowrap';
  const td = 'px-2 py-1.5 border-r border-b border-gray-100 whitespace-nowrap';
  const na = <td className={`${td} bg-gray-100`} />; // ô không có dữ liệu ở cấp này
  const nas = (n) => Array.from({ length: n }, (_, i) => <Fragment key={i}>{na}</Fragment>);
  const groups = [
    { label: '', span: 1 }, { label: 'Thông tin hợp đồng / lệnh', span: 13, cls: 'bg-sky-100 text-sky-900' },
    { label: 'Công nợ khách hàng', span: 4, cls: 'bg-amber-100 text-amber-900' },
    { label: levelName(1), span: 4, cls: 'bg-indigo-100 text-indigo-900' }, { label: levelName(2), span: 4, cls: 'bg-violet-100 text-violet-900' },
    { label: levelName(3), span: 4, cls: 'bg-fuchsia-100 text-fuchsia-900' }, { label: 'Thanh toán', span: 1, cls: 'bg-emerald-100 text-emerald-900' },
  ];
  const actionBtn = (on, label, onClick, color) => (
    <button disabled={!on} onClick={onClick} className={`px-2 py-1 rounded text-xs font-medium ${on ? `${color} text-white` : 'bg-gray-100 text-gray-400 cursor-not-allowed'}`}>{label}</button>
  );
  const lineRow = (contract, line, hit) => {
    const l = { ...line, contract };
    const canDebt = myLevels.includes(1) && !['draft', 'rejected', 'paid'].includes(l.status);
    return (
      <tr key={l.id} data-line={`${contract.request_no}/L${l.line_no}`} className={byLine && hit ? 'bg-yellow-50' : 'bg-white hover:bg-gray-50'}>
        <td className={td}>{levelFor(l) && <input type="checkbox" aria-label={`Chọn ${lineName(l)}`} disabled={!canTick(l)} checked={selected.has(l.id)} onChange={() => toggleSelect(l.id)} />}</td>
        <td className={td}></td>
        <td className={`${td} pl-8 max-w-[260px] truncate`} title={l.content || ''}><span className="text-xs text-gray-400 mr-1">L{l.line_no}</span>{l.content}</td>
        {na}
        <td className={td} title={l.first_submitted_at && l.first_submitted_at !== l.submitted_at ? `Gửi duyệt lại — lần đầu: ${fmtDateTimeVN(l.first_submitted_at)}` : undefined}>{fmtDateTimeVN(l.submitted_at)}</td>
        {nas(5)}
        <td className={`${td} text-right`}>{fmtCny(l.amount)}</td>
        <td className={`${td} text-right`}>{vnd(l.amount_vnd)}</td>
        <td className={td}>{fmtDateOnlyVN(l.paid_date)}</td>
        <td className={td}><span className={`px-2 py-0.5 rounded text-xs font-medium ${dnttStatusCls(l.status)}`}>{dnttStatusLabel(l.status)}</span></td>
        {DEBT_FIELDS.map((f, i) => (
          <td key={f} className={`${td} text-right`} title={l.debt_edited_at ? `${l.debt_edited_by_name || ''}, ${fmtDateTimeVN(l.debt_edited_at)}` : undefined}>
            {vnd(l[f])}
            {i === DEBT_FIELDS.length - 1 && canDebt && <button onClick={() => setModal({ type: 'debt', line: l })} className="ml-1.5 text-xs opacity-60 hover:opacity-100" title="Nhập công nợ của lệnh này">✏️</button>}
          </td>
        ))}
        {[1, 2, 3].map(lv => {
          const name = l[`kt${lv}_by_name`], decision = l[`kt${lv}_decision`], note = l[`kt${lv}_note`];
          return (
            <Fragment key={lv}>
              <td className={td}>{actionBtn(levelFor(l) === lv, 'Phản hồi', () => setModal({ type: 'respond', level: lv, lines: [l] }), 'bg-blue-600 hover:bg-blue-700')}</td>
              <td className={td}>{name && <>{name} — <span className={decision === 'reject' ? 'text-red-600' : 'text-emerald-700'}>{decisionLabel(decision)}</span></>}</td>
              <td className={td}>{fmtDateTimeVN(l[`kt${lv}_at`])}</td>
              <td className={`${td} max-w-[180px]`}>{note && <button onClick={() => setModal({ type: 'note', level: lv, line: l })} className="text-blue-600 hover:underline truncate block max-w-[170px] text-left" title="Bấm để xem">{note}</button>}</td>
            </Fragment>
          );
        })}
        <td className={td}>{actionBtn(myLevels.includes(3) && l.status === 'kt3', l.status === 'paid' ? 'Đã TT' : 'Thanh toán', () => setModal({ type: 'pay', line: l }), 'bg-emerald-600 hover:bg-emerald-700')}</td>
      </tr>
    );
  };

  return (
    <div className="-mx-2">
      <h1 className="text-2xl font-bold text-gray-800 mb-4">✅ Duyệt HĐNT — Hợp đồng ngoại thương</h1>
      <div className="flex items-end gap-3 flex-wrap mb-3">
        <div>
          <label className="block text-xs text-gray-500 mb-1">Số HĐNT</label>
          <input value={filter.requestNo} onChange={e => changeFilter({ requestNo: e.target.value })} placeholder="🔍 Nhập số HĐNT" className="border border-gray-300 rounded-lg px-3 py-2 text-sm w-44" />
        </div>
        <DateRange label="Ngày tạo" from={filter.createdFrom} to={filter.createdTo} onChange={(a, b) => changeFilter({ createdFrom: a, createdTo: b })} />
        <div className="w-52"><SearchableSelect label="Khách hàng" value={filter.customerId} onChange={v => changeFilter({ customerId: v })} placeholder="-- Tất cả --" options={customerOptions} /></div>
        <div className="w-48"><SearchableSelect label="Sale" value={filter.sale} onChange={v => changeFilter({ sale: v })} placeholder="-- Tất cả --" options={saleOptions} /></div>
        <div>
          <label className="block text-xs text-gray-500 mb-1">Trạng thái lệnh</label>
          <select aria-label="Trạng thái lệnh" value={filter.status} onChange={e => changeFilter({ status: e.target.value })} className="border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white">
            <option value="">-- Tất cả --</option>
            {LINE_STATUSES.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </div>
        <DateRange label="Ngày gửi duyệt" from={filter.submitFrom} to={filter.submitTo} onChange={(a, b) => changeFilter({ submitFrom: a, submitTo: b })} />
        <DateRange label="Ngày thanh toán" from={filter.paidFrom} to={filter.paidTo} onChange={(a, b) => changeFilter({ paidFrom: a, paidTo: b })} />
        {Object.values(filter).some(Boolean) && <button onClick={() => changeFilter(NO_FILTER)} className="text-sm text-gray-500 hover:text-gray-700 underline pb-2">Bỏ hết lọc</button>}
      </div>

      <div className="flex items-center gap-2 mb-3 flex-wrap">
        {selectedLevel && (
          <button onClick={() => setModal({ type: 'respond', level: selectedLevel, lines: selectedLines })} className={`${btn} bg-blue-600 text-white font-medium hover:bg-blue-700`}>
            ✅ Duyệt / từ chối nhiều ({selectedLines.length} lệnh)
          </button>
        )}
        {myLevels.includes(3) && <>
          <button onClick={() => doExport('list')} disabled={!!exporting || loading} className={`${btn} bg-emerald-600 text-white font-medium hover:bg-emerald-700`}>
            {exporting === 'list' ? '⏳ Đang xuất...' : '📥 Xuất danh sách'}
          </button>
          <button onClick={() => doExport('workshop')} disabled={!!exporting || loading} className={`${btn} bg-teal-600 text-white font-medium hover:bg-teal-700`}
            title="Mỗi lệnh 1 dòng Excel, chỉ lấy đúng các lệnh khớp bộ lọc. Không lấy lệnh Dự thảo và lệnh bị Từ chối.">
            {exporting === 'workshop' ? '⏳ Đang xuất...' : '📥 Xuất thông tin tài khoản xưởng'}
          </button>
        </>}
        <button onClick={() => setReloadKey(k => k + 1)} className="text-sm text-gray-500 hover:text-gray-700 underline">↻ Tải lại</button>
        <span className="text-xs text-gray-400" data-testid="hdnt-count">{loading ? 'Đang tải...' : `${items.length} hợp đồng${byLine ? `, ${items.reduce((s, i) => s + i.matched.size, 0)} lệnh khớp (tô vàng)` : ''}`}</span>
        {!loading && !myLevels.length && <span className="text-xs text-gray-400">Bạn chỉ xem — không thuộc cấp duyệt nào.</span>}
      </div>
      {loadErr && <div className="mb-3 text-sm text-red-600">Không tải được danh sách: {loadErr}</div>}

      <div className="bg-white border border-gray-200 rounded-lg overflow-auto" style={{ maxHeight: '70vh' }}>
        <table className="text-sm border-collapse">
          <thead className="sticky top-0 z-10">
            <tr className="text-xs uppercase">
              {groups.map((g, i) => <th key={i} colSpan={g.span} className={`px-2 py-1.5 border-r-2 border-b border-gray-300 text-center font-semibold ${g.cls || 'bg-gray-100'}`}>{g.label}</th>)}
            </tr>
            <tr className="bg-gray-50 text-gray-600 text-xs">
              {['', 'STT', 'Số ĐNTT - HĐNT', 'Ngày tạo', 'Ngày gửi duyệt', 'Mã KH', 'Sale', 'CTS phải thu (CNY)', 'Đã thu (CNY)', 'Chênh lệch (CNY)', 'Thành tiền CNY', 'Thành tiền VND',
                'Ngày TT', 'Trạng thái duyệt', ...DEBT_LABELS, ...[1, 2, 3].flatMap(() => ['Thao tác', 'KT thực hiện', 'Thời gian', 'Note']), 'Thanh toán'].map((h, i) => <th key={i} className={th}>{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {!loading && items.length === 0 && <tr><td colSpan={31} className="px-4 py-8 text-center text-gray-400">Không có hợp đồng nào phù hợp bộ lọc.</td></tr>}
            {items.slice((cur - 1) * PAGE, cur * PAGE).map(({ contract: c, matched }, i) => (
              <Fragment key={c.id}>
                <tr className="bg-sky-50/60 font-medium" data-contract={c.request_no}>
                  <td className={td}></td>
                  <td className={`${td} text-center`}>{(cur - 1) * PAGE + i + 1}</td>
                  <td className={td}>
                    <button onClick={() => toggleOpen(c.id)} aria-label={`${isOpen(c.id) ? 'Thu gọn' : 'Xem lệnh'} ${c.request_no}`} className="text-gray-500 hover:text-blue-700 w-5">{isOpen(c.id) ? '▼' : '▶'}</button>
                    <a href={hdntUrl(c.id)} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline" title="Mở chi tiết phiếu ở tab mới">{c.request_no}</a>
                    <span className="text-xs text-gray-400 font-normal ml-1">({c.lines.length} lệnh)</span>
                  </td>
                  <td className={td}>{fmtDateOnlyVN(c.created_at)}</td>
                  {na}
                  <td className={td} title={c.customer_name || ''}>{c.customer_id}</td>
                  <td className={td}>{saleLabel(c)}</td>
                  <td className={`${td} text-right`}>{fmtCny(c.phai_thu)}</td>
                  <td className={`${td} text-right`}>{fmtCny(c.da_thu)}</td>
                  <td className={`${td} text-right`}>{fmtCny(c.chenh_lech)}</td>
                  {nas(3)}
                  <td className={td}><span className={`px-2 py-0.5 rounded text-xs font-medium ${hdntStatusCls(c.status)}`}>{hdntStatusLabel(c.status)}</span></td>
                  {nas(17)}
                </tr>
                {isOpen(c.id) && c.lines.map(l => lineRow(c, l, matched.has(l.id)))}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <Pagination page={cur} maxPage={maxPage} onChange={setPage} />

      {modal?.type === 'respond' && <RespondModal level={modal.level} lines={modal.lines} onClose={() => setModal(null)} onDone={() => done(true)} />}
      {modal?.type === 'pay' && <PayModal line={modal.line} onClose={() => setModal(null)} onDone={() => done(false)} />}
      {modal?.type === 'debt' && <DebtModal line={modal.line} onClose={() => setModal(null)} onDone={() => done(false)} />}
      {modal?.type === 'note' && (
        <Modal title={`Note ${levelName(modal.level)} — ${lineName(modal.line)}`} onClose={() => setModal(null)}>
          <div className="text-xs text-gray-500 mb-2">{modal.line[`kt${modal.level}_by_name`]} — {decisionLabel(modal.line[`kt${modal.level}_decision`])} — {fmtDateTimeVN(modal.line[`kt${modal.level}_at`])}</div>
          <div className="text-sm text-gray-800 whitespace-pre-wrap border border-gray-100 bg-gray-50 rounded-lg p-3">{modal.line[`kt${modal.level}_note`]}</div>
        </Modal>
      )}
    </div>
  );
};
