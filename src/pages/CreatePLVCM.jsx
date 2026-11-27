// File: src/pages/CreatePLVCM.jsx
// Tạo / Sửa Phụ Lục Hợp Đồng — khối "Hợp đồng vận chuyển (Mới)".
// Dùng khi khách KHÔNG làm mới hợp đồng: chọn 1 HĐ Nguyên Tắc vận chuyển CŨ (HDNT_VC) → Bên A / Bên B
// tự điền theo đúng thông tin đã ký trong HĐNT đó (customerSnapshot / sellerSnapshot), phụ lục sửa phạm
// vi dịch vụ + xuất 01 hóa đơn GTGT gồm 02 dòng. Đơn đặt dịch vụ / Biên bản BG của khối mới có thể căn cứ vào phụ lục này.
import { useState, useEffect, useRef } from 'react';
import { SearchableSelect } from '../components/SearchableSelect';
import { SaleSearchDropdown } from '../components/SaleSearchDropdown';
import { Alert } from '../components/Alert';
import { PartyInfoCard } from '../components/PartyInfoCard';
import { ContractIdPreview } from '../components/ContractIdPreview';
import { PLVCMPreview } from '../previews/PLVCMPreview';
import { api } from '../lib/api';

// Số phụ lục: "<STT 2 số>/PLHĐNT-<số HĐNT cũ>" (VD 01/PLHĐNT-250101/AB/001/HĐNTVC/CTS-XYZ)
const buildPlId = (stt, hdntId) => (hdntId ? `${String(stt || '').padStart(2, '0')}/PLHĐNT-${hdntId}` : '');

