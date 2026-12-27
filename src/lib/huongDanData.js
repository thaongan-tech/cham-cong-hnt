// Nội dung mục Hướng dẫn & Quy ước (dùng cho trang trong app và file Word in ra)
export const BAT_DAU = [
  ['Mở app', 'Vào cham-cong-hnt.thaongan.workers.dev bằng Chrome hoặc Safari trên điện thoại'],
  ['Đăng nhập', 'Gõ số điện thoại và mật khẩu kế toán cấp. Lần đầu nên đổi mật khẩu: ở màn hình đăng nhập bấm Đổi mật khẩu. Quên mật khẩu thì báo kế toán đặt lại'],
  ['Đưa ra màn hình chính', 'iPhone: nút Chia sẻ → Thêm vào MH chính. Android: dấu ba chấm → Thêm vào màn hình chính. Lần sau bấm biểu tượng là vào'],
  ['Bật thông báo', 'Mục Công của tôi → Bật nhắc chấm công → Cho phép. App sẽ nhắc trước giờ vào ca'],
  ['Tìm các mục', 'Điện thoại: bấm nút ☰ Menu ở góc trên. Máy tính: danh sách bên trái'],
]

export const NHAN_VIEN = [
  ['Vào ca', 'Chấm công', 'Đứng tại nơi làm, bấm Chụp ảnh và vào ca. Chụp thấy rõ mặt và chỗ làm phía sau'],
  ['Ra ca', 'Chấm công', 'Bấm Chụp ảnh và ra ca, chụp như lúc vào'],
  ['Xem công', 'Công của tôi', 'Ô trên cùng: công tháng, công chuẩn, phép năm còn lại. Bên dưới: giờ vào, giờ ra từng ngày'],
  ['Xin nghỉ phép', 'Công của tôi', 'Bấm Xin nghỉ phép → chọn cả ngày hay nửa ngày, ngày nghỉ, loại phép, lý do → chụp giấy tờ nếu có → Gửi đơn'],
  ['Xin đổi ca, tăng ca', 'Công của tôi', 'Bấm Xin đổi ca / tăng ca → chọn ngày, ca hoặc giờ, lý do → Gửi yêu cầu'],
  ['Báo lịch công tác', 'Công của tôi', 'Bấm Báo lịch công tác → chọn ngày đi, ngày về, nơi đến, lý do → Gửi. Được duyệt rồi thì những ngày đó không cần chấm công mà vẫn đủ công'],
  ['Huỷ đơn', 'Công của tôi', 'Phần Đơn của tôi, đơn còn Chờ duyệt → bấm Huỷ'],
  ['Xem lịch làm', 'Lịch làm', 'Lịch 2 tuần: giờ ca, nơi làm, ngày nghỉ, ngày lễ'],
  ['Xem ngày lễ', 'Ngày lễ', 'Các ngày lễ trong năm. Ai được phân trực thấy chữ Bạn trực ngày này'],
  ['Xem tiền công', 'Tiền công', 'Chọn tháng: các khoản thu nhập, ngày công, làm thêm, tiền lễ. Chỉ thấy của chính mình'],
  ['Xem vinh danh', 'Vinh danh', 'Người làm đủ công cả tháng và người tăng ca nhiều'],
]

export const QUAN_LY = [
  ['Xem hôm nay ai đi làm', 'Tổng quan', 'Ai đã vào ca, đi trễ, quá giờ chưa vào, nghỉ phép. Tự cập nhật mỗi phút'],
  ['Duyệt đơn nghỉ, đổi ca, công tác', 'Duyệt đơn', 'Xem lý do, file đính kèm, phép còn lại → Duyệt hoặc Từ chối. Lịch công tác đã duyệt mà bị hoãn thì bấm Huỷ công tác'],
  ['Duyệt công hằng ngày', 'Duyệt công', 'Xem ảnh, giờ → Duyệt vào ca, Duyệt xuống ca, hoặc Duyệt tất cả'],
  ['Duyệt lượt chấm ngoài vị trí', 'Duyệt công', 'Dòng có ô vàng ⚠️: xem lý do, khoảng cách, bấm bản đồ → Duyệt từng người (không nằm trong Duyệt tất cả)'],
  ['Sửa giờ khi quên chấm', 'Duyệt công', 'Bấm Sửa → chọn giờ đúng, chọn lý do → Lưu. App lưu tên người sửa'],
  ['Xếp ca tuần tới', 'Xếp ca', 'Bấm từng ô chọn ca, OFF hoặc Giờ khác → Lưu lịch → Gửi lịch tuần (hạn 12:00 Chủ nhật), trả lời câu kiểm tra rồi xác nhận'],
  ['Cho nghỉ (OFF)', 'Xếp ca', 'Bấm nút Cho nghỉ (OFF) dưới ô của ngày đó. Ô Cả tuần có Nghỉ cả tuần (OFF)'],
  ['Đăng ký ngày Off của mình', 'Xếp ca', 'Mục 🗓️ Ngày Off của tôi → chọn ngày nghỉ, ngày đi làm thay (nếu có) → Gửi. Cấp trên duyệt ở Duyệt đơn, lịch tự đổi'],
  ['Chọn nơi làm, 2 dòng ca', 'Xếp ca', 'Người hay đi cửa hàng: chọn 📍 nơi làm từng ngày. Người có 2 việc (cửa hàng + giao hàng): xếp cả 2 dòng, giờ làm cộng lại, khoảng nghỉ giữa không tính'],
  ['Cân đối giờ làm', 'Xếp ca, Tổng quan', 'Ai lệch nhiều giờ so với cả nhóm, app tô cam và gợi ý chuyển ca'],
  ['Phân trực ngày lễ', 'Ngày lễ', 'Bấm Đăng ký trực → tick người đi làm → Gửi đề nghị cho Giám đốc → trả lời 3 câu → Xác nhận'],
]

