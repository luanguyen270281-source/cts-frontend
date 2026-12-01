// File: src/utils/vcmBasis.js
// "Căn cứ hợp đồng" cho Đơn Đặt Dịch Vụ / Biên Bản BG của khối "Hợp đồng vận chuyển (Mới)".
// Một đơn/biên bản có thể căn cứ vào 1 trong 2:
//   - HĐ Nguyên Tắc MỚI (HDNT_VCM)                       → relatedContracts.hdnt_vcm
//   - Phụ Lục HĐ (PL_VCM) kèm HĐ Nguyên Tắc CŨ (HDNT_VC)  → relatedContracts.pl_vcm + relatedContracts.hdnt_vc
//     (trường hợp khách KHÔNG làm mới hợp đồng, chỉ ký phụ lục sửa đổi cho HĐNT vận chuyển cũ)
// relatedDates giữ ngày ký tương ứng để in "… số … ngày …".
import { api } from '../lib/api';
import { SHOW_PL_VCM } from '../helpers';

const SEP = '::';
export const basisValue = (kind, contractId) => (contractId ? `${kind}${SEP}${contractId}` : '');
export const parseBasisValue = (v) => {
  if (!v) return { kind: '', contractId: '' };
  const i = v.indexOf(SEP);
  return { kind: v.slice(0, i), contractId: v.slice(i + SEP.length) };
};

// Giá trị option đang chọn, dựng lại từ relatedContracts đã lưu
export const basisValueFromRefs = (rc = {}) =>
  rc.pl_vcm ? basisValue('PL_VCM', rc.pl_vcm) : rc.hdnt_vcm ? basisValue('HDNT_VCM', rc.hdnt_vcm) : '';

// Chỉ giữ đúng các khóa "căn cứ" (bỏ ddh_vcm...) — dùng khi copy từ Đơn đặt dịch vụ sang Biên bản
export const pickBasisRefs = (rc = {}, rd = {}) => {
  const keys = ['hdnt_vcm', 'pl_vcm', 'hdnt_vc'];
  const relatedContracts = {}, relatedDates = {};
  keys.forEach(k => { if (rc[k]) { relatedContracts[k] = rc[k]; relatedDates[k] = rd[k] || ''; } });
  return { relatedContracts, relatedDates };
};

// Tải danh sách nhẹ HĐNT mới + Phụ lục (mọi cặp KH/Cty bán), mới nhất trước
export const loadBasisOptions = async () => {
  const [hdnts, pls] = await Promise.all([
    api.searchRelatedContracts('HDNT_VCM'),
    SHOW_PL_VCM ? api.searchRelatedContracts('PL_VCM') : Promise.resolve([]), // tắt phụ lục → chỉ HĐNT mới
  ]);
  const map = (kind) => (r) => ({ kind, id: r.id, contractId: r.contract_id, customerId: r.customer_id, sellerId: r.seller_id, date: r.date || '' });
  return [...hdnts.map(map('HDNT_VCM')), ...pls.map(map('PL_VCM'))]
    .sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.contractId.localeCompare(a.contractId));
};

export const basisLabel = (o) => (o.kind === 'PL_VCM' ? `📎 Phụ lục ${o.contractId}` : `📋 HĐNT ${o.contractId}`);

// Từ 1 option → { relatedContracts, relatedDates }. Phụ lục cần tải bản đầy đủ để biết HĐNT cũ kèm theo.
export const resolveBasis = async (opt) => {
  if (!opt) return { relatedContracts: {}, relatedDates: {} };
  if (opt.kind === 'HDNT_VCM') {
    return { relatedContracts: { hdnt_vcm: opt.contractId }, relatedDates: { hdnt_vcm: opt.date } };
  }
  const full = await api.getContractFull(opt.id);
  const d = full?.data || {};
  return {
    relatedContracts: { pl_vcm: opt.contractId, hdnt_vc: d.relatedContracts?.hdnt_vc || '' },
    relatedDates: { pl_vcm: opt.date, hdnt_vc: d.relatedDates?.hdnt_vc || '' },
  };
};

// Số + ngày HĐNT để in (HĐNT mới, hoặc HĐNT cũ kèm phụ lục)
export const basisHdnt = (rc = {}, rd = {}) => (
  rc.hdnt_vcm ? { no: rc.hdnt_vcm, date: rd.hdnt_vcm } : rc.hdnt_vc ? { no: rc.hdnt_vc, date: rd.hdnt_vc } : { no: '', date: '' }
);
