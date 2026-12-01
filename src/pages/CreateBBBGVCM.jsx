// File: src/pages/CreateBBBGVCM.jsx
import { useState, useEffect, useRef } from 'react';
import { Select } from '../components/Select';
import { SearchableSelect } from '../components/SearchableSelect';
import { SaleSearchDropdown } from '../components/SaleSearchDropdown';
import { Alert } from '../components/Alert';
import { PartyInfoCard } from '../components/PartyInfoCard';
import { ContractIdPreview } from '../components/ContractIdPreview';
import { TwoInvoiceFeeInputs } from '../components/TwoInvoiceFeeInputs';
import { buildTwoInvoiceGoods } from '../previews/TwoInvoiceFeeTable';
import { BBBGVCMPreview } from '../previews/BBBGVCMPreview';
import { buildContractId, SHOW_PL_VCM } from '../helpers';
import { buildCustomerOptions, parseCustomerOptionValue, encodeCustomerOptionValue, findBranchIndexForSnapshot } from '../utils/customerOptions';
import { api } from '../lib/api';
import { loadBasisOptions, resolveBasis, basisValueFromRefs, parseBasisValue, pickBasisRefs, basisLabel } from '../utils/vcmBasis';
import { buildSellerOptions } from '../utils/sellerOptions';