export const VAN_PHONG = [
  ['Xem công, lương cả tháng', 'Bảng công tháng', 'Chọn tháng. Bấm tên từng người để xem phiếu lương và công từng ngày ngay trên điện thoại'],
  ['Tải file Excel', 'Bảng công tháng', '📥 Excel bảng công, 📥 Excel phiếu lương, 📥 Excel mẫu cũ. Trên điện thoại bấm nút là hiện bảng chia sẻ: mở bằng Excel, gửi Zalo hoặc lưu vào máy'],
  ['Chốt công tháng', 'Bảng công tháng', 'Sau khi chốt không ai sửa được công, đơn, lịch tháng đó. Cần sửa thì Mở lại tháng'],
  ['Nhập lịch nghỉ lễ', 'Ngày lễ', 'Tải file thông báo (Word, Excel) hoặc dán chữ → bỏ tick ngày sai → Lưu. Hoặc thêm từng ngày ở cuối danh sách'],
  ['Duyệt trực lễ, chi tiền lễ', 'Ngày lễ', 'Giám đốc duyệt đề nghị trực lễ. Hết kỳ lễ: Giám đốc bấm Duyệt chi, kế toán chi xong bấm Đã chi'],
  ['Tạo tài khoản, đổi quyền', 'Nhân viên', 'Bấm ✏️ Sửa ở người đó → Tạo tài khoản / Đặt lại mật khẩu, đổi Vai trò, Người duyệt. App lưu ngay'],
  ['Cài đặt chung', 'Nhân viên, cuối trang', 'Bật, tắt thông báo cả công ty; mức lệch giờ làm; mức trả làm thêm giờ'],
]

