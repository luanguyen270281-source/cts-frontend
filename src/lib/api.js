// src/lib/api.js
// Lớp lưu trữ key-value (get/set/del) trên Supabase + đọc hóa đơn VAT (qua Edge Function).
// Mỗi "key" (sellers, departments, seller_info)
// là 1 dòng trong bảng app_storage, cột value (jsonb) chứa nguyên object/map.
// Hợp đồng (contracts) và Khách hàng (customers) lưu riêng (1 dòng = 1 bản ghi, có RLS theo người tạo).
// API Key Anthropic KHÔNG lưu ở app_storage nữa (đã từng lộ cho mọi user) — nay là Secret
// của Edge Function "clever-handler" trên Supabase, chỉ admin project mới cấu hình được.
import { supabase } from './supabase';
import { compressInvoiceImage, DNTT_IMAGE } from './compressImage';
const TABLE = 'app_storage';
// Ảnh hóa đơn VAT lưu trong Supabase Storage (không lưu base64 trong Postgres nữa — cột jsonb
// vat_invoice_image trên bảng contracts giờ chỉ chứa { path, mediaType }, ảnh thật nằm ở bucket này).
const VAT_INVOICE_BUCKET = 'vat-invoices';
const DNTT_BUCKET = 'dntt-files'; // ảnh thanh toán + ảnh QR của ĐNTT Thanh toán hộ
export const HDNT_BUCKET = 'hdnt-files'; // ảnh của phiếu HĐNT mới — kho riêng, không dính phần dọn ảnh Thanh toán hộ
const dnttImageCache = new Map(); // đường dẫn ảnh ĐNTT → Promise<địa chỉ blob:> (xem dnttImageUrl)
// Giới hạn giống hệt cài đặt của bucket 'dntt-files' (file SQL 2026-12-17-duyet-dntt.sql, mục 14)
const DNTT_MAX_BYTES = 2 * 1024 * 1024;
const DNTT_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

function mediaTypeToExt(mediaType) {
  const map = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };
  return map[mediaType] || 'bin';
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = (ev) => resolve(ev.target.result.split(',')[1]);
    r.onerror = reject;
    r.readAsDataURL(blob);
  });
}

async function base64ToBlob(base64, mediaType) {
  const res = await fetch(`data:${mediaType};base64,${base64}`);
  return res.blob();
}

// 1 file ảnh hóa đơn VAT có thể được nhiều hợp đồng dùng chung (BBBG dùng lại ảnh của ĐĐH).
// Còn hợp đồng nào (ngoài excludeContractId) trỏ tới file này không — qua RPC SECURITY DEFINER vì người dùng
// không thấy hợp đồng của người khác. Trả về true/false, hoặc null nếu không kiểm tra được (RPC lỗi / chưa tạo)
// → nơi gọi phải coi null là "không chắc": KHÔNG xóa file, KHÔNG dùng lại path.
async function vatInvoicePathInUse(path, excludeContractId = null) {
  const { data, error } = await supabase.rpc('vat_invoice_path_in_use', {
    p_path: path, p_exclude_contract: excludeContractId,
  });
  if (error) { console.error('Không kiểm tra được ảnh hóa đơn dùng chung:', error.message); return null; }
  return data === true;
}

