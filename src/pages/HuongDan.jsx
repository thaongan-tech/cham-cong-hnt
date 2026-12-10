import { useState } from 'react'

// Hướng dẫn sử dụng + quy ước của app. Ai đăng nhập cũng xem; phần quản lý, văn phòng chỉ hiện cho đúng vai trò.
const QL = ['quan_ly_cua_hang', 'quan_ly_chuoi', 'truong_bo_phan', 'ke_toan', 'giam_doc']
const VP = ['ke_toan', 'giam_doc']

const BAT_DAU = [
  ['Mở app', 'Vào cham-cong-hnt.thaongan.workers.dev bằng Chrome hoặc Safari trên điện thoại'],
  ['Đăng nhập', 'Gõ số điện thoại và mật khẩu kế toán cấp. Lần đầu nên đổi mật khẩu: ở màn hình đăng nhập bấm Đổi mật khẩu. Quên mật khẩu thì báo kế toán đặt lại'],
  ['Đưa ra màn hình chính', 'iPhone: nút Chia sẻ → Thêm vào MH chính. Android: dấu ba chấm → Thêm vào màn hình chính. Lần sau bấm biểu tượng là vào'],
  ['Bật thông báo', 'Mục Công của tôi → Bật nhắc chấm công → Cho phép. App sẽ nhắc trước giờ vào ca'],
  ['Tìm các mục', 'Điện thoại: bấm nút ☰ Menu ở góc trên. Máy tính: danh sách bên trái'],
]

const NHAN_VIEN = [
  ['Vào ca', 'Chấm công', 'Đứng tại nơi làm, bấm Chụp ảnh và vào ca. Chụp thấy rõ mặt và chỗ làm phía sau'],
  ['Ra ca', 'Chấm công', 'Bấm Chụp ảnh và ra ca, chụp như lúc vào'],
  ['Xem công', 'Công của tôi', 'Ô trên cùng: công tháng, công chuẩn, phép năm còn lại. Bên dưới: giờ vào, giờ ra từng ngày'],
  ['Xin nghỉ phép', 'Công của tôi', 'Bấm Xin nghỉ phép → chọn cả ngày hay nửa ngày, ngày nghỉ, loại phép, lý do → chụp giấy tờ nếu có → Gửi đơn'],
  ['Xin đổi ca, tăng ca', 'Công của tôi', 'Bấm Xin đổi ca / tăng ca → chọn ngày, ca hoặc giờ, lý do → Gửi yêu cầu'],
  ['Huỷ đơn', 'Công của tôi', 'Phần Đơn của tôi, đơn còn Chờ duyệt → bấm Huỷ'],
  ['Xem lịch làm', 'Lịch làm', 'Lịch 2 tuần: giờ ca, nơi làm, ngày nghỉ, ngày lễ'],
  ['Xem ngày lễ', 'Ngày lễ', 'Các ngày lễ trong năm. Ai được phân trực thấy chữ Bạn trực ngày này'],
  ['Xem tiền công', 'Tiền công', 'Chọn tháng: các khoản thu nhập, ngày công, làm thêm, tiền lễ. Chỉ thấy của chính mình'],
  ['Xem vinh danh', 'Vinh danh', 'Người làm đủ công cả tháng và người tăng ca nhiều'],
]

const QUAN_LY = [
  ['Xem hôm nay ai đi làm', 'Tổng quan', 'Ai đã vào ca, đi trễ, quá giờ chưa vào, nghỉ phép. Tự cập nhật mỗi phút'],
  ['Duyệt đơn nghỉ, đổi ca', 'Duyệt đơn', 'Xem lý do, file đính kèm, phép còn lại → Duyệt hoặc Từ chối'],
  ['Duyệt công hằng ngày', 'Duyệt công', 'Xem ảnh, giờ → Duyệt vào ca, Duyệt xuống ca, hoặc Duyệt tất cả'],
  ['Sửa giờ khi quên chấm', 'Duyệt công', 'Bấm Sửa → chọn giờ đúng, chọn lý do → Lưu. App lưu tên người sửa'],
  ['Xếp ca tuần tới', 'Xếp ca', 'Bấm từng ô chọn ca, OFF hoặc Giờ khác → Lưu lịch → Gửi lịch tuần (hạn 12:00 Chủ nhật), trả lời câu kiểm tra rồi xác nhận'],
  ['Cân đối giờ làm', 'Xếp ca, Tổng quan', 'Ai lệch nhiều giờ so với cả nhóm, app tô cam và gợi ý chuyển ca'],
  ['Phân trực ngày lễ', 'Ngày lễ', 'Bấm Đăng ký trực → tick người đi làm → Gửi đề nghị cho Giám đốc → trả lời 3 câu → Xác nhận'],
]

