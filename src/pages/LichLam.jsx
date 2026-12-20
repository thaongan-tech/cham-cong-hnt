import { useEffect, useState } from 'react'
import { sb } from '../supabase.js'
import { todayVN, addDays, dmy, weekday, hhmm, mondayOf } from '../lib/time.js'
import { NgayTag } from '../lib/ui.jsx'

// Lịch làm của tôi: tuần này và tuần sau (giờ ca, nơi làm, ngày nghỉ, ngày lễ)
const NGHI = { phep_co_luong: 'Nghỉ phép', nua_ngay_co_luong: 'Phép nửa ngày', khong_luong: 'Nghỉ không lương', nua_ngay_khong_luong: 'Nửa ngày không lương' }

export default function LichLam({ me }) {
  const today = todayVN()
  const [from, setFrom] = useState(mondayOf(today))
  const [rows, setRows] = useState(null)
  const [sites, setSites] = useState({})
  const [err, setErr] = useState('')
  const [nghi, setNghi] = useState({})
  const [trips, setTrips] = useState([])
  const [ca2, setCa2] = useState({})
  const to = addDays(from, 13)

  useEffect(() => { sb.from('sites').select('code,name').then(({ data }) => setSites(Object.fromEntries((data || []).map(s => [s.code, s.name])))) }, [])
  useEffect(() => {
    setRows(null); setErr('')
    sb.rpc('lich_cua_toi', { d1: from, d2: to }).then(({ data, error }) => { if (error) setErr(error.message); else setRows(data || []) })
    sb.from('leaves').select('day,loai,status,buoi').eq('employee_id', me.id).gte('day', from).lte('day', to).neq('status', 'tu_choi')
      .then(({ data }) => setNghi(Object.fromEntries((data || []).map(l => [l.day, l]))))
    sb.from('cong_tac').select('tu,den,noi_den,status').eq('employee_id', me.id).lte('tu', to).gte('den', from).neq('status', 'tu_choi')
      .then(({ data }) => setTrips(data || []))
    sb.rpc('lich_ca_2', { d1: from, d2: to }).then(({ data }) => setCa2(Object.fromEntries((data || []).map(x => [x.day, x]))))
  }, [from])

  return (
    <div className="panel">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h2 style={{ margin: 0 }}>Lịch làm {dmy(from)} – {dmy(to)}</h2>
        <div className="row" style={{ margin: 0 }}>
          <button className="btn" onClick={() => setFrom(addDays(from, -14))}>‹ Trước</button>
          <button className="btn" onClick={() => setFrom(mondayOf(today))}>Hôm nay</button>
          <button className="btn" onClick={() => setFrom(addDays(from, 14))}>Sau ›</button>
        </div>
      </div>
      {err && <p className="err">{err}</p>}
      {!rows && !err && <p className="note">Đang tải…</p>}
      <ul className="hist">
        {(rows || []).map(r => (
          <li key={r.day} className={r.day === today ? 'hn-row' : ''}>
            <NgayTag day={r.day} today={today} />
            <span style={{ textAlign: 'right', flex: 1 }}>
              {(() => { const t = trips.find(x => x.tu <= r.day && r.day <= x.den); return t && <><span className={'chip ' + (t.status === 'da_duyet' ? 'ct' : 'wait')}>🧳 Công tác {t.noi_den} · {t.status === 'da_duyet' ? 'không cần chấm công' : 'chờ duyệt'}</span><br /></> })()}
              {nghi[r.day] && <><span className={nghi[r.day].status === 'da_duyet' ? 'chip ok' : 'chip wait'}>
                {NGHI[nghi[r.day].loai]}{nghi[r.day].buoi ? (nghi[r.day].buoi === 'sang' ? ' sáng' : ' chiều') : ''} · {nghi[r.day].status === 'da_duyet' ? 'đã duyệt' : 'chờ duyệt'}</span><br /></>}
              {r.off
                ? <span className={r.le ? 'chip ok' : 'chip wait'}>{r.le ? 'Nghỉ lễ: ' + r.le : 'Nghỉ'}</span>
                : ca2[r.day] ? <>{ca2[r.day].s1 && <>🏪 {hhmm(ca2[r.day].s1)}–{hhmm(ca2[r.day].e1)} <span className="note">{sites[r.site] || r.site}</span><br /></>}
                  🚚 {ca2[r.day].viec} {hhmm(ca2[r.day].s)}–{hhmm(ca2[r.day].e)} <span className="note">{sites[ca2[r.day].site] || ca2[r.day].site}</span></>
                : <>{hhmm(r.s)}–{hhmm(r.e)}<br /><span className="note">{sites[r.site] || r.site}{r.le ? ' · ' + r.le : ''}</span></>}
            </span>
          </li>
        ))}
      </ul>
      <p className="note" style={{ marginBottom: 0 }}>Lịch do quản lý xếp. Muốn đổi giờ, vào “Công của tôi” bấm “Xin đổi ca / tăng ca”.</p>
    </div>
  )
}
