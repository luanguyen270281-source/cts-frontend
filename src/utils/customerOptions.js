// File: src/utils/customerOptions.js
// Dựng danh sách option cho SearchableSelect "Khách hàng" — hiện cả Mã gốc và các Mã nhánh của khách đó
// để tìm/chọn dễ hơn. Chọn nhánh nào cũng lưu về đúng Mã khách hàng gốc (vì hợp đồng/đơn hàng chỉ lưu 1
// customer_id gốc), giá trị của option nhánh có hậu tố riêng để không trùng key với option gốc.
const BRANCH_VALUE_SEP = '::branch::';

// Sắp xếp: khách hàng tạo GẦN NHẤT lên trên (theo created_at). Không dựa vào thứ tự Object.entries vì
// JS luôn đẩy các mã toàn chữ số (1, 2, 19011...) lên đầu. Khách chưa có ngày tạo xuống cuối, cùng ngày thì theo mã.
export function buildCustomerOptions(customers) {
  const opts = [];
  const entries = Object.entries(customers).sort(([idA, a], [idB, b]) => {
    const ta = a._createdAt || '', tb = b._createdAt || '';
    if (ta !== tb) return ta < tb ? 1 : -1;
    return idA.localeCompare(idB, undefined, { numeric: true });
  });
  entries.forEach(([id, c]) => {
    opts.push({ value: id, label: `${id} — ${c.companyName}` });
    (c.branches || []).forEach((b, i) => {
      const label = b.companyName || b.taxCode;
      if (!label) return;
      opts.push({ value: `${id}${BRANCH_VALUE_SEP}${i}`, label: `${id} — ${label} (nhánh)` });
    });
  });
  return opts;
}

// Chuyển giá trị chọn được (có thể là option nhánh) về đúng Mã khách hàng gốc để lưu vào state/hợp đồng.
export function resolveCustomerId(value) {
  if (!value) return value;
  const idx = value.indexOf(BRANCH_VALUE_SEP);
  return idx === -1 ? value : value.slice(0, idx);
}

// Dựng lại đúng giá trị option từ { customerId, branchIndex } — dùng để hiển thị đúng lựa chọn hiện tại
// (root hay 1 nhánh cụ thể) trên nút đã đóng của SearchableSelect.
export function encodeCustomerOptionValue(customerId, branchIndex) {
  return branchIndex == null ? customerId : `${customerId}${BRANCH_VALUE_SEP}${branchIndex}`;
}

// Khi mở form SỬA: hợp đồng chỉ lưu customerId gốc + customerSnapshot, không lưu đã chọn nhánh nào.
// Dò lại nhánh khớp với snapshot (theo MST + tên công ty) để form hiện đúng nhánh đã chọn lúc tạo;
// không khớp nhánh nào thì trả null (= Mã gốc).
export function findBranchIndexForSnapshot(customer, snapshot) {
  if (!customer || !snapshot) return null;
  const branches = customer.branches || [];
  const i = branches.findIndex(b =>
    (b.taxCode || '') === (snapshot.taxCode || '') && (b.companyName || '') === (snapshot.companyName || ''));
  if (i === -1) return null;
  // Nhánh trùng hệt thông tin gốc thì coi như đang dùng Mã gốc
  if ((customer.taxCode || '') === (snapshot.taxCode || '') && (customer.companyName || '') === (snapshot.companyName || '')) return null;
  return i;
}

// Tách giá trị chọn được thành { customerId, branchIndex } — branchIndex là null nếu chọn Mã gốc,
// dùng để lấy đúng thông tin (tên, địa chỉ...) của nhánh đã chọn thay vì luôn hiện thông tin gốc.
export function parseCustomerOptionValue(value) {
  if (!value) return { customerId: value, branchIndex: null };
  const idx = value.indexOf(BRANCH_VALUE_SEP);
  if (idx === -1) return { customerId: value, branchIndex: null };
  return { customerId: value.slice(0, idx), branchIndex: Number(value.slice(idx + BRANCH_VALUE_SEP.length)) };
}
