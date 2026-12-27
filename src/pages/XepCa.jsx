import { useEffect, useState } from 'react'
import { sb } from '../supabase.js'
import { todayVN, addDays, mondayOf, dmy, weekday, vnISO, hhmm } from '../lib/time.js'
import { GioChon } from '../lib/ui.jsx'
import { GioLam, useNguong, phanTich } from '../lib/gioLam.jsx'
import { NutChon } from '../lib/ui.jsx'
import OffCuaToi from '../OffCuaToi.jsx'

// Giá trị một ô: '' (chưa xếp) | 'OFF' | mã ca mẫu (PN-S) | 'G|07:00|15:00' (giờ khác)
const gioCua = (v, tpl) => {
  if (!v || v === 'OFF') return null
  if (v.startsWith('G|')) { const [, s, e] = v.split('|'); return s && e ? { s, e } : { thieu: true } }
  const t = tpl[v]; return t ? { s: t.start_time.slice(0, 5), e: t.end_time.slice(0, 5), site: t.site } : null
}
const soGio = (s, e) => { const p = x => +x.slice(0, 2) * 60 + +x.slice(3, 5); let m = p(e) - p(s); if (m <= 0) m += 1440; return m / 60 }

function OCa({ id, value, onChange, cacua, label, khongOff, noi, onNoi, cacNoi }) {
  const custom = value.startsWith('G|')
  const [, s = '', e = ''] = custom ? value.split('|') : []
  const sel = custom ? 'G' : value
  return (
    <div className={'ca-sel' + (value === 'OFF' ? ' off' : '') + (custom ? ' custom' : '')}>
      <select id={id} aria-label={label} value={sel} onChange={x => onChange(x.target.value === 'G' ? 'G|08:00|17:00' : x.target.value)}>
        <option value="">— chưa xếp —</option>
        {cacua.map(t => <option key={t.code} value={t.code}>{t.name} {t.start_time.slice(0, 5)}–{t.end_time.slice(0, 5)}</option>)}
        {!khongOff && <option value="OFF">Nghỉ (OFF)</option>}
        <option value="G">Giờ khác…</option>
      </select>
      {custom && (
        <div className="ca-gio">
          <GioChon id={id + 's'} value={s} onChange={v => onChange(`G|${v}|${e}`)} />
          <GioChon id={id + 'e'} value={e} from="00:00" onChange={v => onChange(`G|${s}|${v}`)} />
        </div>
      )}
      {!khongOff && <button type="button" className={'nut-off' + (value === 'OFF' ? ' on' : '')} onClick={() => onChange(value === 'OFF' ? '' : 'OFF')}>{value === 'OFF' ? '✓ Nghỉ (bấm để bỏ)' : 'Cho nghỉ (OFF)'}</button>}
      {cacNoi && value !== 'OFF' && (
        <select className="ca-noi" aria-label={'Nơi làm ' + label} value={noi} onChange={x => onNoi(x.target.value)}>
          {cacNoi.map(([k, n]) => <option key={k} value={k}>📍 {n}</option>)}
        </select>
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
  const [gui, setGui] = useState(null)         // lần gửi lịch tuần này của tôi
  const [hoi, setHoi] = useState(null)         // bước hỏi lại trước khi gửi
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
      sb.from('employees').select('*').eq('active', true).in('kieu', ['ca_7', 'ca_8', 'tai_xe', 'hanh_chinh']).order('main_site').order('full_name'),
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
    for (const r of s.data || []) {
      const k = r.employee_id + '|' + r.work_date, em = byId[r.employee_id]
      g[k] = toCell(r, tp, em)
      if (r.site && em && r.site !== em.main_site && !r.start2) g[k + '|n'] = r.site
      if (r.start2) g[k + '|2'] = toCell({ start_at: r.start2, end_at: r.end2, site: r.site2 || em?.site_phu }, tp, em)
    }
    setGrid(g); setDoi(false)
    const { data: gg } = await sb.from('lich_tuan_gui').select('*').eq('week', days[0]).eq('created_by', me.id).maybeSingle()
    setGui(gg || null); setHoi(null)
  }
  useEffect(() => { load() }, [week])

  const set = (k, v) => { setGrid(g => ({ ...g, [k]: v })); setDoi(true) }
  function caTuan(e, v) {
    if (!v) return
    const g = { ...grid }
    days.forEach((d, i) => { g[e.id + '|' + d] = v === 'OFF' || i === 6 ? 'OFF' : v })
    setGrid(g); setDoi(true)
  }

  async function copyPrev() {
    const { data } = await sb.from('schedules').select('*').gte('work_date', addDays(week, -7)).lte('work_date', addDays(week, -1))
    const byId = Object.fromEntries(emps.map(x => [x.id, x]))
    const g = { ...grid }
    for (const r of data || []) {
      const k = r.employee_id + '|' + addDays(r.work_date, 7), em = byId[r.employee_id]
      g[k] = toCell(r, tpl, em)
      if (r.site && em && r.site !== em.main_site && !r.start2) g[k + '|n'] = r.site
      if (r.start2) g[k + '|2'] = toCell({ start_at: r.start2, end_at: r.end2, site: r.site2 || em?.site_phu }, tpl, em)
    }
    setGrid(g); setDoi(true); setMsg('Đã chép lịch tuần trước. Kiểm tra rồi bấm Lưu lịch.')
  }

  async function save() {
    setErr(''); setMsg(''); const up = [], thieu = []
    for (const e of emps) for (const d of days) {
      const k = e.id + '|' + d
      let v = grid[k]; const v2 = e.viec_phu ? grid[k + '|2'] : null, noi = grid[k + '|n']
      // Chọn nơi làm mà chưa chọn ca: nhân viên hành chính lấy giờ hành chính
      if (!v && noi && e.kieu === 'hanh_chinh' && new Date(d + 'T00:00:00Z').getUTCDay() !== 0)
        v = new Date(d + 'T00:00:00Z').getUTCDay() === 6 && e.off_rule === 'CN_CHIEU_T7' ? 'G|08:00|11:30' : 'G|08:00|17:30'
      if (!v && !v2) continue
      const row = { employee_id: e.id, work_date: d, is_off: false, site: noi || e.main_site, start_at: null, end_at: null, created_by: me.id }
      if (e.viec_phu) Object.assign(row, { site2: null, start2: null, end2: null })
      if (v === 'OFF') row.is_off = true
      else if (v) {
        const c = gioCua(v, tpl)
        if (c?.thieu) { thieu.push(`${e.full_name} ${dmy(d)}`); continue }
        if (c) Object.assign(row, { site: noi || c.site || e.main_site, start_at: vnISO(d, c.s), end_at: vnISO(c.e <= c.s ? addDays(d, 1) : d, c.e) })
      }
      if (v2) {
        const c = gioCua(v2, tpl)
        if (c?.thieu) { thieu.push(`${e.full_name} (${e.viec_phu}) ${dmy(d)}`); continue }
        if (c) Object.assign(row, { site2: c.site || e.site_phu || e.main_site, start2: vnISO(d, c.s), end2: vnISO(c.e <= c.s ? addDays(d, 1) : d, c.e) })
      }
      if (!row.is_off && !row.start_at && !row.start2) continue
      up.push(row)
    }
    if (thieu.length) { setErr('Chưa chọn đủ giờ vào và giờ ra: ' + thieu.join(', ')); return false }
    const { error } = await sb.from('schedules').upsert(up, { onConflict: 'employee_id,work_date' })
    if (error) { setErr(error.message); return false }
    await load(); setMsg(`Đã lưu lịch cho ${up.length} ô.`); return true
  }

  async function guiLich() {
    setErr('')
    const ghi = hoi.ghi_chu || ''
    if (doi && !(await save())) return
    const { error } = await sb.rpc('gui_lich_tuan', { w: days[0], ghi_chu: ghi })
    if (error) return setErr(error.message)
    setMsg('Đã gửi lịch tuần ' + dmy(days[0]) + '. Cảm ơn bạn!'); setHoi(null); load()
  }

  async function themCa() {
    setErr('')
    const n = Object.keys(tpl).filter(c => c.startsWith(moi.site + '-')).length + 1
    const code = `${moi.site}-${n}${Date.now() % 1000}`
    const { error } = await sb.from('shift_templates').insert({ code, site: moi.site, name: moi.name, start_time: moi.s, end_time: moi.e })
    if (error) setErr(error.message); else { setMsg(`Đã thêm ${moi.name} ${moi.s}–${moi.e} cho ${moi.site}.`); load() }
  }

  const caCua = (e) => Object.values(tpl).filter(t => t.site === e.main_site)
  const caPhu = (e) => Object.values(tpl).filter(t => t.site === (e.site_phu || e.main_site))
  const STORES = ['PN', 'TP', 'Q2', 'RVS', 'RC']
  const tenNoi = (c) => { const x = sites.find(s => s.code === c); return x?.name || c }
  const cacNoi = (e) => { const ds = [...new Set([e.main_site, ...(e.extra_sites || []), ...(e.any_store ? STORES : [])])].filter(Boolean); return ds.length > 1 ? ds.map(c => [c, tenNoi(c)]) : null }
  const o1 = (e, d, id) => <OCa id={id} label={`${e.full_name} ${dmy(d)}`} value={grid[e.id + '|' + d] || ''} onChange={v => set(e.id + '|' + d, v)} cacua={caCua(e)}
    cacNoi={cacNoi(e)} noi={grid[e.id + '|' + d + '|n'] || e.main_site} onNoi={v => set(e.id + '|' + d + '|n', v === e.main_site ? '' : v)} />
  const o2 = (e, d, id) => <OCa id={id} label={`${e.viec_phu} ${e.full_name} ${dmy(d)}`} khongOff value={grid[e.id + '|' + d + '|2'] || ''} onChange={v => set(e.id + '|' + d + '|2', v)} cacua={caPhu(e)} />
  const gioO = (v) => { const c = gioCua(v, tpl); return c && !c.thieu ? soGio(c.s, c.e) : 0 }
  const gioTuan = (e) => days.reduce((s, d) => s + gioO(grid[e.id + '|' + d]) + (e.viec_phu ? gioO(grid[e.id + '|' + d + '|2']) : 0), 0)
  const ten = (v) => v === 'OFF' ? 'OFF' : v?.startsWith('G|') ? v.slice(2).replace('|', '–') : tpl[v] ? `${tpl[v].start_time.slice(0, 5)}–${tpl[v].end_time.slice(0, 5)}` : ''
  const nhanVienCa = emps.filter(e => e.kieu !== 'hanh_chinh')
  const han = addDays(days[0], -1)
  const chuaXep = emps.filter(e => e.kieu !== 'hanh_chinh' && days.some(d => !grid[e.id + '|' + d]))
  const khongNghi = emps.filter(e => e.kieu !== 'hanh_chinh' && days.every(d => grid[e.id + '|' + d] && grid[e.id + '|' + d] !== 'OFF'))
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
      {me.role !== 'giam_doc' && me.role !== 'ke_toan' && (
        <div className={gui ? 'ok-box' : 'warn-box'} style={{ margin: 0 }}>
          {gui ? <>✅ Đã gửi lịch tuần này lúc {hhmm(gui.gui_luc)} {dmy(gui.gui_luc.slice(0, 10))}{gui.dung_han ? '' : ' (trễ hạn)'}. Sửa lịch xong nhớ gửi lại.</>
            : <>📅 Hạn gửi lịch tuần {dmy(days[0])}: <b>12:00 Chủ nhật {dmy(han)}</b>.</>}
          {!hoi && <> <button className="btn pri" style={{ marginLeft: 8 }} onClick={() => setHoi({ hop_ly: false, khong_sua: false, ghi_chu: '' })}>{gui ? 'Gửi lại lịch' : 'Gửi lịch tuần'}</button></>}
          {hoi && (
            <div className="form-mau" style={{ marginTop: 8 }}>
              <b>Kiểm tra lại trước khi gửi</b>
              <ul style={{ margin: '6px 0 0 18px', padding: 0 }}>
                {chuaXep.length > 0 ? <li className="late">Còn {chuaXep.length} người có ngày chưa xếp: {chuaXep.map(e => e.full_name).join(', ')}</li> : <li>Mọi người đã được xếp đủ 7 ngày.</li>}
                {khongNghi.length > 0 && <li className="late">Không có ngày nghỉ trong tuần: {khongNghi.map(e => e.full_name).join(', ')}</li>}
                {phanTich(gioRows, nguong).flatMap(n => [...n.nhieu, ...n.it]).map(r => <li key={r.employee_id} className="late">{r.full_name}: {r.gio} giờ, lệch {r.lech > 0 ? '+' : ''}{r.lech}% so với trung bình</li>)}
              </ul>
              <label>1. Lịch đã hợp lý chưa?</label>
              <NutChon value={hoi.hop_ly ? 'co' : ''} onChange={v => setHoi({ ...hoi, hop_ly: v === 'co' })} options={[['co', 'Hợp lý']]} />
              <label>2. Cần sửa lại gì không?</label>
              <NutChon value={hoi.khong_sua ? 'khong' : ''} onChange={v => setHoi({ ...hoi, khong_sua: v === 'khong' })} options={[['khong', 'Không cần sửa']]} />
              <div style={{ marginTop: 8 }}><label htmlFor="lgc">Ghi chú (không bắt buộc)</label><input id="lgc" style={{ width: '100%' }} value={hoi.ghi_chu} onChange={e => setHoi({ ...hoi, ghi_chu: e.target.value })} /></div>
              <div className="row" style={{ margin: '10px 0 0' }}>
                <button className="btn pri" disabled={!hoi.hop_ly || !hoi.khong_sua} onClick={guiLich}>Xác nhận gửi lịch</button>
                <button className="btn" onClick={() => setHoi(null)}>Quay lại sửa</button>
              </div>
            </div>
          )}
        </div>
      )}
      {me.role !== 'giam_doc' && <OffCuaToi me={me} />}
      <p className="note" style={{ margin: 0 }}>Bấm vào từng ô để chọn ca có sẵn, Nghỉ (OFF), hoặc "Giờ khác…" để chọn giờ vào, giờ ra. Ô để trống: nhân viên hành chính theo giờ 8:00–17:30. Người hay đi nhiều nơi có thêm ô 📍 chọn nơi làm từng ngày (hành chính chỉ cần chọn nơi, giờ tự lấy 8:00–17:30). Người có 2 việc (VD cửa hàng + giao hàng) có 2 dòng ca, giờ làm cộng cả 2.</p>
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
                    <option value="OFF">Nghỉ cả tuần (OFF)</option>
                  </select>
                </td>
                {days.map(d => <td key={d} className="c">{e.viec_phu && <span className="ca-nhan">🏪 Cửa hàng</span>}{o1(e, d, `c${e.id}${d}`)}{e.viec_phu && <><span className="ca-nhan">🚚 {e.viec_phu}</span>{o2(e, d, `c2${e.id}${d}`)}</>}</td>)}
                <td className="c"><b>{gioTuan(e).toFixed(1)}</b></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mob"><div style={{ display: 'grid', gap: 12 }}>
        {emps.map(e => (
          <details key={e.id} className="panel">
            <summary><b>{e.full_name}</b> <span className="note">{e.main_site} · {gioTuan(e).toFixed(1)} giờ</span>
              <span className="wk">{days.map(d => { const v = grid[e.id + '|' + d]; return <i key={d} className={v === 'OFF' ? 'off' : v ? 'co' : ''}>{weekday(d)}<b>{v === 'OFF' ? 'OFF' : v ? ten(v).split('–')[0] : '—'}</b></i> })}</span></summary>
            <select aria-label={`Cả tuần ${e.full_name}`} value="" onChange={x => caTuan(e, x.target.value)} style={{ margin: '8px 0' }}>
              <option value="">Xếp cả tuần (T2–T7) một ca…</option>
              {caCua(e).map(t => <option key={t.code} value={t.code}>{t.name} {t.start_time.slice(0, 5)}–{t.end_time.slice(0, 5)}</option>)}
              <option value="OFF">Nghỉ cả tuần (OFF)</option>
            </select>
            {days.map(d => (
              <div key={d} className="daycard">
                <span><b>{weekday(d)}</b> {dmy(d)}</span>
                <div style={{ display: 'grid', gap: 4 }}>
                  {e.viec_phu && <span className="ca-nhan">🏪 Cửa hàng</span>}{o1(e, d, `m${e.id}${d}`)}
                  {e.viec_phu && <><span className="ca-nhan">🚚 {e.viec_phu}</span>{o2(e, d, `m2${e.id}${d}`)}</>}
                </div>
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
