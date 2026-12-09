import { useEffect, useState } from 'react'
import { sb } from '../supabase.js'
import { todayVN, addDays, mondayOf, dmy, weekday, vnISO, hhmm } from '../lib/time.js'
import { GioChon } from '../lib/ui.jsx'
import { GioLam, useNguong } from '../lib/gioLam.jsx'

// Giá trị một ô: '' (chưa xếp) | 'OFF' | mã ca mẫu (PN-S) | 'G|07:00|15:00' (giờ khác)
const gioCua = (v, tpl) => {
  if (!v || v === 'OFF') return null
  if (v.startsWith('G|')) { const [, s, e] = v.split('|'); return s && e ? { s, e } : { thieu: true } }
  const t = tpl[v]; return t ? { s: t.start_time.slice(0, 5), e: t.end_time.slice(0, 5), site: t.site } : null
}
const soGio = (s, e) => { const p = x => +x.slice(0, 2) * 60 + +x.slice(3, 5); let m = p(e) - p(s); if (m <= 0) m += 1440; return m / 60 }

function OCa({ id, value, onChange, cacua, label }) {
  const custom = value.startsWith('G|')
  const [, s = '', e = ''] = custom ? value.split('|') : []
  const sel = custom ? 'G' : value
  return (
    <div className={'ca-sel' + (value === 'OFF' ? ' off' : '') + (custom ? ' custom' : '')}>
      <select id={id} aria-label={label} value={sel} onChange={x => onChange(x.target.value === 'G' ? 'G|08:00|17:00' : x.target.value)}>
        <option value="">— chưa xếp —</option>
        {cacua.map(t => <option key={t.code} value={t.code}>{t.name} {t.start_time.slice(0, 5)}–{t.end_time.slice(0, 5)}</option>)}
        <option value="OFF">Nghỉ (OFF)</option>
        <option value="G">Giờ khác…</option>
      </select>
      {custom && (
        <div className="ca-gio">
          <GioChon id={id + 's'} value={s} onChange={v => onChange(`G|${v}|${e}`)} />
          <GioChon id={id + 'e'} value={e} from="00:00" onChange={v => onChange(`G|${s}|${v}`)} />
        </div>
      )}
    </div>
  )
}

const TEN_CA = ['Ca sáng', 'Ca chiều', 'Ca tối', 'Ca gãy', 'Hành chính', 'Ca quản lý', 'Giao hàng']

