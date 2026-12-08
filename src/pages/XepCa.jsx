import { useEffect, useState } from 'react'
import { sb } from '../supabase.js'
import { todayVN, addDays, mondayOf, dmy, weekday, vnISO, hhmm } from '../lib/time.js'

// Ô lịch: "07:00-15:00", mã ca mẫu ("PN-S") hoặc "OFF"
function parseCell(v, tpl) {
  v = (v || '').trim().toUpperCase()
  if (!v) return null
  if (v === 'OFF') return { off: true }
  const t = tpl[v]; if (t) return { s: t.start_time.slice(0, 5), e: t.end_time.slice(0, 5), site: t.site }
  const m = v.match(/^(\d{1,2})[:H]?(\d{2})?\s*[-–>]+\s*(\d{1,2})[:H]?(\d{2})?$/)
  if (!m) return { bad: true }
  const p = (h, mm) => String(h).padStart(2, '0') + ':' + (mm || '00')
  return { s: p(m[1], m[2]), e: p(m[3], m[4]) }
}

export default function XepCa({ me }) {
  const [week, setWeek] = useState(mondayOf(addDays(todayVN(), 7)))
  const [emps, setEmps] = useState([])
  const [tpl, setTpl] = useState({})
  const [grid, setGrid] = useState({})
  const [msg, setMsg] = useState(''); const [err, setErr] = useState('')
  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i))

  async function load() {
    setMsg(''); setErr('')
    const [e, t, s] = await Promise.all([
      sb.from('employees').select('id,code,full_name,main_site,kieu').eq('active', true).in('kieu', ['ca_7', 'ca_8', 'tai_xe', 'hanh_chinh']).order('main_site').order('full_name'),
      sb.from('shift_templates').select('*'),
      sb.from('schedules').select('*').gte('work_date', days[0]).lte('work_date', days[6]),
    ])
    setEmps((e.data || []).filter(x => x.id !== me.id || me.role === 'giam_doc'))
    setTpl(Object.fromEntries((t.data || []).map(x => [x.code.toUpperCase(), x])))
    const g = {}
    for (const r of s.data || []) g[r.employee_id + '|' + r.work_date] = r.is_off ? 'OFF' : `${hhmm(r.start_at)}-${hhmm(r.end_at)}`
    setGrid(g)
  }
  useEffect(() => { load() }, [week])

  async function copyPrev() {
    const { data } = await sb.from('schedules').select('*').gte('work_date', addDays(week, -7)).lte('work_date', addDays(week, -1))
    const g = { ...grid }
    for (const r of data || []) g[r.employee_id + '|' + addDays(r.work_date, 7)] = r.is_off ? 'OFF' : `${hhmm(r.start_at)}-${hhmm(r.end_at)}`
    setGrid(g); setMsg('Đã chép lịch tuần trước, kiểm tra rồi bấm Lưu.')
  }
  async function save() {
    setErr(''); const up = [], bad = []
    for (const e of emps) for (const d of days) {
      const c = parseCell(grid[e.id + '|' + d], tpl); if (!c) continue
      if (c.bad) { bad.push(`${e.full_name} ${dmy(d)}`); continue }
      if (c.off) { up.push({ employee_id: e.id, work_date: d, is_off: true, site: e.main_site, start_at: null, end_at: null, created_by: me.id }); continue }
      const endDay = c.e <= c.s ? addDays(d, 1) : d
      up.push({ employee_id: e.id, work_date: d, is_off: false, site: c.site || e.main_site, start_at: vnISO(d, c.s), end_at: vnISO(endDay, c.e), created_by: me.id })
    }
    if (bad.length) return setErr('Ô ghi sai định dạng: ' + bad.join(', ') + '. Ghi 07:00-15:00, mã ca hoặc OFF.')
    const { error } = await sb.from('schedules').upsert(up, { onConflict: 'employee_id,work_date' })
    if (error) setErr(error.message); else { setMsg(`Đã lưu ${up.length} ô.`); load() }
  }

  return (
    <div>
      <div className="row">
        <div><label htmlFor="w">Tuần bắt đầu</label><input id="w" type="date" value={week} onChange={e => setWeek(mondayOf(e.target.value))} /></div>
        <button className="btn" onClick={copyPrev}>Chép tuần trước</button>
        <button className="btn pri" onClick={save}>Lưu lịch</button>
      </div>
      <p className="note">Mỗi ô ghi giờ vào-ra (07:00-15:00), mã ca mẫu ({Object.keys(tpl).slice(0, 4).join(', ')}…) hoặc OFF. Để trống: nhân viên hành chính theo giờ mặc định 8:00–17:30.</p>
      {msg && <p className="note">{msg}</p>}{err && <p className="err">{err}</p>}
      <div className="panel scroll">
        <table>
          <thead><tr><th>Nhân viên</th>{days.map(d => <th key={d} className="c">{weekday(d)}<br /><span className="note">{dmy(d)}</span></th>)}</tr></thead>
          <tbody>
            {emps.map(e => (
              <tr key={e.id}>
                <td><b>{e.full_name}</b><br /><span className="note">{e.main_site}</span></td>
                {days.map(d => <td key={d} className="c"><input className="cell-in" value={grid[e.id + '|' + d] || ''} onChange={x => setGrid({ ...grid, [e.id + '|' + d]: x.target.value })} aria-label={`${e.full_name} ${dmy(d)}`} /></td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
