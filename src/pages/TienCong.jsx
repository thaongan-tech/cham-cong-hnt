import { useEffect, useState } from 'react'
import { sb } from '../supabase.js'
import { todayVN, monthStart, vnd } from '../lib/time.js'

const ITEMS = [['base', 'Lương cơ bản'], ['trach_nhiem', 'Trách nhiệm'], ['an_trua', 'Ăn trưa'], ['dien_thoai', 'Điện thoại'], ['xang_xe', 'Xăng xe'], ['nha_o', 'Nhà ở'], ['ho_tro_them', 'Hỗ trợ thêm']]
const n = (x) => Number(x ?? 0).toLocaleString('vi-VN')

// Thẻ tiền công của tôi: chỉ thấy của chính mình
export default function TienCong({ me }) {
  const today = todayVN()
  const [month, setMonth] = useState(monthStart(today))
  const [t, setT] = useState(null)
  const [err, setErr] = useState('')

  useEffect(() => {
    setT(null); setErr('')
    sb.rpc('the_luong_cua_toi', { m: month }).then(({ data, error }) => { if (error) setErr(error.message); else setT(data?.[0] || data) })
  }, [month])

  const Row = ({ k, v, b }) => <li style={b ? { fontWeight: 700 } : null}><span>{k}</span><span style={{ whiteSpace: 'nowrap' }}>{v}</span></li>
  const shift = ['ca_7', 'ca_8', 'tai_xe'].includes(me.kieu)

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <div className="row" style={{ margin: 0 }}>
        <div><label htmlFor="tm">Tháng</label><input id="tm" type="month" value={month.slice(0, 7)} max={today.slice(0, 7)} onChange={e => e.target.value && setMonth(e.target.value + '-01')} /></div>
      </div>
      {err && <p className="err">{err}</p>}
      {!t && !err && <p className="note">Đang tải…</p>}
      {t && !t.co_muc_luong && <p className="note">Chưa có mức lương của bạn trong app. Hỏi phòng kế toán.</p>}
      {t && t.co_muc_luong && (
        <div className="panel">
          <h2>Tiền công tháng {month.slice(5, 7)}/{month.slice(0, 4)}</h2>
          <div className="kpis">
            <div className="kpi"><b>{vnd(t.luong)}</b><span>Tạm tính{month === monthStart(today) ? ' tới hôm nay' : ''}</span></div>
            <div className="kpi"><b>{n(t.cong)}/{n(t.chuan)}</b><span>Ngày công / công chuẩn</span></div>
          </div>
          <ul className="hist">
            {ITEMS.filter(([k]) => Number(t[k])).map(([k, l]) => <Row key={k} k={l} v={vnd(t[k])} />)}
            <Row k="Tổng thu nhập cả tháng" v={vnd(t.tong_thu_nhap)} b />
            {shift && <Row k="Tổng giờ làm" v={n(t.gio_lam) + ' giờ'} />}
            {t.phut_tre > 0 && <Row k={me.deduct_late ? 'Phút trễ / về sớm (đã trừ vào công)' : 'Phút trễ / về sớm (chỉ ghi nhận)'} v={t.phut_tre + ' phút'} />}
            <Row k={`Lương theo công (${n(t.tong_thu_nhap)} × ${n(Number(t.cong) - Number(t.cong_lt || 0))} ÷ ${n(t.chuan)})`} v={vnd(Number(t.luong) - Number(t.truc_le) - Number(t.tien_lt || 0))} />
            {Number(t.gio_lt) > 0 && <Row k={`Làm thêm giờ (${n(t.gio_lt)} giờ, đơn tăng ca đã duyệt)`} v={vnd(t.tien_lt)} />}
            {Number(t.truc_le) > 0 && <Row k="Đi làm ngày lễ (+500.000 đ/ngày)" v={vnd(t.truc_le)} />}
            <Row k="TIỀN CÔNG TẠM TÍNH" v={vnd(t.luong)} b />
          </ul>
          <p className="note" style={{ marginBottom: 0 }}>Chưa trừ bảo hiểm và thuế. Số chính thức do kế toán chốt cuối tháng.</p>
        </div>
      )}
    </div>
  )
}
