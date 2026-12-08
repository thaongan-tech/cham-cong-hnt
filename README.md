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
2. Mở **SQL Editor**, dán và chạy lần lượt: `supabase/schema.sql`, rồi `supabase/02_logic.sql`.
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

Ghi chú kỹ thuật: `public/_redirects` giúp mở thẳng mọi đường dẫn của app; `functions/api/create-user.js` là hàm máy chủ tạo tài khoản nhân viên (dùng khoá service_role, không bao giờ xuống trình duyệt).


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
