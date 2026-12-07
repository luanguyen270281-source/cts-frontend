// File: src/pages/InvoiceGoodsPage.jsx
import { useState, useRef, useEffect, useCallback, useLayoutEffect } from 'react';
import { parseInvoiceGoodsFile } from '../utils/invoiceGoodsExcel';
import { fmtNum } from '../helpers';
import { api } from '../lib/api';
import { Pagination } from '../components/Pagination';
import { InvoiceGoodsBulkViewer } from './InvoiceGoodsBulkViewer';
import { InvoiceAddressPrint } from './InvoiceAddressPrint';
import { SearchableSelect } from '../components/SearchableSelect';
import * as XLSX from 'xlsx';

const PAGE_SIZE = 50;

// Cấu hình các cột của bảng "Hàng hóa theo hóa đơn".
// - key: định danh cột (dùng làm khóa lưu độ rộng)
// - width: độ rộng mặc định (px)
// - min: độ rộng nhỏ nhất khi kéo hẹp lại (px)
// - resizable: cột có cho kéo giãn hay không (cột checkbox / cột nút Xóa thì không)
const COLS = [
  { key: 'sel',      width: 44,  min: 44,  resizable: false },
  { key: 'stt',      width: 70,  min: 64,  resizable: true  },
  // Cột đóng băng (sticky) — bỏ resize để tránh tay kéo (vùng hover riêng ở mép phải) chồng lên
  // viền phân tách cột đóng băng, tạo cảm giác có 1 đoạn thừa/trống ở tiêu đề.
  { key: 'invoice',  width: 130, min: 80,  resizable: false },
  { key: 'date',     width: 110, min: 70,  resizable: true  },
  { key: 'customer', width: 300, min: 120, resizable: true  },
  { key: 'seller',   width: 260, min: 120, resizable: true  },
  { key: 'sale',     width: 150, min: 80,  resizable: true  },
  { key: 'count',    width: 130, min: 60,  resizable: true  },
  { key: 'total',    width: 130, min: 90,  resizable: true  },
  { key: 'note',     width: 200, min: 120, resizable: true  },
  // Số HĐNT mua bán của đúng khách + đúng Công ty bán trên hóa đơn — chỉ đọc, tra từ bảng contracts.
  { key: 'hdnt',     width: 190, min: 100, resizable: true  },
  // 9 cột theo dõi hồ sơ SALE GỬI → NHÂN SỰ GỬI → KẾ TOÁN NHẬN HỒ SƠ → KẾ TOÁN NHẬN HỢP ĐỒNG —
  // để cuối bảng, trước cột Xóa. Độ rộng các cột "Ngày ..." và "Hạn (số ngày)" đủ rộng để tiêu đề
  // nằm gọn 1 dòng, không xuống dòng lệch nhau giữa các cột (so le rất khó nhìn).
  { key: 'sale_sent',                width: 110, min: 90,  resizable: true },
  { key: 'sale_sent_date',           width: 160, min: 110, resizable: true },
  { key: 'sale_contract_sent',       width: 150, min: 100, resizable: true },
  { key: 'sale_contract_sent_date',  width: 180, min: 110, resizable: true },
  { key: 'hr_sent',                 width: 110, min: 90,  resizable: true },
  { key: 'hr_sent_date',             width: 190, min: 110, resizable: true },
  { key: 'accounting_received',      width: 110, min: 90,  resizable: true },
  { key: 'accounting_received_date', width: 190, min: 110, resizable: true },
  { key: 'accounting_contract_received',      width: 150, min: 100, resizable: true },
  { key: 'accounting_contract_received_date', width: 200, min: 110, resizable: true },
  { key: 'deadline_days',            width: 130, min: 90,  resizable: true },
  { key: 'invoice_note', width: 200, min: 120, resizable: true },
  { key: 'action',   width: 70,  min: 60,  resizable: false },
];
// Đổi tên key (thêm .v2) khi đổi độ rộng mặc định trong COLS — nếu giữ nguyên tên cũ, độ rộng
// đã lưu sẵn trong trình duyệt của người đã từng mở trang này sẽ đè lên, khiến mặc định mới
// không bao giờ áp dụng được cho tới khi họ tự kéo/reset lại từng cột.
const COLW_STORAGE_KEY = 'invoiceGoods.colWidths.v3';

// Bảng invoice_goods đã lên tới hàng chục nghìn dòng — không còn tải hết về client để lọc/phân trang
// nữa (từng khiến supabase-js tự lặp request 1000 dòng/lần để lấy hết, rất chậm). Giờ dùng RPC
// list_invoice_goods_paged để lọc + phân trang ngay ở DB, chỉ tải đúng số dòng cần hiển thị.
// Cột theo dõi hồ sơ mỗi vai trò được sửa: admin sửa hết (gồm 4 cột Kế toán), sale và HR chỉ sửa cột của mình.
const WORKFLOW_EDITABLE_BY = {
  sale: ['sale_sent', 'sale_sent_date', 'sale_contract_sent', 'sale_contract_sent_date', 'deadline_days'],
  hr: ['hr_sent', 'hr_sent_date'],
};

// Ghép Số HĐNT (danh sách thô từ api.getHdntForInvoices) vào 1 hóa đơn:
// - cùng khách hàng: khớp mã khách, không thì khớp tên công ty (không phân biệt hoa/thường, khoảng trắng 2 đầu)
// - cùng Công ty bán: cả 2 bên có MST thì so MST (bỏ ký tự không phải chữ/số), không thì so tên.
//   HĐ cũ thiếu sellerSnapshot thì lấy MST/tên từ danh sách Bên bán hiện tại theo sellerId.
const normName = (s) => (s || '').trim().toLowerCase();
const normTax = (s) => (s || '').replace(/[^0-9a-z]/gi, '').toLowerCase();
function matchHdntNumbers(inv, hdntList, sellers = {}) {
  const code = (inv.customer_code || '').trim();
  const name = normName(inv.customer_name);
  const invTax = normTax(inv.seller_tax_code);
  const invSeller = normName(inv.seller_name);
  const out = [];
  for (const h of hdntList || []) {
    const sameCustomer = (code && h.customer_id === code) || (name && h.customer_name_norm === name);
    if (!sameCustomer) continue;
    const s = sellers[h.seller_id] || {};
    const tax = normTax(h.seller_tax_code || s.taxCode);
    const sName = h.seller_name_norm || normName(s.companyName);
    const sameSeller = (invTax && tax) ? invTax === tax : (!!invSeller && sName === invSeller);
    if (sameSeller && !out.includes(h.contract_id)) out.push(h.contract_id);
  }
  return out;
}

