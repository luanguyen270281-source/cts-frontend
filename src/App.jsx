// File: src/App.jsx
import { useState, useEffect, useRef, lazy, Suspense } from 'react';
import { supabase } from './lib/supabase';
import { api } from './lib/api';
import { SHOW_PL_VCM } from './helpers';
import { Sidebar } from './components/Sidebar';
import ErrorBoundary from './components/ErrorBoundary';
import ErrorCard from './components/ErrorCard';

// Mỗi trang được tải riêng (dynamic import) thay vì gộp chung 1 file JS —
// trước đây toàn bộ ~30 trang (kể cả các trang rất nặng như CashFlowPage,
// PaymentRequestPrint, SalesContractPage...) bị gộp vào 1 bundle ~1.2MB,
// khiến người dùng phải tải hết dù chỉ đứng ở màn Đăng nhập. Nay trình duyệt
// chỉ tải trang nào người dùng thực sự bấm vào.
const lazyNamed = (loader, name) => lazy(() => loader().then(m => ({ default: m[name] })));

const Dashboard = lazyNamed(() => import('./pages/Dashboard'), 'Dashboard');
const SellersPage = lazyNamed(() => import('./pages/SellersPage'), 'SellersPage');
const ForeignSellersPage = lazyNamed(() => import('./pages/ForeignSellersPage'), 'ForeignSellersPage');
const CustomersPage = lazyNamed(() => import('./pages/CustomersPage'), 'CustomersPage');
const InvoiceGoodsPage = lazyNamed(() => import('./pages/InvoiceGoodsPage'), 'InvoiceGoodsPage');
const CashFlowSummary = lazyNamed(() => import('./pages/CashFlowSummary'), 'CashFlowSummary');
const CashFlowPage = lazyNamed(() => import('./pages/CashFlowPage'), 'CashFlowPage');
const DailyPaymentRequestsPage = lazyNamed(() => import('./pages/DailyPaymentRequestsPage'), 'DailyPaymentRequestsPage');
const FxContractSummary = lazyNamed(() => import('./pages/FxContractSummary'), 'FxContractSummary');
const SalesContractPage = lazyNamed(() => import('./pages/SalesContractPage'), 'SalesContractPage');
const CnyFundPage = lazyNamed(() => import('./pages/CnyFundPage'), 'CnyFundPage');
const PaymentRequestPrint = lazyNamed(() => import('./pages/PaymentRequestPrint'), 'PaymentRequestPrint');
const ApiKeyManager = lazyNamed(() => import('./pages/ApiKeyManager'), 'ApiKeyManager');
const DepartmentsManager = lazyNamed(() => import('./pages/DepartmentsManager'), 'DepartmentsManager');
const ContractListPage = lazyNamed(() => import('./pages/ContractListPage'), 'ContractListPage');
const ContractViewer = lazyNamed(() => import('./pages/ContractViewer'), 'ContractViewer');
const CreateHDNT = lazyNamed(() => import('./pages/CreateHDNT'), 'CreateHDNT');
const CreateDDH = lazyNamed(() => import('./pages/CreateDDH'), 'CreateDDH');
const CreateBBBG = lazyNamed(() => import('./pages/CreateBBBG'), 'CreateBBBG');
const CreateHDNTVC = lazyNamed(() => import('./pages/CreateHDNTVC'), 'CreateHDNTVC');
const CreateDDHVC = lazyNamed(() => import('./pages/CreateDDHVC'), 'CreateDDHVC');
const CreateBBBGVC = lazyNamed(() => import('./pages/CreateBBBGVC'), 'CreateBBBGVC');
const CreateHDNTUT = lazyNamed(() => import('./pages/CreateHDNTUT'), 'CreateHDNTUT');
const CreateDDHUT = lazyNamed(() => import('./pages/CreateDDHUT'), 'CreateDDHUT');
const CreateBBBGUT = lazyNamed(() => import('./pages/CreateBBBGUT'), 'CreateBBBGUT');
const CreateHDNTVCM = lazyNamed(() => import('./pages/CreateHDNTVCM'), 'CreateHDNTVCM');
const CreateDDHVCM = lazyNamed(() => import('./pages/CreateDDHVCM'), 'CreateDDHVCM');
const CreateBBBGVCM = lazyNamed(() => import('./pages/CreateBBBGVCM'), 'CreateBBBGVCM');
const CreatePLVCM = lazyNamed(() => import('./pages/CreatePLVCM'), 'CreatePLVCM');
const LoginPage = lazyNamed(() => import('./pages/LoginPage'), 'LoginPage');
const ResetPasswordPage = lazyNamed(() => import('./pages/ResetPasswordPage'), 'ResetPasswordPage');
const AdminUsersPage = lazyNamed(() => import('./pages/AdminUsersPage'), 'AdminUsersPage');
const SaleHandoverPage = lazyNamed(() => import('./pages/SaleHandoverPage'), 'SaleHandoverPage');
const DnttApprovalPage = lazyNamed(() => import('./pages/DnttApprovalPage'), 'DnttApprovalPage');
const HdntApprovalPage = lazyNamed(() => import('./pages/HdntApprovalPage'), 'HdntApprovalPage');
const HdntRequestPage = lazyNamed(() => import('./pages/HdntRequestPage'), 'HdntRequestPage');
const DnttApprovalSettings = lazyNamed(() => import('./pages/DnttApprovalSettings'), 'DnttApprovalSettings');
const CompleteProfilePage = lazyNamed(() => import('./pages/CompleteProfilePage'), 'CompleteProfilePage');

const PageLoadingFallback = () => (
  <div className="flex items-center justify-center min-h-screen text-gray-400">
    <div className="text-center"><div className="text-4xl mb-3">📋</div><div>Đang tải...</div></div>
  </div>
);

// renderPage() dựng JSX của trang hiện tại bằng 1 lệnh gọi hàm thường. Nếu gọi thẳng
// renderPage() ngay trong JSX của App, lệnh gọi đó chạy trong lúc App tự render (trước khi
// ErrorBoundary/Suspense bên dưới thậm chí được React tạo ra) — lỗi ném ra ở đó sẽ vượt qua
// ErrorBoundary riêng của từng trang và làm sập luôn cả app. Bọc trong 1 component con để
// renderPage() chỉ chạy trong lúc React render component NÀY, tức là đã ở trong ErrorBoundary.
const PageContent = ({ renderPage }) => renderPage();

const DOC_TYPE_MAP = {
  HDNT: 'hd_nguyen_tac', DDH: 'don_dat_hang', BBBG: 'bbbg',
  HDNT_VC: 'hd_nguyen_tac_vc', DDH_VC: 'don_dat_dich_vu', BBBG_VC: 'bbbg_vc',
  HDNT_UT: 'hd_nguyen_tac_ut', DDH_UT: 'don_dat_dich_vu_ut', BBBG_UT: 'bbbg_ut',
  HDNT_VCM: 'hd_nguyen_tac_vcm', DDH_VCM: 'don_dat_dich_vu_vcm', BBBG_VCM: 'bbbg_vcm', PL_VCM: 'phu_luc_vcm',
};
const CATEGORY_MAP = {
  HDNT: 'mua_ban', DDH: 'mua_ban', BBBG: 'mua_ban',
  HDNT_VC: 'van_chuyen', DDH_VC: 'van_chuyen', BBBG_VC: 'van_chuyen',
  HDNT_UT: 'uy_thac', DDH_UT: 'uy_thac', BBBG_UT: 'uy_thac',
  HDNT_VCM: 'van_chuyen_moi', DDH_VCM: 'van_chuyen_moi', BBBG_VCM: 'van_chuyen_moi', PL_VCM: 'van_chuyen_moi',
};
// Khi sửa mã hợp đồng (contractId) của HDNT/DDH (và các biến thể VC/UT), cần dò các hợp đồng
// con đang tham chiếu tới mã CŨ trong relatedContracts để cập nhật theo mã MỚI luôn.
// Key bên phải là tên field trong relatedContracts mà hợp đồng con dùng để trỏ tới loại này.
const REFERENCED_AS = {
  HDNT: 'hdnt', HDNT_VC: 'hdnt_vc', HDNT_UT: 'hdnt_ut', HDNT_VCM: 'hdnt_vcm',
  DDH: 'ddh', DDH_VC: 'ddh_vc', DDH_UT: 'ddh_ut', DDH_VCM: 'ddh_vcm',
  PL_VCM: 'pl_vcm', // Đơn đặt dịch vụ / Biên bản BG (Mới) căn cứ vào phụ lục
};