const VAN_PHONG = [
  ['Xem công, lương cả tháng', 'Bảng công tháng', 'Chọn tháng. Bấm tên từng người để xem phiếu lương và công từng ngày ngay trên điện thoại'],
  ['Tải file Excel', 'Bảng công tháng', '📥 Excel bảng công, 📥 Excel phiếu lương, 📥 Excel mẫu cũ. Trên điện thoại bấm nút là hiện bảng chia sẻ: mở bằng Excel, gửi Zalo hoặc lưu vào máy'],
  ['Chốt công tháng', 'Bảng công tháng', 'Sau khi chốt không ai sửa được công, đơn, lịch tháng đó. Cần sửa thì Mở lại tháng'],
  ['Nhập lịch nghỉ lễ', 'Ngày lễ', 'Tải file thông báo (Word, Excel) hoặc dán chữ → bỏ tick ngày sai → Lưu. Hoặc thêm từng ngày ở cuối danh sách'],
  ['Duyệt trực lễ, chi tiền lễ', 'Ngày lễ', 'Giám đốc duyệt đề nghị trực lễ. Hết kỳ lễ: Giám đốc bấm Duyệt chi, kế toán chi xong bấm Đã chi'],
  ['Tạo tài khoản, đổi quyền', 'Nhân viên', 'Bấm ✏️ Sửa ở người đó → Tạo tài khoản / Đặt lại mật khẩu, đổi Vai trò, Người duyệt. App lưu ngay'],
  ['Cài đặt chung', 'Nhân viên, cuối trang', 'Bật, tắt thông báo cả công ty; mức lệch giờ làm; mức trả làm thêm giờ'],
]

const QUY_UOC = [
  ['Chấm công và giờ làm', [
    ['Cách chấm công', 'Chụp ảnh thấy rõ mặt và nơi làm việc phía sau. App tự lấy vị trí và giờ', 'Mọi người'],
    ['Vị trí', 'Phải đứng trong bán kính điểm làm việc (thường 100 m, Phú Nhuận 200 m) và bật định vị', 'Mọi người'],
    ['Giờ chấm', 'Lấy theo giờ máy chủ. Ảnh chụp quá 3 phút không nhận', 'Mọi người'],
    ['Nơi chấm', 'Văn phòng: trụ sở 153/1B Nguyễn Thượng Hiền. Marketing, quản lý chuỗi: Ricca hoặc bất kỳ cửa hàng. OPS, depot: tại depot', 'Theo bộ phận'],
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

function Bang({ cot, rows }) {
  return (
    <table className="stack hd-bang">
      <thead><tr>{cot.map(c => <th key={c}>{c}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i}>{r.map((x, j) => <td key={j} data-l={cot[j]}>{j === 0 ? <b>{x}</b> : x}</td>)}</tr>)}</tbody>
    </table>
  )
}

function Muc({ id, mo, setMo, tieuDe, children }) {
  const open = mo === id
  return (
    <details className="panel" open={open} onToggle={e => { if (e.target.open !== open) setMo(e.target.open ? id : null) }}>
      <summary><b style={{ fontSize: 17 }}>{tieuDe}</b></summary>
      {children}
    </details>
  )
}

export default function HuongDan({ me }) {
  const [mo, setMo] = useState(new URLSearchParams(location.search).get('mo') || 'bd')
  const ql = QL.includes(me.role), vp = VP.includes(me.role)
  return (
    <div className="hd-wrap" style={{ display: 'grid', gap: 14 }}>
      <p className="note" style={{ margin: 0 }}>Bấm vào từng phần để mở. Phần quy ước áp dụng cho toàn công ty.</p>
      <Muc id="bd" mo={mo} setMo={setMo} tieuDe="🚀 Bắt đầu">
        <ol className="hd-buoc">{BAT_DAU.map(([a, b]) => <li key={a}><b>{a}</b><br /><span>{b}</span></li>)}</ol>
      </Muc>
      <Muc id="nv" mo={mo} setMo={setMo} tieuDe="🙋 Việc của mọi người">
        <Bang cot={['Muốn làm gì', 'Vào mục', 'Làm thế nào']} rows={NHAN_VIEN} />
      </Muc>
      {ql && <Muc id="ql" mo={mo} setMo={setMo} tieuDe="🧭 Việc của quản lý">
        <p className="note">Quản lý thấy và duyệt công, ca, đơn của người mình quản lý, không thấy lương của họ.</p>
        <Bang cot={['Muốn làm gì', 'Vào mục', 'Làm thế nào']} rows={QUAN_LY} />
      </Muc>}
      {vp && <Muc id="vp" mo={mo} setMo={setMo} tieuDe="🗂️ Việc của kế toán, Giám đốc">
        <Bang cot={['Muốn làm gì', 'Vào mục', 'Làm thế nào']} rows={VAN_PHONG} />
      </Muc>}
      {QUY_UOC.map(([t, rows], i) => (
        <Muc key={t} id={'q' + i} mo={mo} setMo={setMo} tieuDe={'📏 Quy ước: ' + t}>
          <Bang cot={['Nội dung', 'Quy ước', 'Áp dụng cho']} rows={rows} />
        </Muc>
      ))}
      <p className="note">Có thắc mắc về quy ước, hỏi quản lý trực tiếp hoặc kế toán.</p>
    </div>
  )
}
