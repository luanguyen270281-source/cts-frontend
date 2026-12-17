// File: src/pages/DnttApprovalSettings.jsx
// Cài đặt → Quy trình duyệt ĐNTT: chọn người duyệt từng cấp (chỉ Admin). Lưu ở app_storage 'dntt_approval_flow'
// (chỉ Admin ghi được — đã có sẵn quy tắc trên Supabase).
import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { DNTT_STATUSES } from '../utils/dntt';

const LEVELS = [
  { key: 'kt1', label: 'Kế toán 1 duyệt' },
  { key: 'kt2', label: 'Kế toán 2 duyệt' },
  { key: 'kt3', label: 'Kế toán 3 duyệt + Thanh toán' },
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
  const names = value.map(id => users.find(u => u.id === id)?.name || '(tài khoản không còn là Admin)');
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
            {shown.length === 0 && <div className="px-3 py-3 text-sm text-gray-400 text-center">Không có Admin phù hợp</div>}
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

export const DnttApprovalSettings = () => {
  const [admins, setAdmins] = useState([]);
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
      <h2 className="text-lg font-bold text-gray-800 mb-1">✅ Quy trình duyệt ĐNTT (Thanh toán hộ)</h2>
      <p className="text-xs text-gray-500 mb-4">
        ĐNTT đi lần lượt: Sale gửi duyệt → Kế toán 1 → Kế toán 2 → Kế toán 3 → Kế toán 3 ghi nhận thanh toán. Mỗi cấp có thể từ chối (bắt buộc Note).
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
    </div>
  );
};
