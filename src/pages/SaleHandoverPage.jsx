// File: src/pages/SaleHandoverPage.jsx
// Bàn giao dữ liệu của sale đã nghỉ sang sale mới (chỉ admin).
// Chuyển theo NGƯỜI LÀM: chỉ những khách hàng / hợp đồng / Thanh toán hộ / HĐ ngoại thương / Sales Contract
// do sale cũ làm (hoặc đang phụ trách). Hợp đồng của sale khác cùng khách KHÔNG bị đụng tới.
// Toàn bộ logic nằm trong các hàm SQL (supabase/sql/2026-12-15-ban-giao-sale.sql): tất cả hoặc không,
// có sổ lịch sử để hoàn tác.
import { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import { SearchableSelect } from '../components/SearchableSelect';
import { SaleSearchDropdown } from '../components/SaleSearchDropdown';

const fmtTime = (t) => (t ? new Date(t).toLocaleString('vi-VN') : '');
const COUNT_COLS = [
  { key: 'n_customers', label: 'Khách hàng' },
  { key: 'n_contracts', label: 'Hợp đồng' },
  { key: 'n_cash_flow', label: 'Thanh toán hộ' },
  { key: 'n_fx', label: 'HĐ ngoại thương' },
  { key: 'n_sales_contracts', label: 'Sales Contract' },
];
const sumOf = (rows, key) => rows.reduce((s, r) => s + (Number(r[key]) || 0), 0);
const summaryText = (rows) => COUNT_COLS.map(c => `${sumOf(rows, c.key)} ${c.label}`).join(', ');

export const SaleHandoverPage = ({ saleProfiles = [] }) => {
  const [sources, setSources] = useState([]);
  const [fromId, setFromId] = useState('');
  const [groups, setGroups] = useState([]);
  const [selected, setSelected] = useState(() => new Set());
  const [targets, setTargets] = useState({}); // { [customer_id]: uuid sale mới }
  const [bulkTarget, setBulkTarget] = useState('');
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const loadSources = () => api.saleHandoverSources().then(setSources).catch(e => setError(e.message));
  const loadHistory = () => api.saleHandoverHistory().then(setHistory).catch(e => setError(e.message));
  useEffect(() => { loadSources(); loadHistory(); }, []);

  const loadPreview = async (id) => {
    setGroups([]); setSelected(new Set()); setTargets({}); setError('');
    if (!id) return;
    setLoading(true);
    try { setGroups(await api.saleHandoverPreview(id)); }
    catch (e) { setError(e.message); }
    finally { setLoading(false); }
  };

  const pickFrom = (id) => { setFromId(id); setMessage(''); loadPreview(id); };

  const sourceOptions = useMemo(() => sources.map(s => ({
    value: s.user_id,
    label: `${s.has_profile ? '' : '⚠ Đã xoá hồ sơ: '}${s.name}${s.ma_sale ? ` (${s.ma_sale})` : ''}`
      + ` — ${s.n_contracts} HĐ · ${s.n_customers} KH · ${s.n_cash_flow} TT hộ · ${s.n_fx} HĐNT`,
  })), [sources]);
  const fromSource = sources.find(s => s.user_id === fromId);
  // Không cho chọn chính sale cũ làm sale mới
  const targetProfiles = useMemo(() => saleProfiles.filter(p => p.uuid !== fromId), [saleProfiles, fromId]);
  const nameOf = (uuid) => saleProfiles.find(p => p.uuid === uuid)?.name || uuid;

  const keyOf = (g) => g.customer_id;
  const allSelected = groups.length > 0 && groups.every(g => selected.has(keyOf(g)));
  const toggleAll = () => setSelected(allSelected ? new Set() : new Set(groups.map(keyOf)));
  const toggleOne = (k) => setSelected(prev => { const n = new Set(prev); n.has(k) ? n.delete(k) : n.add(k); return n; });

  const applyBulkTarget = () => {
    if (!bulkTarget || selected.size === 0) return;
    setTargets(prev => { const n = { ...prev }; selected.forEach(k => { n[k] = bulkTarget; }); return n; });
  };

  const chosenRows = groups.filter(g => selected.has(keyOf(g)));
  const missingTarget = chosenRows.filter(g => !targets[keyOf(g)]);
  const byTarget = useMemo(() => {
    const m = {};
    chosenRows.forEach(g => { const t = targets[keyOf(g)]; if (t) (m[t] = m[t] || []).push(g); });
    return m;
  }, [chosenRows, targets]);

  const doHandover = async () => {
    if (chosenRows.length === 0) return alert('Chưa tích chọn khách hàng nào.');
    if (missingTarget.length > 0) return alert(`Còn ${missingTarget.length} khách đã chọn nhưng chưa chọn "Sale mới".`);
    const lines = Object.entries(byTarget).map(([t, rows]) => `• ${nameOf(t)}: ${rows.length} khách — ${summaryText(rows)}`);
    if (!confirm(`Bàn giao dữ liệu của ${fromSource?.name || 'sale cũ'}:\n\n${lines.join('\n')}\n\n`
      + `Sau khi bàn giao, sale mới thấy và theo dõi tiếp; ${fromSource?.name || 'sale cũ'} không còn thấy các dữ liệu này.\n`
      + `Có thể hoàn tác ở phần "Lịch sử bàn giao" bên dưới.\n\nTiếp tục?`)) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const res = await api.saleHandoverApply(fromId, chosenRows.map(g => ({ customer_id: keyOf(g), to_user: targets[keyOf(g)] })));
      setMessage(`✓ Đã bàn giao: ${res?.customers || 0} khách hàng, ${res?.contracts || 0} hợp đồng, `
        + `${res?.cash_flow_batches || 0} lô Thanh toán hộ, ${res?.fx_contract_batches || 0} lô HĐ ngoại thương, `
        + `${res?.sales_contracts || 0} Sales Contract.`);
      await Promise.all([loadPreview(fromId), loadSources(), loadHistory()]);
    } catch (e) {
      setError('Không bàn giao được (chưa có gì bị thay đổi): ' + e.message);
    } finally {
      setBusy(false);
    }
  };

  const doUndo = async (h) => {
    if (!confirm(`Hoàn tác đợt ${h.kind === 'giao_le' ? 'giao lẻ' : 'bàn giao'} lúc ${fmtTime(h.handed_at)}`
      + ` (${h.from_name} → ${h.to_names})?\n\nDữ liệu sẽ trả lại cho người cũ. Bản ghi nào sau đó đã được giao tiếp cho người khác thì giữ nguyên.`)) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const res = await api.saleHandoverUndo(h.batch_id);
      setMessage(`✓ Đã hoàn tác: ${res?.customers || 0} khách hàng, ${res?.contracts || 0} hợp đồng, `
        + `${res?.cash_flow_batches || 0} lô Thanh toán hộ, ${res?.fx_contract_batches || 0} lô HĐ ngoại thương, `
        + `${res?.sales_contracts || 0} Sales Contract.`);
      await Promise.all([loadHistory(), loadSources(), fromId ? loadPreview(fromId) : null]);
    } catch (e) {
      setError('Không hoàn tác được: ' + e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-800">🔁 Bàn giao sale</h1>
        <p className="text-sm text-gray-500 mt-1">
          Chuyển khách hàng, hợp đồng (mua bán, vận chuyển, ủy thác), Thanh toán hộ, HĐ ngoại thương, Sales Contract
          của sale đã nghỉ sang sale mới. Chỉ chuyển những gì <b>do sale cũ làm</b> — hợp đồng của sale khác cùng khách giữ nguyên.
          Số hợp đồng, số tiền, chứng từ đã in không đổi.
        </p>
      </div>

      {error && <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg px-4 py-3 text-sm whitespace-pre-line">{error}</div>}
      {message && (
        <div className="bg-green-50 border border-green-200 text-green-800 rounded-lg px-4 py-3 text-sm flex items-center justify-between gap-3">
          <span>{message}</span>
          <button onClick={() => window.location.reload()} className="shrink-0 bg-green-600 text-white px-3 py-1 rounded-lg text-xs hover:bg-green-700">
            Tải lại trang để các màn khác cập nhật
          </button>
        </div>
      )}

      {/* Bước 1: chọn sale cũ */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-5">
        <div className="max-w-2xl">
          <SearchableSelect label="1. Chọn sale đã nghỉ (người bàn giao)" value={fromId} onChange={pickFrom}
            options={sourceOptions} placeholder="-- Chọn sale --" />
        </div>
        {fromSource && !fromSource.has_profile && (
          <p className="text-xs text-amber-700 mt-2">⚠ Tài khoản này đã bị xoá hồ sơ nhưng vẫn còn dữ liệu — chỉ admin đang thấy được các dữ liệu này.</p>
        )}
      </div>

      {/* Bước 2: chia khách cho sale mới */}
      {fromId && (
        <div className="bg-white rounded-xl shadow-sm border border-gray-100">
          <div className="p-5 border-b border-gray-100 flex flex-wrap items-center gap-3">
            <div className="text-sm font-medium text-gray-700 mr-auto">
              2. Dữ liệu của {fromSource?.name}: {loading ? 'đang tải...' : `${groups.length} khách — ${summaryText(groups)}`}
            </div>
            <span className="text-sm text-gray-600">Giao các dòng đã chọn cho:</span>
            <SaleSearchDropdown saleProfiles={targetProfiles} value={bulkTarget} onChange={setBulkTarget} placeholder="Chọn sale mới..." />
            <button onClick={applyBulkTarget} disabled={!bulkTarget || selected.size === 0}
              className="bg-blue-600 text-white px-3 py-1.5 rounded-lg text-sm hover:bg-blue-700 disabled:opacity-50">
              Áp dụng ({selected.size})
            </button>
          </div>

          {!loading && groups.length === 0 ? (
            <div className="p-8 text-center text-sm text-gray-400">Sale này không còn dữ liệu nào để bàn giao.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 text-gray-500 text-xs uppercase">
                  <tr>
                    <th className="px-4 py-3 w-10"><input type="checkbox" checked={allSelected} onChange={toggleAll} className="cursor-pointer" /></th>
                    <th className="text-left px-4 py-3">Khách hàng</th>
                    <th className="text-left px-4 py-3">Sale phụ trách hiện tại</th>
                    {COUNT_COLS.map(c => <th key={c.key} className="text-right px-3 py-3 whitespace-nowrap">{c.label}</th>)}
                    <th className="text-left px-4 py-3">Sale mới</th>
                  </tr>
                </thead>
                <tbody>
                  {groups.map(g => {
                    const k = keyOf(g);
                    return (
                      <tr key={k || '(trong)'} className={`border-t border-gray-100 ${selected.has(k) ? 'bg-blue-50/40' : ''}`}>
                        <td className="px-4 py-2 text-center"><input type="checkbox" checked={selected.has(k)} onChange={() => toggleOne(k)} className="cursor-pointer" /></td>
                        <td className="px-4 py-2">
                          <div className="text-gray-800">{g.customer_name || <span className="italic text-gray-400">(không rõ tên)</span>}</div>
                          <div className="text-xs text-gray-400 font-mono">{k || '(không có mã KH)'}</div>
                        </td>
                        <td className="px-4 py-2 text-gray-600 text-xs">{g.current_sale || '–'}</td>
                        {COUNT_COLS.map(c => <td key={c.key} className="px-3 py-2 text-right text-gray-700">{g[c.key] || <span className="text-gray-300">0</span>}</td>)}
                        <td className="px-4 py-2">
                          <SaleSearchDropdown saleProfiles={targetProfiles} value={targets[k] || ''}
                            onChange={uuid => { setTargets(prev => ({ ...prev, [k]: uuid })); setSelected(prev => new Set(prev).add(k)); }}
                            placeholder="Chọn sale mới..." />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {chosenRows.length > 0 && (
            <div className="p-5 border-t border-gray-100 bg-gray-50 rounded-b-xl space-y-2">
              <div className="text-sm font-medium text-gray-700">3. Xem lại trước khi bàn giao ({chosenRows.length} khách đã chọn):</div>
              <ul className="text-sm text-gray-700 list-disc pl-5">
                {Object.entries(byTarget).map(([t, rows]) => (
                  <li key={t}><b>{nameOf(t)}</b>: {rows.length} khách — {summaryText(rows)}</li>
                ))}
                {missingTarget.length > 0 && (
                  <li className="text-red-600">{missingTarget.length} khách chưa chọn sale mới</li>
                )}
              </ul>
              <button onClick={doHandover} disabled={busy || missingTarget.length > 0}
                className="bg-green-600 text-white px-5 py-2 rounded-lg text-sm font-medium hover:bg-green-700 disabled:opacity-50">
                {busy ? '⏳ Đang bàn giao...' : '✓ Bàn giao'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Lịch sử */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100">
        <div className="p-5 border-b border-gray-100 text-sm font-medium text-gray-700">Lịch sử bàn giao</div>
        {history.length === 0 ? (
          <div className="p-6 text-center text-sm text-gray-400">Chưa có lần bàn giao nào.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-gray-500 text-xs uppercase">
                <tr>
                  <th className="text-left px-4 py-3">Thời gian</th>
                  <th className="text-left px-4 py-3">Loại</th>
                  <th className="text-left px-4 py-3">Admin</th>
                  <th className="text-left px-4 py-3">Từ</th>
                  <th className="text-left px-4 py-3">Sang</th>
                  {COUNT_COLS.map(c => <th key={c.key} className="text-right px-3 py-3 whitespace-nowrap">{c.label}</th>)}
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody>
                {history.map(h => (
                  <tr key={h.batch_id} className="border-t border-gray-100">
                    <td className="px-4 py-2 whitespace-nowrap text-gray-600">{fmtTime(h.handed_at)}</td>
                    <td className="px-4 py-2 whitespace-nowrap">{h.kind === 'giao_le' ? 'Giao lẻ 1 HĐ' : 'Bàn giao'}</td>
                    <td className="px-4 py-2 text-gray-600">{h.handed_by_name}</td>
                    <td className="px-4 py-2 text-gray-700">{h.from_name}</td>
                    <td className="px-4 py-2 text-gray-700">{h.to_names}</td>
                    {COUNT_COLS.map(c => <td key={c.key} className="px-3 py-2 text-right text-gray-700">{h[c.key] || <span className="text-gray-300">0</span>}</td>)}
                    <td className="px-4 py-2 text-right whitespace-nowrap">
                      {h.undone_at
                        ? <span className="text-xs text-gray-400">Đã hoàn tác {fmtTime(h.undone_at)}</span>
                        : <button onClick={() => doUndo(h)} disabled={busy}
                            className="text-xs text-red-600 hover:text-red-800 hover:underline disabled:opacity-50">↩ Hoàn tác</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