export const CreatePLVCM = ({ sellers, customers, onSave, setPage, editData, isAdmin = false, saleProfiles = [] }) => {
  const isEdit = !!editData;
  const today = new Date().toISOString().slice(0, 10);
  const [saving, setSaving] = useState(false);
  const [assignedSaleUuid, setAssignedSaleUuid] = useState(editData?._assignedTo || '');
  const [hdntId, setHdntId] = useState(editData?.relatedContracts?.hdnt_vc || '');
  // Thông tin lấy từ HĐNT cũ đã chọn: { customerId, sellerId, customerSnapshot, sellerSnapshot, date, saleCode }
  const [hdnt, setHdnt] = useState(() => isEdit ? {
    customerId: editData.customerId, sellerId: editData.sellerId,
    customerSnapshot: editData.customerSnapshot, sellerSnapshot: editData.sellerSnapshot,
    date: editData.relatedDates?.hdnt_vc || '', saleCode: editData.saleCode || '',
  } : null);
  const [loadingHdnt, setLoadingHdnt] = useState(false);
  const [stt, setStt] = useState(editData?.stt || '01');
  const [date, setDate] = useState(editData?.date || today);
  const [applyFrom, setApplyFrom] = useState(editData?.applyFrom || editData?.date || today);
  const applyFromTouched = useRef(isEdit);
  const [showPreview, setShowPreview] = useState(false);
  // null = số phụ lục tự sinh; khác null = người dùng đã tự sửa
  const [idOverride, setIdOverride] = useState(editData?.contractId ?? null);

  // Danh sách nhẹ HĐNT vận chuyển CŨ + các phụ lục đã có (để gợi ý STT phụ lục tiếp theo)
  const [oldHdnts, setOldHdnts] = useState([]);
  const [allPLs, setAllPLs] = useState([]);
  useEffect(() => {
    api.searchRelatedContracts('HDNT_VC')
      .then(rows => setOldHdnts(rows.map(r => ({ id: r.id, contractId: r.contract_id, customerLabel: r.customer_label, date: r.date || '' }))))
      .catch(e => console.error('Không tải được danh sách HĐNT vận chuyển:', e.message));
    api.searchRelatedContracts('PL_VCM')
      .then(rows => setAllPLs(rows.map(r => r.contract_id)))
      .catch(e => console.error('Không tải được danh sách Phụ lục:', e.message));
  }, []);

  const selectHdnt = async (contractId) => {
    setHdntId(contractId);
    setIdOverride(null);
    const row = oldHdnts.find(h => h.contractId === contractId);
    if (!row) { setHdnt(null); return; }
    setLoadingHdnt(true);
    try {
      const full = await api.getContractFull(row.id);
      const d = full?.data || {};
      setHdnt({
        customerId: d.customerId, sellerId: d.sellerId,
        // Ưu tiên đúng thông tin đã ký trong HĐNT cũ; HĐNT rất cũ chưa có snapshot thì lấy thông tin hiện tại
        customerSnapshot: d.customerSnapshot || customers[d.customerId] || {},
        sellerSnapshot: d.sellerSnapshot || sellers[d.sellerId] || {},
        date: d.date || row.date, saleCode: d.saleCode || '',
      });
      // Gợi ý STT = số phụ lục đã có của HĐNT này + 1
      const existing = allPLs.filter(id => id.endsWith(`/PLHĐNT-${contractId}`)).length;
      if (!isEdit) setStt(String(existing + 1).padStart(2, '0'));
    } catch (e) {
      alert('Không tải được HĐ Nguyên Tắc đã chọn: ' + e.message);
      setHdnt(null);
    } finally {
      setLoadingHdnt(false);
    }
  };

  const customer = hdnt?.customerSnapshot || {};
  const seller = hdnt?.sellerSnapshot || {};
  const saleCode = customers[hdnt?.customerId]?.assignedSale?.code || hdnt?.saleCode || '';
  const autoContractId = buildPlId(stt, hdntId);
  const contractId = idOverride !== null ? idOverride : autoContractId;

  const getContract = () => (hdnt && hdntId) ? {
    ...(isEdit ? { _dbId: editData._dbId } : {}),
    contractId, type: 'PL_VCM', customerId: hdnt.customerId, sellerId: hdnt.sellerId, saleCode, stt,
    customerName: customer.companyName, date, applyFrom, status: editData?.status || 'Hiệu lực',
    customerSnapshot: customer, sellerSnapshot: seller,
    relatedContracts: { hdnt_vc: hdntId }, relatedDates: { hdnt_vc: hdnt.date || '' },
  } : null;

  const save = async () => {
    if (saving) return;
    if (!hdntId || !hdnt) return alert('Vui lòng chọn HĐ Nguyên Tắc vận chuyển (cũ)');
    if (!String(stt).trim()) return alert('Vui lòng nhập số thứ tự phụ lục');
    if (!contractId.trim()) return alert('Số phụ lục không được để trống');
    if (!applyFrom) return alert('Vui lòng nhập ngày bắt đầu áp dụng');
    setSaving(true);
    try {
      if (!isEdit || contractId !== editData.contractId) {
        const exists = await api.contractIdExists(contractId);
        if (exists) return alert('Số phụ lục đã tồn tại:\n' + contractId);
      }
      await onSave(getContract(), isEdit ? editData.contractId : null, assignedSaleUuid || null);
      setPage('pl_vcm');
    } finally {
      setSaving(false);
    }
  };

  const preview = getContract();
  const hdntOptions = oldHdnts.map(h => ({ value: h.contractId, label: `${h.contractId} — ${h.customerLabel || ''}${h.date ? ` (${h.date})` : ''}` }));
  // Đang sửa mà HĐNT cũ không còn trong danh sách (VD đã bị xóa) — vẫn hiện để không mất giá trị
  if (hdntId && !oldHdnts.some(h => h.contractId === hdntId)) hdntOptions.unshift({ value: hdntId, label: hdntId });

  return (
    <div className="max-w-4xl">
      <div className="flex items-center gap-3 mb-6">
        <button onClick={() => setPage('pl_vcm')} className="text-blue-600 hover:text-blue-800 text-sm">← Quay lại</button>
        <h1 className="text-2xl font-bold text-gray-800">{isEdit ? '✏️ Sửa Phụ Lục Hợp Đồng (Vận chuyển mới)' : 'Tạo Phụ Lục Hợp Đồng (Vận chuyển mới)'}</h1>
        {isEdit && <span className="text-sm text-gray-500 font-mono">{editData.contractId}</span>}
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 mb-4">
        <Alert type="info">Dùng khi khách <strong>không làm mới hợp đồng</strong>: chọn HĐ Nguyên Tắc vận chuyển cũ, Bên A / Bên B tự điền theo hợp đồng đó.</Alert>

        <div className="mb-4">
          <SearchableSelect
            label="HĐ Nguyên Tắc vận chuyển (cũ)" required
            value={hdntId} onChange={selectHdnt}
            placeholder="-- Chọn HĐNT vận chuyển cũ --"
            options={hdntOptions}
          />
        </div>

        {loadingHdnt && <div className="text-sm text-gray-400 mb-4">⏳ Đang tải thông tin HĐNT...</div>}
        {hdnt && !loadingHdnt && (
          <div className="grid grid-cols-2 gap-4 mb-4">
            <PartyInfoCard title="Bên Thuê Dịch Vụ (theo HĐNT cũ)" p={customer} extra={saleCode ? <span className="text-gray-400 font-normal"> • Sale: {saleCode}</span> : null} />
            <PartyInfoCard title="Bên Cung Cấp Dịch Vụ (theo HĐNT cũ)" p={seller} />
          </div>
        )}

        {isAdmin && (
          <div className="mb-4">
            <label className="block text-xs font-medium text-gray-600 mb-1">👤 Sale phụ trách <span className="text-gray-400">(admin gán)</span></label>
            <SaleSearchDropdown saleProfiles={saleProfiles} value={assignedSaleUuid} onChange={setAssignedSaleUuid} placeholder="Giao cho sale..." />
          </div>
        )}

        <div className="grid grid-cols-3 gap-4 mb-4">
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">STT phụ lục (2 số) <span className="text-red-500">*</span></label>
            <input value={stt} onChange={e => setStt(e.target.value.replace(/\D/g, '').slice(0, 2))} placeholder="VD: 01"
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300" />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Ngày ký phụ lục</label>
            <input type="date" value={date} onChange={e => { setDate(e.target.value); if (!applyFromTouched.current) setApplyFrom(e.target.value); }}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300" />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Áp dụng cho Đơn đặt dịch vụ từ ngày <span className="text-red-500">*</span></label>
            <input type="date" value={applyFrom} onChange={e => { applyFromTouched.current = true; setApplyFrom(e.target.value); }}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300" />
          </div>
        </div>

        {hdntId && (
          <ContractIdPreview
            id={contractId}
            onChange={setIdOverride}
            isAuto={idOverride === null}
            onReset={() => setIdOverride(null)}
          />
        )}
      </div>

      <div className="flex gap-2 mb-4">
        <button onClick={() => setShowPreview(p => !p)} className="bg-gray-100 px-4 py-2 rounded-lg hover:bg-gray-200 text-sm">
          {showPreview ? '🙈 Ẩn xem trước' : '👁️ Xem trước phụ lục'}
        </button>
        <button onClick={save} disabled={saving || loadingHdnt} className="bg-green-600 text-white px-6 py-2 rounded-lg hover:bg-green-700 text-sm font-medium shadow disabled:opacity-50">{saving ? '⏳ Đang lưu...' : isEdit ? '✓ Lưu thay đổi' : '✓ Lưu phụ lục'}</button>
      </div>

      {showPreview && preview && (
        <div className="bg-white rounded-xl shadow-sm border-2 border-dashed border-gray-300 p-8">
          <PLVCMPreview c={preview} seller={seller} customer={customer} />
        </div>
      )}
    </div>
  );
};
