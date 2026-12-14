# CTS Contracts (cts-frontend) — quy ước cho Claude Code

Web quản lý hợp đồng / đơn / hoá đơn của CTS. React 18 + Vite + Tailwind 3, backend Supabase (dự án **cts-contract**).
**Người dùng không phải lập trình viên**: giải thích bằng tiếng Việt dễ hiểu, thay đổi nhỏ và an toàn, không tự ý refactor lớn.

## Những điều phải biết trước khi đụng vào git

- GitHub: `luanguyen270281-source/cts-frontend`, nhánh chính `main`. **Repo đang CÔNG KHAI**: ai cũng đọc được code
  và toàn bộ lịch sử. Không bao giờ commit mật khẩu, token, service key, file `.env`, dữ liệu khách thật.
- **Vercel tự deploy 2 dự án (`cts-frontend`, `luong-cts`) mỗi khi `main` thay đổi.** Push hoặc gộp vào `main`
  = lên web thật ngay, người dùng thật thấy luôn.
- Nhiều người cùng làm trên repo (Cam Ly, Thoại…), trước đây commit thẳng vào `main`. Luôn lấy bản mới nhất trước khi làm.
- Supabase của dự án này là **cts-contract**, KHÔNG phải "CTS CRM". Hai dự án có cấu trúc khác nhau và từng bị chạy
  nhầm SQL. Trước khi người dùng chạy SQL, nhắc họ xem đúng tên dự án cts-contract.

## Quy trình mỗi lần sửa code

1. **Đầu phiên:** `git status` rồi `git switch main` và `git pull --ff-only`.
   Có thay đổi chưa commit thì báo người dùng, không tự xoá hay ghi đè (`reset --hard`, `checkout -- .`, `stash drop`).
2. **Tạo nhánh riêng** từ `main` mới nhất: `git switch -c <ten-ngan-khong-dau>` (vd. `uy-thac-ty-gia`).
   Không sửa thẳng trên `main`.
3. **Sửa và kiểm tra:** `npm run build` phải chạy được (repo chưa có lint / test tự động). Sửa logic tiền, ngày, quyền
   thì tự chạy thử bằng ví dụ cụ thể và nói rõ đã thử gì.
4. **Commit chỉ khi người dùng bảo.** Thêm đúng từng file đã sửa (`git add <file> …`), không dùng `git add -A` / `git add .`.
   Message theo kiểu đang có trong lịch sử: `<phần>: <mô tả>`, tiếng Việt không dấu, nói thay đổi gì cho người dùng
   (vd. `don dat dich vu uy thac: bat buoc nhap ty gia thoa thuan`).
5. **Đưa lên GitHub và tạo PR** (khi người dùng bảo):
   `git push -u origin <nhanh>` rồi `gh pr create -R luanguyen270281-source/cts-frontend --base main`.
   Nội dung PR tiếng Việt: thay đổi gì, đã kiểm tra gì, **file SQL nào cần chạy** (nếu có).
6. **Gộp vào main chỉ khi người dùng bảo rõ** ("merge", "gộp", "đưa lên web").
   - Trước khi gộp: `git fetch` và `git merge origin/main` vào nhánh nếu `main` đã có commit mới, rồi build lại.
   - Gộp: `gh pr merge <số> --merge --delete-branch`.
   - Sau khi gộp: `git switch main && git pull --ff-only`.
   - Kiểm tra Vercel: `gh api repos/luanguyen270281-source/cts-frontend/commits/<sha>/status`, cả 2 dự án phải `success`.
7. **Báo lại người dùng** bằng lời dễ hiểu: đã lên web chưa, họ cần làm gì tiếp (chạy SQL, bấm thử chỗ nào).

## Không được làm (trừ khi người dùng yêu cầu rõ)

- `git push --force`, sửa lại lịch sử đã đẩy lên (`rebase`, `commit --amend` commit đã push), xoá nhánh người khác.
- Push thẳng lên `main`.
- Hoàn tác thay đổi đã lên web bằng cách xoá commit. Dùng `git revert <sha>` trên nhánh mới rồi làm PR như bình thường.
- Xung đột khi gộp (conflict): dừng lại, giải thích cho người dùng đoạn nào của ai đang đụng nhau. Không tự chọn bỏ code của người khác.

## File không được commit

| File | Vì sao | Đang được chặn bởi |
|---|---|---|
| `.env`, `.env.local` | Khoá Supabase / API | `.gitignore` |
| `*.local.mjs` (vd. `cleanup-vat-orphans.local.mjs`) | Script sửa dữ liệu thật, chỉ dùng trên máy | `.git/info/exclude` — **chỉ máy này**, máy khác không chặn |
| `dist/`, `node_modules/` | Sinh ra khi build / cài | `.gitignore` |
| `.DS_Store` | File rác của macOS | **Chưa chặn**: đang có 2 file bị commit nhầm (`.DS_Store`, `src/.DS_Store`) |

Việc nên làm (hỏi người dùng trước): thêm `*.local.mjs` và `.DS_Store` vào `.gitignore`, gỡ 2 file `.DS_Store` khỏi git
bằng `git rm --cached`, làm trong một PR riêng.

## Database và tài liệu

- SQL lưu ở `supabase/sql/YYYY-MM-DD-ten.sql`, người dùng chạy tay trong SQL Editor của dự án **cts-contract**.
  Viết sao cho chạy lại nhiều lần vẫn an toàn (`create or replace`, `if not exists`, `drop policy if exists`).
  Code cần bảng / cột / hàm mới thì **chạy SQL trước rồi mới gộp code**, nếu không web thật sẽ lỗi.
- Edge Function `supabase/functions/read-invoice`: gộp code không tự deploy hàm này; deploy riêng trên Supabase.
- Tài liệu cho người dùng: `docs/huong-dan/`; báo cáo cập nhật: `docs/bao-cao/YYYY-MM-DD-ten.md`.
