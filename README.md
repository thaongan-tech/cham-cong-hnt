# Chấm công HNT Logistics và Khải San Food

Web app chấm công bằng ảnh khuôn mặt và định vị, chạy trên trình duyệt điện thoại. Dữ liệu và ảnh lưu trên Supabase, trang web chạy trên Vercel.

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

### 2. Vercel
1. Vào vercel.com, đăng nhập bằng GitHub, **Add New > Project**, chọn kho `cham-cong-hnt`.
2. Ở **Environment Variables** thêm 3 biến (chép từ trang API của Supabase, không gửi qua chat):
   - `VITE_SUPABASE_URL` = Project URL
   - `VITE_SUPABASE_ANON_KEY` = anon public key
   - `SUPABASE_SERVICE_ROLE_KEY` = service_role key (bí mật)
3. Bấm **Deploy**. Vercel cho một địa chỉ dạng `cham-cong-hnt.vercel.app`.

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