// ---- Ghi trang đang xem lên địa chỉ web, để F5 vẫn ở đúng trang và nút Back/Forward của trình duyệt dùng được ----
// Địa chỉ dạng "?trang=hdnt" (Dashboard thì để trống). KHÔNG dùng "#/..." vì phần "#" của địa chỉ đang được
// Supabase dùng để gửi mã đăng nhập trong link "đặt lại mật khẩu".
// Riêng giấy ĐNTT mở từ màn Duyệt ĐNTT giữ kiểu link cũ "?dntt=<id ĐNTT>" (mở tab mới → vào thẳng giấy đó).
// Phiếu HĐNT theo quy trình duyệt mới tương tự: "?hdnt=<id phiếu>".
const readPageFromUrl = () => {
  try {
    const q = new URLSearchParams(window.location.search);
    const dnttId = q.get('dntt');
    if (dnttId) return { page: 'payment_request', dnttId };
    const hdntId = q.get('hdnt');
    if (hdntId) return { page: 'fx_contract_payment_request', dnttId: null, hdntId };
    let page = q.get('trang') || 'dashboard';
    // Form Sửa cần dữ liệu của hợp đồng đang sửa (chỉ nằm trong bộ nhớ, F5 là mất) → mở lại danh sách loại đó
    if (page.startsWith('edit-')) page = page.slice('edit-'.length);
    return { page, dnttId: null };
  } catch { return { page: 'dashboard', dnttId: null }; }
};
const buildUrlForPage = (page, dnttId, hdntId) => {
  const q = new URLSearchParams(window.location.search);
  q.delete('trang'); q.delete('dntt'); q.delete('hdnt');
  if (page === 'payment_request' && dnttId) q.set('dntt', dnttId);
  else if (page === 'fx_contract_payment_request' && hdntId) q.set('hdnt', hdntId);
  else if (page !== 'dashboard') q.set('trang', page);
  const s = q.toString();
  return window.location.pathname + (s ? '?' + s : '') + window.location.hash;
};
const initialRoute = readPageFromUrl();
const initialDnttId = initialRoute.dnttId;