// Xóa file ảnh nếu không còn hợp đồng nào khác (ngoài contractId) dùng. Phải gọi TRƯỚC khi hợp đồng contractId
// bỏ trỏ tới file: policy xóa của bucket chỉ cho xóa file mà 1 hợp đồng người dùng xem được đang trỏ tới.
// Lỗi chỉ log, không chặn việc lưu/xóa hợp đồng.
async function removeVatInvoiceIfUnused(path, contractId) {
  if ((await vatInvoicePathInUse(path, contractId)) !== false) return; // còn dùng chung, hoặc không chắc → giữ
  const { error } = await supabase.storage.from(VAT_INVOICE_BUCKET).remove([path]);
  if (error) console.error('Không xóa được ảnh hóa đơn VAT trong Storage:', error.message);
}
// 9 cột theo dõi hồ sơ "SALE GỬI / NHÂN SỰ GỬI / KẾ TOÁN NHẬN HỒ SƠ / KẾ TOÁN NHẬN HỢP ĐỒNG"
// trên bảng invoice_goods.
const INVOICE_GOODS_WORKFLOW_FIELDS = [
  'sale_sent', 'sale_sent_date',
  'sale_contract_sent', 'sale_contract_sent_date',
  'hr_sent', 'hr_sent_date',
  'accounting_received', 'accounting_received_date',
  'accounting_contract_received', 'accounting_contract_received_date',
  'deadline_days',
];
export const api = {
  // ───────── Key-Value storage (Supabase) ─────────
  async get(key, _shared = false) {
    const { data, error } = await supabase
      .from(TABLE)
      .select('value')
      .eq('key', key)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data ? data.value : null;
  },
  async set(key, value, _shared = false) {
    const { error } = await supabase
      .from(TABLE)
      .upsert(
        { key, value, updated_at: new Date().toISOString() },
        { onConflict: 'key' }
      );
    if (error) throw new Error(error.message);
    return value;
  },
  async del(key, _shared = false) {
    const { error } = await supabase.from(TABLE).delete().eq('key', key);
    if (error) throw new Error(error.message);
  },
  // ───────── AI đọc hóa đơn VAT (gọi qua Edge Function — API Key chỉ nằm ở server) ─────────
  async readVAT(imageBase64, mediaType) {
    return api._invokeReadInvoice(imageBase64, mediaType, 'vat');
  },

  // ───────── AI đọc danh sách hàng hóa định giá USD (gọi qua Edge Function) ─────────
  async readGoodsUSD(imageBase64, mediaType) {
    return api._invokeReadInvoice(imageBase64, mediaType, 'goods_usd');
  },

  // ───────── AI dịch mô tả sản phẩm tiếng Việt → tiếng Anh (dùng cho Sales Contract) ─────────
  async translateGoodsDescription(vietnameseText) {
    const { data, error } = await supabase.functions.invoke('clever-handler', {
      body: { text: vietnameseText, mode: 'translate_en' },
    });
    if (error) {
      let msg = error.message;
      try {
        const body = await error.context?.json();
        if (body?.error) msg = body.error;
      } catch { /* ignore */ }
      throw new Error(msg || 'Lỗi gọi AI dịch mô tả.');
    }
    if (data?.error) throw new Error(data.error);
    return data.en || ''; // { en: "..." }
  },

  // ───────── AI dịch địa chỉ tiếng Việt → tiếng Anh (dùng cho Sales Contract) ─────────
  async translateAddressToEnglish(vietnameseAddress) {
    const { data, error } = await supabase.functions.invoke('clever-handler', {
      body: { text: vietnameseAddress, mode: 'translate_address_en' },
    });
    if (error) {
      let msg = error.message;
      try {
        const body = await error.context?.json();
        if (body?.error) msg = body.error;
      } catch { /* ignore */ }
      throw new Error(msg || 'Lỗi gọi AI dịch địa chỉ.');
    }
    if (data?.error) throw new Error(data.error);
    return data.en || ''; // { en: "..." }
  },

  async _invokeReadInvoice(imageBase64, mediaType, mode) {
    const { data, error } = await supabase.functions.invoke('clever-handler', {
      body: { imageBase64, mediaType, mode },
    });
    if (error) {
      // Thử đọc message lỗi cụ thể do Edge Function trả về (thay vì lỗi chung "non-2xx status code")
      let msg = error.message;
      try {
        const body = await error.context?.json();
        if (body?.error) msg = body.error;
      } catch { /* ignore */ }
      throw new Error(msg || 'Lỗi gọi AI đọc hóa đơn.');
    }
    if (data?.error) throw new Error(data.error);
    return data; // { goods: [...] }
  },

  // ───────── Hợp đồng (bảng contracts, RLS theo người tạo) ─────────
  // Danh sách hợp đồng có tìm kiếm/lọc/phân trang ngay ở server — dùng cho ContractListPage,
  // thay cho việc tải hết rồi lọc ở trình duyệt (giống hệt cách list_invoice_goods_paged đã làm).
  async listContractsPaged({ type, search = '', seller = '', dateFrom = '', dateTo = '', limit = 30, offset = 0 } = {}) {
    const { data, error } = await supabase.rpc('list_contracts_paged', {
      p_type: type,
      p_search: search || null,
      p_seller: seller || null,
      p_date_from: dateFrom || null,
      p_date_to: dateTo || null,
      p_limit: limit,
      p_offset: offset,
    });
    if (error) throw new Error(error.message);
    const rows = data || [];
    return { rows, totalCount: Number(rows[0]?.total_count ?? 0) };
  },

  // Số đếm theo loại (Sidebar + Dashboard) + 8 hợp đồng gần nhất, 1 lần gọi duy nhất
  async contractsDashboardStats() {
    const { data, error } = await supabase.rpc('contracts_dashboard_stats');
    if (error) throw new Error(error.message);
    return data?.[0] || null;
  },

  // Kiểm tra trùng số hợp đồng — TOÀN CÔNG TY (mọi sale), không chỉ trong phạm vi hợp đồng của người đang đăng nhập
  async contractIdExists(contractId) {
    const { data, error } = await supabase.rpc('contract_id_exists', { p_contract_id: contractId });
    if (error) throw new Error(error.message);
    return !!data;
  },

  // Danh sách nhẹ toàn bộ hợp đồng 1 loại (dùng để gắn HĐNT/ĐĐH cha khi tạo ĐĐH/BBBG) — tự phân trang
  // để không bị cắt ở 1000 dòng (loại HĐNT/ĐĐH mua bán đã vượt 1000 dòng thật).
  async searchRelatedContracts(type) {
    const PAGE = 1000;
    let all = [];
    let from = 0;
    while (true) {
      const { data, error } = await supabase.rpc('search_related_contracts', { p_type: type }).range(from, from + PAGE - 1);
      if (error) throw new Error(error.message);
      all = all.concat(data || []);
      if (!data || data.length < PAGE) break;
      from += PAGE;
    }
    return all;
  },

  // Tìm các hợp đồng con đang tham chiếu 1 số hợp đồng cha (dùng khi đổi số HĐNT/ĐĐH) — TOÀN CÔNG TY
  async findContractsReferencing(refKey, oldId) {
    const { data, error } = await supabase.rpc('find_contracts_referencing', { p_ref_key: refKey, p_old_id: oldId });
    if (error) throw new Error(error.message);
    return data || [];
  },

  async getContractFull(dbId) {
    // Load toàn bộ dữ liệu hợp đồng khi bấm Xem — ghép ngược vat_invoice_image (cột riêng) vào
    // data.vatInvoiceImage để phần hiển thị (ContractViewer, previews...) dùng y như cũ, không cần đổi.
    const { data: row, error } = await supabase.from('contracts').select('*').eq('id', dbId).single();
    if (error) throw new Error(error.message);
    if (row.vat_invoice_image?.path) {
      // Ảnh đã migrate sang Storage — tải về và giải mã lại thành base64 ngay tại đây (không dùng
      // signed/public URL) để html2canvas/html2pdf.js và html-docx-js (xuất PDF/Word) vẫn nhúng được
      // ảnh trực tiếp vào file xuất ra, không phụ thuộc 1 URL còn sống hay đã hết hạn.
      const { data: blob, error: downloadError } = await supabase.storage
        .from(VAT_INVOICE_BUCKET)
        .download(row.vat_invoice_image.path);
      if (downloadError) {
        console.error('Không tải được ảnh hóa đơn VAT từ Storage:', downloadError.message);
      } else {
        const base64 = await blobToBase64(blob);
        // Giữ kèm path để khi Lưu lại (sửa hợp đồng) upsertContract nhận ra ảnh không đổi → không upload lại.
        row.data = { ...row.data, vatInvoiceImage: { data: base64, mediaType: row.vat_invoice_image.mediaType, path: row.vat_invoice_image.path } };
      }
    } else if (row.vat_invoice_image?.data) {
      // Legacy — ảnh chưa migrate, vẫn còn nằm thẳng trong jsonb như trước.
      row.data = { ...row.data, vatInvoiceImage: row.vat_invoice_image };
    }
    return row;
  },

  async upsertContract({ _dbId, category, docType, contract, maSale }) {
    // vatInvoiceImage (ảnh hóa đơn base64) tách ra cột riêng `vat_invoice_image`, KHÔNG nhúng trong jsonb `data` nữa —
    // vì cùng 1 cột jsonb nặng (do ảnh) khiến Postgres phải giải nén toàn bộ mỗi lần đọc dù chỉ cần vài field nhẹ,
    // làm list_contracts_slim chậm hẳn dù đã cố lọc bỏ field này khỏi kết quả trả về.
    const { vatInvoiceImage, ...restContract } = contract;
    // Không có key vatInvoiceImage (VD: App.saveContract cập nhật hợp đồng con khi đổi số HĐNT/ĐĐH — data lấy
    // từ DB không kèm ảnh) → KHÔNG đụng cột ảnh. Trước đây trường hợp này ghi đè null → hợp đồng con mất ảnh.
    // Có key nhưng = null → người dùng đã Gỡ ảnh → xóa ảnh khỏi hợp đồng.
    const touchesImage = Object.prototype.hasOwnProperty.call(contract, 'vatInvoiceImage');

    // Ảnh đang lưu của CHÍNH hợp đồng này (khi sửa)
    let currentPath = null;
    if (_dbId && touchesImage) {
      const { data: cur, error: curError } = await supabase
        .from('contracts').select('vat_invoice_image').eq('id', _dbId).single();
      if (curError) throw new Error(curError.message);
      currentPath = cur?.vat_invoice_image?.path || null;
    }

    let vatInvoiceImageColumn = null;
    if (vatInvoiceImage?.path && vatInvoiceImage.path === currentPath) {
      // Ảnh không đổi (getContractFull trả kèm path) → giữ nguyên file cũ. Trước đây mỗi lần sửa + Lưu đều
      // upload thêm 1 bản mới và bỏ rơi bản cũ trong Storage → Storage phình dần.
      vatInvoiceImageColumn = { path: currentPath, mediaType: vatInvoiceImage.mediaType };
    } else if (vatInvoiceImage?.path && (await vatInvoicePathInUse(vatInvoiceImage.path)) === true) {
      // Ảnh lấy từ hợp đồng KHÁC (BBBG tự lấy ảnh từ ĐĐH) và file đó vẫn đang được dùng → dùng chung file,
      // không upload bản copy (trước đây mỗi BBBG 1 bản copy → ~47% Storage là ảnh trùng). Xóa hợp đồng nào
      // cũng chỉ xóa file khi không còn hợp đồng khác dùng (removeVatInvoiceIfUnused).
      vatInvoiceImageColumn = { path: vatInvoiceImage.path, mediaType: vatInvoiceImage.mediaType };
    } else if (vatInvoiceImage?.data) {
      // Ảnh mới chọn (hoặc file của hợp đồng kia đã bị xóa / không kiểm tra được) → upload file mới.
      // Cột DB chỉ lưu path.
      // Path = uuid ngẫu nhiên (không dùng id hợp đồng) — sinh được ngay cả khi hợp đồng chưa có id
      // (trường hợp tạo mới), không cần ghi 2 lần (insert rồi mới update lại path).
      // Nén trước khi upload (thu nhỏ + JPEG) để tiết kiệm Storage — xem compressImage.js.
      const { blob, mediaType } = await compressInvoiceImage(
        await base64ToBlob(vatInvoiceImage.data, vatInvoiceImage.mediaType), vatInvoiceImage.mediaType);
      const path = `${crypto.randomUUID()}.${mediaTypeToExt(mediaType)}`;
      const { error: uploadError } = await supabase.storage
        .from(VAT_INVOICE_BUCKET)
        .upload(path, blob, { contentType: mediaType });
      if (uploadError) throw new Error('Lỗi upload ảnh hóa đơn VAT: ' + uploadError.message);
      vatInvoiceImageColumn = { path, mediaType };
    }
    const payload = {
      category, doc_type: docType,
      contract_id: contract.contractId,
      data: restContract,
      updated_at: new Date().toISOString(),
    };
    if (touchesImage) payload.vat_invoice_image = vatInvoiceImageColumn;
    // (Lưu thất bại sau khi đã upload → file vừa upload thành mồ côi; không xóa ngay được vì policy xóa của
    // bucket chỉ cho xóa file đang có hợp đồng trỏ tới — để script dọn Storage xử lý, hiếm xảy ra.)

    if (_dbId) {
      // Đổi sang ảnh khác → xóa file cũ nếu không hợp đồng nào khác dùng chung. Phải xóa TRƯỚC khi update
      // (xem removeVatInvoiceIfUnused).
      // Gỡ ảnh (null) thì KHÔNG xóa file ngay — phòng trường hợp ảnh tải về lỗi khiến form tưởng là "không
      // có ảnh"; file mồ côi sẽ được dọn bằng script dọn Storage.
      if (vatInvoiceImageColumn && currentPath && currentPath !== vatInvoiceImageColumn.path) {
        await removeVatInvoiceIfUnused(currentPath, _dbId);
      }
      const { data, error } = await supabase
        .from('contracts').update(payload).eq('id', _dbId).select().single();
      if (error) throw new Error(error.message);
      return data;
    }
    const { data: s } = await supabase.auth.getSession();
    payload.created_by = s.session?.user?.id;
    payload.ma_sale = maSale;
    const { data, error } = await supabase
      .from('contracts').insert(payload).select().single();
    if (error) throw new Error(error.message);
    return data;
  },

  // Cập nhật nhanh 1-vài field nhẹ trong data jsonb (VD: sửa điều khoản ngay ở màn Xem) — không đi qua
  // upsertContract để khỏi phải gửi lại toàn bộ hợp đồng + ảnh.
  async patchContractData(dbId, patch) {
    const { data: row, error: readError } = await supabase.from('contracts').select('data').eq('id', dbId).single();
    if (readError) throw new Error(readError.message);
    const { error } = await supabase.from('contracts')
      .update({ data: { ...row.data, ...patch }, updated_at: new Date().toISOString() })
      .eq('id', dbId);
    if (error) throw new Error(error.message);
  },

  async deleteContractRow(dbId) {
    // Dọn ảnh trong Storage trước khi xóa row (nếu đã migrate) — không throw nếu lỗi, chỉ log,
    // để 1 lỗi Storage không chặn được việc xóa hợp đồng.
    const { data: row } = await supabase.from('contracts').select('vat_invoice_image').eq('id', dbId).single();
    // File có thể đang dùng chung với hợp đồng khác (BBBG ↔ ĐĐH) → chỉ xóa khi không còn ai dùng.
    if (row?.vat_invoice_image?.path) await removeVatInvoiceIfUnused(row.vat_invoice_image.path, dbId);
    const { error } = await supabase.from('contracts').delete().eq('id', dbId);
    if (error) throw new Error(error.message);
  },

  // "Kế toán nhận Hợp đồng" — chỉ dùng cho 3 màn HĐ Nguyên Tắc. Cột accounting_received nằm ở
  // cấp cột thật trên bảng contracts (không phải trong jsonb "data"), nên list_contracts_paged
  // (RPC) không trả về — phải lấy riêng bằng 1 lệnh gọi nhẹ theo id, giống hệt cách InvoiceGoodsPage
  // lấy 9 cột theo dõi hồ sơ qua getInvoiceGoodsExtraMap.
  async getContractsAccountingMap(ids) {
    if (!ids || ids.length === 0) return {};
    const { data, error } = await supabase.from('contracts').select('id, accounting_received').in('id', ids);
    if (error) throw new Error(error.message);
    const map = {};
    (data || []).forEach(r => { map[r.id] = !!r.accounting_received; });
    return map;
  },

  async updateContractAccountingReceived(dbId, value) {
    const { error } = await supabase.from('contracts').update({ accounting_received: value }).eq('id', dbId);
    if (error) throw new Error(error.message);
  },

  // Giao 1 hợp đồng cho sale khác (chỉ admin) — đổi luôn NGƯỜI LÀM (created_by) sang sale mới qua RPC
  // assign_contract_owner, nên sale mới thấy ngay (trước đây chỉ đổi ma_sale → sale mới không thấy gì vì
  // quyền xem hợp đồng xét theo created_by). Có ghi vào sổ lịch sử bàn giao. Trả về { id, created_by, ma_sale }.
  async assignContractSale(dbId, newSaleUuid) {
    const { data, error } = await supabase.rpc('assign_contract_owner', { p_contract: dbId, p_to: newSaleUuid });
    if (error) throw new Error(error.message);
    const row = Array.isArray(data) ? data[0] : data;
    if (!row) throw new Error('Không giao được hợp đồng (không tìm thấy hợp đồng hoặc sale).');
    return row;
  },

  // ───────── Bàn giao dữ liệu của sale đã nghỉ sang sale mới (chỉ admin) ─────────
  // Toàn bộ logic nằm trong các hàm SQL (supabase/sql/2026-12-15-ban-giao-sale.sql): chuyển theo NGƯỜI LÀM,
  // tất cả hoặc không, có sổ lịch sử để hoàn tác.
  async saleHandoverSources() {
    const { data, error } = await supabase.rpc('sale_handover_sources');
    if (error) throw new Error(error.message);
    return data || [];
  },

  async saleHandoverPreview(fromUserId) {
    const { data, error } = await supabase.rpc('sale_handover_preview', { p_from: fromUserId });
    if (error) throw new Error(error.message);
    return data || [];
  },

  // assignments: [{ customer_id, to_user }]
  async saleHandoverApply(fromUserId, assignments) {
    const { data, error } = await supabase.rpc('sale_handover_apply', { p_from: fromUserId, p_assignments: assignments });
    if (error) throw new Error(error.message);
    return data; // { batch_id, customers, contracts, cash_flow_batches, fx_contract_batches, sales_contracts }
  },

  async saleHandoverUndo(batchId) {
    const { data, error } = await supabase.rpc('sale_handover_undo', { p_batch: batchId });
    if (error) throw new Error(error.message);
    return data;
  },

  async saleHandoverHistory(limit = 100) {
    const { data, error } = await supabase.rpc('sale_handover_history', { p_limit: limit });
    if (error) throw new Error(error.message);
    return data || [];
  },

  // ───────── Khách hàng (bảng customers, RLS theo người tạo) ─────────
  async listCustomers() {
    // Supabase mặc định chỉ trả tối đa 1000 dòng/lần — phải tự phân trang để lấy đủ toàn bộ
    const PAGE = 1000;
    let all = [];
    let from = 0;
    while (true) {
      const { data, error } = await supabase
        .from('customers').select('*').order('created_at', { ascending: true })
        .range(from, from + PAGE - 1);
      if (error) throw new Error(error.message);
      all = all.concat(data || []);
      if (!data || data.length < PAGE) break;
      from += PAGE;
    }
    return all;
  },

  async upsertCustomer({ _dbId, customerId, data, maSale }) {
    const payload = { customer_id: customerId, data, ma_sale: maSale, updated_at: new Date().toISOString() };
    if (_dbId) {
      const { data: row, error } = await supabase
        .from('customers').update(payload).eq('id', _dbId).select().single();
      if (error) throw new Error(error.message);
      return row;
    }
    const { data: s } = await supabase.auth.getSession();
    payload.created_by = s.session?.user?.id;
    const { data: row, error } = await supabase
      .from('customers').insert(payload).select().single();
    if (error) throw new Error(error.message);
    return row;
  },

  async deleteCustomerRow(dbId) {
    const { error } = await supabase.from('customers').delete().eq('id', dbId);
    if (error) throw new Error(error.message);
  },

  // ───────── Hồ sơ người dùng ─────────
  async getMyProfile() {
    const { data: s } = await supabase.auth.getSession();
    const uid = s.session?.user?.id;
    if (!uid) return null;
    const { data, error } = await supabase.from('profiles').select('*').eq('id', uid).maybeSingle();
    if (error) throw new Error(error.message);
    return data;
  },

  async updateProfile(id, fields) {
    const { data, error } = await supabase
      .from('profiles').update(fields).eq('id', id).select().single();
    if (error) throw new Error(error.message);
    return data;
  },

  // ───────── Quản lý tài khoản (chỉ admin) ─────────
  async adminListProfiles() {
    // Dùng direct query thay vì RPC để tự động lấy đủ các cột mới (approved, phone...)
    // kể cả khi cột được thêm sau khi RPC đã được tạo.
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .order('approved', { ascending: true })
      .order('full_name', { ascending: true, nullsFirst: true });
    if (error) throw new Error(error.message);
    return data || [];
  },

  async adminDeleteUser(userId) {
    // Xóa auth user (user record trong Supabase Auth) qua Edge Function hoặc trực tiếp profile
    // Vì client-side không thể xóa auth.users, ta xóa profile trước → user sẽ không đăng nhập được,
    // admin có thể vào Supabase dashboard để xóa auth user nếu cần hoàn toàn.
    const { error } = await supabase.from('profiles').delete().eq('id', userId);
    if (error) throw new Error(error.message);
  },

  // --- Invoice Goods: hàng hóa theo số hóa đơn (nhập từ Excel), dùng để tự điền khi tạo ĐĐH/BBBG ---
  // Dùng RPC phân trang + lọc server-side thay vì tải hết bảng (đã lên tới hàng chục nghìn dòng,
  // select('*') trần khiến supabase-js tự động lặp request 1000 dòng/lần để lấy hết → rất chậm).
  async listInvoiceGoodsPaged({ search = '', seller = '', sale = '', dateFrom = '', dateTo = '', accountingReceived = null, limit = 50, offset = 0 } = {}) {
    const { data, error } = await supabase.rpc('list_invoice_goods_paged', {
      p_search: search || null,
      p_seller: seller || null,
      p_sale: sale || null,
      p_date_from: dateFrom || null,
      p_date_to: dateTo || null,
      p_accounting_received: accountingReceived,
      p_limit: limit,
      p_offset: offset,
    });
    if (error) throw new Error(error.message);
    const rows = data || [];
    return { rows, totalCount: rows[0]?.total_count ?? 0 };
  },

  async invoiceGoodsFilterOptions() {
    const { data, error } = await supabase.rpc('list_invoice_goods_filter_options');
    if (error) throw new Error(error.message);
    const row = data?.[0] || {};
    return { sellers: row.sellers || [], sales: row.sales || [] };
  },

  // Tìm kiếm nhẹ (tối đa ~50 kết quả) dùng cho InvoiceGoodsPicker khi tạo ĐĐH/BBBG.
  // 50 thay vì 20 (cũ) — bảng invoice_goods đã hàng chục nghìn dòng, từ khóa chung
  // chung (VD trùng tên khách hàng) rất dễ khớp hơn 20 hóa đơn và bị cắt mất phần còn lại.
  async searchInvoiceGoods(query, limit = 50) {
    const { data, error } = await supabase.rpc('search_invoice_goods', { p_query: query || null, p_limit: limit });
    if (error) throw new Error(error.message);
    return data || [];
  },

  async upsertInvoiceGoodsBatch(rows) {
    const { data: s } = await supabase.auth.getSession();
    const payload = rows.map(r => ({ ...r, created_by: s.session?.user?.id, updated_at: new Date().toISOString() }));
    const { data, error } = await supabase
      .from('invoice_goods')
      .upsert(payload, { onConflict: 'group_key' })
      .select();
    if (error) throw new Error(error.message);
    return data || [];
  },

  async deleteInvoiceGoods(id) {
    const { error } = await supabase.from('invoice_goods').delete().eq('id', id);
    if (error) throw new Error(error.message);
  },

  async updateInvoiceGoodsNote(id, note) {
    const { error } = await supabase.from('invoice_goods').update({ note }).eq('id', id);
    if (error) throw new Error(error.message);
  },

  async updateInvoiceGoodsInvoiceNote(id, invoice_note) {
    const { error } = await supabase.from('invoice_goods').update({ invoice_note }).eq('id', id);
    if (error) throw new Error(error.message);
  },

  // Cập nhật 1 cột trong nhóm "theo dõi hồ sơ SALE GỬI / NHÂN SỰ GỬI / KẾ TOÁN NHẬN" — Sale (không
  // chỉ Admin) sửa được, nhưng có policy + trigger riêng trong Supabase chặn non-admin sửa các
  // cột invoice_goods khác (số tiền, hàng hóa...). Whitelist tên cột để tránh nhận field
  // lạ từ UI (không phải để chặn quyền — quyền đã do DB tự lo).
  async updateInvoiceGoodsWorkflowField(id, field, value) {
    if (!INVOICE_GOODS_WORKFLOW_FIELDS.includes(field)) throw new Error('Cột không hợp lệ: ' + field);
    const { error } = await supabase.from('invoice_goods').update({ [field]: value }).eq('id', id);
    if (error) throw new Error(error.message);
  },

  // Lấy 9 cột theo dõi hồ sơ + "Ghi chú hóa đơn" cho 1 loạt id, trong 1 lần gọi Supabase duy nhất.
  // → trả về { [id]: { sale_sent, sale_sent_date, ..., invoice_note } }
  async getInvoiceGoodsExtraMap(ids) {
    if (!ids || ids.length === 0) return {};
    const { data, error } = await supabase.from('invoice_goods')
      .select(`id, invoice_note, ${INVOICE_GOODS_WORKFLOW_FIELDS.join(', ')}`).in('id', ids);
    if (error) throw new Error(error.message);
    const map = {};
    (data || []).forEach(r => { const { id, ...rest } = r; map[id] = rest; });
    return map;
  },

  // Số HĐNT mua bán (toàn công ty) của các khách hàng trên 1 loạt hóa đơn — RPC security definer
  // vì RLS contracts theo người tạo. Trả về danh sách thô, việc ghép theo khách + bên bán do
  // InvoiceGoodsPage tự làm (matchHdntNumbers).
  async getHdntForInvoices(invoices) {
    const codes = [...new Set(invoices.map(r => (r.customer_code || '').trim()).filter(Boolean))];
    const names = [...new Set(invoices.map(r => (r.customer_name || '').trim().toLowerCase()).filter(Boolean))];
    if (codes.length === 0 && names.length === 0) return [];
    const { data, error } = await supabase.rpc('invoice_goods_hdnt_numbers', {
      p_customer_codes: codes, p_customer_names: names,
    });
    if (error) throw new Error(error.message);
    return data || [];
  },

  // Lấy số đề nghị thanh toán kế tiếp — do Supabase cấp phát (sequence), đảm bảo luôn tăng dần
  // và không bao giờ trùng, không phụ thuộc vào dữ liệu đã tải sẵn ở trình duyệt.
  async getNextPaymentRequestNo() {
    const { data, error } = await supabase.rpc('get_next_payment_request_no');
    if (error) throw new Error(error.message);
    return data;
  },

  async deleteInvoiceGoodsMany(ids) {
    const { error } = await supabase.from('invoice_goods').delete().in('id', ids);
    if (error) throw new Error(error.message);
  },

  // --- Cash Flow Batches: theo dõi dòng tiền theo từng lô hàng ---
  async listCashFlowBatches() {
    const PAGE = 1000;
    let all = [];
    let from = 0;
    while (true) {
      const { data, error } = await supabase
        .from('cash_flow_batches').select('*').order('order_date', { ascending: false })
        .range(from, from + PAGE - 1);
      if (error) throw new Error(error.message);
      all = all.concat(data || []);
      if (!data || data.length < PAGE) break;
      from += PAGE;
    }
    return all;
  },

  // Chỉ các lô của 1 ĐNTT (thường 1–8 dòng). Dùng khi mở giấy ĐNTT ở tab mới từ màn Duyệt ĐNTT:
  // trước đây mỗi tab tải cả bảng (~4.000 dòng, ~1,2 MB, 5 lượt gọi) → mở nhiều tab cùng lúc bị lag.
  async listCashFlowBatchesByRequest(requestId) {
    const { data, error } = await supabase
      .from('cash_flow_batches').select('*').eq('request_id', requestId)
      .order('order_date', { ascending: false });
    if (error) throw new Error(error.message);
    return data || [];
  },

  async upsertCashFlowBatch(id, fields) {
    const { data: s } = await supabase.auth.getSession();
    const payload = { ...fields, updated_at: new Date().toISOString() };
    if (id) {
      const { data, error } = await supabase
        .from('cash_flow_batches').update(payload).eq('id', id).select().single();
      if (error) throw new Error(error.message);
      return data;
    }
    payload.created_by = s.session?.user?.id;
    const { data, error } = await supabase
      .from('cash_flow_batches').insert(payload).select().single();
    if (error) throw new Error(error.message);
    return data;
  },

  async deleteCashFlowBatch(id) {
    const { error } = await supabase.from('cash_flow_batches').delete().eq('id', id);
    if (error) throw new Error(error.message);
  },

  // ───────── Duyệt ĐNTT (Thanh toán hộ) — supabase/sql/2026-12-17-duyet-dntt.sql ─────────
  // Bảng payment_requests / payment_request_history / customer_debts chỉ ĐỌC được trực tiếp; mọi thay đổi
  // đi qua các hàm dntt_* (database tự kiểm tra quyền + trạng thái), web không ghi thẳng.
  async getDnttApprovalFlow() {
    const v = await api.get('dntt_approval_flow');
    return { kt1: v?.kt1 || [], kt2: v?.kt2 || [], kt3: v?.kt3 || [] };
  },
  async saveDnttApprovalFlow(flow) {
    return api.set('dntt_approval_flow', { kt1: flow.kt1 || [], kt2: flow.kt2 || [], kt3: flow.kt3 || [] });
  },

  // Thông tin chung của 1 ĐNTT (null nếu là ĐNTT cũ chưa áp dụng quy trình duyệt)
  async getPaymentRequest(id) {
    if (!id) return null;
    const { data, error } = await supabase.from('payment_requests').select('*').eq('id', id).maybeSingle();
    if (error) throw new Error(error.message);
    return data;
  },

  // { [id ĐNTT]: status } — dùng cho cột/lọc Trạng thái duyệt ở Tổng hợp chung
  async listPaymentRequestStatuses() {
    const PAGE = 1000;
    let all = [];
    let from = 0;
    while (true) {
      const { data, error } = await supabase.from('payment_requests').select('id, status').range(from, from + PAGE - 1);
      if (error) throw new Error(error.message);
      all = all.concat(data || []);
      if (!data || data.length < PAGE) break;
      from += PAGE;
    }
    return Object.fromEntries(all.map(r => [r.id, r.status]));
  },

  async dnttSaveHeader(h) {
    const { data, error } = await supabase.rpc('dntt_save_header', {
      p_id: h.id, p_customer_id: h.customerId, p_branch_tax_code: h.branchTaxCode || null, p_seller_id: h.sellerId || null,
      p_request_no: h.requestNo || null, p_request_date: h.requestDate || null, p_classification: h.classification || null,
      p_cts_phai_thu: h.ctsPhaiThu ?? null, p_da_thu: h.daThu ?? null, p_chenh_lech: h.chenhLech ?? null,
      p_payment_images: h.paymentImages || [],
    });
    if (error) throw new Error(error.message);
    return data;
  },
  async dnttSubmit(id) {
    const { data, error } = await supabase.rpc('dntt_submit', { p_id: id });
    if (error) throw new Error(error.message);
    return data;
  },
  // level 1/2/3, decision 'approve' | 'reject', notes { [id]: 'note' }. Tất cả hoặc không.
  async dnttRespond(ids, level, decision, notes) {
    const { data, error } = await supabase.rpc('dntt_respond', { p_ids: ids, p_level: level, p_decision: decision, p_notes: notes || {} });
    if (error) throw new Error(error.message);
    return data;
  },
  async dnttMarkPaid(id, paidDate) {
    const { data, error } = await supabase.rpc('dntt_mark_paid', { p_id: id, p_paid_date: paidDate });
    if (error) throw new Error(error.message);
    return data;
  },
  // createdDate: 'YYYY-MM-DD' hoặc '' (= mọi ngày)
  async dnttApprovalList(createdDate) {
    // Màn duyệt mặc định xem mọi ngày nên phải tải theo trang, không thì quá 1000 ĐNTT sẽ bị cắt mất phần cũ
    const PAGE = 1000;
    const all = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await supabase.rpc('dntt_approval_list', { p_created_date: createdDate || null }).range(from, from + PAGE - 1);
      if (error) throw new Error(error.message);
      all.push(...(data || []));
      if (!data || data.length < PAGE) return all;
    }
  },
  async dnttHistory(id) {
    const { data, error } = await supabase.rpc('dntt_history', { p_id: id });
    if (error) throw new Error(error.message);
    return data || [];
  },
  async dnttFxLines(ids) {
    const { data, error } = await supabase.rpc('dntt_fx_lines', { p_ids: ids });
    if (error) throw new Error(error.message);
    return data || [];
  },
  // Sửa tay 4 cột công nợ của 1 ĐNTT (màn Duyệt ĐNTT). values: { debt_total, debt_overdue, tax_debt_luz, tax_debt_cts }
  async dnttSetDebts(id, values) {
    const { error } = await supabase.rpc('dntt_set_debts', {
      p_id: id, p_debt_total: values.debt_total, p_debt_overdue: values.debt_overdue,
      p_tax_debt_luz: values.tax_debt_luz, p_tax_debt_cts: values.tax_debt_cts,
    });
    if (error) throw new Error(error.message);
  },
  // Bỏ số công nợ sửa tay → ĐNTT hiện lại số tự động
  async dnttResetDebts(id) {
    const { error } = await supabase.rpc('dntt_reset_debts', { p_id: id });
    if (error) throw new Error(error.message);
  },
  // Dọn ảnh hằng tháng (Admin): danh sách ảnh của ĐNTT đã thanh toán trước tháng này
  // → { cutoff, requests, files: [{ name, size, request_id }], total_bytes, all_files, all_bytes }
  async dnttCleanImagesList() {
    const { data, error } = await supabase.rpc('dntt_clean_images_list');
    if (error) throw new Error(error.message);
    return data;
  },
  // Xoá các ảnh đến hạn dọn (từng nhóm 100) rồi ghi "đã dọn ảnh" cho ĐNTT không còn ảnh + 1 dòng nhật ký.
  // files: [{ name, size }]. Trả { deleted, failed, marked }.
  async dnttCleanImages(files, onProgress) {
    let deleted = 0, bytes = 0;
    const failed = [];
    const sizeOf = new Map(files.map(f => [f.name, Number(f.size) || 0]));
    const paths = files.map(f => f.name);
    for (let i = 0; i < paths.length; i += 100) {
      const chunk = paths.slice(i, i + 100);
      const { data, error } = await supabase.storage.from(DNTT_BUCKET).remove(chunk);
      if (error) { failed.push(...chunk); continue; }
      const gone = new Set((data || []).map(o => o.name));
      chunk.forEach(p => {
        if (!gone.has(p)) { failed.push(p); return; }
        deleted++; bytes += sizeOf.get(p) || 0; dnttImageCache.delete(p);
      });
      onProgress?.(Math.min(i + 100, paths.length), paths.length);
    }
    const { data: marked, error } = await supabase.rpc('dntt_mark_images_cleaned', { p_deleted: deleted, p_bytes: bytes, p_failed: failed.length });
    if (error) throw new Error('Đã xoá ' + deleted + ' ảnh nhưng chưa ghi được "đã dọn ảnh" cho ĐNTT: ' + error.message);
    return { deleted, failed, marked: marked || 0 };
  },
  // Nhật ký các lần dọn ảnh (tự động + bấm tay), mới nhất trước
  async dnttCleanRuns(limit = 5) {
    const { data, error } = await supabase.from('dntt_clean_runs').select('*').order('id', { ascending: false }).limit(limit);
    if (error) throw new Error(error.message);
    return data || [];
  },
  async listCustomerDebts() {
    const PAGE = 1000;
    let all = [];
    let from = 0;
    while (true) {
      const { data, error } = await supabase.from('customer_debts').select('*').range(from, from + PAGE - 1);
      if (error) throw new Error(error.message);
      all = all.concat(data || []);
      if (!data || data.length < PAGE) break;
      from += PAGE;
    }
    return all;
  },
  // rows: [{ customer_id, debt_total, debt_overdue, tax_debt_luz, tax_debt_cts }] → { total, updated, not_found }
  async dnttImportDebts(rows) {
    const { data, error } = await supabase.rpc('dntt_import_debts', { p_rows: rows });
    if (error) throw new Error(error.message);
    return data;
  },

  // Ảnh thanh toán / ảnh QR: bucket riêng 'dntt-files', đường dẫn "<id ĐNTT>/<pay|qr>/<uuid>.<đuôi>".
  // Nén mạnh hơn ảnh hóa đơn (DNTT_IMAGE), đổi ảnh định dạng khác sang JPEG. Trả về { path, mediaType, name }.
  async uploadDnttFile(requestId, kind, file, bucket = DNTT_BUCKET) {
    const { blob, mediaType } = await compressInvoiceImage(file, file.type, DNTT_IMAGE);
    const label = file.name ? `"${file.name}"` : 'Ảnh';
    if (!DNTT_TYPES.includes(mediaType)) {
      throw new Error(`${label} không phải ảnh JPG / PNG / WEBP nên không tải lên được. Hãy chụp màn hình ảnh đó rồi chọn lại.`);
    }
    if (blob.size > DNTT_MAX_BYTES) {
      throw new Error(`${label} quá lớn (${(blob.size / 1024 / 1024).toFixed(1)} MB, tối đa 2 MB). Hãy chụp màn hình ảnh đó rồi chọn lại.`);
    }
    const path = `${requestId}/${kind}/${crypto.randomUUID()}.${mediaTypeToExt(mediaType)}`;
    const { error } = await supabase.storage.from(bucket).upload(path, blob, { contentType: mediaType });
    if (error) throw new Error('Lỗi tải ảnh lên: ' + error.message);
    dnttImageCache.set(path, Promise.resolve(URL.createObjectURL(blob))); // xem ngay ảnh vừa chọn, không tải lại từ kho
    return { path, mediaType, name: file.name || '' };
  },
  // Link xem tạm (5 phút) — chỉ tạo khi bấm xem, không tải sẵn ảnh (tiết kiệm Egress)
  async dnttFileUrl(path) {
    const { data, error } = await supabase.storage.from(DNTT_BUCKET).createSignedUrl(path, 300);
    if (error) throw new Error(error.message);
    return data.signedUrl;
  },
  // Xem ảnh ngay trên trang ĐNTT: tải ảnh 1 lần, nhớ lại trong phiên (mở lại / phóng to không tải thêm — tiết kiệm Egress).
  // Trả về địa chỉ ảnh trong bộ nhớ trình duyệt (blob:...). Tải lỗi thì không nhớ, lần sau thử lại.
  dnttImageUrl(path, bucket = DNTT_BUCKET) {
    if (!dnttImageCache.has(path)) {
      const p = api.downloadDnttFile(path, bucket).then(b => URL.createObjectURL(b));
      p.catch(() => dnttImageCache.delete(path));
      dnttImageCache.set(path, p);
    }
    return dnttImageCache.get(path);
  },
  async downloadDnttFile(path, bucket = DNTT_BUCKET) {
    const { data, error } = await supabase.storage.from(bucket).download(path);
    if (error) throw new Error(error.message);
    return data; // Blob
  },
  // Xoá file không còn dùng — lỗi chỉ ghi log, không chặn việc lưu (file sót lại do lỗi: scripts/cleanup-dntt-orphans.mjs dọn)
  async removeDnttFiles(paths, bucket = DNTT_BUCKET) {
    if (!paths?.length) return;
    const { error } = await supabase.storage.from(bucket).remove(paths);
    if (error) console.error('Không xoá được ảnh ĐNTT cũ:', error.message);
  },

  // --- Hợp đồng ngoại thương: bảng lô hàng RIÊNG, độc lập hoàn toàn với cash_flow_batches (Thanh toán hộ) —
  // dùng lại y hệt cấu trúc/luồng Theo dõi dòng tiền + Đề Nghị Thanh Toán nhưng cho 1 mảng dữ liệu khác. ---
  async listFxContractBatches() {
    const PAGE = 1000;
    let all = [];
    let from = 0;
    while (true) {
      const { data, error } = await supabase
        .from('fx_contract_batches').select('*').order('order_date', { ascending: false })
        .range(from, from + PAGE - 1);
      if (error) throw new Error(error.message);
      all = all.concat(data || []);
      if (!data || data.length < PAGE) break;
      from += PAGE;
    }
    return all;
  },

  async upsertFxContractBatch(id, fields) {
    const { data: s } = await supabase.auth.getSession();
    const payload = { ...fields, updated_at: new Date().toISOString() };
    if (id) {
      const { data, error } = await supabase
        .from('fx_contract_batches').update(payload).eq('id', id).select().single();
      if (error) throw new Error(error.message);
      return data;
    }
    payload.created_by = s.session?.user?.id;
    const { data, error } = await supabase
      .from('fx_contract_batches').insert(payload).select().single();
    if (error) throw new Error(error.message);
    return data;
  },

  async deleteFxContractBatch(id) {
    const { error } = await supabase.from('fx_contract_batches').delete().eq('id', id);
    if (error) throw new Error(error.message);
  },

  // --- Duyệt HĐNT (supabase/sql/2026-12-22b-duyet-hdnt.sql): duyệt theo từng lệnh, mọi thay đổi đi qua hàm hdnt_* ---
  async hdntRpc(fn, args) {
    const { data, error } = await supabase.rpc(fn, args);
    if (error) throw new Error(error.message);
    return data;
  },
  // { create: được tạo phiếu theo quy trình mới, view: thấy màn Duyệt HĐNT }. Chưa chạy SQL / chưa bật → tắt hết.
  async hdntAccess() {
    try { return (await api.hdntRpc('hdnt_access')) || { create: false, view: false }; }
    catch (e) { console.error('Duyệt HĐNT chưa dùng được:', e.message); return { create: false, view: false }; }
  },
  hdntGet: (id) => api.hdntRpc('hdnt_get', { p_id: id }), // null = phiếu cũ / không có
  hdntSave: (id, data) => api.hdntRpc('hdnt_save', { p_id: id, p_data: data }),
  hdntSubmitLine: (lineId) => api.hdntRpc('hdnt_submit_line', { p_line_id: lineId }),
  hdntDeleteRequest: (id) => api.hdntRpc('hdnt_delete_request', { p_id: id }),
  hdntRespond: (ids, level, decision, notes) => api.hdntRpc('hdnt_respond', { p_ids: ids, p_level: level, p_decision: decision, p_notes: notes || {} }),
  hdntMarkPaid: (lineId, paidDate) => api.hdntRpc('hdnt_mark_paid', { p_line_id: lineId, p_paid_date: paidDate }),
  hdntSetDebts: (lineId, v) => api.hdntRpc('hdnt_set_debts', { p_line_id: lineId, p_debt_total: v.debt_total, p_debt_overdue: v.debt_overdue,
    p_tax_debt_luz: v.tax_debt_luz, p_tax_debt_cts: v.tax_debt_cts }),
  hdntApprovalList: () => api.hdntRpc('hdnt_approval_list'),
  hdntStatuses: () => api.hdntRpc('hdnt_statuses'), // { [id phiếu mới]: trạng thái hợp đồng }
  hdntExportLines: (ids) => api.hdntRpc('hdnt_export_lines', { p_ids: ids }),
  // Công tắc bật dần (Cài đặt → Quy trình duyệt, chỉ Admin ghi được)
  async getHdntRollout() {
    const v = await api.get('hdnt_approval_rollout');
    return { enabled: !!v?.enabled, started: !!v?.started, testers: v?.testers || [] };
  },
  saveHdntRollout: (v) => api.set('hdnt_approval_rollout', { enabled: !!v.enabled, started: !!(v.started || v.enabled), testers: v.testers || [] }),

  // --- Sales Contract: hợp đồng ngoại thương tiếng Anh (Seller nhà máy TQ tự do nhập / Buyer = khách hàng),
  // bảng RIÊNG hoàn toàn, độc lập với contracts (HĐNT/ĐĐH/BBBG) và cash_flow_batches/fx_contract_batches. ---
  async listSalesContracts() {
    const PAGE = 1000;
    let all = [];
    let from = 0;
    while (true) {
      const { data, error } = await supabase
        .from('sales_contracts').select('*').order('date', { ascending: false })
        .range(from, from + PAGE - 1);
      if (error) throw new Error(error.message);
      all = all.concat(data || []);
      if (!data || data.length < PAGE) break;
      from += PAGE;
    }
    return all;
  },

  async upsertSalesContract(id, fields) {
    const { data: s } = await supabase.auth.getSession();
    const payload = { ...fields, updated_at: new Date().toISOString() };
    if (id) {
      const { data, error } = await supabase
        .from('sales_contracts').update(payload).eq('id', id).select().single();
      if (error) throw new Error(error.message);
      return data;
    }
    payload.created_by = s.session?.user?.id;
    const { data, error } = await supabase
      .from('sales_contracts').insert(payload).select().single();
    if (error) throw new Error(error.message);
    return data;
  },

  async deleteSalesContract(id) {
    const { error } = await supabase.from('sales_contracts').delete().eq('id', id);
    if (error) throw new Error(error.message);
  },

  // --- Quỹ ngoại tệ (CNY): sổ quỹ riêng theo dõi Thu vào quỹ / Chi trả cho từng lô hàng ---
  async listCnyFundTransactions() {
    const { data, error } = await supabase
      .from('cny_fund_transactions').select('*').order('date', { ascending: false }).order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return data || [];
  },

  async upsertCnyFundTransaction(id, fields) {
    const { data: s } = await supabase.auth.getSession();
    const payload = { ...fields };
    if (id) {
      const { data, error } = await supabase
        .from('cny_fund_transactions').update(payload).eq('id', id).select().single();
      if (error) throw new Error(error.message);
      return data;
    }
    payload.created_by = s.session?.user?.id;
    const { data, error } = await supabase
      .from('cny_fund_transactions').insert(payload).select().single();
    if (error) throw new Error(error.message);
    return data;
  },

  async deleteCnyFundTransaction(id) {
    const { error } = await supabase.from('cny_fund_transactions').delete().eq('id', id);
    if (error) throw new Error(error.message);
  },
};
