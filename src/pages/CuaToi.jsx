import { useEffect, useState } from 'react'
import { sb } from '../supabase.js'
import { hhmm, todayVN, addDays, dmy, weekday, monthStart, daysInMonth, vnISO } from '../lib/time.js'
import NhacChamCong from '../NhacChamCong.jsx'

const LOAI = { phep_co_luong: 'Nghỉ phép cả ngày', nua_ngay_co_luong: 'Nghỉ phép nửa ngày', khong_luong: 'Nghỉ không lương', nua_ngay_khong_luong: 'Nửa ngày không lương' }
const TT = { cho_duyet: ['Chờ duyệt', 'wait'], da_duyet: ['Đã duyệt', 'ok'], tu_choi: ['Từ chối', 'bad'] }
const Chip = ({ s }) => <span className={'chip ' + TT[s][1]}>{TT[s][0]}</span>

// Công của tôi + xin nghỉ phép + xin đổi ca / tăng ca
export default function CuaToi({ me }) {
  const today = todayVN()
  const [month, setMonth] = useState(monthStart(today))
  const [days, setDays] = useState([])
  const [sum, setSum] = useState(null)
  const [leaves, setLeaves] = useState([])
  const [reqs, setReqs] = useState([])
  const [form, setForm] = useState(null)
  const [err, setErr] = useState(''); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false)
  const last = addDays(month, daysInMonth(month) - 1)
  const y = Number(today.slice(0, 4))

  async function load() {
    setErr('')
    const [a, c, ch, p, l, r] = await Promise.all([
      sb.from('attendance_days').select('*').eq('employee_id', me.id).gte('work_date', month).lte('work_date', last).order('work_date', { ascending: false }),
      sb.rpc('cong_thang', { emp: me.id, m: month }),
      sb.rpc('cong_chuan', { emp: me.id, m: month }),
      sb.rpc('phep_nam', { emp: me.id, y }),
      sb.from('leaves').select('*').eq('employee_id', me.id).gte('day', `${y}-01-01`).order('day', { ascending: false }),
      sb.from('shift_requests').select('*').eq('employee_id', me.id).order('work_date', { ascending: false }).limit(20),
    ])
    setDays(a.data || []); setLeaves(l.data || []); setReqs(r.data || [])
    setSum({ cong: c.data, chuan: ch.data, phep: p.data?.[0] || p.data })
  }
  useEffect(() => { load() }, [month])

  async function sendLeave() {
    const { from, to, loai, note } = form
    if (!from || !to || to < from) return setErr('Chọn ngày bắt đầu và ngày kết thúc.')
    const rows = []; for (let d = from; d <= to; d = addDays(d, 1)) rows.push({ employee_id: me.id, day: d, loai, note: note || null })
    if (rows.length > 31) return setErr('Mỗi đơn tối đa 31 ngày.')
    setBusy(true); setErr('')
    const { error } = await sb.from('leaves').insert(rows)
    setBusy(false)
    if (error) return setErr(error.code === '23505' ? 'Có ngày đã xin nghỉ rồi.' : error.message)
    setForm(null); setMsg('Đã gửi đơn nghỉ. Quản lý sẽ duyệt.'); load()
  }
  async function sendShift() {
    const { date, kind, s, e, reason } = form
    if (!date || !s || !e) return setErr('Chọn ngày, giờ bắt đầu và giờ kết thúc.')
    if (!reason?.trim()) return setErr('Ghi lý do giúp quản lý duyệt nhanh hơn.')
    setBusy(true); setErr('')
    const { error } = await sb.from('shift_requests').insert({
      employee_id: me.id, work_date: date, kind, site: me.main_site, reason,
      start_at: vnISO(date, s), end_at: vnISO(e <= s ? addDays(date, 1) : date, e),
    })
    setBusy(false)
    if (error) return setErr(error.message)
    setForm(null); setMsg('Đã gửi yêu cầu. Quản lý sẽ duyệt.'); load()
  }
  async function cancel(table, id) {
    const { error } = await sb.from(table).delete().eq('id', id)
    if (error) setErr(error.message); else load()
  }
  const set = (k) => (ev) => setForm({ ...form, [k]: ev.target.value })
  const ph = sum?.phep

  return (
    <div style={{ display: 'grid', gap: 20 }}>
      <NhacChamCong me={me} />
      <div className="kpis">
        <div className="kpi"><b>{sum ? Number(sum.cong ?? 0).toLocaleString('vi-VN') : '…'}</b><span>Công tháng {month.slice(5, 7)} (tới hôm nay)</span></div>
        <div className="kpi"><b>{sum ? Number(sum.chuan ?? 0).toLocaleString('vi-VN') : '…'}</b><span>Công chuẩn của tháng</span></div>
        <div className="kpi"><b>{ph ? Number(ph.con_lai).toLocaleString('vi-VN') : '…'}</b><span>Ngày phép năm {y} còn lại{ph ? ` (được ${Number(ph.duoc)}, đã nghỉ ${Number(ph.da_nghi)})` : ''}</span></div>
      </div>

      <div className="row" style={{ margin: 0 }}>
        <button className="btn pri" onClick={() => { setMsg(''); setErr(''); setForm({ t: 'leave', from: addDays(today, 1), to: addDays(today, 1), loai: 'phep_co_luong' }) }}>Xin nghỉ phép</button>
        <button className="btn pri" onClick={() => { setMsg(''); setErr(''); setForm({ t: 'shift', date: today, kind: 'tang_ca', s: '', e: '' }) }}>Xin đổi ca / tăng ca</button>
      </div>
      {msg && <p className="note" style={{ margin: 0 }}>{msg}</p>}
      {err && <p className="err" style={{ margin: 0 }}>{err}</p>}

      {form?.t === 'leave' && (
        <div className="panel">
          <h2>Xin nghỉ phép</h2>
          <div className="row">
            <div><label htmlFor="lf">Từ ngày</label><input id="lf" type="date" value={form.from} onChange={ev => setForm({ ...form, from: ev.target.value, to: form.to < ev.target.value ? ev.target.value : form.to })} /></div>
            <div><label htmlFor="lt">Đến ngày</label><input id="lt" type="date" value={form.to} min={form.from} onChange={set('to')} /></div>
            <div><label htmlFor="ll">Loại nghỉ</label><select id="ll" value={form.loai} onChange={set('loai')}>{Object.entries(LOAI).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
          </div>
          <div className="row"><div style={{ flex: 1 }}><label htmlFor="ln">Lý do (không bắt buộc)</label><input id="ln" style={{ width: '100%' }} value={form.note || ''} onChange={set('note')} /></div></div>
          <div className="row" style={{ margin: 0 }}>
            <button className="btn pri" disabled={busy} onClick={sendLeave}>Gửi đơn</button>
            <button className="btn" onClick={() => setForm(null)}>Huỷ</button>
          </div>
        </div>
      )}

      {form?.t === 'shift' && (
        <div className="panel">
          <h2>Xin đổi ca / tăng ca</h2>
          <div className="row">
            <div><label htmlFor="sk">Loại</label><select id="sk" value={form.kind} onChange={set('kind')}><option value="tang_ca">Tăng ca (làm thêm giờ)</option><option value="doi_ca">Đổi giờ ca</option></select></div>
            <div><label htmlFor="sd">Ngày</label><input id="sd" type="date" value={form.date} onChange={set('date')} /></div>
            <div><label htmlFor="ss">Giờ bắt đầu</label><input id="ss" type="time" value={form.s} onChange={set('s')} /></div>
            <div><label htmlFor="se">Giờ kết thúc</label><input id="se" type="time" value={form.e} onChange={set('e')} /></div>
          </div>
          <div className="row"><div style={{ flex: 1 }}><label htmlFor="sr">Lý do</label><input id="sr" style={{ width: '100%' }} value={form.reason || ''} onChange={set('reason')} /></div></div>
          <p className="note">Ghi giờ cả ca sau khi đổi (ví dụ ca 8:00–17:00 xin làm thêm tới 19:00 thì ghi 08:00 và 19:00).</p>
          <div className="row" style={{ margin: 0 }}>
            <button className="btn pri" disabled={busy} onClick={sendShift}>Gửi yêu cầu</button>
            <button className="btn" onClick={() => setForm(null)}>Huỷ</button>
          </div>
        </div>
      )}

      {(leaves.length > 0 || reqs.length > 0) && (
        <div className="panel">
          <h2>Đơn của tôi</h2>
          <ul className="hist">
            {leaves.slice(0, 20).map(l => (
              <li key={'l' + l.id}><span>{weekday(l.day)} {dmy(l.day)} · {LOAI[l.loai]}</span>
                <span><Chip s={l.status} />{l.status === 'cho_duyet' && <> <button className="btn" onClick={() => cancel('leaves', l.id)}>Huỷ</button></>}</span></li>
            ))}
            {reqs.map(r => (
              <li key={'r' + r.id}><span>{weekday(r.work_date)} {dmy(r.work_date)} · {r.kind === 'tang_ca' ? 'Tăng ca' : 'Đổi ca'} {hhmm(r.start_at)}–{hhmm(r.end_at)}</span>
                <span><Chip s={r.status} />{r.status === 'cho_duyet' && <> <button className="btn" onClick={() => cancel('shift_requests', r.id)}>Huỷ</button></>}</span></li>
            ))}
          </ul>
        </div>
      )}

      <div className="panel">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h2 style={{ margin: 0 }}>Công từng ngày</h2>
          <div><label htmlFor="m">Tháng</label><input id="m" type="month" value={month.slice(0, 7)} max={today.slice(0, 7)} onChange={e => e.target.value && setMonth(e.target.value + '-01')} /></div>
        </div>
        <ul className="hist">
          {days.length === 0 && <li className="note">Chưa có dữ liệu tháng này</li>}
          {days.map(d => (
            <li key={d.work_date}>
              <span>{weekday(d.work_date)} {dmy(d.work_date)}</span>
              <span className="t">
                {d.absent ? <span className="late">Vắng</span> : <>{hhmm(d.in_at)}–{d.out_at ? hhmm(d.out_at) : '…'} · {Number(d.cong)} công</>}
                {(d.late_min + d.early_min) > 0 && <span className={me.deduct_late ? 'late' : ''}> · {d.late_min + d.early_min}′</span>}
                {' '}<Chip s={d.status} />
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