export const CreateBBBGVCM = ({ sellers, customers, onSave, setPage, editData, isAdmin = false, saleProfiles = [] }) => {
  const isEdit = !!editData;
  const [saving, setSaving] = useState(false);
  const [assignedSaleUuid, setAssignedSaleUuid] = useState(editData?._assignedTo || '');
  const [sellerId, setSellerId] = useState(editData?.sellerId || '');
  const [customerId, setCustomerId] = useState(editData?.customerId || '');
  const [stt, setStt] = useState(editData?.stt || '');
  const [date, setDate] = useState(editData?.date || new Date().toISOString().slice(0, 10));
  // 1 hóa đơn GTGT gồm 2 dòng: [0] Cước vận chuyển quốc tế (mặc định VAT 0%), [1] Phí dịch vụ logistics trong nước (mặc định VAT 8%)
  const [fee1, setFee1] = useState(editData?.goods?.[0]?.donGia ?? '');
  const [vat1, setVat1] = useState(editData?.goods?.[0]?.vatRate ?? 0);
  const [fee2, setFee2] = useState(editData?.goods?.[1]?.donGia ?? '');
  const [vat2, setVat2] = useState(editData?.goods?.[1]?.vatRate ?? 8);
  // Căn cứ hợp đồng: HĐNT mới (HDNT_VCM) hoặc Phụ lục kèm HĐNT cũ (PL_VCM) — xem utils/vcmBasis.js
  const [basis, setBasis] = useState(() => basisValueFromRefs(editData?.relatedContracts));
  const [basisRefs, setBasisRefs] = useState(() => pickBasisRefs(editData?.relatedContracts, editData?.relatedDates));
  const [ddhVcId, setDdhVcId] = useState(editData?.relatedContracts?.ddh_vcm || '');
  const [declarationNo, setDeclarationNo] = useState(editData?.declarationNo || '');
  const [packageInfo, setPackageInfo] = useState(editData?.packageInfo || '');
  const [otherInfo, setOtherInfo] = useState(editData?.otherInfo || '');
  const [showPreview, setShowPreview] = useState(false);
  // null = số hợp đồng tự sinh theo thông tin bên dưới; nếu khác null là người dùng đã tự sửa
  const [idOverride, setIdOverride] = useState(editData?.contractId ?? null);
  const seller = sellers[sellerId] || {};
  // null = đang dùng Mã gốc. Khi sửa: dò lại đúng nhánh đã chọn lúc tạo (từ customerSnapshot)
  const [branchIndex, setBranchIndex] = useState(() => isEdit ? findBranchIndexForSnapshot(customers[editData.customerId], editData.customerSnapshot) : null);
  const rawCustomer = customers[customerId] || {};
  const selectedBranch = branchIndex != null ? rawCustomer.branches?.[branchIndex] : null;
  // Neu da chon 1 nhanh cu the, dung dung thong tin (ten, dia chi, MST...) cua nhanh do thay vi luon la thong tin goc.
  const customer = selectedBranch ? { ...rawCustomer, ...selectedBranch } : rawCustomer;
  const saleCode = customer.assignedSale?.code || '';

  const [allBasis, setAllBasis] = useState([]);
  const [allDDHs, setAllDDHs] = useState([]);
  useEffect(() => {
    loadBasisOptions()
      .then(setAllBasis)
      .catch(e => console.error('Không tải được danh sách HĐNT / Phụ lục liên quan:', e.message));
    api.searchRelatedContracts('DDH_VCM')
      .then(rows => setAllDDHs(rows.map(r => ({ id: r.id, contractId: r.contract_id, customerId: r.customer_id, sellerId: r.seller_id, date: r.date || '' }))))
      .catch(e => console.error('Không tải được danh sách Đơn Đặt Dịch Vụ liên quan:', e.message));
  }, []);

  const matchingBasis = allBasis.filter(c => c.customerId === customerId && c.sellerId === sellerId);
  const matchingDDHs = allDDHs.filter(c => c.customerId === customerId && c.sellerId === sellerId).sort((a, b) => b.contractId.localeCompare(a.contractId));

  // reqId: bỏ qua kết quả về muộn của lần chọn trước (chọn căn cứ / chọn đơn đặt dịch vụ)
  const reqId = useRef(0);
  const applyBasis = (value) => {
    setBasis(value);
    const my = ++reqId.current;
    const { kind, contractId: cid } = parseBasisValue(value);
    const opt = allBasis.find(o => o.kind === kind && o.contractId === cid);
    if (!opt) { setBasisRefs({ relatedContracts: {}, relatedDates: {} }); return; }
    resolveBasis(opt)
      .then(r => { if (my === reqId.current) setBasisRefs(r); })
      .catch(e => alert('Không tải được căn cứ hợp đồng: ' + e.message));
  };

  // Lấy 2 khoản phí + thuế suất từ Đơn đặt dịch vụ đã gắn (null = bỏ gắn → xóa trắng phí)
  const applyFees = (g) => {
    setFee1(g?.[0]?.donGia ?? ''); setVat1(g?.[0]?.vatRate ?? 0);
    setFee2(g?.[1]?.donGia ?? ''); setVat2(g?.[1]?.vatRate ?? 8);
  };

  // Gắn 1 Đơn đặt dịch vụ: lấy 2 khoản phí + căn cứ hợp đồng (HĐNT mới / Phụ lục) của chính đơn đó
  const applyDDH = (d, onError) => {
    setDdhVcId(d?.contractId || '');
    if (!d) { applyFees(null); return; }
    const my = ++reqId.current;
    api.getContractFull(d.id)
      .then(res => {
        if (my !== reqId.current) return;
        const data = res?.data || {};
        applyFees(data.goods);
        const refs = pickBasisRefs(data.relatedContracts, data.relatedDates);
        if (Object.keys(refs.relatedContracts).length) { setBasis(basisValueFromRefs(refs.relatedContracts)); setBasisRefs(refs); }
      })
      .catch(onError);
  };

  // Tự gắn Đơn đặt dịch vụ mới nhất của cặp KH + Cty bán (kèm phí + căn cứ của đơn đó); chưa có đơn thì
  // tự chọn căn cứ mới nhất. Khi SỬA: giữ nguyên liên kết + phí đã lưu, chỉ tự gắn lại nếu người dùng
  // đổi khách hàng/bên bán (pairTouched).
  const pairTouched = useRef(false);
  useEffect(() => {
    if (isEdit && !pairTouched.current) return;
    const d = matchingDDHs[0];
    if (d) { applyDDH(d, e => console.error('Không tải được dữ liệu Đơn Đặt Dịch Vụ:', e.message)); return; }
    setDdhVcId(''); applyFees(null);
    const first = matchingBasis.find(o => o.kind === 'HDNT_VCM') || matchingBasis[0];
    applyBasis(first ? `${first.kind}::${first.contractId}` : '');
  }, [customerId, sellerId, allBasis, allDDHs]);

  const selectDDH = (id) => applyDDH(allDDHs.find(x => x.contractId === id), e => alert('Không tải được dữ liệu Đơn Đặt Dịch Vụ: ' + e.message));

  const f1 = Number(fee1) || 0, f2 = Number(fee2) || 0;
  const goods = buildTwoInvoiceGoods(f1, vat1, f2, vat2);
  // Ngày lập Đơn đặt dịch vụ đã gắn — in ở dòng "Và Đơn đặt dịch vụ số … ký ngày …"
  const ddhDate = !ddhVcId ? '' : (allDDHs.find(x => x.contractId === ddhVcId)?.date
    ?? (ddhVcId === editData?.relatedContracts?.ddh_vcm ? editData?.relatedDates?.ddh_vcm : '') ?? '');

  const autoContractId = buildContractId({ type: 'BBBG_VCM', date, saleCode, stt, sellerName: seller.companyName, customerName: customer.companyName });
  const contractId = idOverride !== null ? idOverride : autoContractId;
  const getContract = () => (customerId && sellerId) ? {
    ...(isEdit ? { _dbId: editData._dbId } : {}),
    contractId, type: 'BBBG_VCM', customerId, sellerId, saleCode, stt,
    customerName: customer.companyName, date, status: editData?.status || 'Hoàn thành', goods,
    customerSnapshot: customer, sellerSnapshot: seller,
    declarationNo, packageInfo, otherInfo,
    relatedContracts: { ...basisRefs.relatedContracts, ddh_vcm: ddhVcId },
    relatedDates: { ...basisRefs.relatedDates, ddh_vcm: ddhDate },
  } : null;

  const save = async () => {
    if (saving) return;
    if (!sellerId) return alert('Vui lòng chọn công ty bên bán');
    if (!customerId) return alert('Vui lòng chọn khách hàng');
    if (!stt.trim()) return alert('Vui lòng nhập STT (số thứ tự)');
    if (!contractId.trim()) return alert('Số hợp đồng không được để trống');
    if (f1 + f2 <= 0) return alert('Vui lòng nhập giá trị quyết toán Cước vận chuyển quốc tế và/hoặc Phí dịch vụ logistics trong nước');
    setSaving(true);
    try {
      if (!isEdit || contractId !== editData.contractId) {
        const exists = await api.contractIdExists(contractId);
        if (exists) return alert('Số hợp đồng đã tồn tại:\n' + contractId);
      }
      await onSave(getContract(), isEdit ? editData.contractId : null, assignedSaleUuid || null);
      setPage('bbbg_vcm');
    } finally {
      setSaving(false);
    }
  };

  const preview = getContract();

  return (
    <div className="max-w-4xl">
      <div className="flex items-center gap-3 mb-6">
        <button onClick={() => setPage('bbbg_vcm')} className="text-blue-600 hover:text-blue-800 text-sm">← Quay lại</button>
        <h1 className="text-2xl font-bold text-gray-800">{isEdit ? '✏️ Sửa Biên Bản Bàn Giao (Vận chuyển mới)' : 'Tạo Biên Bản Bàn Giao (Vận chuyển mới)'}</h1>
        {isEdit && <span className="text-sm text-gray-500 font-mono">{editData.contractId}</span>}
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 mb-4">
        <div className="grid grid-cols-2 gap-4 mb-4">
          <SearchableSelect
            label="Khách hàng (Bên Thuê Dịch Vụ)" required
            value={encodeCustomerOptionValue(customerId, branchIndex)} onChange={(v) => { const { customerId: id, branchIndex: bi } = parseCustomerOptionValue(v); pairTouched.current = true; setCustomerId(id); setBranchIndex(bi); }}
            placeholder="-- Chọn khách hàng --"
            options={buildCustomerOptions(customers)}
          />
          <SearchableSelect
            label="Công ty bên bán (Bên Cung Cấp Dịch Vụ)" required
            value={sellerId} onChange={(v) => { pairTouched.current = true; setSellerId(v); }}
            placeholder="-- Chọn bên bán --"
            options={buildSellerOptions(sellers)}
          />
        </div>

        {(customerId || sellerId) && (
          <div className="grid grid-cols-2 gap-4 mb-4">
            <PartyInfoCard title="Bên Thuê Dịch Vụ (tự điền)" p={customer} extra={customer.assignedSale?.code ? <span className="text-gray-400 font-normal"> • Sale: {customer.assignedSale.code}</span> : null} />
            <PartyInfoCard title="Bên Cung Cấp Dịch Vụ (tự điền)" p={seller} extra={seller.shortName ? <span className="text-gray-400 font-normal"> • Viết tắt: {seller.shortName}</span> : null} />
          </div>
        )}

        {isAdmin && (
          <div className="mb-4">
            <label className="block text-xs font-medium text-gray-600 mb-1">👤 Sale phụ trách <span className="text-gray-400">(admin gán)</span></label>
            <SaleSearchDropdown saleProfiles={saleProfiles} value={assignedSaleUuid} onChange={setAssignedSaleUuid} placeholder="Giao cho sale..." />
          </div>
        )}

        <div className="grid grid-cols-4 gap-4 mb-4">
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">STT (3 số) <span className="text-red-500">*</span></label>
            <input value={stt} onChange={e => setStt(e.target.value.replace(/\D/g, '').slice(0, 3))} placeholder="VD: 001"
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300" />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Ngày lập</label>
            <input type="date" value={date} onChange={e => setDate(e.target.value)}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300" />
          </div>
          <Select label={SHOW_PL_VCM ? 'Căn cứ HĐNT / Phụ lục' : 'Căn cứ HĐNT'} value={basis} onChange={applyBasis}>
            <option value="">-- Không gắn --</option>
            {matchingBasis.map(o => <option key={o.kind + o.contractId} value={`${o.kind}::${o.contractId}`}>{basisLabel(o)}</option>)}
            {basis && !matchingBasis.some(o => `${o.kind}::${o.contractId}` === basis) && <option value={basis}>{parseBasisValue(basis).contractId}</option>}
          </Select>
          <Select label="Gắn Đơn Đặt Dịch Vụ" value={ddhVcId} onChange={selectDDH}>
            <option value="">-- Không gắn --</option>
            {matchingDDHs.map(d => <option key={d.contractId} value={d.contractId}>{d.contractId}</option>)}
            {ddhVcId && !matchingDDHs.some(d => d.contractId === ddhVcId) && <option value={ddhVcId}>{ddhVcId}</option>}
          </Select>
        </div>

        {Object.keys(sellers).length === 0 && (
          <Alert type="warn">Chưa có công ty bên bán. <button onClick={() => setPage('settings')} className="underline font-medium">Thêm ngay →</button></Alert>
        )}
        {customerId && sellerId && ((SHOW_PL_VCM && basisRefs.relatedContracts.pl_vcm) || basisRefs.relatedContracts.hdnt_vcm) && (
          <Alert type="info">📄 Căn cứ: {SHOW_PL_VCM && basisRefs.relatedContracts.pl_vcm
            ? <>Phụ lục <strong>{basisRefs.relatedContracts.pl_vcm}</strong> kèm HĐNT cũ <strong>{basisRefs.relatedContracts.hdnt_vc || '…'}</strong></>
            : <>HĐNT <strong>{basisRefs.relatedContracts.hdnt_vcm}</strong></>}</Alert>
        )}
        {customerId && sellerId && ddhVcId && <Alert type="info">🔗 Đã gắn Đơn Đặt Dịch Vụ <strong>{ddhVcId}</strong> — 2 khoản phí (Cước vận chuyển quốc tế + Phí logistics trong nước) và căn cứ hợp đồng tự động lấy từ đơn này (có thể chỉnh sửa bên dưới).</Alert>}
        {customerId && sellerId && stt && (
          <ContractIdPreview
            id={contractId}
            onChange={setIdOverride}
            isAuto={idOverride === null}
            onReset={() => setIdOverride(null)}
          />
        )}

        <div className="mb-5">
          <label className="block text-xs font-medium text-gray-600 mb-2">Hàng hóa bàn giao (tùy chọn)</label>
          <div className="grid grid-cols-3 gap-3 mb-4">
            <div>
              <label className="block text-xs text-gray-500 mb-1">Số tờ khai hải quan</label>
              <input value={declarationNo} onChange={e => setDeclarationNo(e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300" />
            </div>
            <div>
              <label className="block text-xs text-gray-500 mb-1">Số kiện/thùng</label>
              <input value={packageInfo} onChange={e => setPackageInfo(e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300" />
            </div>
            <div>
              <label className="block text-xs text-gray-500 mb-1">Thông tin khác</label>
              <input value={otherInfo} onChange={e => setOtherInfo(e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300" />
            </div>
          </div>

          <TwoInvoiceFeeInputs tamTinh={false}
            fee1={fee1} setFee1={setFee1} vat1={vat1} setVat1={setVat1}
            fee2={fee2} setFee2={setFee2} vat2={vat2} setVat2={setVat2} />
        </div>
      </div>

      <div className="flex gap-2 mb-4">
        <button onClick={() => setShowPreview(p => !p)} className="bg-gray-100 px-4 py-2 rounded-lg hover:bg-gray-200 text-sm">
          {showPreview ? '🙈 Ẩn xem trước' : '👁️ Xem trước biên bản'}
        </button>
        <button onClick={save} disabled={saving} className="bg-green-600 text-white px-6 py-2 rounded-lg hover:bg-green-700 text-sm font-medium shadow disabled:opacity-50">{saving ? '⏳ Đang lưu...' : isEdit ? '✓ Lưu thay đổi' : '✓ Lưu biên bản'}</button>
      </div>

      {showPreview && preview && (
        <div className="bg-white rounded-xl shadow-sm border-2 border-dashed border-gray-300 p-8">
          <BBBGVCMPreview c={preview} seller={seller} customer={customer} />
        </div>
      )}
    </div>
  );
};
