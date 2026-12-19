// Các ô chọn dùng chung: chọn giờ theo khung 15 phút, chọn file đính kèm, nút chọn một trong vài lựa chọn
import { sb } from '../supabase.js'

export const GIO = Array.from({ length: 96 }, (_, i) => String(Math.floor(i / 4)).padStart(2, '0') + ':' + String((i % 4) * 15).padStart(2, '0'))

export function GioChon({ id, value, onChange, from = '05:00', label }) {
  const list = GIO.filter(g => g >= from)
  if (value && !list.includes(value)) { list.push(value); list.sort() }
  return (
    <div>
      {label && <label htmlFor={id}>{label}</label>}
      <select id={id} value={value || ''} onChange={e => onChange(e.target.value)}>
        <option value="">--:--</option>
        {list.map(g => <option key={g} value={g}>{g}</option>)}
      </select>
    </div>
  )
}

// Nút bấm chọn một trong vài lựa chọn (thay cho ô gõ chữ)
export function NutChon({ value, onChange, options }) {
  return (
    <div className="seg" role="radiogroup">
      {options.map(([k, n]) => <button type="button" key={k} role="radio" aria-checked={value === k} className={value === k ? 'on' : ''} onClick={() => onChange(k)}>{n}</button>)}
    </div>
  )
}

// Chọn file đính kèm (ảnh chụp giấy tờ, PDF, Word). Trả về File, tải lên khi gửi đơn.
export function ChonFile({ file, onChange }) {
  return (
    <div>
      <label>Đính kèm (không bắt buộc)</label>
      <div className="row" style={{ margin: 0 }}>
        <label className="btn" style={{ display: 'inline-flex', alignItems: 'center', color: 'inherit', fontSize: 15, margin: 0 }}>
          {file ? 'Đổi file' : 'Chụp ảnh hoặc chọn file'}
          <input type="file" accept="image/*,.pdf,.doc,.docx" hidden onChange={e => onChange(e.target.files?.[0] || null)} />
        </label>
        {file && <span className="note">{file.name} <button type="button" className="btn" onClick={() => onChange(null)}>Bỏ</button></span>}
      </div>
    </div>
  )
}

export async function taiFile(me, file) {
  if (!file) return null
  if (file.size > 10 * 1024 * 1024) throw new Error('File quá 10 MB. Chụp ảnh nhỏ hơn hoặc chọn file khác.')
  const ten = file.name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').replace(/[^\w.-]+/g, '_').slice(-60)
  const path = `${me.id}/${Date.now()}-${ten}`
  const { error } = await sb.storage.from('don-dinh-kem').upload(path, file, { contentType: file.type || undefined })
  if (error) throw error
  return path
}

export async function moFile(path) {
  const { data, error } = await sb.storage.from('don-dinh-kem').createSignedUrl(path, 300)
  if (error) return alert('Không mở được file: ' + error.message)
  window.open(data.signedUrl, '_blank', 'noopener')
}

export const LY_DO_NGHI = ['Ốm, khám bệnh', 'Việc gia đình', 'Cưới, tang', 'Con ốm', 'Việc riêng', 'Khác']
export const LY_DO_CA = ['Bận việc riêng', 'Đổi ca với đồng nghiệp', 'Cửa hàng đông khách', 'Quản lý yêu cầu', 'Khác']
export const LY_DO_CONG_TAC = ['Gặp khách hàng', 'Làm việc với cảng, hãng tàu', 'Hỗ trợ chi nhánh, cửa hàng', 'Học, hội thảo', 'Khác']
export const NOI_CONG_TAC = ['Hà Nội', 'Hải Phòng', 'Đà Nẵng', 'Bình Dương', 'Đồng Nai', 'Vũng Tàu', 'Cần Thơ', 'Nước ngoài']
export const LY_DO_SUA = ['Quên chấm công', 'Điện thoại hỏng, hết pin', 'Đi công tác, làm bên ngoài', 'Lỗi định vị, lỗi app', 'Quản lý cho về sớm']

// Ô ngày nhỏ: thứ ở trên, ngày/tháng ở dưới (dùng trong các danh sách theo ngày)
export function NgayTag({ day, today }) {
  const d = new Date(day + 'T12:00:00+07:00')
  const wd = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'][d.getUTCDay()]
  return <span className={'ngay' + (day === today ? ' hn' : '') + (wd === 'CN' ? ' cn' : '')}><small>{day === today ? 'Hôm nay' : wd}</small><b>{day.slice(8, 10)}/{day.slice(5, 7)}</b></span>
}

// Lưu file Excel: trên điện thoại mở bảng chia sẻ (mở bằng Excel, Zalo, lưu vào Tệp); trên máy tính tải về
export async function luuFile(buf, name) {
  const type = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  const blob = new Blob([buf], { type })
  const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent))
  if (mobile && navigator.canShare) {
    const f = new File([blob], name, { type })
    if (navigator.canShare({ files: [f] })) {
      try { await navigator.share({ files: [f], title: name }); return } catch (e) { if (e.name === 'AbortError') return }
    }
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}
