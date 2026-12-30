// File: src/utils/printHtml.js
// In 1 trang HTML ngay trong trang hiện tại (khung ẩn), KHÔNG mở cửa sổ / tab mới.
// Lý do: app chặn quảng cáo và trình duyệt hay chặn hoặc tự đóng cửa sổ bật lên (popup) nên bấm In không ra gì.
// Mọi nút In trong app đều dùng hàm này — đừng quay lại dùng window.open để in.

const FRAME_ID = 'cts-print-frame';
const MAX_WAIT_MS = 5000; // ảnh / CSS tải quá lâu thì vẫn in, không để người dùng chờ mãi

export const printHtml = (html) => {
  document.getElementById(FRAME_ID)?.remove(); // khung của lần in trước (nếu còn)

  const frame = document.createElement('iframe');
  frame.id = FRAME_ID;
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  // Đẩy ra ngoài màn hình thay vì display:none (một số trình duyệt in khung display:none ra trang trắng)
  frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:210mm;height:297mm;border:0;';

  let printed = false;
  const run = () => {
    const w = frame.contentWindow;
    if (printed || !w) return;
    printed = true;
    w.addEventListener('afterprint', () => setTimeout(() => frame.remove(), 1000));
    w.focus();
    w.print();
  };
  frame.onload = run; // chạy khi CSS + ảnh trong khung đã tải xong
  frame.srcdoc = html;
  document.body.appendChild(frame);
  setTimeout(run, MAX_WAIT_MS);
};