export const QUY_UOC = [
  ['Chấm công và giờ làm', [
    ['Cách chấm công', 'Chụp ảnh thấy rõ mặt và nơi làm việc phía sau. App tự lấy vị trí và giờ', 'Mọi người'],
    ['Vị trí', 'Phải đứng trong bán kính 100 m quanh điểm làm việc (mọi điểm) và bật định vị. Ở ngoài 100 m thì phải chọn lý do, lượt đó quản lý duyệt tay, app không tự duyệt. Màn hình Chấm công, Công của tôi hiện nơi chấm và khoảng cách mỗi lần vào, ra', 'Mọi người'],
    ['Giờ chấm', 'Lấy theo giờ máy chủ. Ảnh chụp quá 3 phút không nhận', 'Mọi người'],
    ['Nơi chấm', 'Khi vào ca và xuống ca, tự bấm chọn nơi đang làm trong các điểm của công ty (8 điểm, có Lạng Sơn) (app tự chọn sẵn điểm gần nhất). Phải đứng trong bán kính 100 m của điểm đã chọn', 'Mọi người'],
    ['Giờ hành chính', '8:00 đến 17:30, nghỉ trưa 11:30 đến 13:30. Nghỉ Chủ nhật và chiều Thứ Bảy', 'Văn phòng, kế toán, chứng từ, quản lý cửa hàng, marketing'],
    ['Ca cửa hàng', 'Quản lý xếp lịch từng tuần. Nghỉ 1 ngày mỗi tháng', 'Nhân viên cửa hàng'],
    ['Tài xế', '7,5 giờ mỗi ngày, nghỉ Chủ nhật', 'Tài xế'],
    ['Trực OPS, depot', 'OPS trực 24/48, depot trực 48/48. Vào ca lúc nhận ca, ra ca lúc giao ca', 'OPS, depot'],
    ['Đi trễ, về sớm', 'Trừ vào giờ công theo từng phút', 'Nhân viên cửa hàng, tài xế'],
    ['Đi trễ, về sớm', 'Chỉ ghi nhận, không trừ công', 'Các bộ phận khác'],
  ]],
  ['Ngày công và tiền công', [
    ['Ngày công chuẩn', 'Số ngày theo lịch tháng trừ các ngày nghỉ quy ước của bộ phận', 'Mọi người'],
    ['Trực OPS, depot', 'Đủ công cả tháng nếu làm đúng lịch. Vắng 1 ca trừ 1 công (ca 24 giờ) hoặc 2 công (ca 48 giờ)', 'OPS, depot'],
    ['Tiền công tháng', 'Tổng thu nhập × ngày công thực tế ÷ ngày công chuẩn, cộng làm thêm giờ và tiền đi làm ngày lễ', 'Người chấm công'],
    ['Bảo hiểm, thuế', 'App chưa trừ. Kế toán tính riêng', 'Mọi người'],
    ['Chốt công tháng', 'Sau khi chốt, không sửa được công, đơn, lịch của tháng đó', 'Mọi người'],
  ]],
  ['Nghỉ phép, làm thêm giờ, ngày lễ', [
    ['Phép năm', '12 ngày mỗi năm, không cộng thêm theo thâm niên. Vào làm giữa năm tính theo số tháng còn lại', 'Mọi người'],
    ['Xin nghỉ', 'Cả ngày hoặc nửa ngày, trừ phép năm hoặc không lương. Đơn được duyệt mới tính', 'Mọi người'],
    ['Đi công tác', 'Báo lịch công tác trước khi đi, người duyệt đơn phép duyệt. Ngày công tác không cần chấm công, vẫn tính đủ công như đi làm, không trừ phép năm. Trên bảng công ghi CT', 'Mọi người'],
    ['Làm thêm giờ', 'Chỉ tính ngày có đơn tăng ca đã được duyệt. Trả 100% tiền một giờ mọi ngày', 'Người chấm công'],
    ['Ngày lễ nhà nước', 'Nghỉ vẫn hưởng lương', 'Mọi người'],
    ['Đi làm ngày lễ', 'Lương ngày lễ (1 công) cộng thêm 500.000 đ mỗi ngày. Tính khi Giám đốc duyệt trực lễ, hoặc có chấm công thật ngày lễ', 'Người đi làm ngày lễ'],
    ['Phân trực lễ', 'Trưởng bộ phận đề nghị, trả lời 3 câu kiểm tra, xác nhận, rồi Giám đốc duyệt', 'Trưởng bộ phận'],
    ['Chi tiền lễ', 'Hết kỳ lễ app lập danh sách 500.000 đ/ngày. Giám đốc duyệt, kế toán chi. Khoản đã chi không cộng lại vào lương cuối tháng', 'Người đi làm ngày lễ'],
  ]],
  ['Duyệt công, duyệt đơn, lịch ca', [
    ['Ai duyệt', 'Quản lý cửa hàng duyệt nhân viên cửa hàng mình. Quản lý chuỗi duyệt Ricca, marketing, tài xế. Trưởng bộ phận duyệt người trong bộ phận', 'Quản lý'],
    ['Không tự duyệt', 'Không ai tự duyệt công hay đơn của chính mình', 'Mọi người'],
    ['Tự duyệt sau 1 giờ', 'Quản lý chưa duyệt quá 1 giờ thì app tự duyệt lượt đủ điều kiện: có ảnh, đúng vị trí, đúng giờ, không về sớm. Lượt đi trễ, về sớm thì app nhắc quản lý', 'Mọi lượt chấm công'],
    ['Sửa giờ', 'Phải chọn lý do. App lưu tên người sửa', 'Quản lý'],
    ['Lịch ca tuần', 'Gửi chậm nhất 12:00 Chủ nhật. App nhắc chiều Thứ Bảy và sáng Chủ nhật', 'Trưởng bộ phận, quản lý'],
    ['Cân đối giờ làm', 'Lệch quá 20% so với trung bình nhóm thì app gợi ý chỉnh ca', 'Quản lý'],
  ]],
  ['Quyền xem và thông báo', [
    ['Xem lương mọi người', 'Chỉ Giám đốc và kế toán', 'Giám đốc, kế toán'],
    ['Xem tiền công của mình', 'Mỗi người chỉ thấy tiền công của chính mình', 'Mọi người'],
    ['Quản lý', 'Thấy công, ca, đơn của người mình quản lý, không thấy lương', 'Quản lý'],
    ['Nhắc chấm công', 'App nhắc trước giờ vào ca. Quá 30 phút chưa vào ca thì báo quản lý', 'Người đã bật thông báo'],
    ['Vinh danh', 'Ghi tên người đủ công cả tháng (⭐ nếu đúng giờ) và người tăng ca nhiều', 'Mọi người'],
    ['Cập nhật app', 'App tự tải bản mới mỗi lần mở lại', 'Mọi người'],
  ]],
]