// 2 cột ngày của Sale: người không phải admin chỉ được điền đúng ngày hôm nay (không lùi ngày).
const SALE_TODAY_ONLY_DATES = ['sale_sent_date', 'sale_contract_sent_date'];
// Ngày hôm nay dạng yyyy-mm-dd theo giờ máy (không dùng toISOString — đó là giờ UTC, trước 7h sáng
// ở VN sẽ ra ngày hôm qua).
function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export const InvoiceGoodsPage = ({ onBulkImport, onDelete, onDeleteMany, isAdmin = false, isHR = false, customers = {}, sellers = {}, saleProfiles = [] }) => {
  const canEdit = (field) => isAdmin || WORKFLOW_EDITABLE_BY[isHR ? 'hr' : 'sale'].includes(field);
  // Admin chọn ngày nào cũng được (để sửa khi nhầm); còn lại chỉ được chọn ngày hôm nay.
  const todayOnlyFor = (field) => !isAdmin && SALE_TODAY_ONLY_DATES.includes(field);
  const [search, setSearch] = useState('');
  const [sellerFilter, setSellerFilter] = useState('');
  const [saleFilter, setSaleFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  // '' = tất cả, 'yes' = Kế toán đã nhận, 'no' = Kế toán chưa nhận
  const [accountingFilter, setAccountingFilter] = useState('');
  const accountingReceivedParam = accountingFilter === 'yes' ? true : accountingFilter === 'no' ? false : null;
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState(null); // { done, total } | null
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [bulkOpen, setBulkOpen] = useState(false);
  const [addressPrintOpen, setAddressPrintOpen] = useState(false);
  const fileRef = useRef(null);

  const [rows, setRows] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1); // 1-indexed
  const [loading, setLoading] = useState(true);
  const [sellerOptions, setSellerOptions] = useState([]);
  const [saleOptions, setSaleOptions] = useState([]);

  // ── Độ rộng cột có thể kéo giãn/thu hẹp ─────────────────────────────
  // Lưu độ rộng từng cột theo key. Đọc lại từ localStorage để giữ nguyên
  // tùy chỉnh của người dùng qua các lần truy cập.
  const [colWidths, setColWidths] = useState(() => {
    const defaults = Object.fromEntries(COLS.map(c => [c.key, c.width]));
    try {
      const saved = JSON.parse(localStorage.getItem(COLW_STORAGE_KEY) || '{}');
      const merged = { ...defaults, ...saved };
      // Kẹp về đúng khoảng min cho phép — phòng trường hợp giá trị đã lưu (từ 1 lần kéo cũ, hoặc
      // từ trước khi tăng "min" của 1 cột nào đó) nhỏ hơn mức tối thiểu hiện tại, khiến tiêu đề
      // luôn bị vỡ dòng xấu dù COLS đã đổi default. Không tin mù quáng vào giá trị đã lưu.
      COLS.forEach(c => { if (merged[c.key] < c.min) merged[c.key] = c.min; });
      return merged;
    } catch { return defaults; }
  });
  // Lưu lại mỗi khi độ rộng thay đổi
  useEffect(() => {
    try { localStorage.setItem(COLW_STORAGE_KEY, JSON.stringify(colWidths)); } catch {}
  }, [colWidths]);

  // Trạng thái kéo hiện tại: cột nào, vị trí chuột bắt đầu, độ rộng lúc bắt đầu
  const dragRef = useRef(null);
  const startResize = useCallback((key, e) => {
    e.preventDefault();
    e.stopPropagation();
    const col = COLS.find(c => c.key === key);
    dragRef.current = { key, startX: e.clientX, startW: colWidths[key], min: col?.min || 60 };

    const onMove = (ev) => {
      const d = dragRef.current;
      if (!d) return;
      const next = Math.max(d.min, d.startW + (ev.clientX - d.startX));
      setColWidths(prev => (prev[d.key] === next ? prev : { ...prev, [d.key]: next }));
    };
    const onUp = () => {
      dragRef.current = null;
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
  }, [colWidths]);

  // Nhấp đúp vào tay kéo để trả cột về độ rộng mặc định
  const resetColWidth = useCallback((key) => {
    const col = COLS.find(c => c.key === key);
    if (col) setColWidths(prev => ({ ...prev, [key]: col.width }));
  }, []);

  // ── Thanh cuộn ngang phụ ở TRÊN đầu bảng ─────────────────────────────
  // Bảng có thể tới 50 dòng/trang, rất dài — nếu chỉ có 1 thanh cuộn ngang ở tận đáy bảng thì phải
  // cuộn dọc xuống hết mới cuộn ngang được. Thêm 1 thanh mảnh ngay trên đầu bảng cho tiện.
  //
  // ĐÃ THỬ và KHÔNG ăn thua: dùng 1 div overflow-x-auto thật thứ 2 ở trên, đồng bộ 2 chiều bằng
  // cách ghi scrollLeft qua lại (kể cả gộp theo requestAnimationFrame) — vẫn giật khi kéo, vì mỗi
  // lần ghi scrollLeft là bắt trình duyệt chạy lại TOÀN BỘ máy cuộn gốc (tính lại scrollbar tự
  // nhiên, tự vẽ lại thumb tùy chỉnh của NÓ) trên 1 phần tử scroll thật thứ 2 — tốn kém bất kể ghi
  // bao nhiêu lần/giây.
  //
  // Cách này thay bằng: thanh trên KHÔNG PHẢI phần tử cuộn thật nữa (không overflow-x-auto, không
  // scrollbar riêng) — chỉ là 1 track tĩnh + 1 "thumb" tự vẽ (1 div thường). Kéo thumb thì tính
  // toán rồi set thẳng scrollLeft của bảng thật; ngược lại khi cuộn bảng thật (kéo scrollbar thật ở
  // dưới, hoặc lăn chuột ngang) thì chỉ cập nhật vị trí thumb bằng CSS transform — phép này chỉ tốn
  // ở tầng composite (GPU dịch chuyển 1 layer có sẵn), không kéo theo tính lại layout/scrollbar như
  // cách cũ. Kết quả: chỉ còn ĐÚNG 1 phần tử cuộn thật (scrollbar thật) trong toàn bộ khối bảng.
  const topTrackRef = useRef(null);
  const topThumbRef = useRef(null);
  const tableScrollRef = useRef(null);
  const tableElRef = useRef(null);
  // Tiêu đề cột + thanh cuộn ngang trên dính ở mép trên màn hình khi cuộn trang xuống (sticky top-0).
  // Không thể chỉ đặt sticky cho <thead> của bảng thật: bảng nằm trong div overflow-x-auto (để cuộn
  // ngang) — div đó thành khung cuộn riêng nên sticky top chỉ tính trong nó (vốn không cuộn dọc),
  // không bao giờ dính theo cửa sổ. Vì vậy tách <thead> ra 1 bảng riêng (cùng colgroup/độ rộng) đặt
  // trong khối sticky, nằm NGOÀI div cuộn ngang; khi bảng thật cuộn ngang thì đồng bộ scrollLeft sang.
  const headerScrollRef = useRef(null);
  const [tableRenderWidth, setTableRenderWidth] = useState(0);
  const [containerWidth, setContainerWidth] = useState(0);

  useLayoutEffect(() => {
    const tableEl = tableElRef.current;
    const containerEl = tableScrollRef.current;
    if (!tableEl || !containerEl || typeof ResizeObserver === 'undefined') return;
    const roTable = new ResizeObserver(([entry]) => setTableRenderWidth(entry.contentRect.width));
    const roContainer = new ResizeObserver(([entry]) => setContainerWidth(entry.contentRect.width));
    roTable.observe(tableEl);
    roContainer.observe(containerEl);
    return () => { roTable.disconnect(); roContainer.disconnect(); };
  // loading trong deps: lúc đang tải bảng bị gỡ khỏi DOM rồi dựng lại phần tử <table> mới — nếu chỉ
  // phụ thuộc rows.length (vd trang nào cũng 50 dòng) thì observer vẫn bám vào <table> cũ đã gỡ,
  // tableRenderWidth về 0 và thanh cuộn ngang trên đầu biến mất.
  }, [rows.length, loading]);

  // Chỉ hiện viền phân tách ở mép cột đóng băng khi THỰC SỰ đang cần cuộn ngang (bảng rộng hơn
  // khung nhìn) — màn đủ rộng để hiện hết bảng thì không cần viền này, đỡ rối mắt không cần thiết.
  const needsHScroll = containerWidth > 0 && tableRenderWidth > containerWidth + 1;
  // Độ rộng thumb theo % — tỉ lệ phần đang nhìn thấy / tổng chiều rộng bảng, giống hệt tỉ lệ 1
  // scrollbar thật sẽ tự tính.
  const topThumbPct = tableRenderWidth > 0 ? Math.min(100, (containerWidth / tableRenderWidth) * 100) : 100;

  // Cập nhật vị trí thumb bằng cách ghi thẳng style.transform lên DOM (không qua setState/re-render
  // React) — gọi mỗi khi bảng thật cuộn ngang (scrollbar thật, lăn chuột ngang...) để thanh trên
  // luôn khớp, mà không phải "cuộn" 1 phần tử thật thứ 2 nào cả.
  const updateTopThumb = () => {
    const track = topTrackRef.current;
    const thumb = topThumbRef.current;
    const table = tableScrollRef.current;
    // Dòng tiêu đề nằm ở bảng riêng trong khối dính (xem headerScrollRef) — cuộn ngang theo bảng thật.
    // Khung tiêu đề là overflow-hidden (không có scrollbar) nên ghi scrollLeft rất nhẹ, không bị giật
    // như cách 2 thanh cuộn thật đã thử trước đây.
    const head = headerScrollRef.current;
    if (head && table && head.scrollLeft !== table.scrollLeft) head.scrollLeft = table.scrollLeft;
    if (!track || !thumb || !table) return;
    const maxThumbLeft = track.clientWidth - thumb.clientWidth;
    const maxScrollLeft = table.scrollWidth - table.clientWidth;
    const ratio = maxScrollLeft > 0 ? Math.min(1, Math.max(0, table.scrollLeft / maxScrollLeft)) : 0;
    thumb.style.transform = `translateX(${ratio * Math.max(0, maxThumbLeft)}px)`;
  };
  // Đồng bộ lại thumb mỗi khi kích thước bảng/khung nhìn đổi (kéo giãn cột, đổi cỡ cửa sổ...).
  useLayoutEffect(() => { updateTopThumb(); });

  // Kéo (hoặc bấm) trên thanh trên → set thẳng scrollLeft của bảng thật theo tỉ lệ vị trí chuột.
  // Bảng thật tự cuộn (native) rồi bắn sự kiện scroll, updateTopThumb() ở trên tự chạy theo để vẽ
  // lại thumb khớp — không cần set style thumb ở đây, tránh 2 nơi cùng ghi đè nhau.
  const startTopDrag = (e) => {
    e.preventDefault();
    const track = topTrackRef.current;
    const thumb = topThumbRef.current;
    const table = tableScrollRef.current;
    if (!track || !thumb || !table) return;
    const trackRect = track.getBoundingClientRect();
    const thumbWidth = thumb.clientWidth;
    const maxThumbLeft = trackRect.width - thumbWidth;
    const maxScrollLeft = table.scrollWidth - table.clientWidth;
    if (maxThumbLeft <= 0 || maxScrollLeft <= 0) return;

    const moveTo = (clientX) => {
      const x = clientX - trackRect.left - thumbWidth / 2;
      const clamped = Math.min(Math.max(x, 0), maxThumbLeft);
      table.scrollLeft = (clamped / maxThumbLeft) * maxScrollLeft;
    };
    moveTo(e.clientX);

    const onMove = (ev) => moveTo(ev.clientX);
    const onUp = () => {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  };

  const maxPage = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  // Đánh dấu request đang gọi mới nhất — nếu đổi filter/trang liên tiếp nhanh, request cũ trả về
  // trễ hơn request mới sẽ bị bỏ qua, tránh ghi đè kết quả đúng bằng dữ liệu đã lỗi thời.
  const requestIdRef = useRef(0);

  // Danh sách option cho 2 dropdown lọc — tải riêng 1 lần, nhẹ, không đụng cột hàng hóa nặng
  useEffect(() => {
    api.invoiceGoodsFilterOptions()
      .then(({ sellers: s, sales }) => { setSellerOptions(s); setSaleOptions(sales); })
      .catch(() => {});
  }, []);

  const loadPage = useCallback(async (pageToLoad) => {
    const myRequestId = ++requestIdRef.current;
    setLoading(true);
    try {
      const { rows: newRows, totalCount: tc } = await api.listInvoiceGoodsPaged({
        search, seller: sellerFilter, sale: saleFilter, dateFrom, dateTo,
        accountingReceived: accountingReceivedParam,
        limit: PAGE_SIZE, offset: (pageToLoad - 1) * PAGE_SIZE,
      });
      if (myRequestId !== requestIdRef.current) return; // đã có request mới hơn chạy sau, bỏ kết quả này
      // Trang hiện tại vừa bị xóa hết dòng cuối (VD: xóa dòng duy nhất ở trang cuối) — lùi về trang trước
      if (newRows.length === 0 && pageToLoad > 1 && tc > 0) {
        setPage(pageToLoad - 1);
        return;
      }
      setRows(newRows);
      setTotalCount(tc);
      setPage(pageToLoad);
      // Lấy riêng 9 cột theo dõi hồ sơ cho các dòng vừa tải (không phụ thuộc hàm RPC). Nếu cột
      // chưa tồn tại trên DB thì bỏ qua, không làm hỏng danh sách.
      // Cùng lúc tra Số HĐNT theo khách hàng (RPC riêng) — lỗi thì cột đó để trống, không ảnh hưởng gì khác.
      const ids = newRows.map(r => r.id).filter(Boolean);
      if (ids.length > 0) {
        const [extraMap, hdntList] = await Promise.all([
          api.getInvoiceGoodsExtraMap(ids).catch(() => ({})),
          api.getHdntForInvoices(newRows).catch(e => { console.error('Không tra được Số HĐNT:', e.message); return null; }),
        ]);
        if (myRequestId === requestIdRef.current) {
          setRows(prev => prev.map(r => ({
            ...r,
            ...(extraMap[r.id] || {}),
            ...(hdntList ? { hdnt_numbers: matchHdntNumbers(r, hdntList, sellers) } : {}),
          })));
        }
      }
    } catch (e) {
      console.error('Không tải được danh sách hóa đơn:', e.message);
      // Bộ lọc "Sale phụ trách" (và các trường hợp lọc nặng khác) có thể khiến truy vấn bị timeout
      // ở server — nếu im lặng bỏ qua, bảng vẫn hiển thị dữ liệu cũ khiến tưởng nhầm là filter
      // không hoạt động. Báo lỗi rõ để người dùng biết cần thử lại/thu hẹp bộ lọc.
      if (myRequestId === requestIdRef.current) {
        alert('Không tải được danh sách hóa đơn: ' + e.message + '\n\nDanh sách đang hiển thị có thể không khớp với bộ lọc hiện tại. Vui lòng thử lại hoặc thu hẹp thêm bộ lọc (VD: chọn thêm Công ty bán / khoảng ngày).');
      }
    } finally {
      if (myRequestId === requestIdRef.current) setLoading(false);
    }
  }, [search, sellerFilter, saleFilter, dateFrom, dateTo, accountingReceivedParam, sellers]);

  // Gõ tìm kiếm: debounce 300ms để tránh gọi API liên tục theo từng ký tự; đổi bộ lọc luôn quay về trang 1
  useEffect(() => {
    const t = setTimeout(() => { loadPage(1); setSelectedIds(new Set()); }, search ? 300 : 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, sellerFilter, saleFilter, dateFrom, dateTo, accountingReceivedParam]);

  const handlePickFile = () => fileRef.current?.click();

  const [exporting, setExporting] = useState(false);
  // Xuất Excel danh sách hóa đơn theo đúng bộ lọc đang xem, kèm 9 cột theo dõi hồ sơ.
  const handleExportExcel = async () => {
    setExporting(true);
    try {
      // Lấy toàn bộ dòng theo bộ lọc hiện tại (không phân trang), chia lô. Nếu 1 lô vẫn vượt
      // statement timeout của Supabase (~8s, lỗi 500) → tự giảm cỡ lô rồi thử lại thay vì báo hỏng luôn.
      let all = [];
      let offset = 0;
      let chunk = 1000;
      const MIN_CHUNK = 25;
      while (true) {
        let rows;
        try {
          ({ rows } = await api.listInvoiceGoodsPaged({
            search, seller: sellerFilter, sale: saleFilter, dateFrom, dateTo,
            accountingReceived: accountingReceivedParam,
            limit: chunk, offset,
          }));
        } catch (err) {
          if (chunk <= MIN_CHUNK) throw err;
          chunk = Math.max(MIN_CHUNK, Math.floor(chunk / 2));
          continue;
        }
        all = all.concat(rows);
        if (rows.length < chunk) break;
        offset += chunk;
        if (offset > 100000) break; // chặn an toàn
      }
      // Lấy 9 cột theo dõi hồ sơ cho tất cả dòng, 1 lệnh gọi/lô.
      let extraMap = {};
      const ids = all.map(r => r.id).filter(Boolean);
      for (let i = 0; i < ids.length; i += 500) {
        const chunk = ids.slice(i, i + 500);
        const part = await api.getInvoiceGoodsExtraMap(chunk).catch(() => ({}));
        extraMap = { ...extraMap, ...part };
      }
      // Số HĐNT theo khách hàng — tra theo lô 500 hóa đơn/lần (mảng mã/tên khách gửi lên RPC).
      let hdntList = [];
      for (let i = 0; i < all.length; i += 500) {
        const part = await api.getHdntForInvoices(all.slice(i, i + 500)).catch(() => []);
        hdntList = hdntList.concat(part);
      }

      const data = all.map((r, i) => {
        const w = extraMap[r.id] || {};
        return {
          'STT': i + 1,
          'Số hóa đơn': r.invoice_no || '',
          'Ngày': r.invoice_date || '',
          'Khách hàng': r.customer_name || '',
          'Mã khách': r.customer_code || '',
          'Công ty bán': r.seller_name || '',
          'Sale': r.sale_name || '',
          'Số mặt hàng': Array.isArray(r.goods) ? r.goods.length : (r.goods ? 1 : 0),
          'Tổng tiền': Math.round(Number(r.total) || 0),
          'Tình trạng hóa đơn': r.note || '',
          'Số hợp đồng': matchHdntNumbers(r, hdntList, sellers).join(', '),
          'Sale gửi': w.sale_sent ? 'Đã gửi' : 'Chưa gửi',
          'Ngày Sale gửi': w.sale_sent_date || '',
          'Hợp đồng nguyên tắc': w.sale_contract_sent ? 'Đã gửi' : 'Chưa gửi',
          'Ngày gửi HĐNT': w.sale_contract_sent_date || '',
          'Nhân sự gửi': w.hr_sent ? 'Đã gửi' : 'Chưa gửi',
          'Ngày Nhân sự gửi': w.hr_sent_date || '',
          'Kế toán nhận hồ sơ': w.accounting_received ? 'Đã nhận' : 'Chưa nhận',
          'Ngày Kế toán nhận hồ sơ': w.accounting_received_date || '',
          'Kế toán nhận hợp đồng': w.accounting_contract_received ? 'Đã nhận' : 'Chưa nhận',
          'Ngày Kế toán nhận hợp đồng': w.accounting_contract_received_date || '',
          'Hạn (số ngày)': w.deadline_days ?? '',
          'Ghi chú hóa đơn': w.invoice_note || '',
        };
      });

      const ws = XLSX.utils.json_to_sheet(data);
      // Thứ tự khớp đúng thứ tự key trong object data ở trên.
      ws['!cols'] = [
        { wch: 6 }, { wch: 16 }, { wch: 12 }, { wch: 36 }, { wch: 14 },   // STT, Số HĐ, Ngày, Khách, Mã khách
        { wch: 30 }, { wch: 18 }, { wch: 12 }, { wch: 16 },               // Công ty bán, Sale, Số mặt hàng, Tổng tiền
        { wch: 18 }, { wch: 24 },                                         // Tình trạng hóa đơn, Số HĐNT
        { wch: 12 }, { wch: 14 }, { wch: 18 }, { wch: 16 },               // Sale gửi, Ngày, HĐ nguyên tắc, Ngày gửi HĐNT
        { wch: 12 }, { wch: 16 },                                         // Nhân sự gửi, Ngày
        { wch: 18 }, { wch: 22 }, { wch: 20 }, { wch: 24 },               // KT nhận hồ sơ/ngày, KT nhận HĐ/ngày
        { wch: 12 }, { wch: 24 },                                         // Hạn, Ghi chú hóa đơn
      ];
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Hoa don');
      const now = new Date();
      const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      XLSX.writeFile(wb, `Hoa_don_theo_doi_ho_so_${today}.xlsx`);
    } catch (e) {
      alert('Không xuất được Excel: ' + e.message);
    } finally {
      setExporting(false);
    }
  };

  const toggleOne = (id) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  // Chỉ áp dụng "chọn tất cả" cho các dòng đang tải sẵn (trang hiện tại), tránh chọn nhầm hàng nghìn dòng chưa tải
  const visibleIds = rows.map(inv => inv.id);
  const allVisibleSelected = visibleIds.length > 0 && visibleIds.every(id => selectedIds.has(id));
  const toggleAllVisible = () => {
    setSelectedIds(prev => {
      if (allVisibleSelected) {
        const next = new Set(prev);
        visibleIds.forEach(id => next.delete(id));
        return next;
      }
      return new Set([...prev, ...visibleIds]);
    });
  };

  const selectedInvoices = rows.filter(inv => selectedIds.has(inv.id));

  const handleFileChosen = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setImporting(true);
    setImportProgress(null);
    try {
      const { invoices, errors } = await parseInvoiceGoodsFile(file);
      if (invoices.length === 0) {
        alert(`Không đọc được hóa đơn nào.\n\n${errors.join('\n') || 'File không có dữ liệu hợp lệ.'}`);
        return;
      }
      const proceed = confirm(
        `Tìm thấy ${invoices.length} hóa đơn trong file.` +
        (errors.length ? `\nCó ${errors.length} dòng bị bỏ qua (thiếu Số hóa đơn hoặc Tên hàng).` : '') +
        `\n\nBấm OK để nhập vào hệ thống. Số hóa đơn đã có sẽ được cập nhật đè lên dữ liệu cũ.` +
        (invoices.length > 300 ? `\n\nFile khá lớn — hệ thống sẽ nhập theo từng đợt, có thể mất vài phút, đừng tắt trình duyệt.` : '')
      );
      if (!proceed) return;

      const result = await onBulkImport(invoices, (done, total) => setImportProgress({ done, total }));
      let msg = `Đã nhập thành công ${result.success} hóa đơn.`;
      if (result.failed) msg += `\nLỗi: ${result.errors.join('\n')}`;
      alert(msg);
      await loadPage(1); // tải lại để phản ánh dữ liệu vừa nhập
    } catch (err) {
      alert('Không đọc được file: ' + err.message);
    } finally {
      setImporting(false);
      setImportProgress(null);
    }
  };

  const handleDeleteOne = async (id) => {
    const ok = await onDelete(id);
    if (ok) {
      setSelectedIds(prev => { const next = new Set(prev); next.delete(id); return next; });
      await loadPage(page); // tải lại trang hiện tại từ server (tự lùi trang nếu vừa xóa hết dòng cuối)
    }
  };

  const handleDeleteMany = async () => {
    const ids = Array.from(selectedIds);
    const ok = await onDeleteMany(ids);
    if (ok) {
      setSelectedIds(new Set());
      await loadPage(page);
    }
  };

  const clearFilters = () => { setSearch(''); setSellerFilter(''); setSaleFilter(''); setDateFrom(''); setDateTo(''); setAccountingFilter(''); };
  const hasActiveFilters = search || sellerFilter || saleFilter || dateFrom || dateTo || accountingFilter;

  const [noteDrafts, setNoteDrafts] = useState({}); // { [id]: text đang gõ } — chỉ admin sửa được
  const saveNote = async (id, note) => {
    setRows(prev => prev.map(r => r.id === id ? { ...r, note } : r)); // cập nhật ngay trên giao diện
    setNoteDrafts(prev => { const next = { ...prev }; delete next[id]; return next; });
    try {
      await api.updateInvoiceGoodsNote(id, note || null);
    } catch (e) {
      alert('Không lưu được ghi chú: ' + e.message);
    }
  };

  const [invoiceNoteDrafts, setInvoiceNoteDrafts] = useState({}); // { [id]: text đang gõ }
  // Ô ghi chú nào đang được click vào — chỉ ô đó giãn cao ra để đọc hết nội dung dài, các ô còn lại
  // (và trạng thái mặc định khi chưa click) vẫn giữ nguyên 1 dòng để không đổi độ cao hàng trong bảng.
  const [expandedInvoiceNoteId, setExpandedInvoiceNoteId] = useState(null);
  const saveInvoiceNote = async (id, invoice_note) => {
    setRows(prev => prev.map(r => r.id === id ? { ...r, invoice_note } : r)); // cập nhật ngay trên giao diện
    setInvoiceNoteDrafts(prev => { const next = { ...prev }; delete next[id]; return next; });
    try {
      await api.updateInvoiceGoodsInvoiceNote(id, invoice_note || null);
    } catch (e) {
      alert('Không lưu được ghi chú hóa đơn: ' + e.message);
    }
  };

  // Tích/chọn ngày/gõ số cho 9 cột theo dõi hồ sơ SALE GỬI / NHÂN SỰ GỬI / KẾ TOÁN NHẬN HỒ SƠ /
  // KẾ TOÁN NHẬN HỢP ĐỒNG — chỉ admin.
  // Cập nhật ngay trên giao diện rồi lưu xuống Supabase.
  const [hanDrafts, setHanDrafts] = useState({}); // { [id]: text đang gõ cho "Hạn (số ngày)" }

  // Trạng thái "đang lưu"/"vừa lưu xong" theo từng ô (id + field) — để hiện chấm xoay + khóa tạm
  // ô đó (tránh bấm 2 lần chồng nhau) trong lúc chờ Supabase, và chớp xanh nhẹ khi lưu xong.
  // 1 map duy nhất (không phải 2 Set riêng) — 1 ô chỉ ở đúng 1 trạng thái tại 1 thời điểm,
  // tránh khoảng khắc "vừa saving vừa saved" cùng true nếu tách 2 Set độc lập.
  const [cellStatus, setCellStatus] = useState({}); // { [id:field]: 'saving' | 'saved' }
  const cellKey = (id, field) => `${id}:${field}`;
  const markSaving = (id, field) => setCellStatus(prev => ({ ...prev, [cellKey(id, field)]: 'saving' }));
  const unmarkSaving = (id, field) => setCellStatus(prev => {
    if (prev[cellKey(id, field)] !== 'saving') return prev; // đã bị flashSaved ghi đè 'saved' rồi, đừng xóa nhầm
    const next = { ...prev }; delete next[cellKey(id, field)]; return next;
  });
  const flashSaved = (id, field) => {
    const key = cellKey(id, field);
    setCellStatus(prev => ({ ...prev, [key]: 'saved' }));
    setTimeout(() => setCellStatus(prev => {
      if (prev[key] !== 'saved') return prev;
      const next = { ...prev }; delete next[key]; return next;
    }), 500);
  };

  const toggleWorkflowFlag = async (id, field, current) => {
    const next = !current;
    setRows(prev => prev.map(r => r.id === id ? { ...r, [field]: next } : r));
    markSaving(id, field);
    try {
      await api.updateInvoiceGoodsWorkflowField(id, field, next);
      flashSaved(id, field);
    } catch (e) {
      setRows(prev => prev.map(r => r.id === id ? { ...r, [field]: current } : r));
      alert('Không lưu được: ' + e.message);
    } finally {
      unmarkSaving(id, field);
    }
  };

  const saveWorkflowDate = async (id, field, value, current) => {
    const next = value || null;
    setRows(prev => prev.map(r => r.id === id ? { ...r, [field]: next } : r));
    markSaving(id, field);
    try {
      await api.updateInvoiceGoodsWorkflowField(id, field, next);
      flashSaved(id, field);
    } catch (e) {
      setRows(prev => prev.map(r => r.id === id ? { ...r, [field]: current } : r));
      alert('Không lưu được ngày: ' + e.message);
    } finally {
      unmarkSaving(id, field);
    }
  };

  const saveWorkflowHan = async (id, value, current) => {
    const trimmed = value.trim();
    let num = null;
    if (trimmed !== '') {
      // Number() (không phải parseInt) — parseInt("12abc") trả về 12 thay vì báo lỗi, dễ lưu
      // nhầm số sai; Number("12abc") trả NaN nên bị Number.isInteger chặn đúng như mong đợi.
      const parsed = Number(trimmed);
      if (!Number.isInteger(parsed) || parsed < 0) {
        alert('Hạn (số ngày) phải là số nguyên không âm.');
        setHanDrafts(prev => { const next = { ...prev }; delete next[id]; return next; });
        return;
      }
      num = parsed;
    }
    setRows(prev => prev.map(r => r.id === id ? { ...r, deadline_days: num } : r));
    setHanDrafts(prev => { const next = { ...prev }; delete next[id]; return next; });
    markSaving(id, 'deadline_days');
    try {
      await api.updateInvoiceGoodsWorkflowField(id, 'deadline_days', num);
      flashSaved(id, 'deadline_days');
    } catch (e) {
      setRows(prev => prev.map(r => r.id === id ? { ...r, deadline_days: current } : r));
      alert('Không lưu được hạn số ngày: ' + e.message);
    } finally {
      unmarkSaving(id, 'deadline_days');
    }
  };

  // Quá hạn: đã có "Hạn (số ngày)" tính từ "Ngày Sale gửi" mà tới hôm nay đã vượt, và hồ sơ chưa
  // xong (Kế toán chưa nhận) — không lưu vào DB, tự tính lại mỗi lần hiển thị theo ngày hiện tại.
  const isOverdue = (inv) => {
    if (inv.accounting_received) return false;
    // Bắt buộc kiểm tra cả checkbox "Sale gửi", không chỉ ngày — 2 ô này sửa độc lập với nhau
    // (tích/bỏ tích không tự xóa ngày), nên nếu chỉ dựa vào ngày, lỡ bỏ tích "Sale gửi" mà quên
    // xóa ngày thì vẫn bị báo "Quá hạn" sai, dù trên bảng đang hiện rõ là "chưa gửi".
    if (!inv.sale_sent || !inv.sale_sent_date || inv.deadline_days == null) return false;
    // Thêm "T00:00:00" để parse theo giờ địa phương — cùng cách helpers.js (fmtDate/fmtYYMMDD)
    // đang dùng cho vấn đề này, tránh new Date('yyyy-mm-dd') tự parse theo UTC gây lệch ngày.
    const sent = new Date(inv.sale_sent_date + 'T00:00:00');
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const days = Math.round((today.getTime() - sent.getTime()) / 86400000);
    return days > inv.deadline_days;
  };

  // Đóng băng 3 cột đầu (Chọn, STT, Số hóa đơn) khi cuộn ngang — phải đóng băng liền khối từ mép
  // trái (không thể đóng băng 1 cột nằm giữa bảng), để luôn biết đang xem hóa đơn nào dù đã cuộn
  // sang xem các cột bên phải. Tính vị trí "left" từng cột dựa theo độ rộng cột hiện tại (có thể
  // đã bị người dùng kéo giãn), không hardcode số cứng.
  const frozenLeft = { sel: 0, stt: colWidths.sel, invoice: colWidths.sel + colWidths.stt };

  return (
    <div>
      <div className="flex items-center justify-between mb-6 flex-wrap gap-3">
        <h1 className="text-2xl font-bold text-gray-800">📦 Hàng hóa theo hóa đơn</h1>
        <div className="flex items-center gap-2">
          <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" onChange={handleFileChosen} className="hidden" />
          <button onClick={handleExportExcel} disabled={exporting}
            className="bg-emerald-600 text-white px-4 py-2 rounded-lg hover:bg-emerald-700 text-sm font-medium shadow disabled:opacity-50">
            {exporting ? '⏳ Đang xuất...' : '📤 Xuất Excel'}
          </button>
          <button onClick={handlePickFile} disabled={importing}
            className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 text-sm font-medium shadow disabled:opacity-50">
            {importing
              ? (importProgress ? `⏳ Đang nhập ${importProgress.done}/${importProgress.total}...` : '⏳ Đang đọc file...')
              : '📥 Nhập Excel'}
          </button>
        </div>
      </div>

      <div className="bg-blue-50 border border-blue-200 text-blue-800 rounded-lg p-3 text-sm mb-4">
        Nhập file Excel "Thông tin hàng hóa" (mỗi dòng là 1 mặt hàng; các dòng cùng <b>Số hóa đơn</b> sẽ tự gộp lại thành 1 hóa đơn).
        Sau khi nhập, khi tạo <b>Đơn đặt hàng</b> hoặc <b>Biên bản bàn giao</b>, chỉ cần chọn đúng Số hóa đơn là hàng hóa + giá trị sẽ tự động điền vào.
      </div>

      <div className="flex flex-wrap items-end gap-3 mb-4">
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="🔍 Tìm theo số hóa đơn, mã/tên khách hàng..."
          className="flex-1 min-w-[220px] border border-gray-300 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300" />

        <div className="min-w-[200px]">
          <SearchableSelect label="Công ty bán" value={sellerFilter} onChange={setSellerFilter}
            placeholder="Tất cả bên bán"
            options={[{ value: '', label: 'Tất cả bên bán' }, ...sellerOptions.map(s => ({ value: s, label: s }))]} />
        </div>

        <div className="min-w-[200px]">
          <SearchableSelect label="Sale phụ trách" value={saleFilter} onChange={setSaleFilter}
            placeholder="Tất cả Sale"
            options={[{ value: '', label: 'Tất cả Sale' }, ...saleOptions.map(s => ({ value: s, label: s }))]} />
        </div>

        <div>
          <label className="block text-xs text-gray-500 mb-1">Từ ngày</label>
          <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)}
            className={`border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300 ${dateFrom ? '' : 'wf-date-empty'}`} />
        </div>
        <div>
          <label className="block text-xs text-gray-500 mb-1">Đến ngày</label>
          <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)}
            className={`border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300 ${dateTo ? '' : 'wf-date-empty'}`} />
        </div>

        <div>
          <label className="block text-xs text-gray-500 mb-1">Kế toán nhận</label>
          <select value={accountingFilter} onChange={(e) => setAccountingFilter(e.target.value)}
            className="border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300 bg-white">
            <option value="">Tất cả</option>
            <option value="yes">Đã nhận</option>
            <option value="no">Chưa nhận</option>
          </select>
        </div>

        {hasActiveFilters && (
          <button onClick={clearFilters} className="text-sm text-gray-500 hover:text-gray-700 px-2 py-2">✕ Xóa lọc</button>
        )}
      </div>

      {totalCount > 0 && (
        <div className="text-xs text-gray-400 mb-2">Trang {page}/{maxPage} — tổng cộng {totalCount} hóa đơn</div>
      )}

      {selectedIds.size > 0 && (
        <div className="flex items-center justify-between bg-blue-50 border border-blue-200 rounded-lg px-4 py-3 mb-3">
          <div className="text-sm text-blue-800 font-medium">✓ Đã chọn {selectedIds.size} hóa đơn</div>
          <div className="flex gap-2">
            <button onClick={() => setBulkOpen(true)} className="bg-blue-600 text-white px-4 py-1.5 rounded-lg text-sm font-medium hover:bg-blue-700">
              🖨️ In gộp
            </button>
            <button onClick={() => setAddressPrintOpen(true)} className="bg-blue-50 text-blue-700 border border-blue-200 px-4 py-1.5 rounded-lg text-sm font-medium hover:bg-blue-100">
              🏷️ In tem gửi/nhận
            </button>
            <button onClick={handleDeleteMany} className="bg-red-50 text-red-600 border border-red-200 px-4 py-1.5 rounded-lg text-sm font-medium hover:bg-red-100">
              🗑️ Xóa gộp
            </button>
            <button onClick={() => setSelectedIds(new Set())} className="text-sm text-blue-700 hover:underline px-2">Bỏ chọn</button>
          </div>
        </div>
      )}

      {bulkOpen && <InvoiceGoodsBulkViewer invoices={selectedInvoices} onClose={() => setBulkOpen(false)} />}
      {addressPrintOpen && <InvoiceAddressPrint invoices={selectedInvoices} customers={customers} sellers={sellers} saleProfiles={saleProfiles} onClose={() => setAddressPrintOpen(false)} />}

      {/* 1 khối card duy nhất (viền/bo góc/đổ bóng dùng chung) chứa: thanh cuộn ngang mảnh giả ở
          trên (không phải phần tử cuộn thật — xem giải thích ở khai báo topTrackRef phía trên) +
          phần bảng thật bên dưới — nhìn liền 1 khối, không tách rời. */}
      {/* Card KHÔNG dùng overflow-hidden — overflow (kể cả hidden) ở phần tử cha làm hỏng sticky của
          khối tiêu đề bên dưới; bo góc thì để từng phần con tự bo (rounded-t-xl / rounded-b-xl). */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200">
        {/* Khối dính mép trên màn hình khi cuộn trang: thanh cuộn ngang trên + dòng tiêu đề cột
            (bảng riêng — xem giải thích ở khai báo headerScrollRef phía trên). */}
        <div className="sticky top-0 z-30 bg-white rounded-t-xl overflow-hidden shadow-sm">
        {rows.length > 0 && needsHScroll && (
          <div
            ref={topTrackRef}
            onMouseDown={startTopDrag}
            className="relative border-b border-gray-200 bg-gray-100 cursor-pointer"
            style={{ height: 14 }}
          >
            <div
              ref={topThumbRef}
              className="absolute top-0 left-0 h-full rounded-lg hover:opacity-80"
              style={{ width: `${topThumbPct}%`, background: '#93c5fd', border: '3px solid #f3f4f6', boxSizing: 'border-box' }}
            />
          </div>
        )}
        {!loading && rows.length > 0 && (
          <div ref={headerScrollRef} className="overflow-hidden">
            <table className="text-sm table-fixed" style={{ width: '100%', minWidth: COLS.reduce((s, c) => s + colWidths[c.key], 0) }}>
              <colgroup>
                {COLS.map(c => <col key={c.key} style={{ width: colWidths[c.key] }} />)}
              </colgroup>
              <thead><tr className="bg-gray-50 text-gray-500 text-xs uppercase">
                {/* Mỗi ô tiêu đề (trừ cột không cho kéo) có 1 "tay kéo" ở mép phải:
                    rê chuột để đổi độ rộng, nhấp đúp để trả về mặc định. */}
                <ResizableTh col="sel"      className="text-center px-4 py-3"        colWidths={colWidths} onResize={startResize} onReset={resetColWidth} sticky left={frozenLeft.sel}>
                  <input type="checkbox" checked={allVisibleSelected} onChange={toggleAllVisible} className="cursor-pointer" />
                </ResizableTh>
                <ResizableTh col="stt"      className="text-center px-5 py-3"          colWidths={colWidths} onResize={startResize} onReset={resetColWidth} sticky left={frozenLeft.stt}>STT</ResizableTh>
                <ResizableTh col="invoice"  className="text-center px-5 py-3" colWidths={colWidths} onResize={startResize} onReset={resetColWidth} sticky left={frozenLeft.invoice} dividerRight={needsHScroll}>Số hóa đơn</ResizableTh>
                <ResizableTh col="date"     className="text-center px-5 py-3"          colWidths={colWidths} onResize={startResize} onReset={resetColWidth}>Ngày</ResizableTh>
                <ResizableTh col="customer" className="text-center px-5 py-3"          colWidths={colWidths} onResize={startResize} onReset={resetColWidth}>Khách hàng</ResizableTh>
                <ResizableTh col="seller"   className="text-center px-5 py-3"          colWidths={colWidths} onResize={startResize} onReset={resetColWidth}>Công ty bán</ResizableTh>
                <ResizableTh col="sale"     className="text-center px-5 py-3"          colWidths={colWidths} onResize={startResize} onReset={resetColWidth}>Sale</ResizableTh>
                <ResizableTh col="count"    className="text-center px-5 py-3"          colWidths={colWidths} onResize={startResize} onReset={resetColWidth}>Số mặt hàng</ResizableTh>
                <ResizableTh col="total"    className="text-center px-5 py-3"         colWidths={colWidths} onResize={startResize} onReset={resetColWidth}>Tổng tiền</ResizableTh>
                <ResizableTh col="note"     className="text-center px-5 py-3"          colWidths={colWidths} onResize={startResize} onReset={resetColWidth}>Tình trạng hóa đơn</ResizableTh>
                <ResizableTh col="hdnt"     className="text-center px-5 py-3"          colWidths={colWidths} onResize={startResize} onReset={resetColWidth}>Số hợp đồng</ResizableTh>
                <ResizableTh col="sale_sent"                 className="text-center px-3 py-3" colWidths={colWidths} onResize={startResize} onReset={resetColWidth}>Sale gửi</ResizableTh>
                <ResizableTh col="sale_sent_date"            className="text-center px-3 py-3"   colWidths={colWidths} onResize={startResize} onReset={resetColWidth}>Ngày Sale gửi</ResizableTh>
                <ResizableTh col="sale_contract_sent"        className="text-center px-3 py-3" colWidths={colWidths} onResize={startResize} onReset={resetColWidth}>Hợp đồng nguyên tắc</ResizableTh>
                <ResizableTh col="sale_contract_sent_date"   className="text-center px-3 py-3" colWidths={colWidths} onResize={startResize} onReset={resetColWidth}>Ngày gửi HĐNT</ResizableTh>
                <ResizableTh col="hr_sent"                   className="text-center px-3 py-3" colWidths={colWidths} onResize={startResize} onReset={resetColWidth}>Nhân sự gửi</ResizableTh>
                <ResizableTh col="hr_sent_date"               className="text-center px-3 py-3"   colWidths={colWidths} onResize={startResize} onReset={resetColWidth}>Ngày Nhân sự gửi</ResizableTh>
                <ResizableTh col="accounting_received"       className="text-center px-3 py-3" colWidths={colWidths} onResize={startResize} onReset={resetColWidth}>Kế toán nhận hồ sơ</ResizableTh>
                <ResizableTh col="accounting_received_date"  className="text-center px-3 py-3"   colWidths={colWidths} onResize={startResize} onReset={resetColWidth}>Ngày Kế toán nhận hồ sơ</ResizableTh>
                <ResizableTh col="accounting_contract_received"       className="text-center px-3 py-3" colWidths={colWidths} onResize={startResize} onReset={resetColWidth}>Kế toán nhận hợp đồng</ResizableTh>
                <ResizableTh col="accounting_contract_received_date"  className="text-center px-3 py-3"   colWidths={colWidths} onResize={startResize} onReset={resetColWidth}>Ngày Kế toán nhận hợp đồng</ResizableTh>
                <ResizableTh col="deadline_days"              className="text-center px-3 py-3" colWidths={colWidths} onResize={startResize} onReset={resetColWidth}>Hạn (số ngày)</ResizableTh>
                <ResizableTh col="invoice_note" className="text-center px-3 py-3" colWidths={colWidths} onResize={startResize} onReset={resetColWidth}>Ghi chú hóa đơn</ResizableTh>
                <ResizableTh col="action"   className="text-center px-5 py-3"                    colWidths={colWidths} onResize={startResize} onReset={resetColWidth}></ResizableTh>
              </tr></thead>
            </table>
          </div>
        )}
        </div>

        {/* Bảng nhiều cột hơn bề ngang màn hình — overflow-x-auto cho cuộn ngang, kèm class
            "wide-table-scroll" (định nghĩa ở index.css) để thanh cuộn ngang hiện rõ ràng, không bị
            chìm/khó thấy như thanh cuộn mặc định của trình duyệt, giúp người dùng biết còn cột ẩn bên phải. */}
        <div
          ref={tableScrollRef}
          onScroll={updateTopThumb}
          className="wide-table-scroll overflow-x-auto rounded-b-xl"
        >
        {loading ? (
          // Đổi filter/trang/tìm kiếm lúc bảng đang có sẵn dữ liệu cũ cũng hiện y hệt lúc mới vào
          // trang (thay cả bảng bằng dòng chữ này), thay vì giữ nguyên dữ liệu cũ không phản hồi gì.
          <div className="p-10 text-center text-gray-400">⏳ Đang tải danh sách hóa đơn...</div>
        ) : rows.length === 0 ? (
          <div className="p-10 text-center text-gray-400">
            {hasActiveFilters ? 'Không tìm thấy hóa đơn phù hợp.' : 'Chưa có hóa đơn nào. Bấm "Nhập Excel" để bắt đầu.'}
          </div>
        ) : (
          // width: '100%' + minWidth: tổng độ rộng cột — màn rộng thì bảng giãn lấp đầy khoảng trống
          // (các cột giãn theo tỉ lệ), màn hẹp hơn tổng độ rộng cột thì bảng giữ đúng độ rộng đó và
          // overflow-x-auto ở div cha lo việc cuộn ngang, không co bảng lại làm cột bị bóp méo.
          <table ref={tableElRef} className="text-sm table-fixed" style={{ width: '100%', minWidth: COLS.reduce((s, c) => s + colWidths[c.key], 0) }}>
            {/* colgroup điều khiển độ rộng thật của từng cột theo state colWidths */}
            <colgroup>
              {COLS.map(c => <col key={c.key} style={{ width: colWidths[c.key] }} />)}
            </colgroup>
            <tbody>
              {rows.map((inv, idx) => {
                // Ô đóng băng (sticky) tự đặt nền riêng để nội dung cuộn qua bên dưới không lộ ra —
                // phải tô cùng màu đỏ khi quá hạn, nếu không dòng quá hạn chỉ đỏ ở các cột không đóng băng.
                const overdue = isOverdue(inv);
                const stickyBg = overdue ? 'bg-red-50 group-hover/row:bg-red-100' : 'bg-white group-hover/row:bg-gray-50';
                return (
                <tr key={inv.id} className={`group/row border-t border-gray-100 ${overdue ? 'bg-red-50 hover:bg-red-100' : 'hover:bg-gray-50'}`}>
                  <td className={`sticky z-10 ${stickyBg} px-4 py-3`} style={{ left: frozenLeft.sel }}>
                    <input type="checkbox" checked={selectedIds.has(inv.id)} onChange={() => toggleOne(inv.id)} className="cursor-pointer" />
                  </td>
                  <td className={`sticky z-10 ${stickyBg} px-5 py-3 text-gray-400`} style={{ left: frozenLeft.stt }}>{(page - 1) * PAGE_SIZE + idx + 1}</td>
                  {/* hover:z-40 (không phải group-hover) — khi hover đúng ô này, tự nâng cả stacking
                      context của nó (kể cả tooltip lồng bên trong) lên trên các ô đóng băng z-10 của
                      NHỮNG DÒNG KHÁC, tránh bị viền/nền của các dòng dưới đè ngang qua tooltip. */}
                  <td className={`group/cell sticky z-10 hover:z-40 ${stickyBg} px-5 py-3 font-mono font-bold text-blue-600 relative cursor-default`} style={{ left: frozenLeft.invoice }}>
                    {inv.invoice_no}
                    {/* Div nền màu thay vì border-right — border bị lỗi trình duyệt, mất ngay khi cuộn ngang trên ô sticky */}
                    {needsHScroll && <div className="absolute top-0 right-0 h-full w-0.5 bg-gray-300" />}
                    <div className="hidden group-hover/cell:block absolute z-30 left-0 top-full mt-1 w-96 bg-gray-800 text-white text-xs rounded-lg shadow-xl p-3 pointer-events-none">
                      <div className="font-semibold mb-1.5">Chi tiết hàng hóa ({inv.goods?.length || 0} mặt hàng):</div>
                      <div className="space-y-1 max-h-56 overflow-y-auto">
                        {(inv.goods || []).map((g, i) => (
                          <div key={i} className="flex justify-between gap-2 border-b border-gray-700 pb-1">
                            <span className="flex-1">{i + 1}. {g.tenHang} ({g.dvt}) — SL {fmtNum(g.soLuong)} × {fmtNum(g.donGia)}</span>
                            <span className="whitespace-nowrap">{fmtNum(g.thanhTien)} đ</span>
                          </div>
                        ))}
                      </div>
                      <div className="text-right font-semibold mt-1.5 pt-1 border-t border-gray-600">Tổng: {fmtNum(inv.total || 0)} đ</div>
                    </div>
                  </td>
                  <td className="px-5 py-3 text-gray-600 truncate">{inv.invoice_date || '–'}</td>
                  <td className="px-5 py-3 text-gray-600 truncate" title={`${inv.customer_name || ''}${inv.customer_code ? ` (${inv.customer_code})` : ''}`}>{inv.customer_name || '–'}{inv.customer_code ? ` (${inv.customer_code})` : ''}</td>
                  <td className="px-5 py-3 text-gray-600 truncate" title={inv.seller_name || ''}>{inv.seller_name || '–'}</td>
                  <td className="px-5 py-3 text-gray-600 truncate" title={inv.sale_name || ''}>{inv.sale_name || <span className="text-gray-300">—</span>}</td>
                  <td className="px-5 py-3 text-gray-600">{inv.goods?.length || 0}</td>
                  <td className="px-5 py-3 text-right font-medium">{fmtNum(inv.total || 0)}</td>
                  <td className="px-5 py-3 text-gray-600">
                    {isAdmin ? (
                      <input
                        value={noteDrafts[inv.id] ?? inv.note ?? ''}
                        onChange={e => setNoteDrafts(prev => ({ ...prev, [inv.id]: e.target.value }))}
                        onBlur={e => { if (e.target.value !== (inv.note || '')) saveNote(inv.id, e.target.value); }}
                        placeholder="Ghi chú..."
                        className="w-full border border-transparent hover:border-gray-300 focus:border-blue-300 rounded px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-blue-200"
                      />
                    ) : (
                      inv.note || <span className="text-gray-300">—</span>
                    )}
                  </td>
                  <td className="px-5 py-3 font-mono text-gray-700 truncate" title={(inv.hdnt_numbers || []).join('\n')}>
                    {inv.hdnt_numbers?.length ? inv.hdnt_numbers.join(', ') : <span className="text-gray-300">—</span>}
                  </td>
                  {/* 9 cột theo dõi hồ sơ: Sale (không chỉ Admin) cũng sửa được — DB có trigger riêng
                      chặn non-admin sửa các cột khác (số tiền, hàng hóa...) ngoài 9 cột này. */}
                  <td className="px-3 py-3 text-center">
                    <WorkflowCell saving={cellStatus[cellKey(inv.id, 'sale_sent')] === 'saving'} saved={cellStatus[cellKey(inv.id, 'sale_sent')] === 'saved'}>
                      <input type="checkbox" checked={!!inv.sale_sent} disabled={cellStatus[cellKey(inv.id, 'sale_sent')] === 'saving' || !canEdit('sale_sent')}
                        onChange={() => toggleWorkflowFlag(inv.id, 'sale_sent', !!inv.sale_sent)}
                        className="cursor-pointer w-4 h-4 accent-blue-600" title="Tích khi Sale đã gửi hồ sơ" />
                    </WorkflowCell>
                  </td>
                  <td className="px-3 py-3">
                    <WorkflowCell saving={cellStatus[cellKey(inv.id, 'sale_sent_date')] === 'saving'} saved={cellStatus[cellKey(inv.id, 'sale_sent_date')] === 'saved'}>
                      <WorkflowDatePicker value={inv.sale_sent_date} todayOnly={todayOnlyFor('sale_sent_date')} readOnly={!canEdit('sale_sent_date')} disabled={cellStatus[cellKey(inv.id, 'sale_sent_date')] === 'saving' || !canEdit('sale_sent_date')}
                        onChange={v => saveWorkflowDate(inv.id, 'sale_sent_date', v, inv.sale_sent_date)}
                        onClear={() => saveWorkflowDate(inv.id, 'sale_sent_date', '', inv.sale_sent_date)} />
                    </WorkflowCell>
                  </td>
                  <td className="px-3 py-3 text-center">
                    <WorkflowCell saving={cellStatus[cellKey(inv.id, 'sale_contract_sent')] === 'saving'} saved={cellStatus[cellKey(inv.id, 'sale_contract_sent')] === 'saved'}>
                      <input type="checkbox" checked={!!inv.sale_contract_sent} disabled={cellStatus[cellKey(inv.id, 'sale_contract_sent')] === 'saving' || !canEdit('sale_contract_sent')}
                        onChange={() => toggleWorkflowFlag(inv.id, 'sale_contract_sent', !!inv.sale_contract_sent)}
                        className="cursor-pointer w-4 h-4 accent-blue-600" title="Tích khi Sale đã gửi hợp đồng" />
                    </WorkflowCell>
                  </td>
                  <td className="px-3 py-3">
                    <WorkflowCell saving={cellStatus[cellKey(inv.id, 'sale_contract_sent_date')] === 'saving'} saved={cellStatus[cellKey(inv.id, 'sale_contract_sent_date')] === 'saved'}>
                      <WorkflowDatePicker value={inv.sale_contract_sent_date} todayOnly={todayOnlyFor('sale_contract_sent_date')} readOnly={!canEdit('sale_contract_sent_date')} disabled={cellStatus[cellKey(inv.id, 'sale_contract_sent_date')] === 'saving' || !canEdit('sale_contract_sent_date')}
                        onChange={v => saveWorkflowDate(inv.id, 'sale_contract_sent_date', v, inv.sale_contract_sent_date)}
                        onClear={() => saveWorkflowDate(inv.id, 'sale_contract_sent_date', '', inv.sale_contract_sent_date)} />
                    </WorkflowCell>
                  </td>
                  <td className="px-3 py-3 text-center">
                    <WorkflowCell saving={cellStatus[cellKey(inv.id, 'hr_sent')] === 'saving'} saved={cellStatus[cellKey(inv.id, 'hr_sent')] === 'saved'}>
                      <input type="checkbox" checked={!!inv.hr_sent} disabled={cellStatus[cellKey(inv.id, 'hr_sent')] === 'saving' || !canEdit('hr_sent')}
                        onChange={() => toggleWorkflowFlag(inv.id, 'hr_sent', !!inv.hr_sent)}
                        className="cursor-pointer w-4 h-4 accent-blue-600" title="Tích khi Nhân sự đã gửi hồ sơ" />
                    </WorkflowCell>
                  </td>
                  <td className="px-3 py-3">
                    <WorkflowCell saving={cellStatus[cellKey(inv.id, 'hr_sent_date')] === 'saving'} saved={cellStatus[cellKey(inv.id, 'hr_sent_date')] === 'saved'}>
                      <WorkflowDatePicker value={inv.hr_sent_date} readOnly={!canEdit('hr_sent_date')} disabled={cellStatus[cellKey(inv.id, 'hr_sent_date')] === 'saving' || !canEdit('hr_sent_date')}
                        onChange={v => saveWorkflowDate(inv.id, 'hr_sent_date', v, inv.hr_sent_date)}
                        onClear={() => saveWorkflowDate(inv.id, 'hr_sent_date', '', inv.hr_sent_date)} />
                    </WorkflowCell>
                  </td>
                  <td className="px-3 py-3 text-center">
                    <WorkflowCell saving={cellStatus[cellKey(inv.id, 'accounting_received')] === 'saving'} saved={cellStatus[cellKey(inv.id, 'accounting_received')] === 'saved'}>
                      <input type="checkbox" checked={!!inv.accounting_received} disabled={cellStatus[cellKey(inv.id, 'accounting_received')] === 'saving' || !canEdit('accounting_received')}
                        onChange={() => toggleWorkflowFlag(inv.id, 'accounting_received', !!inv.accounting_received)}
                        className="cursor-pointer w-4 h-4 accent-green-600" title="Tích khi Kế toán đã nhận hồ sơ" />
                    </WorkflowCell>
                  </td>
                  <td className="px-3 py-3">
                    <WorkflowCell saving={cellStatus[cellKey(inv.id, 'accounting_received_date')] === 'saving'} saved={cellStatus[cellKey(inv.id, 'accounting_received_date')] === 'saved'}>
                      <WorkflowDatePicker value={inv.accounting_received_date} readOnly={!canEdit('accounting_received_date')} disabled={cellStatus[cellKey(inv.id, 'accounting_received_date')] === 'saving' || !canEdit('accounting_received_date')}
                        onChange={v => saveWorkflowDate(inv.id, 'accounting_received_date', v, inv.accounting_received_date)}
                        onClear={() => saveWorkflowDate(inv.id, 'accounting_received_date', '', inv.accounting_received_date)} />
                    </WorkflowCell>
                  </td>
                  <td className="px-3 py-3 text-center">
                    <WorkflowCell saving={cellStatus[cellKey(inv.id, 'accounting_contract_received')] === 'saving'} saved={cellStatus[cellKey(inv.id, 'accounting_contract_received')] === 'saved'}>
                      <input type="checkbox" checked={!!inv.accounting_contract_received} disabled={cellStatus[cellKey(inv.id, 'accounting_contract_received')] === 'saving' || !canEdit('accounting_contract_received')}
                        onChange={() => toggleWorkflowFlag(inv.id, 'accounting_contract_received', !!inv.accounting_contract_received)}
                        className="cursor-pointer w-4 h-4 accent-green-600" title="Tích khi Kế toán đã nhận hợp đồng" />
                    </WorkflowCell>
                  </td>
                  <td className="px-3 py-3">
                    <WorkflowCell saving={cellStatus[cellKey(inv.id, 'accounting_contract_received_date')] === 'saving'} saved={cellStatus[cellKey(inv.id, 'accounting_contract_received_date')] === 'saved'}>
                      <WorkflowDatePicker value={inv.accounting_contract_received_date} readOnly={!canEdit('accounting_contract_received_date')} disabled={cellStatus[cellKey(inv.id, 'accounting_contract_received_date')] === 'saving' || !canEdit('accounting_contract_received_date')}
                        onChange={v => saveWorkflowDate(inv.id, 'accounting_contract_received_date', v, inv.accounting_contract_received_date)}
                        onClear={() => saveWorkflowDate(inv.id, 'accounting_contract_received_date', '', inv.accounting_contract_received_date)} />
                    </WorkflowCell>
                  </td>
                  <td className="px-3 py-3 text-center">
                    <WorkflowCell saving={cellStatus[cellKey(inv.id, 'deadline_days')] === 'saving'} saved={cellStatus[cellKey(inv.id, 'deadline_days')] === 'saved'}>
                      <input type="number" min="0" value={hanDrafts[inv.id] ?? (inv.deadline_days ?? '')} disabled={cellStatus[cellKey(inv.id, 'deadline_days')] === 'saving' || !canEdit('deadline_days')}
                        onChange={e => setHanDrafts(prev => ({ ...prev, [inv.id]: e.target.value }))}
                        onBlur={e => { if (e.target.value !== String(inv.deadline_days ?? '')) saveWorkflowHan(inv.id, e.target.value, inv.deadline_days); }}
                        className="w-16 border border-transparent hover:border-gray-300 focus:border-blue-300 rounded px-2 py-1 text-sm text-center focus:outline-none focus:ring-2 focus:ring-blue-200" />
                    </WorkflowCell>
                    {overdue && <div className="text-red-600 text-xs font-semibold mt-0.5" title="Đã trễ hạn">⚠️ Quá hạn</div>}
                  </td>
                  <td className="px-3 py-3">
                    <textarea
                        value={invoiceNoteDrafts[inv.id] ?? inv.invoice_note ?? ''}
                        onChange={e => setInvoiceNoteDrafts(prev => ({ ...prev, [inv.id]: e.target.value }))}
                        onFocus={() => setExpandedInvoiceNoteId(inv.id)}
                        onBlur={e => { setExpandedInvoiceNoteId(null); if (e.target.value !== (inv.invoice_note || '')) saveInvoiceNote(inv.id, e.target.value); }}
                        placeholder="Ghi chú hóa đơn..."
                        rows={expandedInvoiceNoteId === inv.id ? 4 : 1}
                        className="w-full border border-transparent hover:border-gray-300 focus:border-blue-300 rounded px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-blue-200 resize-none leading-snug"
                      />
                  </td>
                  <td className="px-5 py-3 text-right"><button onClick={() => handleDeleteOne(inv.id)} className="text-red-500 hover:text-red-700">Xóa</button></td>
                </tr>
                );
              })}
            </tbody>
          </table>
        )}
        </div>
        <Pagination page={page} maxPage={maxPage} onChange={loadPage} disabled={loading} />
      </div>
    </div>
  );
};

