import { useEffect, useState } from 'react'
import { sb } from '../supabase.js'
import { hhmm, dmy, weekday, todayVN, addDays } from '../lib/time.js'
import { moFile } from '../lib/ui.jsx'

const LOAI = { phep_co_luong: 'Nghỉ phép cả ngày', nua_ngay_co_luong: 'Nghỉ phép nửa ngày', khong_luong: 'Nghỉ không lương', nua_ngay_khong_luong: 'Nửa ngày không lương' }

// Duyệt đơn nghỉ phép và yêu cầu đổi ca / tăng ca của người mình quản lý
export default function DuyetDon({ me }) {
  const [leaves, setLeaves] = useState([])
  const [reqs, setReqs] = useState([])
  const [trips, setTrips] = useState([])
  const [tripsXong, setTripsXong] = useState([])
  const [offs, setOffs] = useState([])
  const [names, setNames] = useState({})
  const [left, setLeft] = useState({})
  const [daXuLy, setDaXuLy] = useState([])
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false)

  async function load() {
    setErr('')
    const tu = addDays(todayVN(), -30)
    const [l, r, e, dl, dr, ct, ctx, of] = await Promise.all([
      sb.from('leaves').select('*').eq('status', 'cho_duyet').neq('employee_id', me.id).order('day'),
      sb.from('shift_requests').select('*').eq('status', 'cho_duyet').neq('employee_id', me.id).order('work_date'),
      sb.from('employees').select('id,full_name,main_site'),
      sb.from('leaves').select('*').neq('status', 'cho_duyet').gte('day', tu).order('day', { ascending: false }).limit(300),
      sb.from('shift_requests').select('*').neq('status', 'cho_duyet').gte('work_date', tu).order('work_date', { ascending: false }).limit(100),
      sb.from('cong_tac').select('*').eq('status', 'cho_duyet').neq('employee_id', me.id).order('tu'),
      sb.from('cong_tac').select('*').neq('status', 'cho_duyet').gte('den', tu).order('tu', { ascending: false }).limit(100),
      sb.from('dang_ky_off').select('*').eq('status', 'cho_duyet').neq('employee_id', me.id).order('ngay_off'),
    ])
    if (l.error) return setErr(l.error.message)
    setLeaves(l.data || []); setReqs(r.data || []); setTrips(ct.data || []); setTripsXong(ctx.data || []); setOffs(of.data || [])
    setNames(Object.fromEntries((e.data || []).map(x => [x.id, x])))
    // Đơn đã xử lý: gom ngày nghỉ liền nhau của cùng người, cùng loại, cùng trạng thái
    const gs = []
    for (const x of [...(dl.data || [])].sort((a, b) => a.employee_id.localeCompare(b.employee_id) || a.day.localeCompare(b.day))) {
      const g = gs[gs.length - 1]
      if (g && g.t === 'l' && g.emp === x.employee_id && g.loai === x.loai && g.status === x.status && new Date(x.day) - new Date(g.to) === 864e5) { g.to = x.day; g.n++ }
      else gs.push({ t: 'l', id: 'l' + x.id, emp: x.employee_id, loai: x.loai, status: x.status, from: x.day, to: x.day, n: 1, buoi: x.buoi, note: x.note, file: x.dinh_kem })
    }
    for (const x of dr.data || []) gs.push({ t: 'r', id: 'r' + x.id, emp: x.employee_id, kind: x.kind, status: x.status, from: x.work_date, s: x.start_at, e: x.end_at, note: x.reason, file: x.dinh_kem })
    setDaXuLy(gs.sort((a, b) => b.from.localeCompare(a.from)))
    const ids = [...new Set((l.data || []).map(x => x.employee_id))]
    const y = new Date().getFullYear()
    const res = await Promise.all(ids.map(id => sb.rpc('phep_nam', { emp: id, y })))
    setLeft(Object.fromEntries(ids.map((id, i) => { const d = res[i].data; return [id, (Array.isArray(d) ? d[0] : d)?.con_lai] })))
  }
  useEffect(() => { load() }, [])

  async function leave(ids, ok) {
    setBusy(true)
    const { error } = await sb.from('leaves').update({ status: ok ? 'da_duyet' : 'tu_choi', approved_by: me.id }).in('id', ids)
    setBusy(false); if (error) setErr(error.message); else load()
  }
  async function trip(id, hd) {
    if (hd === 'huy' && !window.confirm('Huỷ lịch công tác này? Những ngày chưa chấm công sẽ không còn được tính công.')) return
    setBusy(true)
    const { error } = await sb.rpc('duyet_cong_tac', { cid: id, hanh_dong: hd })
    setBusy(false); if (error) setErr(error.message); else load()
  }
  async function off(id, ok) {
    setBusy(true)
    const { error } = await sb.rpc('duyet_off', { oid: id, dong_y: ok })
    setBusy(false); if (error) setErr(error.message); else load()
  }
  async function shift(id, ok) {
    setBusy(true)
    const { error } = await sb.rpc('duyet_yeu_cau_ca', { req: id, dong_y: ok })
    setBusy(false); if (error) setErr(error.message); else load()
  }

  // Gom các ngày nghỉ liền nhau của cùng một người thành một đơn
  const groups = []
  for (const l of [...leaves].sort((a, b) => a.employee_id.localeCompare(b.employee_id) || a.day.localeCompare(b.day))) {
    const g = groups[groups.length - 1]
    if (g && g.emp === l.employee_id && g.loai === l.loai && g.file === l.dinh_kem && new Date(l.day) - new Date(g.to) === 864e5) { g.to = l.day; g.ids.push(l.id) }
    else groups.push({ emp: l.employee_id, loai: l.loai, from: l.day, to: l.day, ids: [l.id], note: l.note, buoi: l.buoi, file: l.dinh_kem })
  }
  const nm = (id) => names[id]?.full_name || '…'

  return (
    <div style={{ display: 'grid', gap: 20 }}>
      {err && <p className="err">{err}</p>}
      <div className="panel">
        <h2>Đơn nghỉ phép chờ duyệt ({groups.length})</h2>
        {groups.length === 0 && <p className="note">Không có đơn nào.</p>}
        <ul className="hist">
          {groups.map(g => (
            <li key={g.ids[0]} className="req">
              <span><b>{nm(g.emp)}</b><br />{LOAI[g.loai]}{g.buoi ? (g.buoi === 'sang' ? ' (buổi sáng)' : ' (buổi chiều)') : ''}: {weekday(g.from)} {dmy(g.from)}{g.to !== g.from && <> đến {weekday(g.to)} {dmy(g.to)} ({g.ids.length} ngày)</>}
                {g.note && <><br /><span className="note">Lý do: {g.note}</span></>}
                {g.file && <><br /><button className="btn sm" onClick={() => moFile(g.file)}>📎 Xem file đính kèm</button></>}
                {left[g.emp] != null && <><br /><span className={Number(left[g.emp]) < g.ids.length && g.loai.includes('co_luong') ? 'late' : 'note'}>Phép năm còn {Number(left[g.emp])} ngày</span></>}</span>
              <span className="acts">
                <button className="btn pri" disabled={busy} onClick={() => leave(g.ids, true)}>Duyệt</button>
                <button className="btn" disabled={busy} onClick={() => leave(g.ids, false)}>Từ chối</button>
              </span>
            </li>
          ))}
        </ul>
      </div>
      {offs.length > 0 && <div className="panel">
        <h2>🗓️ Ngày Off của quản lý chờ duyệt ({offs.length})</h2>
        <ul className="hist">
          {offs.map(o => (
            <li key={o.id} className="req">
              <span><b>{nm(o.employee_id)}</b><br />Nghỉ <b>{weekday(o.ngay_off)} {dmy(o.ngay_off)}</b>{o.lam_thay ? <>, đi làm thay {weekday(o.lam_thay)} {dmy(o.lam_thay)}</> : <> (không làm thay, ngày này không tính công)</>}
                {o.note && <><br /><span className="note">Ghi chú: {o.note}</span></>}</span>
              <span className="acts">
                <button className="btn pri" disabled={busy} onClick={() => off(o.id, true)}>Duyệt</button>
                <button className="btn" disabled={busy} onClick={() => off(o.id, false)}>Từ chối</button>
              </span>
            </li>
          ))}
        </ul>
        <p className="note">Duyệt xong, lịch của quản lý tự đổi: ngày nghỉ ghi OFF, ngày làm thay ghi 8:00–17:30.</p>
      </div>}
      <div className="panel">
        <h2>🧳 Lịch công tác chờ duyệt ({trips.length})</h2>
        {trips.length === 0 && <p className="note">Không có lịch nào.</p>}
        <ul className="hist">
          {trips.map(t => (
            <li key={t.id} className="req">
              <span><b>{nm(t.employee_id)}</b><br />Đi <b>{t.noi_den}</b>: {weekday(t.tu)} {dmy(t.tu)}{t.den !== t.tu && <> đến {weekday(t.den)} {dmy(t.den)} ({(new Date(t.den) - new Date(t.tu)) / 864e5 + 1} ngày)</>}
                {t.ly_do && <><br /><span className="note">Lý do: {[t.ly_do, t.note].filter(Boolean).join(': ')}</span></>}
                {t.dinh_kem && <><br /><button className="btn sm" onClick={() => moFile(t.dinh_kem)}>📎 Xem file đính kèm</button></>}</span>
              <span className="acts">
                <button className="btn pri" disabled={busy} onClick={() => trip(t.id, 'duyet')}>Duyệt</button>
                <button className="btn" disabled={busy} onClick={() => trip(t.id, 'tu_choi')}>Từ chối</button>
              </span>
            </li>
          ))}
        </ul>
        <p className="note">Duyệt xong, những ngày đi công tác (ngày có ca) được tính đủ công, người đó không cần chấm công và không bị nhắc.</p>
      </div>
      <div className="panel">
        <h2>Đổi ca, tăng ca chờ duyệt ({reqs.length})</h2>
        {reqs.length === 0 && <p className="note">Không có yêu cầu nào.</p>}
        <ul className="hist">
          {reqs.map(r => (
            <li key={r.id} className="req">
              <span><b>{nm(r.employee_id)}</b><br />{r.kind === 'tang_ca' ? 'Tăng ca' : 'Đổi ca'} {weekday(r.work_date)} {dmy(r.work_date)}: <b className="t">{hhmm(r.start_at)}–{hhmm(r.end_at)}</b>
                {r.reason && <><br /><span className="note">Lý do: {r.reason}</span></>}
                {r.dinh_kem && <><br /><button className="btn sm" onClick={() => moFile(r.dinh_kem)}>📎 Xem file đính kèm</button></>}</span>
              <span className="acts">
                <button className="btn pri" disabled={busy} onClick={() => shift(r.id, true)}>Duyệt</button>
                <button className="btn" disabled={busy} onClick={() => shift(r.id, false)}>Từ chối</button>
              </span>
            </li>
          ))}
        </ul>
        <p className="note">Duyệt xong, lịch ca ngày đó đổi theo giờ xin và công được tính lại.</p>
      </div>
      <div className="panel">
        <h2>Đơn đã duyệt, từ chối (30 ngày gần đây và sắp tới)</h2>
        {daXuLy.length === 0 && tripsXong.length === 0 && <p className="note">Chưa có đơn nào.</p>}
        <ul className="hist">
          {tripsXong.map(t => (
            <li key={'t' + t.id} style={{ flexWrap: 'wrap' }}>
              <span><b>{nm(t.employee_id)}</b><br />🧳 Công tác {t.noi_den}: {weekday(t.tu)} {dmy(t.tu)}{t.den !== t.tu && <> đến {weekday(t.den)} {dmy(t.den)}</>}
                {t.note && <><br /><span className="note">{t.note}</span></>}</span>
              <span className="acts">
                <span className={'chip ' + (t.status === 'da_duyet' ? 'ok' : 'bad')}>{t.status === 'da_duyet' ? 'Đã duyệt' : 'Từ chối / huỷ'}</span>
                {t.status === 'da_duyet' && t.employee_id !== me.id && <button className="btn sm" disabled={busy} onClick={() => trip(t.id, 'huy')}>Huỷ công tác</button>}
              </span>
            </li>
          ))}
          {daXuLy.map(g => (
            <li key={g.id} style={{ flexWrap: 'wrap' }}>
              <span><b>{nm(g.emp)}</b><br />
                {g.t === 'l'
                  ? <>{LOAI[g.loai]}{g.buoi ? (g.buoi === 'sang' ? ' (sáng)' : ' (chiều)') : ''}: {weekday(g.from)} {dmy(g.from)}{g.to !== g.from && <> đến {weekday(g.to)} {dmy(g.to)} ({g.n} ngày)</>}</>
                  : <>{g.kind === 'tang_ca' ? 'Tăng ca' : 'Đổi ca'} {weekday(g.from)} {dmy(g.from)}: {hhmm(g.s)}–{hhmm(g.e)}</>}
                {g.note && <><br /><span className="note">Lý do: {g.note}</span></>}
                {g.file && <> <button className="btn" onClick={() => moFile(g.file)}>📎 File</button></>}</span>
              <span className={'chip ' + (g.status === 'da_duyet' ? 'ok' : 'bad')}>{g.status === 'da_duyet' ? 'Đã duyệt' : 'Từ chối'}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