export default function XepCa({ me }) {
  const [week, setWeek] = useState(mondayOf(addDays(todayVN(), 7)))
  const [emps, setEmps] = useState([])
  const [tpl, setTpl] = useState({})
  const [sites, setSites] = useState([])
  const [grid, setGrid] = useState({})
  const [doi, setDoi] = useState(false)
  const [msg, setMsg] = useState(''); const [err, setErr] = useState('')
  const [moi, setMoi] = useState({ site: '', name: 'Ca sáng', s: '07:00', e: '15:00' })
  const [nguong] = useNguong()
  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i))
  const office = ['ke_toan', 'giam_doc'].includes(me.role)

  function toCell(r, tp, em) {
    if (r.is_off) return 'OFF'
    const s = hhmm(r.start_at), e = hhmm(r.end_at)
    const t = Object.values(tp).find(t => (t.site === (r.site || em?.main_site)) && t.start_time.slice(0, 5) === s && t.end_time.slice(0, 5) === e)
    return t ? t.code : `G|${s}|${e}`
  }

  async function load() {
    setMsg(''); setErr('')
    const [e, t, s, si] = await Promise.all([
      sb.from('employees').select('id,code,full_name,main_site,department,kieu').eq('active', true).in('kieu', ['ca_7', 'ca_8', 'tai_xe', 'hanh_chinh']).order('main_site').order('full_name'),
      sb.from('shift_templates').select('*').order('start_time'),
      sb.from('schedules').select('*').gte('work_date', days[0]).lte('work_date', days[6]),
      sb.from('sites').select('code,name').order('code'),
    ])
    const es = (e.data || []).filter(x => x.id !== me.id || me.role === 'giam_doc')
    const tp = Object.fromEntries((t.data || []).map(x => [x.code, x]))
    const byId = Object.fromEntries(es.map(x => [x.id, x]))
    setEmps(es); setTpl(tp); setSites(si.data || [])
    if (!moi.site && si.data?.length) setMoi(m => ({ ...m, site: si.data[0].code }))
    const g = {}
    for (const r of s.data || []) g[r.employee_id + '|' + r.work_date] = toCell(r, tp, byId[r.employee_id])
    setGrid(g); setDoi(false)
  }
  useEffect(() => { load() }, [week])

  const set = (k, v) => { setGrid(g => ({ ...g, [k]: v })); setDoi(true) }
  function caTuan(e, v) {
    if (!v) return
    const g = { ...grid }
    days.forEach((d, i) => { g[e.id + '|' + d] = i === 6 ? 'OFF' : v })
    setGrid(g); setDoi(true)
  }

  async function copyPrev() {
    const { data } = await sb.from('schedules').select('*').gte('work_date', addDays(week, -7)).lte('work_date', addDays(week, -1))
    const byId = Object.fromEntries(emps.map(x => [x.id, x]))
    const g = { ...grid }
    for (const r of data || []) g[r.employee_id + '|' + addDays(r.work_date, 7)] = toCell(r, tpl, byId[r.employee_id])
    setGrid(g); setDoi(true); setMsg('Đã chép lịch tuần trước. Kiểm tra rồi bấm Lưu lịch.')
  }

  async function save() {
    setErr(''); setMsg(''); const up = [], thieu = []
    for (const e of emps) for (const d of days) {
      const v = grid[e.id + '|' + d]; if (!v) continue
      if (v === 'OFF') { up.push({ employee_id: e.id, work_date: d, is_off: true, site: e.main_site, start_at: null, end_at: null, created_by: me.id }); continue }
      const c = gioCua(v, tpl); if (!c) continue
      if (c.thieu) { thieu.push(`${e.full_name} ${dmy(d)}`); continue }
      const endDay = c.e <= c.s ? addDays(d, 1) : d
      up.push({ employee_id: e.id, work_date: d, is_off: false, site: c.site || e.main_site, start_at: vnISO(d, c.s), end_at: vnISO(endDay, c.e), created_by: me.id })
    }
    if (thieu.length) return setErr('Chưa chọn đủ giờ vào và giờ ra: ' + thieu.join(', '))
    const { error } = await sb.from('schedules').upsert(up, { onConflict: 'employee_id,work_date' })
    if (error) setErr(error.message); else { await load(); setMsg(`Đã lưu lịch cho ${up.length} ô.`) }
  }

  async function themCa() {
    setErr('')
    const n = Object.keys(tpl).filter(c => c.startsWith(moi.site + '-')).length + 1
    const code = `${moi.site}-${n}${Date.now() % 1000}`
    const { error } = await sb.from('shift_templates').insert({ code, site: moi.site, name: moi.name, start_time: moi.s, end_time: moi.e })
    if (error) setErr(error.message); else { setMsg(`Đã thêm ${moi.name} ${moi.s}–${moi.e} cho ${moi.site}.`); load() }
  }

  const caCua = (e) => Object.values(tpl).filter(t => t.site === e.main_site)
  const gioTuan = (e) => days.reduce((s, d) => { const c = gioCua(grid[e.id + '|' + d], tpl); return s + (c && !c.thieu ? soGio(c.s, c.e) : 0) }, 0)
  const ten = (v) => v === 'OFF' ? 'OFF' : v?.startsWith('G|') ? v.slice(2).replace('|', '–') : tpl[v] ? `${tpl[v].start_time.slice(0, 5)}–${tpl[v].end_time.slice(0, 5)}` : ''
  const nhanVienCa = emps.filter(e => e.kieu !== 'hanh_chinh')
  const gioRows = nhanVienCa.map(e => ({ employee_id: e.id, full_name: e.full_name, nhom: (e.department || '') + (e.department === 'KSF_CH' ? ' · ' + (e.main_site || '') : ''), gio: Math.round(gioTuan(e) * 10) / 10 }))

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <div className="row" style={{ margin: 0 }}>
        <button className="btn" onClick={() => setWeek(addDays(week, -7))} aria-label="Tuần trước">‹</button>
        <b>Tuần {dmy(days[0])} – {dmy(days[6])}</b>
        <button className="btn" onClick={() => setWeek(addDays(week, 7))} aria-label="Tuần sau">›</button>
        <button className="btn" onClick={copyPrev}>Chép tuần trước</button>
        <button className="btn pri" onClick={save}>Lưu lịch{doi ? ' •' : ''}</button>
      </div>
      <p className="note" style={{ margin: 0 }}>Bấm vào từng ô để chọn ca có sẵn, Nghỉ (OFF), hoặc "Giờ khác…" để chọn giờ vào, giờ ra. Ô để trống: nhân viên hành chính theo giờ 8:00–17:30.</p>
      {msg && <p className="note">{msg}</p>}{err && <p className="err">{err}</p>}

      <div className="panel scroll desk">
        <table>
          <thead><tr><th>Nhân viên</th>{days.map(d => <th key={d} className="c">{weekday(d)}<br /><span className="note">{dmy(d)}</span></th>)}<th className="c">Giờ/tuần</th></tr></thead>
          <tbody>
            {emps.map(e => (
              <tr key={e.id}>
                <td><b>{e.full_name}</b><br /><span className="note">{e.main_site}</span>
                  <select aria-label={`Cả tuần ${e.full_name}`} value="" onChange={x => caTuan(e, x.target.value)} style={{ marginTop: 4, fontSize: 13 }}>
                    <option value="">Cả tuần (T2–T7)…</option>
                    {caCua(e).map(t => <option key={t.code} value={t.code}>{t.name}</option>)}
                  </select>
                </td>
                {days.map(d => <td key={d} className="c"><OCa id={`c${e.id}${d}`} label={`${e.full_name} ${dmy(d)}`} value={grid[e.id + '|' + d] || ''} onChange={v => set(e.id + '|' + d, v)} cacua={caCua(e)} /></td>)}
                <td className="c"><b>{gioTuan(e).toFixed(1)}</b></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mob"><div style={{ display: 'grid', gap: 12 }}>
        {emps.map(e => (
          <details key={e.id} className="panel">
            <summary><b>{e.full_name}</b> <span className="note">{e.main_site} · {gioTuan(e).toFixed(1)} giờ</span><br />
              <span className="note">{days.map(d => `${weekday(d)} ${ten(grid[e.id + '|' + d]) || '·'}`).join('  ')}</span></summary>
            <select aria-label={`Cả tuần ${e.full_name}`} value="" onChange={x => caTuan(e, x.target.value)} style={{ margin: '8px 0' }}>
              <option value="">Xếp cả tuần (T2–T7) một ca…</option>
              {caCua(e).map(t => <option key={t.code} value={t.code}>{t.name} {t.start_time.slice(0, 5)}–{t.end_time.slice(0, 5)}</option>)}
            </select>
            {days.map(d => (
              <div key={d} className="daycard">
                <span><b>{weekday(d)}</b> {dmy(d)}</span>
                <OCa id={`m${e.id}${d}`} label={`${e.full_name} ${dmy(d)}`} value={grid[e.id + '|' + d] || ''} onChange={v => set(e.id + '|' + d, v)} cacua={caCua(e)} />
              </div>
            ))}
          </details>
        ))}
      </div></div>

      {gioRows.length > 1 && <GioLam rows={gioRows} nguong={nguong} tieuDe="Giờ làm theo lịch tuần này" ghiChu={`App so từng người với trung bình cùng cửa hàng / bộ phận; lệch quá ${nguong}% thì gợi ý điều chỉnh. Số giờ tự cập nhật khi bạn đổi ca.`} />}

      <details className="panel">
        <summary><b>Ca mẫu của từng điểm</b> <span className="note">(thêm ca để chọn nhanh)</span></summary>
        <ul className="hist">
          {Object.values(tpl).filter(t => t.site === moi.site).map(t => <li key={t.code}><span>{t.name}</span><span>{t.start_time.slice(0, 5)}–{t.end_time.slice(0, 5)}</span></li>)}
        </ul>
        {(office || ['quan_ly_cua_hang', 'quan_ly_chuoi', 'truong_bo_phan'].includes(me.role)) && (
          <div className="row">
            <div><label htmlFor="ms">Điểm</label><select id="ms" value={moi.site} onChange={e => setMoi({ ...moi, site: e.target.value })}>{sites.map(s => <option key={s.code} value={s.code}>{s.name || s.code}</option>)}</select></div>
            <div><label htmlFor="mn">Tên ca</label><select id="mn" value={moi.name} onChange={e => setMoi({ ...moi, name: e.target.value })}>{TEN_CA.map(n => <option key={n}>{n}</option>)}</select></div>
            <GioChon id="mgs" label="Giờ vào" value={moi.s} onChange={v => setMoi({ ...moi, s: v })} />
            <GioChon id="mge" label="Giờ ra" from="00:00" value={moi.e} onChange={v => setMoi({ ...moi, e: v })} />
            <button className="btn" onClick={themCa} disabled={!moi.s || !moi.e}>Thêm ca mẫu</button>
          </div>
        )}
      </details>
    </div>
  )
}