export default function App() {
  const [session, setSession] = useState(undefined); // undefined = loading
  const [page, setPage] = useState(initialRoute.page);
  const [sellers, setSellers] = useState({});
  const [foreignSellers, setForeignSellers] = useState({});
  const [departments, setDepartments] = useState({});
  const [customers, setCustomers] = useState({});
  // Tăng lên sau mỗi lần Xóa/Sửa/Giao sale hợp đồng (kể cả từ ContractViewer, không chỉ từ trong danh
  // sách) — ContractListPage tự theo dõi số này để tải lại đúng trang đang xem, không cần F5.
  const [contractsVersion, setContractsVersion] = useState(0);
  // Số đếm theo loại (Sidebar + Dashboard) + 8 hợp đồng gần nhất — 1 lần gọi nhẹ (contracts_dashboard_stats),
  // KHÔNG phụ thuộc vào state contracts đầy đủ ở trên nữa.
  const [dashboardStats, setDashboardStats] = useState(null);
  // Số đếm khối "Hợp đồng vận chuyển (Mới)" — RPC contracts_dashboard_stats chỉ trả 9 cột cố định, nên
  // đếm riêng qua list_contracts_paged (limit 1, lấy total_count) để không phải sửa hàm trên DB.
  const [vcmCounts, setVcmCounts] = useState({ HDNT_VCM: 0, PL_VCM: 0, DDH_VCM: 0, BBBG_VCM: 0 });
  const [viewContract, setViewContract] = useState(null);
  const [editContractData, setEditContractData] = useState(null);
  const [paymentRequestCustomerId, setPaymentRequestCustomerId] = useState('');
  const [paymentRequestReqNo, setPaymentRequestReqNo] = useState(null);
  const [paymentRequestBatchIds, setPaymentRequestBatchIds] = useState(null);
  // Mở ĐNTT từ màn Duyệt ĐNTT: chỉ biết id ĐNTT (request_id) → tìm các lô sau khi dữ liệu dòng tiền tải xong
  const [paymentRequestDnttId, setPaymentRequestDnttId] = useState(initialDnttId);
  const [paymentRequestReturnPage, setPaymentRequestReturnPage] = useState(initialDnttId ? 'dntt_approval' : 'cash_flow');
  // Phiếu HĐNT theo quy trình duyệt mới đang mở (null = phiếu mới / phiếu cũ). formKey tăng = mở form khác (form tự tải dữ liệu lúc mở).
  const [fxHdnt, setFxHdnt] = useState({ id: initialRoute.hdntId || null, formKey: 0, returnPage: initialRoute.hdntId ? 'hdnt_approval' : 'fx_contract' });
  const [hdntAccess, setHdntAccess] = useState(null);     // { create, view } — null = chưa tải xong
  const [hdntStatuses, setHdntStatuses] = useState(null); // { [id phiếu mới]: trạng thái hợp đồng } — null = chưa tải xong
  // true = trang vừa được mở THEO địa chỉ (lúc tải trang / F5, hoặc bấm Back/Forward) chứ không phải người dùng bấm
  const pageFromUrl = useRef(true);
  const [urlNavTick, setUrlNavTick] = useState(0); // tăng mỗi lần Back/Forward để effect dưới luôn chạy lại
  // Đổi trang → ghi lên địa chỉ web (xem readPageFromUrl ở trên). Rời giấy ĐNTT thì "?dntt=" cũng tự bỏ đi.
  useEffect(() => {
    const url = buildUrlForPage(page, paymentRequestDnttId, fxHdnt.id);
    const current = window.location.pathname + window.location.search + window.location.hash;
    if (url !== current) {
      // Mở theo địa chỉ (vd. F5 ở "?trang=edit-hdnt" → hiện danh sách "hdnt"): chỉ sửa lại địa chỉ cho khớp,
      // không thêm bước vào lịch sử Back. Lưu/huỷ form Tạo/Sửa quay về đúng danh sách của nó → thay bước form bằng
      // danh sách (để Back không phải đi qua form cũ). Người dùng bấm sang trang khác → thêm 1 bước vào lịch sử.
      const prevRaw = new URLSearchParams(window.location.search).get('trang') || '';
      const formBackToList = /^(edit|create)-/.test(prevRaw) && prevRaw.replace(/^(edit|create)-/, '') === page;
      // Phiếu HĐNT mới vừa Lưu lần đầu: địa chỉ đổi sang "?hdnt=<id>" tại chỗ (F5 vẫn ở đúng phiếu), không thêm bước Back
      const hdntFirstSave = page === 'fx_contract_payment_request' && prevRaw === page && !!fxHdnt.id;
      if (pageFromUrl.current || formBackToList || hdntFirstSave) window.history.replaceState(null, '', url);
      else window.history.pushState(null, '', url);
    }
    pageFromUrl.current = false;
  }, [page, paymentRequestDnttId, fxHdnt.id, urlNavTick]);
  // Bấm Back / Forward của trình duyệt → mở lại trang theo địa chỉ
  useEffect(() => {
    const onPopState = () => {
      const r = readPageFromUrl();
      pageFromUrl.current = true;
      setViewContract(null); // đang mở cửa sổ xem hợp đồng thì đóng lại
      if (r.dnttId) {
        setPaymentRequestCustomerId(''); setPaymentRequestReqNo(null); setPaymentRequestBatchIds(null);
        setPaymentRequestReturnPage('dntt_approval');
      }
      setPaymentRequestDnttId(r.dnttId);
      setFxHdnt(h => ({ ...h, id: r.hdntId || null, formKey: h.formKey + 1 }));
      setPage(r.page);
      setUrlNavTick(t => t + 1);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);
  const [dnttStatuses, setDnttStatuses] = useState({}); // { [request_id]: status } cho Tổng hợp chung
  const [dataReady, setDataReady] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const [profile, setProfile] = useState(null);
  const [saleMap, setSaleMap] = useState({}); // { [uuid|ma_sale]: { name, deptName } } — dùng để hiện tên sale + phòng ban ở danh sách HĐ
  const [saleProfiles, setSaleProfiles] = useState([]); // [{ uuid, name, ma_sale, deptName }] — dùng cho dropdown giao sale
  const [cashFlowBatches, setCashFlowBatches] = useState([]);
  const [cashFlowLoaded, setCashFlowLoaded] = useState(false);
  const [fxContractBatches, setFxContractBatches] = useState([]);
  const [fxContractLoaded, setFxContractLoaded] = useState(false);
  const [fxPaymentRequestCustomerId, setFxPaymentRequestCustomerId] = useState('');
  const [fxPaymentRequestReqNo, setFxPaymentRequestReqNo] = useState(null);
  const [fxPaymentRequestBatchIds, setFxPaymentRequestBatchIds] = useState(null);
  const [cnyFundTransactions, setCnyFundTransactions] = useState([]);
  const [cnyFundLoaded, setCnyFundLoaded] = useState(false);
  const [salesContracts, setSalesContracts] = useState([]);
  const [salesContractsLoaded, setSalesContractsLoaded] = useState(false);

  // Supabase auth
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(false);
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s);
      // Khi người dùng bấm link "đặt lại mật khẩu" trong email, Supabase tạo 1 session tạm và bắn
      // event này — bắt lại để hiện trang đặt mật khẩu mới thay vì cho vào thẳng app.
      if (event === 'PASSWORD_RECOVERY') setIsPasswordRecovery(true);
    });
    return () => subscription.unsubscribe();
  }, []);

  // Các effect tải dữ liệu phụ thuộc vào ID người dùng, KHÔNG phụ thuộc cả object `session`: Supabase tạo object
  // session mới mỗi lần làm mới token (~1 giờ) và mỗi lần người dùng quay lại tab → trước đây mỗi lần như vậy
  // app tải lại toàn bộ khách hàng (~1,5 MB) + sellers/departments/profile/số đếm — ~2.400 lần/ngày, chiếm gần
  // hết Egress của Supabase. ID chỉ đổi khi đăng nhập/đăng xuất → chỉ tải khi mở app / F5 / đăng nhập.
  const userId = session?.user?.id;

  // Load data once logged in
  useEffect(() => {
    if (!userId) return;
    setLoadError(null);
    (async () => {
      try {
      const [sl, dp, fsl, custRows, prof] = await Promise.all([
        api.get('sellers'),
        api.get('departments'),
        api.get('foreign_sellers'),
        api.listCustomers(),
        api.getMyProfile(),
      ]);
      if (dp) setDepartments(dp);
      setForeignSellers(fsl || {});
      let sellersData = sl || {};
      // Migrate old single-seller format
      if (!sl) {
        const legacy = await api.get('seller_info');
        if (legacy?.companyName) {
          sellersData = { SELLER001: { sellerId: 'SELLER001', ...legacy } };
          await api.set('sellers', sellersData);
        }
      }
      setSellers(sellersData);
      setProfile(prof);

      const customersMap = {};
      const branchMigrations = []; // các khách hàng có nhánh cũ chưa có "id" — cần lưu lại 1 lần để đồng bộ
      custRows.forEach(r => {
        const data = { ...r.data };
        if (Array.isArray(data.branches) && data.branches.some(b => !b.id)) {
          data.branches = data.branches.map(b => ({ ...b, id: b.id || (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `b_${Date.now()}_${Math.random().toString(36).slice(2)}`) }));
          branchMigrations.push({ id: r.customer_id, dbId: r.id, maSale: r.ma_sale, data });
        }
        customersMap[r.customer_id] = { ...data, _dbId: r.id, _maSale: r.ma_sale, _createdBy: r.created_by };
      });
      setCustomers(customersMap);

      // Vá xong "id" cho các nhánh cũ (chỉ trong bộ nhớ) thì phải lưu lại ngay xuống Supabase —
      // nếu không, các màn khác (Theo dõi dòng tiền, Đề Nghị Thanh Toán) tải lại dữ liệu gốc sẽ vẫn thiếu "id",
      // dẫn đến nhận diện nhầm nhánh (nhất là khi nhiều nhánh cùng để trống Mã số thuế).
      if (branchMigrations.length > 0) {
        (async () => {
          for (const m of branchMigrations) {
            try { await api.upsertCustomer({ _dbId: m.dbId, customerId: m.id, data: m.data, maSale: m.maSale }); }
            catch (e) { console.error('Không tự vá được id nhánh cho khách hàng', m.id, e.message); }
          }
        })();
      }

      // Build saleMap + saleProfiles để hiện tên + phòng ban và dropdown giao sale (admin dùng)
      if (prof?.role === 'admin') {
        try {
          const allProfiles = await api.adminListProfiles();
          const map = {};
          const list = [];
          allProfiles.forEach(p => {
            const info = {
              name: p.full_name || p.email || p.ma_sale || p.id,
              deptName: dp?.[p.department_id]?.name || '',
            };
            map[p.id] = info;           // tra theo uuid (luôn có)
            if (p.ma_sale) map[p.ma_sale] = info; // tra theo mã sale (nếu có)
            list.push({ uuid: p.id, name: info.name, ma_sale: p.ma_sale || '', deptName: info.deptName, phone: p.phone || '' });
          });
          setSaleMap(map);
          setSaleProfiles(list);
        } catch { /* bỏ qua nếu lỗi */ }
      }

      setDataReady(true);
      } catch (e) {
        // Lỗi có thể xảy ra nếu database chậm/timeout (đã gặp thật lúc kiểm thử: "canceling statement
        // due to statement timeout") — trước đây không bắt lỗi này, màn hình sẽ đứng yên ở "Đang tải dữ
        // liệu..." mãi mãi vì dataReady không bao giờ được set true. Nay báo lỗi rõ + cho thử lại.
        console.error('Không tải được dữ liệu ban đầu:', e.message);
        setLoadError(e.message || 'Có lỗi không xác định.');
      }
    })();
  }, [userId]);

  // Số đếm Sidebar/Dashboard + 8 hợp đồng gần nhất — tải lại mỗi khi có thay đổi hợp đồng (contractsVersion)
  const isAdminRole = profile?.role === 'admin';
  useEffect(() => {
    if (!userId) return;
    api.contractsDashboardStats()
      .then(setDashboardStats)
      .catch(e => console.error('Không tải được số đếm hợp đồng:', e.message));
    const VCM_TYPES = ['HDNT_VCM', ...(SHOW_PL_VCM ? ['PL_VCM'] : []), 'DDH_VCM', 'BBBG_VCM'];
    Promise.all(VCM_TYPES.map(t => api.listContractsPaged({ type: t, limit: 1 }).then(r => r.totalCount)))
      .then(counts => setVcmCounts(Object.fromEntries(VCM_TYPES.map((t, i) => [t, counts[i]]))))
      .catch(e => console.error('Không tải được số đếm hợp đồng vận chuyển (mới):', e.message));
  }, [userId, contractsVersion, isAdminRole]);

  const handleLogout = () => supabase.auth.signOut();

  // Chỉ tải "Theo dõi dòng tiền" khi thực sự cần (vào trang đó) — dữ liệu này riêng biệt,
  // không cần tải ngay lúc mở app.
  const CASH_FLOW_PAGES = ['cash_flow', 'payment_request', 'cny_fund', 'daily_payment_requests'];
  // Mở giấy ĐNTT ở tab mới từ màn Duyệt ĐNTT (?dntt=<id>): chỉ cần vài lô của đúng ĐNTT đó → tải riêng các lô này,
  // KHÔNG tải cả bảng dòng tiền (~4.000 dòng) như trước — mở nhiều tab cùng lúc không còn lag.
  // { id, rows }: rows = null nghĩa là tải riêng bị lỗi → quay về tải cả bảng như cũ.
  const [dnttOnlyBatches, setDnttOnlyBatches] = useState(null);
  const dnttOnlyMode = page === 'payment_request' && !!paymentRequestDnttId && !paymentRequestBatchIds
    && !(dnttOnlyBatches?.id === paymentRequestDnttId && dnttOnlyBatches.rows === null);
  useEffect(() => {
    if (!session || cashFlowLoaded || !dnttOnlyMode || dnttOnlyBatches?.id === paymentRequestDnttId) return;
    const id = paymentRequestDnttId;
    api.listCashFlowBatchesByRequest(id)
      .then(rows => setDnttOnlyBatches({ id, rows }))
      .catch(e => {
        console.error('Không tải riêng được các lô của ĐNTT, tải cả bảng dòng tiền:', e.message);
        setDnttOnlyBatches({ id, rows: null });
      });
  }, [session, cashFlowLoaded, dnttOnlyMode, paymentRequestDnttId, dnttOnlyBatches]);
  useEffect(() => {
    if (!session || cashFlowLoaded || !CASH_FLOW_PAGES.includes(page) || dnttOnlyMode) return;
    (async () => {
      try {
        const rows = await api.listCashFlowBatches();
        setCashFlowBatches(rows || []);
        setCashFlowLoaded(true);
      } catch (e) {
        console.error('Không tải được dữ liệu dòng tiền:', e.message);
      }
    })();
  }, [session, page, cashFlowLoaded, dnttOnlyMode]);

  // Trạng thái duyệt ĐNTT cho cột/lọc ở Tổng hợp chung — tải lại mỗi lần vào trang (nhẹ: chỉ id + status)
  useEffect(() => {
    if (!session || page !== 'daily_payment_requests') return;
    api.listPaymentRequestStatuses()
      .then(setDnttStatuses)
      .catch(e => console.error('Không tải được trạng thái duyệt ĐNTT:', e.message));
  }, [session, page]);

  // Hợp đồng ngoại thương — dữ liệu HOÀN TOÀN riêng, không liên quan gì tới Theo dõi dòng tiền/Tổng hợp công nợ
  const FX_CONTRACT_PAGES = ['fx_contract', 'fx_contract_payment_request', 'fx_daily_payment_requests'];
  // Quyền dùng quy trình duyệt HĐNT (chưa chạy SQL / chưa bật công tắc → tắt hết, web y như cũ)
  useEffect(() => {
    if (!userId) { setHdntAccess(null); return; }
    api.hdntAccess().then(setHdntAccess);
  }, [userId]);
  // Trạng thái hợp đồng cho các màn theo dõi — tải lại mỗi lần vào trang (Kế toán có thể vừa duyệt)
  useEffect(() => {
    if (!session || !['fx_contract', 'fx_daily_payment_requests'].includes(page)) return;
    api.hdntStatuses().then(setHdntStatuses).catch(e => { console.error('Không tải được trạng thái duyệt HĐNT:', e.message); setHdntStatuses(s => s || {}); });
  }, [session, page]);
  // Form phiếu mới tự tải đúng phiếu của nó → không cần cả bảng
  const hdntFormOnly = page === 'fx_contract_payment_request' && !fxPaymentRequestBatchIds && (!!fxHdnt.id || !hdntAccess || hdntAccess.create);
  // Bấm số đề nghị ở các màn theo dõi: phiếu theo quy trình mới → form mới, phiếu cũ → form cũ
  const openFxPaymentRequest = async (customerId, reqNo, batchIds) => {
    const requestId = fxContractBatches.find(b => (batchIds || []).includes(b.id) && b.request_id)?.request_id;
    const statuses = hdntStatuses || await api.hdntStatuses().catch(() => ({}));
    const isNew = !!requestId && requestId in statuses;
    setFxHdnt(h => ({ id: isNew ? requestId : null, formKey: h.formKey + 1, returnPage: page }));
    setFxPaymentRequestCustomerId(isNew ? '' : customerId);
    setFxPaymentRequestReqNo(isNew ? null : reqNo ?? null);
    setFxPaymentRequestBatchIds(isNew ? null : batchIds || null);
    setPage('fx_contract_payment_request');
  };
  const openNewFxRequest = () => {
    setFxHdnt(h => ({ id: null, formKey: h.formKey + 1, returnPage: 'fx_contract' }));
    setFxPaymentRequestCustomerId(''); setFxPaymentRequestReqNo(null); setFxPaymentRequestBatchIds(null);
  };
  useEffect(() => {
    if (!session || fxContractLoaded || !FX_CONTRACT_PAGES.includes(page) || hdntFormOnly) return;
    (async () => {
      try {
        const rows = await api.listFxContractBatches();
        setFxContractBatches(rows || []);
        setFxContractLoaded(true);
      } catch (e) {
        console.error('Không tải được dữ liệu hợp đồng ngoại thương:', e.message);
      }
    })();
  }, [session, page, fxContractLoaded, hdntFormOnly]);

  // Sales Contract — dữ liệu HOÀN TOÀN riêng, không liên quan gì tới các phân hệ khác
  useEffect(() => {
    if (!session || salesContractsLoaded || page !== 'sales_contract') return;
    (async () => {
      try {
        const rows = await api.listSalesContracts();
        setSalesContracts(rows || []);
        setSalesContractsLoaded(true);
      } catch (e) {
        console.error('Không tải được dữ liệu Sales Contract:', e.message);
      }
    })();
  }, [session, page, salesContractsLoaded]);

  // Chỉ tải Sổ quỹ ngoại tệ khi vào đúng trang đó
  useEffect(() => {
    if (!session || cnyFundLoaded || page !== 'cny_fund') return;
    (async () => {
      try {
        const rows = await api.listCnyFundTransactions();
        setCnyFundTransactions(rows || []);
        setCnyFundLoaded(true);
      } catch (e) {
        console.error('Không tải được dữ liệu quỹ ngoại tệ:', e.message);
      }
    })();
  }, [session, page, cnyFundLoaded]);

  const saveCashFlowBatch = async (id, fields) => {
    const row = await api.upsertCashFlowBatch(id, fields);
    setCashFlowBatches(prev => {
      const exists = prev.some(r => r.id === row.id);
      return exists ? prev.map(r => (r.id === row.id ? row : r)) : [row, ...prev];
    });
    return row;
  };

  const deleteCashFlowBatchRow = async (id, opts = {}) => {
    if (!opts.skipConfirm && !confirm('Xóa lô hàng này khỏi bảng theo dõi dòng tiền? Thao tác không thể hoàn tác.')) return;
    await api.deleteCashFlowBatch(id);
    setCashFlowBatches(prev => prev.filter(r => r.id !== id));
  };

  const saveFxContractBatch = async (id, fields) => {
    const row = await api.upsertFxContractBatch(id, fields);
    setFxContractBatches(prev => {
      const exists = prev.some(r => r.id === row.id);
      return exists ? prev.map(r => (r.id === row.id ? row : r)) : [row, ...prev];
    });
    return row;
  };

  const deleteFxContractBatchRow = async (id, opts = {}) => {
    if (!opts.skipConfirm && !confirm('Xóa lô hàng này khỏi Hợp đồng ngoại thương? Thao tác không thể hoàn tác.')) return;
    await api.deleteFxContractBatch(id);
    setFxContractBatches(prev => prev.filter(r => r.id !== id));
  };

  const saveCnyFundTransaction = async (id, fields) => {
    const row = await api.upsertCnyFundTransaction(id, fields);
    setCnyFundTransactions(prev => {
      const exists = prev.some(r => r.id === row.id);
      return exists ? prev.map(r => (r.id === row.id ? row : r)) : [row, ...prev];
    });
    return row;
  };

  const deleteCnyFundTransactionRow = async (id) => {
    if (!confirm('Xóa giao dịch này khỏi sổ quỹ ngoại tệ? Thao tác không thể hoàn tác.')) return;
    await api.deleteCnyFundTransaction(id);
    setCnyFundTransactions(prev => prev.filter(r => r.id !== id));
  };

  const saveSalesContract = async (id, fields) => {
    const row = await api.upsertSalesContract(id, fields);
    setSalesContracts(prev => {
      const exists = prev.some(r => r.id === row.id);
      return exists ? prev.map(r => (r.id === row.id ? row : r)) : [row, ...prev];
    });
    return row;
  };

  const deleteSalesContractRow = async (id) => {
    await api.deleteSalesContract(id);
    setSalesContracts(prev => prev.filter(r => r.id !== id));
  };

  // --- Invoice Goods (hàng hóa theo số hóa đơn, nhập từ Excel để chọn nhanh khi tạo ĐĐH/BBBG) ---
  // Không còn giữ mảng đầy đủ trong state App nữa (đã lên hàng chục nghìn dòng) — InvoiceGoodsPage
  // tự quản lý dữ liệu của nó qua RPC phân trang, InvoiceGoodsPicker tự tìm kiếm qua RPC riêng.
  const bulkImportInvoiceGoods = async (invoices, onProgress) => {
    let success = 0, failed = 0;
    const errors = [];
    const BATCH_SIZE = 300; // chia nhỏ để tránh timeout/quá tải khi file lớn (hàng nghìn hóa đơn)

    for (let i = 0; i < invoices.length; i += BATCH_SIZE) {
      const chunk = invoices.slice(i, i + BATCH_SIZE);
      const rows = chunk.map(inv => ({
        invoice_no: inv.invoiceNo,
        group_key: inv.groupKey,
        invoice_date: inv.invoiceDate || null,
        customer_code: inv.customerCode || null,
        customer_name: inv.customerName || null,
        seller_name: inv.sellerName || null,
        seller_tax_code: inv.sellerTaxCode || null,
        ...(inv.note ? { note: inv.note } : {}),
        goods: inv.goods,
        total: inv.total || 0,
      }));
      try {
        const saved = await api.upsertInvoiceGoodsBatch(rows);
        success += saved.length;
      } catch (e) {
        failed += chunk.length;
        errors.push(`Đợt ${Math.floor(i / BATCH_SIZE) + 1}: ${e.message}`);
      }
      onProgress?.(Math.min(i + BATCH_SIZE, invoices.length), invoices.length);
    }

    return { success, failed, errors };
  };

  const deleteInvoiceGoodsRow = async (id) => {
    if (!confirm('Xóa hóa đơn này khỏi danh sách hàng hóa?')) return false;
    await api.deleteInvoiceGoods(id);
    return true;
  };

  const bulkDeleteInvoiceGoods = async (ids) => {
    if (!confirm(`Xóa ${ids.length} hóa đơn đã chọn khỏi danh sách hàng hóa? Thao tác không thể hoàn tác.`)) return false;
    await api.deleteInvoiceGoodsMany(ids);
    return true;
  };

  // --- Sellers ---
  const saveSeller = async (id, data) => {
    const updated = { ...sellers, [id]: data };
    setSellers(updated); await api.set('sellers', updated);
  };
  const deleteSeller = async (id) => {
    if (!confirm(`Xóa công ty bên bán ${id}? Thao tác không thể hoàn tác.`)) return;
    const updated = { ...sellers }; delete updated[id];
    setSellers(updated); await api.set('sellers', updated);
  };

  // --- Bên bán nước ngoài (nhà máy Trung Quốc...) — dữ liệu RIÊNG, chỉ dùng cho Sales Contract ---
  const saveForeignSeller = async (id, data) => {
    const updated = { ...foreignSellers, [id]: data };
    setForeignSellers(updated); await api.set('foreign_sellers', updated);
  };
  const deleteForeignSeller = async (id) => {
    const updated = { ...foreignSellers }; delete updated[id];
    setForeignSellers(updated); await api.set('foreign_sellers', updated);
  };

  // --- Departments ---
  const saveDepartment = async (id, data) => {
    const updated = { ...departments, [id]: data };
    setDepartments(updated); await api.set('departments', updated);
  };
  const deleteDepartment = async (id) => {
    if (!confirm(`Xóa phòng ban ${departments[id]?.name || id}?`)) return;
    const updated = { ...departments }; delete updated[id];
    setDepartments(updated); await api.set('departments', updated);
  };

  // --- Customers ---
  const saveCustomer = async (id, data) => {
    const { _dbId, _maSale, _createdBy, ...cleanData } = data;
    // Ưu tiên mã Sale được gán trong form (ô "Mã Sale"); nếu để trống thì mặc định là người đang thao tác
    const maSale = cleanData.assignedSale?.code?.trim() || profile?.ma_sale;
    const row = await api.upsertCustomer({
      _dbId,
      customerId: id,
      data: cleanData,
      maSale,
    });
    const updated = { ...customers, [id]: { ...cleanData, _dbId: row.id, _maSale: row.ma_sale, _createdBy: row.created_by } };
    setCustomers(updated);
  };
  const deleteCustomer = async (id) => {
    if (!confirm(`Xóa khách hàng ${id}? Thao tác không thể hoàn tác.`)) return;
    const target = customers[id];
    if (target?._dbId) await api.deleteCustomerRow(target._dbId);
    const updated = { ...customers }; delete updated[id];
    setCustomers(updated);
  };

  // Nhập hàng loạt khách hàng từ file Excel
  const bulkImportCustomers = async (rows) => {
    let success = 0, failed = 0;
    const errors = [];
    const updated = { ...customers };
    for (const { customerId, data } of rows) {
      try {
        const existing = updated[customerId];
        const maSale = data.assignedSale?.code?.trim() || profile?.ma_sale;
        const row = await api.upsertCustomer({
          _dbId: existing?._dbId,
          customerId,
          data,
          maSale,
        });
        updated[customerId] = { ...data, _dbId: row.id, _maSale: row.ma_sale, _createdBy: row.created_by };
        success++;
      } catch (e) {
        failed++;
        errors.push(`${customerId}: ${e.message}`);
      }
    }
    setCustomers(updated);
    return { success, failed, errors };
  };

  // --- Contracts ---
  const saveContract = async (contract, oldId = null, assignedSaleUuid = null) => {
    const { _dbId, _maSale, _createdBy, ...cleanContract } = contract;
    const saved = await api.upsertContract({
      _dbId,
      category: CATEGORY_MAP[contract.type] || 'mua_ban',
      docType: DOC_TYPE_MAP[contract.type],
      contract: cleanContract,
      maSale: profile?.ma_sale,
    });
    // Mã hợp đồng bị đổi (VD: sửa lại số HĐNT) → tự cập nhật các hợp đồng con đang tham chiếu
    // tới mã CŨ (ĐĐH/BBBG có relatedContracts.hdnt/ddh/...) sang mã MỚI, tránh lệch thông tin.
    const refKey = REFERENCED_AS[contract.type];
    if (oldId && oldId !== contract.contractId && refKey) {
      const children = await api.findContractsReferencing(refKey, oldId);
      for (const childRow of children) {
        const newChildData = { ...childRow.data, relatedContracts: { ...childRow.data.relatedContracts, [refKey]: contract.contractId } };
        await api.upsertContract({
          _dbId: childRow.id,
          category: childRow.category,
          docType: childRow.doc_type,
          contract: newChildData,
          maSale: profile?.ma_sale,
        });
      }
    }

    // Admin chọn "Sale phụ trách" ở form → giao hẳn hợp đồng cho sale đó (đổi người làm), để sale đó thấy được.
    // Trước đây chỉ ghi uuid vào ma_sale nên sale được gán không thấy hợp đồng.
    if (assignedSaleUuid && saved?.id && saved.created_by !== assignedSaleUuid) {
      try {
        await api.assignContractSale(saved.id, assignedSaleUuid);
      } catch (e) {
        alert('Đã lưu hợp đồng nhưng CHƯA giao được cho sale đã chọn: ' + e.message
          + '\nVui lòng mở hợp đồng và bấm "Giao" lại.');
      }
    }

    setContractsVersion(v => v + 1); // báo cho ContractListPage đang mở (nếu có) tự tải lại
  };
  // contract: object đầy đủ (có _dbId) — lấy từ dòng trong ContractListPage/ContractViewer, không tra cứu qua map riêng nữa.
  const deleteContract = async (contract) => {
    if (!confirm(`Bạn có chắc muốn xóa hợp đồng ${contract.contractId}? Hành động này không thể hoàn tác.`)) return;
    if (contract._dbId) await api.deleteContractRow(contract._dbId);
    setViewContract(null);
    setContractsVersion(v => v + 1);
  };
  const deleteContracts = async (selectedContracts) => {
    if (!selectedContracts || selectedContracts.length === 0) return false;
    if (!confirm(`Bạn có chắc muốn xóa ${selectedContracts.length} hợp đồng đã chọn? Hành động này không thể hoàn tác.`)) return false;
    let successCount = 0;
    try {
      for (const c of selectedContracts) {
        if (c._dbId) await api.deleteContractRow(c._dbId);
        successCount++;
      }
    } catch (err) {
      alert(`Đã xóa được ${successCount}/${selectedContracts.length} hợp đồng, sau đó gặp lỗi: ${err.message}`);
    } finally {
      setViewContract(null);
      setContractsVersion(v => v + 1);
    }
    return true;
  };
  // Load đủ dữ liệu (kể cả goods) trước khi vào form Sửa — danh sách chỉ giữ bản nhẹ (không có goods)
  // từ sau khi list_contracts_slim bỏ goods ra khỏi payload để giảm dung lượng lúc đăng nhập.
  const handleEditContract = async (contract) => {
    let full = contract;
    if (contract._dbId) {
      try {
        const res = await api.getContractFull(contract._dbId);
        full = { ...res.data, _dbId: res.id, _maSale: res.ma_sale, _createdBy: res.created_by };
      } catch { /* dùng tạm bản nhẹ nếu lỗi */ }
    }
    setEditContractData(full);
    setViewContract(null);
    setPage('edit-' + contract.type.toLowerCase());
  };

  // Load full contract (kể cả vatInvoiceImage) khi bấm Xem — danh sách chỉ load bản nhẹ
  const handleViewContract = async (contract) => {
    if (contract._dbId) {
      try {
        const full = await api.getContractFull(contract._dbId);
        setViewContract({ ...full.data, _dbId: full.id, _maSale: full.ma_sale, _createdBy: full.created_by });
      } catch {
        setViewContract(contract); // fallback nếu lỗi
      }
    } else {
      setViewContract(contract);
    }
  };

  // Sửa nhanh 1 field nhẹ (VD: điều khoản thanh toán) ngay ở màn Xem, không cần mở form Sửa đầy đủ.
  const updateContractPaymentTerms = async (contract, paymentTerms) => {
    if (!contract._dbId) return;
    await api.patchContractData(contract._dbId, { paymentTerms });
    setViewContract(v => (v && v._dbId === contract._dbId) ? { ...v, paymentTerms } : v);
    setContractsVersion(v => v + 1);
  };

  // Admin giao 1 hợp đồng cho sale khác — đổi luôn người làm (created_by) để sale mới thấy được hợp đồng.
  // contract: object đầy đủ (có _dbId), lấy từ dòng trong ContractListPage/ContractViewer.
  const assignContract = async (contract, newSaleUuid) => {
    if (!contract?._dbId) return;
    const row = await api.assignContractSale(contract._dbId, newSaleUuid);
    // Cập nhật viewContract nếu đang xem hợp đồng này
    if (viewContract?._dbId === contract._dbId) {
      setViewContract({ ...viewContract, _maSale: row.ma_sale, _createdBy: row.created_by });
    }
    setContractsVersion(v => v + 1);
  };

  // --- Loading / Auth states ---
  if (session === undefined) {
    return (
      <div className="flex items-center justify-center min-h-screen text-gray-400">
        <div className="text-center"><div className="text-4xl mb-3">📋</div><div>Đang tải...</div></div>
      </div>
    );
  }

  if (!session) return <ErrorBoundary><Suspense fallback={<PageLoadingFallback />}><LoginPage /></Suspense></ErrorBoundary>;

  // Dù đã có session (do Supabase tạo tạm khi bấm link email), vẫn phải đặt mật khẩu mới xong
  // mới cho vào app — tránh trường hợp ai nhặt được link email cũ cũng vào thẳng được tài khoản.
  if (isPasswordRecovery) return (
    <ErrorBoundary>
      <Suspense fallback={<PageLoadingFallback />}>
        <ResetPasswordPage onDone={() => setIsPasswordRecovery(false)} />
      </Suspense>
    </ErrorBoundary>
  );

  if (loadError) {
    return (
      <div className="flex items-center justify-center min-h-screen text-gray-400">
        <ErrorCard
          title="Không tải được dữ liệu"
          message={loadError}
          onReload={() => window.location.reload()}
        />
      </div>
    );
  }

  if (!dataReady) {
    return (
      <div className="flex items-center justify-center min-h-screen text-gray-400">
        <div className="text-center"><div className="text-4xl mb-3">📋</div><div>Đang tải dữ liệu...</div></div>
      </div>
    );
  }

  // Sale chưa chọn phòng ban → yêu cầu chọn trước khi vào app
  // Chưa điền đủ thông tin (tên + phòng ban + mã sale) → yêu cầu tự điền trước khi vào app
  const isAdmin = profile?.role === 'admin';
  const isHR = profile?.role === 'hr';
  const canManageUsers = isAdmin || isHR;
  const needsMaSale = !isAdmin && !isHR;
  if (profile && !isAdmin && (!profile.full_name || !profile.department_id || (needsMaSale && !profile.ma_sale))) {
    return <ErrorBoundary><Suspense fallback={<PageLoadingFallback />}>
      <CompleteProfilePage profile={profile} departments={departments} needsMaSale={needsMaSale}
        onDone={(updated) => setProfile(updated)} />
    </Suspense></ErrorBoundary>;
  }

  const counts = dashboardStats
    ? { HDNT: dashboardStats.hdnt, DDH: dashboardStats.ddh, BBBG: dashboardStats.bbbg,
        HDNT_VC: dashboardStats.hdnt_vc, DDH_VC: dashboardStats.ddh_vc, BBBG_VC: dashboardStats.bbbg_vc,
        HDNT_UT: dashboardStats.hdnt_ut, DDH_UT: dashboardStats.ddh_ut, BBBG_UT: dashboardStats.bbbg_ut, ...vcmCounts }
    : { HDNT: 0, DDH: 0, BBBG: 0, HDNT_VC: 0, DDH_VC: 0, BBBG_VC: 0, HDNT_UT: 0, DDH_UT: 0, BBBG_UT: 0, ...vcmCounts };
  const noSellers = Object.keys(sellers).length === 0;

  const renderPage = () => {
    // Khối "Hợp đồng vận chuyển (Mới)" đã mở cho mọi tài khoản (trước đây chỉ admin).
    // Tắt phụ lục (SHOW_PL_VCM = false) → chặn trang danh sách / tạo / sửa phụ lục với mọi tài khoản
    if (!SHOW_PL_VCM && /pl_vcm$/.test(page)) return <Dashboard customers={customers} stats={dashboardStats} setPage={setPage} isAdmin={isAdmin} />;
    switch (page) {
      case 'dashboard': return <Dashboard customers={customers} stats={dashboardStats} setPage={setPage} isAdmin={isAdmin} />;
      case 'settings':  return isAdmin ? (
        <div className="space-y-6">
          <SellersPage sellers={sellers} onSave={saveSeller} onDelete={deleteSeller} />
          <DnttApprovalSettings />
          <ApiKeyManager />
          <DepartmentsManager departments={departments} onSave={saveDepartment} onDelete={deleteDepartment} />
        </div>
      ) : <Dashboard customers={customers} stats={dashboardStats} setPage={setPage} isAdmin={isAdmin} />;
      case 'customers':    return <CustomersPage customers={customers} departments={departments} onSave={saveCustomer} onDelete={deleteCustomer} onBulkImport={bulkImportCustomers} saleProfiles={saleProfiles} isAdmin={isAdmin} profile={profile} />;
      case 'invoice_goods': return <InvoiceGoodsPage onBulkImport={bulkImportInvoiceGoods} onDelete={deleteInvoiceGoodsRow} onDeleteMany={bulkDeleteInvoiceGoods} isAdmin={isAdmin} isHR={isHR} customers={customers} sellers={sellers} saleProfiles={saleProfiles} />;
      case 'cash_flow': return <CashFlowSummary batches={cashFlowBatches} customers={customers} sellers={sellers} isAdmin={isAdmin} saleProfiles={saleProfiles} onSave={saveCashFlowBatch} onDelete={deleteCashFlowBatchRow}
          onOpenPaymentRequest={(customerId, reqNo, batchIds) => { setPaymentRequestCustomerId(customerId); setPaymentRequestReqNo(reqNo ?? null); setPaymentRequestBatchIds(batchIds || null); setPaymentRequestDnttId(null); setPaymentRequestReturnPage('cash_flow'); setPage('payment_request'); }} />;
      case 'payment_request': {
        // Mở từ màn Duyệt ĐNTT / có danh sách lô: phải đợi dữ liệu dòng tiền tải xong mới dựng giấy (form chỉ đọc dữ liệu 1 lần lúc mở)
        // Đã tải cả bảng thì dùng cả bảng; chưa thì dùng các lô tải riêng của ĐNTT này (xem dnttOnlyBatches ở trên)
        const prSource = cashFlowLoaded ? cashFlowBatches
          : (dnttOnlyMode && dnttOnlyBatches?.id === paymentRequestDnttId ? dnttOnlyBatches.rows : null);
        if ((paymentRequestDnttId || paymentRequestBatchIds) && !prSource) return <PageLoadingFallback />;
        const dnttBatches = paymentRequestDnttId ? prSource.filter(b => b.request_id === paymentRequestDnttId) : null;
        const dnttBatchIds = dnttBatches ? dnttBatches.map(b => b.id) : null;
        // Mở ở tab mới (?dntt=) thì chỉ biết id ĐNTT → lấy khách hàng + số ĐNTT từ chính các lô của ĐNTT
        const prCustomerId = paymentRequestCustomerId || dnttBatches?.[0]?.customer_id || '';
        const prReqNo = paymentRequestReqNo ?? dnttBatches?.find(b => b.payment_request_no != null)?.payment_request_no ?? null;
        if (paymentRequestDnttId && dnttBatchIds.length === 0) {
          return (
            <div className="bg-white border border-gray-200 rounded-xl p-8 text-center text-gray-600">
              <div className="mb-3">Bạn không xem được chi tiết ĐNTT này (hoặc ĐNTT không còn dòng nào).</div>
              <button onClick={() => setPage(paymentRequestReturnPage)} className="text-blue-600 underline">← Quay lại</button>
            </div>
          );
        }
        return <PaymentRequestPrint
          customerId={prCustomerId} customer={customers[prCustomerId]}
          requestNo={prReqNo} batchIds={dnttBatchIds || paymentRequestBatchIds} docLabel="Thanh Toán Hộ"
          batches={prSource || cashFlowBatches} customers={customers} sellers={sellers}
          myName={profile?.full_name || ''} myPhone={profile?.phone || ''}
          onSave={saveCashFlowBatch} onDelete={deleteCashFlowBatchRow} onSelectCustomer={setPaymentRequestCustomerId}
          onClose={() => setPage(paymentRequestReturnPage)} />;
      }
      // Bấm số ĐNTT ở màn này mở chi tiết ở TAB MỚI (?dntt=<id>, xem initialDnttId ở trên)
      case 'dntt_approval': return <DnttApprovalPage profile={profile} isAdmin={isAdmin} isHR={isHR} customers={customers} sellers={sellers} />;
      // Hợp đồng ngoại thương — HOÀN TOÀN độc lập với "Tổng hợp công nợ" / "Theo dõi dòng tiền" (Thanh toán hộ) ở trên,
      // dùng lại y hệt 2 màn CashFlowSummary + PaymentRequestPrint nhưng trỏ vào bảng dữ liệu riêng (fxContractBatches).
      case 'fx_contract': return <FxContractSummary requestStatuses={hdntStatuses || {}} showHdntStatus={!!hdntAccess?.view} batches={fxContractBatches} customers={customers} sellers={sellers} isAdmin={isAdmin} onSave={saveFxContractBatch} onDelete={deleteFxContractBatchRow}
          onOpenPaymentRequest={openFxPaymentRequest} />;
      case 'hdnt_approval': return <HdntApprovalPage profile={profile} isAdmin={isAdmin} isHR={isHR} />;
      case 'fx_contract_payment_request':
        if (!fxPaymentRequestBatchIds) {
          if (!fxHdnt.id && !hdntAccess) return <PageLoadingFallback />;
          if (fxHdnt.id || hdntAccess.create) return <HdntRequestPage key={fxHdnt.formKey} requestId={fxHdnt.id}
            customers={customers} myName={profile?.full_name || ''} myPhone={profile?.phone || ''}
            onSaved={(r) => {
              setFxHdnt(h => ({ ...h, id: r.status ? r.id : null }));
              setFxContractLoaded(false); // các màn theo dõi tải lại lô khi mở ra
            }}
            onNew={hdntAccess?.create ? openNewFxRequest : undefined} onClose={() => setPage(fxHdnt.returnPage)} />;
        }
        return <PaymentRequestPrint
          customerId={fxPaymentRequestCustomerId} customer={customers[fxPaymentRequestCustomerId]}
          requestNo={fxPaymentRequestReqNo} batchIds={fxPaymentRequestBatchIds} docLabel="Hợp Đồng Ngoại Thương"
          batches={fxContractBatches} customers={customers} sellers={sellers}
          myName={profile?.full_name || ''} myPhone={profile?.phone || ''}
          onSave={saveFxContractBatch} onDelete={deleteFxContractBatchRow} onSelectCustomer={setFxPaymentRequestCustomerId}
          onOldSaved={hdntAccess?.create ? openNewFxRequest : undefined}
          onClose={() => setPage('fx_contract')} />;
      case 'fx_daily_payment_requests': return <CashFlowPage
          isFxContract requestStatuses={hdntStatuses || {}} showHdntStatus={!!hdntAccess?.view}
          batches={fxContractBatches} customers={customers} sellers={sellers} isAdmin={isAdmin} saleProfiles={saleProfiles}
          onSave={saveFxContractBatch} onDelete={deleteFxContractBatchRow}
          initialCustomerFilter="" onBack={() => setPage('fx_contract')}
          onOpenPaymentRequest={openFxPaymentRequest} />;
      case 'cny_fund': return <CnyFundPage
          transactions={cnyFundTransactions} batches={cashFlowBatches} customers={customers} sellers={sellers}
          onSave={saveCnyFundTransaction} onDelete={deleteCnyFundTransactionRow} />;
      case 'daily_payment_requests': return <CashFlowPage
          batches={cashFlowBatches} customers={customers} sellers={sellers} isAdmin={isAdmin} saleProfiles={saleProfiles}
          onSave={saveCashFlowBatch} onDelete={deleteCashFlowBatchRow}
          initialCustomerFilter="" onBack={() => setPage('cash_flow')}
          requestStatuses={dnttStatuses}
          onOpenPaymentRequest={(customerId, reqNo, batchIds) => { setPaymentRequestCustomerId(customerId); setPaymentRequestReqNo(reqNo ?? null); setPaymentRequestBatchIds(batchIds || null); setPaymentRequestDnttId(null); setPaymentRequestReturnPage('daily_payment_requests'); setPage('payment_request'); }} />;
      case 'hdnt':         return <ContractListPage type="HDNT" refreshVersion={contractsVersion} customers={customers} sellers={sellers} saleMap={saleMap} saleProfiles={saleProfiles} onAssign={assignContract} setPage={setPage} setViewContract={handleViewContract} onDelete={deleteContract} onDeleteMany={deleteContracts} onEdit={handleEditContract} />;
      case 'ddh':          return <ContractListPage type="DDH"  refreshVersion={contractsVersion} customers={customers} sellers={sellers} saleMap={saleMap} saleProfiles={saleProfiles} onAssign={assignContract} setPage={setPage} setViewContract={handleViewContract} onDelete={deleteContract} onDeleteMany={deleteContracts} onEdit={handleEditContract} />;
      case 'bbbg':         return <ContractListPage type="BBBG" refreshVersion={contractsVersion} customers={customers} sellers={sellers} saleMap={saleMap} saleProfiles={saleProfiles} onAssign={assignContract} setPage={setPage} setViewContract={handleViewContract} onDelete={deleteContract} onDeleteMany={deleteContracts} onEdit={handleEditContract} />;
      case 'hdnt_vc':      return <ContractListPage type="HDNT_VC" refreshVersion={contractsVersion} customers={customers} sellers={sellers} saleMap={saleMap} saleProfiles={saleProfiles} onAssign={assignContract} setPage={setPage} setViewContract={handleViewContract} onDelete={deleteContract} onDeleteMany={deleteContracts} onEdit={handleEditContract} />;
      case 'ddh_vc':       return <ContractListPage type="DDH_VC"  refreshVersion={contractsVersion} customers={customers} sellers={sellers} saleMap={saleMap} saleProfiles={saleProfiles} onAssign={assignContract} setPage={setPage} setViewContract={handleViewContract} onDelete={deleteContract} onDeleteMany={deleteContracts} onEdit={handleEditContract} />;
      case 'bbbg_vc':      return <ContractListPage type="BBBG_VC" refreshVersion={contractsVersion} customers={customers} sellers={sellers} saleMap={saleMap} saleProfiles={saleProfiles} onAssign={assignContract} setPage={setPage} setViewContract={handleViewContract} onDelete={deleteContract} onDeleteMany={deleteContracts} onEdit={handleEditContract} />;
      case 'hdnt_ut':      return <ContractListPage type="HDNT_UT" refreshVersion={contractsVersion} customers={customers} sellers={sellers} saleMap={saleMap} saleProfiles={saleProfiles} onAssign={assignContract} setPage={setPage} setViewContract={handleViewContract} onDelete={deleteContract} onDeleteMany={deleteContracts} onEdit={handleEditContract} />;
      case 'ddh_ut':       return <ContractListPage type="DDH_UT"  refreshVersion={contractsVersion} customers={customers} sellers={sellers} saleMap={saleMap} saleProfiles={saleProfiles} onAssign={assignContract} setPage={setPage} setViewContract={handleViewContract} onDelete={deleteContract} onDeleteMany={deleteContracts} onEdit={handleEditContract} />;
      case 'bbbg_ut':      return <ContractListPage type="BBBG_UT" refreshVersion={contractsVersion} customers={customers} sellers={sellers} saleMap={saleMap} saleProfiles={saleProfiles} onAssign={assignContract} setPage={setPage} setViewContract={handleViewContract} onDelete={deleteContract} onDeleteMany={deleteContracts} onEdit={handleEditContract} />;
      // Khối "Hợp đồng vận chuyển (Mới)" — tách riêng với khối vận chuyển cũ (type *_VCM)
      case 'hdnt_vcm':     return <ContractListPage type="HDNT_VCM" refreshVersion={contractsVersion} customers={customers} sellers={sellers} saleMap={saleMap} saleProfiles={saleProfiles} onAssign={assignContract} setPage={setPage} setViewContract={handleViewContract} onDelete={deleteContract} onDeleteMany={deleteContracts} onEdit={handleEditContract} />;
      case 'ddh_vcm':      return <ContractListPage type="DDH_VCM"  refreshVersion={contractsVersion} customers={customers} sellers={sellers} saleMap={saleMap} saleProfiles={saleProfiles} onAssign={assignContract} setPage={setPage} setViewContract={handleViewContract} onDelete={deleteContract} onDeleteMany={deleteContracts} onEdit={handleEditContract} />;
      case 'bbbg_vcm':     return <ContractListPage type="BBBG_VCM" refreshVersion={contractsVersion} customers={customers} sellers={sellers} saleMap={saleMap} saleProfiles={saleProfiles} onAssign={assignContract} setPage={setPage} setViewContract={handleViewContract} onDelete={deleteContract} onDeleteMany={deleteContracts} onEdit={handleEditContract} />;
      case 'pl_vcm':       return <ContractListPage type="PL_VCM"   refreshVersion={contractsVersion} customers={customers} sellers={sellers} saleMap={saleMap} saleProfiles={saleProfiles} onAssign={assignContract} setPage={setPage} setViewContract={handleViewContract} onDelete={deleteContract} onDeleteMany={deleteContracts} onEdit={handleEditContract} />;
      case 'foreign_sellers': return <ForeignSellersPage foreignSellers={foreignSellers} onSave={saveForeignSeller} onDelete={deleteForeignSeller} />;
      case 'sales_contract': return <SalesContractPage salesContracts={salesContracts} customers={customers} foreignSellers={foreignSellers} onSaveForeignSeller={saveForeignSeller} onSave={saveSalesContract} onDelete={deleteSalesContractRow} isAdmin={isAdmin} />;
      case 'create-hdnt':  return <CreateHDNT sellers={sellers} customers={customers} onSave={saveContract} setPage={setPage} isAdmin={isAdmin} profile={profile} saleProfiles={saleProfiles} />;
      case 'create-ddh':   return <CreateDDH  sellers={sellers} customers={customers} onSave={saveContract} setPage={setPage} isAdmin={isAdmin} profile={profile} saleProfiles={saleProfiles} onCreateCustomer={saveCustomer} onUpdateSeller={saveSeller} />;
      case 'create-bbbg':  return <CreateBBBG sellers={sellers} customers={customers} onSave={saveContract} setPage={setPage} isAdmin={isAdmin} profile={profile} saleProfiles={saleProfiles} onCreateCustomer={saveCustomer} onUpdateSeller={saveSeller} />;
      case 'create-hdnt_vc': return <CreateHDNTVC sellers={sellers} customers={customers} onSave={saveContract} setPage={setPage} isAdmin={isAdmin} saleProfiles={saleProfiles} />;
      case 'create-ddh_vc':  return <CreateDDHVC  sellers={sellers} customers={customers} onSave={saveContract} setPage={setPage} isAdmin={isAdmin} saleProfiles={saleProfiles} />;
      case 'create-bbbg_vc': return <CreateBBBGVC sellers={sellers} customers={customers} onSave={saveContract} setPage={setPage} isAdmin={isAdmin} saleProfiles={saleProfiles} />;
      case 'create-hdnt_ut': return <CreateHDNTUT sellers={sellers} customers={customers} onSave={saveContract} setPage={setPage} isAdmin={isAdmin} saleProfiles={saleProfiles} />;
      case 'create-ddh_ut':  return <CreateDDHUT  sellers={sellers} customers={customers} onSave={saveContract} setPage={setPage} isAdmin={isAdmin} saleProfiles={saleProfiles} />;
      case 'create-bbbg_ut': return <CreateBBBGUT sellers={sellers} customers={customers} onSave={saveContract} setPage={setPage} isAdmin={isAdmin} saleProfiles={saleProfiles} />;
      case 'create-hdnt_vcm': return <CreateHDNTVCM sellers={sellers} customers={customers} onSave={saveContract} setPage={setPage} isAdmin={isAdmin} saleProfiles={saleProfiles} />;
      case 'create-ddh_vcm':  return <CreateDDHVCM  sellers={sellers} customers={customers} onSave={saveContract} setPage={setPage} isAdmin={isAdmin} saleProfiles={saleProfiles} />;
      case 'create-bbbg_vcm': return <CreateBBBGVCM sellers={sellers} customers={customers} onSave={saveContract} setPage={setPage} isAdmin={isAdmin} saleProfiles={saleProfiles} />;
      case 'create-pl_vcm':   return <CreatePLVCM   sellers={sellers} customers={customers} onSave={saveContract} setPage={setPage} isAdmin={isAdmin} saleProfiles={saleProfiles} />;
      case 'edit-hdnt':    return <CreateHDNT sellers={sellers} customers={customers} onSave={saveContract} setPage={setPage} isAdmin={isAdmin} profile={profile} saleProfiles={saleProfiles} editData={editContractData} />;
      case 'edit-ddh':     return <CreateDDH  sellers={sellers} customers={customers} onSave={saveContract} setPage={setPage} isAdmin={isAdmin} profile={profile} saleProfiles={saleProfiles} onCreateCustomer={saveCustomer} onUpdateSeller={saveSeller} editData={editContractData} />;
      case 'edit-bbbg':    return <CreateBBBG sellers={sellers} customers={customers} onSave={saveContract} setPage={setPage} isAdmin={isAdmin} profile={profile} saleProfiles={saleProfiles} onCreateCustomer={saveCustomer} onUpdateSeller={saveSeller} editData={editContractData} />;
      case 'edit-hdnt_vc': return <CreateHDNTVC sellers={sellers} customers={customers} onSave={saveContract} setPage={setPage} isAdmin={isAdmin} saleProfiles={saleProfiles} editData={editContractData} />;
      case 'edit-ddh_vc':  return <CreateDDHVC  sellers={sellers} customers={customers} onSave={saveContract} setPage={setPage} isAdmin={isAdmin} saleProfiles={saleProfiles} editData={editContractData} />;
      case 'edit-bbbg_vc': return <CreateBBBGVC sellers={sellers} customers={customers} onSave={saveContract} setPage={setPage} isAdmin={isAdmin} saleProfiles={saleProfiles} editData={editContractData} />;
      case 'edit-hdnt_ut': return <CreateHDNTUT sellers={sellers} customers={customers} onSave={saveContract} setPage={setPage} isAdmin={isAdmin} saleProfiles={saleProfiles} editData={editContractData} />;
      case 'edit-ddh_ut':  return <CreateDDHUT  sellers={sellers} customers={customers} onSave={saveContract} setPage={setPage} isAdmin={isAdmin} saleProfiles={saleProfiles} editData={editContractData} />;
      case 'edit-bbbg_ut': return <CreateBBBGUT sellers={sellers} customers={customers} onSave={saveContract} setPage={setPage} isAdmin={isAdmin} saleProfiles={saleProfiles} editData={editContractData} />;
      case 'edit-hdnt_vcm': return <CreateHDNTVCM sellers={sellers} customers={customers} onSave={saveContract} setPage={setPage} isAdmin={isAdmin} saleProfiles={saleProfiles} editData={editContractData} />;
      case 'edit-ddh_vcm':  return <CreateDDHVCM  sellers={sellers} customers={customers} onSave={saveContract} setPage={setPage} isAdmin={isAdmin} saleProfiles={saleProfiles} editData={editContractData} />;
      case 'edit-bbbg_vcm': return <CreateBBBGVCM sellers={sellers} customers={customers} onSave={saveContract} setPage={setPage} isAdmin={isAdmin} saleProfiles={saleProfiles} editData={editContractData} />;
      case 'edit-pl_vcm':   return <CreatePLVCM   sellers={sellers} customers={customers} onSave={saveContract} setPage={setPage} isAdmin={isAdmin} saleProfiles={saleProfiles} editData={editContractData} />;
      case 'my-profile': return <CompleteProfilePage profile={profile} departments={departments} needsMaSale={needsMaSale}
          onDone={(updated) => setProfile(updated)} isEdit={true} />;
      case 'admin-users':  return canManageUsers ? <AdminUsersPage departments={departments} isAdmin={isAdmin} /> : <Dashboard customers={customers} stats={dashboardStats} setPage={setPage} isAdmin={isAdmin} />;
      case 'sale_handover': return isAdmin ? <SaleHandoverPage saleProfiles={saleProfiles} /> : <Dashboard customers={customers} stats={dashboardStats} setPage={setPage} isAdmin={isAdmin} />;
      default:             return <Dashboard customers={customers} stats={dashboardStats} setPage={setPage} isAdmin={isAdmin} />;
    }
  };

  const closeContractViewer = () => setViewContract(null);

  return (
    <div className="flex" style={{ minHeight: '100vh' }}>
      <ErrorBoundary
        fallback={() => (
          <aside className="w-64 bg-blue-950 text-blue-200 flex items-center justify-center p-4 text-center text-sm no-print" style={{ minHeight: '100vh' }}>
            ⚠️ Menu bị lỗi.<br />Vui lòng tải lại trang.
          </aside>
        )}
      >
        <Sidebar page={page} setPage={(p) => {
          if (p === 'payment_request') { setPaymentRequestCustomerId(''); setPaymentRequestReqNo(null); setPaymentRequestBatchIds(null); setPaymentRequestDnttId(null); setPaymentRequestReturnPage('cash_flow'); }
          if (p === 'fx_contract_payment_request') openNewFxRequest();
          setPage(p);
        }} counts={counts} onLogout={handleLogout} isAdmin={isAdmin} isHR={isHR} canManageUsers={canManageUsers} canViewHdntApproval={!!hdntAccess?.view && !isHR} />
      </ErrorBoundary>
      {/* Trang "Hàng hóa theo hóa đơn" có tiêu đề bảng dính mép trên cửa sổ (sticky top-0) khi cuộn —
          overflow-auto ở <main> biến nó thành khung cuộn riêng (mà không bao giờ cuộn dọc vì cửa sổ
          mới là thứ cuộn), làm sticky mất tác dụng. Trang đó dùng min-w-0 thay cho overflow-auto
          (bảng của nó tự có khung cuộn ngang riêng); các trang khác giữ nguyên như cũ. */}
      <main className={`flex-1 p-6 bg-gray-50 ${page === 'invoice_goods' ? 'min-w-0' : 'overflow-auto'}`} style={{ minHeight: '100vh' }}>
        {noSellers && page !== 'settings' && (
          <div className="mb-4 bg-amber-50 border border-amber-300 rounded-lg px-4 py-3 text-sm text-amber-800 flex items-center justify-between">
            <span>⚠️ Chưa có công ty bên bán nào. Vui lòng thêm ít nhất 1 công ty trước khi tạo hợp đồng.</span>
            {isAdmin && <button onClick={() => setPage('settings')} className="ml-4 underline font-medium hover:text-amber-900">Thêm ngay →</button>}
          </div>
        )}
        {/* key={page}: đổi trang tự remount ErrorBoundary (React lo state ban đầu), khỏi cần tự viết lại logic reset */}
        <ErrorBoundary key={page}>
          <Suspense fallback={<PageLoadingFallback />}>
            <PageContent renderPage={renderPage} />
          </Suspense>
        </ErrorBoundary>
      </main>
      {viewContract && (
        <ErrorBoundary
          key={viewContract?._dbId}
          fallback={(_error, retry) => (
            <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
              <div className="bg-white rounded-lg shadow-lg py-8">
                <ErrorCard
                  title="Không hiển thị được hợp đồng này"
                  message="Đã có lỗi xảy ra."
                  onRetry={retry}
                  onReload={() => window.location.reload()}
                  extraActions={
                    <button onClick={closeContractViewer} className="bg-gray-100 text-gray-700 px-4 py-2 rounded-lg hover:bg-gray-200 text-sm font-medium">Đóng</button>
                  }
                />
              </div>
            </div>
          )}
        >
          <Suspense fallback={<PageLoadingFallback />}>
          <ContractViewer
            contract={viewContract}
            sellers={sellers}
            customers={customers}
            saleMap={saleMap}
            saleProfiles={saleProfiles}
            isAdmin={isAdmin}
            onAssign={assignContract}
            onClose={closeContractViewer}
            onDelete={deleteContract}
            onEdit={handleEditContract}
            onUpdatePaymentTerms={updateContractPaymentTerms}
          />
          </Suspense>
        </ErrorBoundary>
      )}
    </div>
  );
}
