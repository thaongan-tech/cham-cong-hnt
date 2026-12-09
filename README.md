# Chấm công HNT Logistics và Khải San Food

Web app chấm công bằng ảnh khuôn mặt và định vị, chạy trên trình duyệt điện thoại. Dữ liệu và ảnh lưu trên Supabase, trang web chạy trên Cloudflare Pages (gói miễn phí, được dùng cho doanh nghiệp).

Yêu cầu đầy đủ: https://claude.ai/artifact/6HXzfuw6QfCxjRogkbgpH2

## Màn hình

| Màn hình | Ai thấy | Làm gì |
| --- | --- | --- |
| Chấm công | Mọi người | Chụp ảnh, lấy vị trí, vào ca / ra ca; xem công 7 ngày |
| Duyệt công | Quản lý cửa hàng, quản lý chuỗi, kế toán, giám đốc | Xem ảnh, giờ, phút trễ, khoảng cách; duyệt; sửa giờ có lý do |
| Xếp ca | Quản lý, kế toán | Lịch tuần, chép tuần trước, mã ca mẫu, OFF |
| Bảng công tháng | Kế toán, giám đốc | Ký hiệu từng ngày, công, lương tạm tính, khoá sổ, tải Excel |
| Nhân viên | Kế toán, giám đốc | Vai trò, điểm, kiểu công, người duyệt; tạo tài khoản, đặt lại mật khẩu |

Quy tắc tính công nằm trong cơ sở dữ liệu (`supabase/02_logic.sql`), nên mọi màn hình ra cùng một con số.

## Cài đặt lần đầu (khoảng 20 phút)

### 1. Supabase
1. Vào supabase.com, tạo project `cham-cong-hnt`, vùng Singapore.
2. Mở **SQL Editor**, dán và chạy lần lượt: `supabase/schema.sql`, `supabase/02_logic.sql`, `supabase/03_grants.sql`, rồi `supabase/04_tinh_nang.sql`.
3. Chạy file dữ liệu thật `seed-du-lieu-that.sql` (Claude gửi riêng, không nằm trong GitHub).
4. Mở **Table Editor > sites**, điền `lat`, `lng` cho 7 điểm (Google Maps: nhấn giữ đúng cửa vào, chép 2 số).
5. **Authentication > Providers > Email**: tắt "Confirm email".
6. **Project Settings > API**: giữ trang này mở để lấy 3 giá trị ở bước 2.

### 2. Cloudflare Pages
1. Vào dash.cloudflare.com, mở **Workers & Pages > Create > Pages > Import an existing Git repository**, nối GitHub và chọn kho `cham-cong-hnt`.
2. Cấu hình build: Framework preset **Vite** (hoặc None), Build command `npm run build`, Build output directory `dist`.
3. Ở **Environment variables** thêm (chép từ trang API của Supabase, không gửi qua chat):
   - `VITE_SUPABASE_URL` = Project URL
   - `VITE_SUPABASE_ANON_KEY` = anon public key
   - `SUPABASE_SERVICE_ROLE_KEY` = service_role key, chọn loại **Secret** (mã hoá)
   - `NODE_VERSION` = `22`
4. Bấm **Save and Deploy**. Cloudflare cho một địa chỉ dạng `cham-cong-hnt.pages.dev`. Mỗi lần mã mới lên GitHub, trang tự cập nhật.

Ghi chú kỹ thuật: `functions/api/create-user.js` là hàm máy chủ tạo tài khoản nhân viên (dùng khoá service_role, không bao giờ xuống trình duyệt).


**Cách khác: Cloudflare Workers.** Nếu Cloudflare đưa vào màn hình "Set up your application" (Workers), cứ để Build command `npm run build`, Deploy command `npx wrangler deploy`, bấm **Deploy**. Sau đó vào **Settings > Variables and Secrets** thêm `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (loại Text) và `SUPABASE_SERVICE_ROLE_KEY` (loại Secret). App tự đọc các giá trị này qua `/api/config`, không cần build lại. Cấu hình nằm ở `wrangler.jsonc` và `worker/index.js`.

### 3. Tài khoản đầu tiên
1. Trong Supabase **Authentication > Users > Add user**: email `<số điện thoại của chị>@hnt.local`, đặt mật khẩu.
2. **Table Editor > employees**: ở dòng của chị, dán User UID vào cột `auth_user_id`.
3. Đăng nhập app bằng số điện thoại và mật khẩu đó. Vào **Nhân viên**, bấm **Tạo tài khoản** cho từng người; app hiện mật khẩu tạm 6 số để báo riêng cho nhân viên.

## Dùng trên điện thoại
Mở địa chỉ app bằng Chrome (Android) hoặc Safari (iPhone), cho phép **Máy ảnh** và **Vị trí**, rồi chọn "Thêm vào màn hình chính" để mở như một app.

## Phát triển
```
npm install
cp .env.example .env.local   # điền 2 biến VITE_
npm run dev
```

## Tính năng thêm (09/12/2026)
- **Công của tôi**: nhân viên xem công từng ngày, công tháng, phép năm còn lại (12 ngày/năm, năm đầu tính theo tháng vào làm); xin nghỉ phép; xin đổi ca / tăng ca; bật nhắc chấm công.
- **Duyệt đơn**: quản lý duyệt đơn nghỉ và yêu cầu đổi ca / tăng ca. Duyệt đổi ca thì lịch ngày đó đổi theo và công được tính lại.
- **Ngày lễ**: kế toán tải file thông báo nghỉ lễ (PDF, Word .docx, ảnh), AI đọc ra danh sách ngày để xác nhận; quản lý đăng ký người trực lễ (+500.000 đ/ngày).
- **Nhắc chấm công**: mỗi 5 phút máy chủ kiểm tra ai sắp vào ca (10 phút trước tới 15 phút sau) mà chưa chấm, gửi thông báo tới điện thoại đã bật nhắc. Khoá gửi thông báo tự tạo, cất trong bảng `app_secrets`.
- Đọc file bằng AI cần biến bí mật `ANTHROPIC_API_KEY` trong Cloudflare (Settings > Variables and Secrets, loại Secret).
