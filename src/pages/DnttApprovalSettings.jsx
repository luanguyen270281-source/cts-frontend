// File: src/pages/DnttApprovalSettings.jsx
// Cài đặt → Quy trình duyệt ĐNTT: chọn người duyệt từng cấp (chỉ Admin). Lưu ở app_storage 'dntt_approval_flow'
// (chỉ Admin ghi được — đã có sẵn quy tắc trên Supabase). Cuối trang: Dọn ảnh ĐNTT hằng tháng.
import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { DNTT_STATUSES, LEVEL_NAMES } from '../utils/dntt';

const LEVELS = [
  { key: 'kt1', label: `${LEVEL_NAMES[1]} duyệt` },
  { key: 'kt2', label: `${LEVEL_NAMES[2]} duyệt` },
  { key: 'kt3', label: `${LEVEL_NAMES[3]} duyệt + Thanh toán` },
];

// Dropdown chọn nhiều người (có ô tìm)
const MultiUserSelect = ({ label, value, onChange, users }) => {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const ref = useRef(null);
  useEffect(() => {
    const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);
  const names = value.map(id => users.find(u => u.id === id)?.name || '(tài khoản không còn dùng được)');
  const shown = users.filter(u => u.name.toLowerCase().includes(q.trim().toLowerCase()));
  const toggle = (id) => onChange(value.includes(id) ? value.filter(x => x !== id) : [...value, id]);
  return (
    <div ref={ref} className="relative">
      <label className="block text-xs font-medium text-gray-600 mb-1">{label}</label>
      <button type="button" onClick={() => setOpen(o => !o)}
        className="w-full min-h-[38px] border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white text-left flex items-center justify-between">
        <span className={names.length ? 'text-gray-800' : 'text-gray-400'}>{names.length ? names.join(', ') : '-- Chưa chọn ai --'}</span>
        <span className="text-gray-400 ml-2">▾</span>
      </button>
      {open && (
        <div className="absolute z-30 mt-1 w-full bg-white border border-gray-200 rounded-lg shadow-lg">
          <div className="p-2 border-b border-gray-100">
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="🔍 Tìm theo tên..." autoFocus
              className="w-full border border-gray-200 rounded-lg px-2.5 py-1.5 text-sm" />
          </div>
          <div className="max-h-64 overflow-y-auto">
            {shown.length === 0 && <div className="px-3 py-3 text-sm text-gray-400 text-center">Không có ai phù hợp</div>}
            {shown.map(u => (
              <label key={u.id} className="flex items-center gap-2 px-3 py-2 text-sm hover:bg-blue-50 cursor-pointer">
                <input type="checkbox" checked={value.includes(u.id)} onChange={() => toggle(u.id)} />
                <span>{u.name}</span>
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

// Công tắc bật dần quy trình duyệt HĐNT: tắt = chỉ người thử thấy, bật = mọi người dùng cho phiếu tạo mới.
const HdntRollout = ({ people }) => {
  const [saved, setSaved] = useState(null);
  const [testers, setTesters] = useState([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  useEffect(() => {
    api.getHdntRollout().then(v => { setSaved(v); setTesters(v.testers); }).catch(e => setMsg('Không tải được: ' + e.message));
  }, []);
  const save = async (patch, done) => {
    setBusy(true); setMsg('');
    const next = { ...saved, ...patch };
    next.started = next.started || next.enabled;
    try { await api.saveHdntRollout(next); setSaved(next); setMsg(`✅ ${done} Mọi người tải lại trang (F5) để áp dụng.`); }
    catch (e) { setMsg('❌ Không lưu được: ' + e.message); }
    setBusy(false);
  };
  const toggle = () => {
    const ask = saved.enabled
      ? 'TẮT quy trình duyệt HĐNT?\n\nPhiếu tạo từ lúc này quay về kiểu cũ (Lưu và In, không duyệt). Các phiếu đang duyệt dở vẫn duyệt tiếp được.'
      : 'BẬT quy trình duyệt HĐNT cho TẤT CẢ mọi người?\n\nMọi phiếu HĐNT tạo từ lúc này phải gửi duyệt từng lệnh. Phiếu cũ giữ nguyên như trước.';
    if (window.confirm(ask)) save({ enabled: !saved.enabled }, saved.enabled ? 'Đã tắt.' : 'Đã bật.');
  };
  if (!saved) return <div className="mt-6 pt-5 border-t border-gray-200 text-sm text-gray-400">{msg || 'Đang tải...'}</div>;
  const testersDirty = JSON.stringify(testers) !== JSON.stringify(saved.testers);
  return (
    <div className="mt-6 pt-5 border-t border-gray-200" data-testid="hdnt-rollout">
      <h3 className="font-bold text-gray-800 mb-1">🏦 Áp dụng cho Hợp đồng ngoại thương</h3>
      <p className="text-xs text-gray-500 mb-3">
        HĐNT dùng chung người duyệt 3 cấp ở trên, nhưng duyệt theo <b>từng lệnh thanh toán</b>. Chỉ phiếu tạo sau khi bật mới phải duyệt.
        Khi đang tắt, chỉ những người trong danh sách dùng thử thấy và dùng được phần này.
      </p>
      <div className="flex items-center gap-3 mb-4 text-sm">
        <span>Trạng thái: {saved.enabled ? <b className="text-emerald-700">Đang bật cho tất cả</b> : <b className="text-gray-600">Đang tắt{saved.testers.length ? ` (dùng thử ${saved.testers.length} người)` : ''}</b>}</span>
        <button onClick={toggle} disabled={busy} className={`px-4 py-2 rounded-lg text-sm text-white disabled:opacity-50 ${saved.enabled ? 'bg-gray-500 hover:bg-gray-600' : 'bg-emerald-600 hover:bg-emerald-700'}`}>
          {saved.enabled ? 'Tắt' : 'Bật cho tất cả'}</button>
      </div>
      {!saved.enabled && (
        <div className="flex items-end gap-3 max-w-2xl">
          <div className="flex-1"><MultiUserSelect label="Người dùng thử" users={people} value={testers} onChange={setTesters} /></div>
          <button onClick={() => save({ testers }, 'Đã lưu danh sách dùng thử.')} disabled={!testersDirty || busy}
            className="px-4 py-2 rounded-lg text-sm bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50">Lưu người dùng thử</button>
        </div>
      )}
      {msg && <div className="mt-2 text-sm text-gray-700">{msg}</div>}
    </div>
  );
};

const mb = (bytes) => `${(Number(bytes || 0) / 1024 / 1024).toFixed(1)} MB`;
const fmtDay = (iso) => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '');

const RUN_STATUS = {
  ok: { label: 'Thành công', cls: 'text-emerald-700' },
  partial: { label: 'Còn ảnh chưa xoá được', cls: 'text-amber-700' },
  blocked: { label: 'Chốt an toàn đã dừng, chưa xoá', cls: 'text-red-700' },
  error: { label: 'Lỗi', cls: 'text-red-700' },
};
const fmtRunTime = (iso) => new Date(iso).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' });

// Dọn ảnh ĐNTT hằng tháng (đã chốt 18/12/2026): TỰ ĐỘNG 7h sáng ngày 1 (Edge Function dntt-clean-images + lịch hẹn
// giờ), nút ở đây là dự phòng. Xoá ảnh QR + ảnh thanh toán của các ĐNTT "Đã thanh toán" có ngày thanh toán TRƯỚC
// ngày 1 tháng hiện tại. Bấm "Kiểm tra" trước để thấy số ảnh / dung lượng. Hiện nhật ký các lần dọn gần nhất.
const DnttImageCleanup = () => {
  const [runs, setRuns] = useState(null);
  const loadRuns = () => api.dnttCleanRuns().then(setRuns).catch(() => setRuns([]));
  useEffect(() => { loadRuns(); }, []);
  const [info, setInfo] = useState(null);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const check = async () => {
    setBusy('check'); setMsg('');
    try { setInfo(await api.dnttCleanImagesList()); }
    catch (e) { setMsg('❌ Không kiểm tra được: ' + e.message); }
    setBusy('');
  };
  const clean = async () => {
    const files = info?.files || [];
    if (!files.length) return;
    if (!window.confirm(`XOÁ VĨNH VIỄN ${files.length} ảnh (${mb(info.total_bytes)}) của ${info.requests} ĐNTT đã thanh toán trước ${fmtDay(info.cutoff)}?\n\nẢnh xoá rồi không lấy lại được. Các ĐNTT đó vẫn giữ nguyên số liệu, chỉ không còn ảnh.`)) return;
    setBusy('clean'); setMsg('');
    try {
      const r = await api.dnttCleanImages(files, (done, total) => setMsg(`⏳ Đang xoá ${done}/${total} ảnh...`));
      setMsg(`✅ Đã xoá ${r.deleted} ảnh, ghi "đã dọn ảnh" cho ${r.marked} ĐNTT.`
        + (r.failed.length ? ` ⚠️ ${r.failed.length} ảnh chưa xoá được — bấm Kiểm tra rồi dọn lại.` : ''));
      setInfo(await api.dnttCleanImagesList());
    } catch (e) { setMsg('❌ ' + e.message); }
    loadRuns();
    setBusy('');
  };
  return (
    <div className="mt-6 pt-5 border-t border-gray-200">
      <h3 className="font-bold text-gray-800 mb-1">🧹 Dọn ảnh ĐNTT hằng tháng</h3>
      <p className="text-xs text-gray-500 mb-3">
        <b>Tự động 7h sáng ngày 1 hằng tháng</b> để giảm dung lượng kho: xoá ảnh QR + ảnh thanh toán của các ĐNTT <b>Đã thanh toán</b> có
        ngày thanh toán <b>trước ngày 1 tháng đó</b>. ĐNTT chưa thanh toán (đang chờ duyệt, bị từ chối, dự thảo) giữ nguyên ảnh.
        Xoá rồi không lấy lại được. Nút bên dưới để dọn tay khi cần (ví dụ lần tự động bị lỗi).
      </p>
      {runs && (
        <div className="mb-3 text-sm">
          {runs.length === 0 ? <span className="text-gray-400">Chưa có lần dọn nào.</span> : (
            <>
              {(() => {
                const last = runs.find(r => r.mode === 'auto');
                return last ? (
                  <div className={`mb-1 ${(RUN_STATUS[last.status] || {}).cls || ''}`}>
                    {last.status === 'ok' || last.status === 'partial' ? '✅' : '❌'} Lần dọn tự động gần nhất: {fmtRunTime(last.created_at)} — {(RUN_STATUS[last.status] || {}).label || last.status}
                    {last.files_deleted ? `, đã xoá ${last.files_deleted} ảnh (${mb(last.bytes_freed)})` : ''}{last.message ? ` — ${last.message}` : ''}
                  </div>
                ) : <div className="mb-1 text-gray-400">Chưa có lần dọn tự động nào.</div>;
              })()}
              <details className="text-xs text-gray-600">
                <summary className="cursor-pointer text-gray-500">Nhật ký {runs.length} lần dọn gần nhất</summary>
                <table className="mt-1 border-collapse">
                  <tbody>
                    {runs.map(r => (
                      <tr key={r.id}>
                        <td className="pr-3 py-0.5 whitespace-nowrap">{fmtRunTime(r.created_at)}</td>
                        <td className="pr-3">{r.mode === 'auto' ? 'Tự động' : `Bấm tay — ${r.actor_name || ''}`}</td>
                        <td className={`pr-3 ${(RUN_STATUS[r.status] || {}).cls || ''}`}>{(RUN_STATUS[r.status] || {}).label || r.status}</td>
                        <td className="pr-3">xoá {r.files_deleted} ảnh ({mb(r.bytes_freed)}){r.files_failed ? `, lỗi ${r.files_failed}` : ''}, {r.requests_marked} ĐNTT</td>
                        <td className="text-gray-400">{r.message || ''}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </details>
            </>
          )}
        </div>
      )}
      <div className="flex items-center gap-3 flex-wrap">
        <button onClick={check} disabled={!!busy}
          className="px-4 py-2 rounded-lg text-sm border border-gray-300 text-gray-700 hover:bg-gray-50 disabled:opacity-50">
          {busy === 'check' ? '⏳ Đang kiểm tra...' : 'Kiểm tra ảnh cần dọn'}
        </button>
        {info && info.files.length > 0 && (
          <button onClick={clean} disabled={!!busy}
            className="px-4 py-2 rounded-lg text-sm bg-red-600 text-white hover:bg-red-700 disabled:opacity-50">
            {busy === 'clean' ? '⏳ Đang dọn...' : `Xoá ${info.files.length} ảnh (${mb(info.total_bytes)})`}
          </button>
        )}
      </div>
      {info && (
        <div className="mt-3 text-sm text-gray-700">
          Kho ảnh ĐNTT hiện có <b>{info.all_files}</b> ảnh ({mb(info.all_bytes)}).{' '}
          {info.files.length
            ? <>Đến hạn dọn: <b>{info.files.length}</b> ảnh ({mb(info.total_bytes)}) của <b>{info.requests}</b> ĐNTT đã thanh toán trước {fmtDay(info.cutoff)}.</>
            : <>Không có ảnh nào đến hạn dọn (ĐNTT đã thanh toán trước {fmtDay(info.cutoff)}).</>}
        </div>
      )}
      {msg && <div className="mt-2 text-sm text-gray-700">{msg}</div>}
    </div>
  );
};

export const DnttApprovalSettings = () => {
  const [admins, setAdmins] = useState([]);
  const [people, setPeople] = useState([]); // mọi tài khoản đã duyệt — chọn người dùng thử HĐNT
  const [saved, setSaved] = useState({ kt1: [], kt2: [], kt3: [] });
  const [draft, setDraft] = useState({ kt1: [], kt2: [], kt3: [] });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    (async () => {
      try {
        const [profiles, flow] = await Promise.all([api.adminListProfiles(), api.getDnttApprovalFlow()]);
        setAdmins(profiles.filter(p => p.role === 'admin')
          .map(p => ({ id: p.id, name: p.full_name || p.email || p.id }))
          .sort((a, b) => a.name.localeCompare(b.name, 'vi')));
        setPeople(profiles.filter(p => p.approved || p.role === 'admin')
          .map(p => ({ id: p.id, name: p.full_name || p.email || p.id })).sort((a, b) => a.name.localeCompare(b.name, 'vi')));
        setSaved(flow); setDraft(flow);
      } catch (e) { setMsg('Không tải được cấu hình: ' + e.message); }
      setLoading(false);
    })();
  }, []);

  const dirty = JSON.stringify(saved) !== JSON.stringify(draft);
  const save = async () => {
    setSaving(true); setMsg('');
    try { await api.saveDnttApprovalFlow(draft); setSaved(draft); setMsg('✅ Đã lưu quy trình duyệt.'); }
    catch (e) { setMsg('❌ Không lưu được: ' + e.message); }
    setSaving(false);
  };

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-6">
      <h2 className="text-lg font-bold text-gray-800 mb-1">✅ Quy trình duyệt ĐNTT + Hợp đồng ngoại thương</h2>
      <p className="text-xs text-gray-500 mb-4">
        ĐNTT đi lần lượt: Sale gửi duyệt → {LEVEL_NAMES[1]} → {LEVEL_NAMES[2]} → {LEVEL_NAMES[3]} → {LEVEL_NAMES[3]} ghi nhận thanh toán. Mỗi cấp có thể từ chối (bắt buộc Note).
        Chỉ người được chọn ở cấp nào mới phản hồi được cấp đó; một người có thể ở nhiều cấp. Để trống một cấp thì ĐNTT sẽ dừng ở cấp đó (không tự bỏ qua).
      </p>

      <div className="mb-5 overflow-x-auto">
        <table className="text-sm border-collapse w-full">
          <thead><tr className="bg-gray-50 text-gray-600 text-xs uppercase">
            <th className="text-left px-3 py-2 border border-gray-200 w-40">Trạng thái</th>
            <th className="text-left px-3 py-2 border border-gray-200">Ý nghĩa</th>
          </tr></thead>
          <tbody>
            {DNTT_STATUSES.map(s => (
              <tr key={s.value}>
                <td className="px-3 py-1.5 border border-gray-200"><span className={`px-2 py-0.5 rounded text-xs font-medium ${s.cls}`}>{s.label}</span></td>
                <td className="px-3 py-1.5 border border-gray-200 text-gray-600">{s.desc}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {loading ? <div className="text-sm text-gray-400">Đang tải...</div> : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {LEVELS.map(l => (
              <MultiUserSelect key={l.key} label={l.label} users={admins} value={draft[l.key]}
                onChange={(ids) => setDraft(d => ({ ...d, [l.key]: ids }))} />
            ))}
          </div>
          <div className="flex items-center gap-3 mt-5">
            <button onClick={() => { setDraft(saved); setMsg(''); }} disabled={!dirty || saving}
              className="px-4 py-2 rounded-lg text-sm border border-gray-300 text-gray-700 hover:bg-gray-50 disabled:opacity-50">Hủy</button>
            <button onClick={save} disabled={!dirty || saving}
              className="px-4 py-2 rounded-lg text-sm bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50">
              {saving ? '⏳ Đang lưu...' : 'Lưu quy trình'}
            </button>
            {msg && <span className="text-sm text-gray-600">{msg}</span>}
          </div>
        </>
      )}
      <HdntRollout people={people} />
      <DnttImageCleanup />
    </div>
  );
};