// Bọc 1 ô đang sửa (9 cột theo dõi hồ sơ): mờ đi + khóa tạm (pointer-events-none) trong lúc đang
// lưu, có chấm xoay nhỏ ở góc; lưu xong thì chớp nền xanh nhạt ~0.5s rồi trở lại bình thường.
// Định nghĩa ở module scope (không lồng trong InvoiceGoodsPage) để giữ nguyên identity component
// qua mỗi lần render — nếu định nghĩa lồng trong, React sẽ coi đây là component khác mỗi lần cha
// re-render (VD: mỗi lần gõ ký tự vào ô "Hạn"), unmount/remount input con, mất focus/con trỏ đang gõ.
// yyyy-mm-dd (giá trị input[type=date]) -> dd/mm/yyyy để hiển thị, không phụ thuộc locale máy.
function formatVNDate(value) {
  if (!value) return '';
  const [y, m, d] = value.split('-');
  return `${d}/${m}/${y}`;
}

// 1 ô ngày trong 9 cột theo dõi hồ sơ: input[type=date] thật bị ẩn hẳn (sr-only) để trình duyệt
// không tự vẽ "mm/dd/yyyy" hay highlight ô đang chọn — thay vào đó hiện 1 nút giả (rỗng khi chưa
// có ngày, "dd/mm/yyyy" khi đã chọn). Bấm nút giả -> showPicker() trên input ẩn để mở lịch chọn.
// todayOnly: lịch chỉ cho bấm ngày hôm nay (min = max = hôm nay), các ngày khác bị mờ.
function WorkflowDatePicker({ value, disabled, readOnly = false, todayOnly = false, onChange, onClear }) {
  const inputRef = useRef(null);
  const openPicker = () => {
    if (disabled) return;
    const el = inputRef.current;
    if (el?.showPicker) { try { el.showPicker(); } catch { /* trình duyệt không hỗ trợ, bỏ qua */ } }
    else el?.focus();
  };
  return (
    <div className="flex items-center gap-0.5">
      {/* Input ẩn phải nằm chồng đúng khung nút giả (relative + absolute inset-0) — nếu ẩn kiểu
          sr-only (kéo ra khỏi luồng, co về 1px) thì trình duyệt lấy nhầm vị trí đó để đặt lịch
          sổ xuống, khiến lịch lệch/lẹm lên ô ngày thay vì nằm ngay dưới nút. */}
      <div className="relative flex-1 min-w-0">
        <button type="button" disabled={disabled} onClick={openPicker}
          className="w-full text-left border border-transparent hover:border-gray-300 rounded px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-blue-200 disabled:cursor-not-allowed">
          {value ? formatVNDate(value) : <span className="text-gray-300">—</span>}
        </button>
        <input ref={inputRef} type="date" value={value || ''} disabled={disabled}
          {...(todayOnly ? { min: todayISO(), max: todayISO() } : {})}
          onChange={e => onChange(e.target.value)} tabIndex={-1} aria-hidden="true"
          className="absolute inset-0 w-full h-full opacity-0 pointer-events-none" />
      </div>
      {value && !readOnly && (
        <button type="button" title="Xóa ngày" onClick={onClear}
          className="text-gray-400 hover:text-red-500 px-1 text-sm leading-none">×</button>
      )}
    </div>
  );
}

