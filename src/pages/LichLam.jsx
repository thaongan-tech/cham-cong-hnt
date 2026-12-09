import { useEffect, useState } from 'react'
import { sb } from '../supabase.js'
import { todayVN, addDays, dmy, weekday, hhmm, mondayOf } from '../lib/time.js'

// Lịch làm của tôi: tuần này và tuần sau (giờ ca, nơi làm, ngày nghỉ, ngày lễ)
export default function LichLam() {
  const today = todayVN()
  const [from, setFrom] = useState(mondayOf(today))
  const [rows, setRows] = useState(null)
  const [sites, setSites] = useState({})
  const [err, setErr] = useState('')
  const to = addDays(from, 13)

  useEffect(() => { sb.from('sites').select('code,name').then(({ data }) => setSites(Object.fromEntries((data || []).map(s => [s.code, s.name])))) }, [])
  useEffect(() => {
    setRows(null); setErr('')
    sb.rpc('lich_cua_toi', { d1: from, d2: to }).then(({ data, error }) => { if (error) setErr(error.message); else setRows(data || []) })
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
          <li key={r.day} style={r.day === today ? { fontWeight: 700 } : null}>
            <span>{weekday(r.day)} {dmy(r.day)}{r.day === today ? ' · hôm nay' : ''}</span>
            <span style={{ textAlign: 'right' }}>
              {r.off
                ? <span className={r.le ? 'chip ok' : 'chip wait'}>{r.le ? 'Nghỉ lễ: ' + r.le : 'Nghỉ'}</span>
                : <>{hhmm(r.s)}–{hhmm(r.e)}<br /><span className="note">{sites[r.site] || r.site}{r.le ? ' · ' + r.le : ''}</span></>}
            </span>
          </li>
        ))}
      </ul>
      <p className="note" style={{ marginBottom: 0 }}>Lịch do quản lý xếp. Muốn đổi giờ, vào “Công của tôi” bấm “Xin đổi ca / tăng ca”.</p>
    </div>
  )
}