function WorkflowCell({ saving, saved, children }) {
  return (
    <div className={`relative rounded transition-opacity ${saving ? 'opacity-50 pointer-events-none' : ''} ${saved ? 'bg-green-100' : ''}`}>
      {children}
      {saving && (
        <span className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-blue-500 border-t-transparent animate-spin" />
      )}
    </div>
  );
}

// Ô tiêu đề bảng có "tay kéo" ở mép phải để chỉnh độ rộng cột.
// - Rê chuột trên tay kéo: đổi độ rộng cột (xử lý ở onResize của trang).
// - Nhấp đúp trên tay kéo: trả cột về độ rộng mặc định (onReset).
// Cột có resizable=false (checkbox, nút Xóa) sẽ không hiện tay kéo.
function ResizableTh({ col, className = '', children, colWidths, onResize, onReset, sticky, left, dividerRight }) {
  const cfg = COLS.find(c => c.key === col);
  const canResize = cfg?.resizable;
  return (
    <th
      className={`relative select-none ${sticky ? 'sticky z-10 bg-gray-50' : ''} ${className}`}
      style={{ width: colWidths[col], ...(sticky ? { left } : {}) }}
    >
      {/* Không dùng "truncate" (cắt chữ + "...") nữa — cho tiêu đề tự xuống dòng khi cột hẹp,
          để luôn đọc được đủ chữ thay vì bị cắt mất. */}
      <div className="leading-tight whitespace-normal break-words">{children}</div>
      {/* Viền phân tách cột đóng băng: dùng 1 div nền màu thay vì border-right/box-shadow — 2 cái
          đó bị lỗi trình duyệt, không vẽ lại đúng sau khi cuộn ngang trên ô sticky (đã kiểm chứng
          thực tế: border biến mất ngay khi scrollLeft > 0, div nền màu thì không bị). */}
      {dividerRight && <div className="absolute top-0 right-0 h-full w-0.5 bg-gray-300" />}
      {canResize && (
        <span
          onMouseDown={(e) => onResize(col, e)}
          onDoubleClick={() => onReset(col)}
          title="Kéo để chỉnh độ rộng • Nhấp đúp để trả về mặc định"
          className="absolute top-0 right-0 h-full w-2 cursor-col-resize group flex items-center justify-center -mr-1"
        >
          {/* vạch mờ, đậm lên khi rê chuột vào, cho biết chỗ có thể kéo */}
          <span className="h-1/2 w-px bg-gray-300 group-hover:bg-blue-500 group-hover:w-0.5 transition-colors" />
        </span>
      )}
    </th>
  );
}
