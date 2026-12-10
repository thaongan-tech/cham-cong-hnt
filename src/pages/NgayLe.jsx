import { useEffect, useState } from 'react'
import { sb } from '../supabase.js'
import { todayVN, dmy, weekday } from '../lib/time.js'
import { parseLe } from '../lib/parseLe.js'
import { NgayTag } from '../lib/ui.jsx'
import { GuiDeNghi, DeNghiChoGD, ChiTienLe, TT_TRUC } from '../TrucLe.jsx'

// Excel: dòng có ô ngày + ô chữ thì lấy thẳng; còn lại ghép chữ để tìm ngày
async function readExcel(f, defYear) {
  const ExcelJS = (await import('exceljs')).default
  const wb = new ExcelJS.Workbook(); await wb.xlsx.load(await f.arrayBuffer())
  const direct = [], lines = []
  const fmt = (d) => `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}`
  wb.eachSheet(ws => ws.eachRow(row => {
    const vals = []; row.eachCell(c => { let v = c.value; if (v && typeof v === 'object' && !(v instanceof Date)) v = v.result ?? v.text ?? (v.richText ? v.richText.map(t => t.text).join('') : ''); if (v !== null && v !== '') vals.push(v) })
    const dates = vals.filter(v => v instanceof Date), texts = vals.filter(v => typeof v === 'string' && v.trim())
    if (dates.length === 1 && texts.length) direct.push({ day: dates[0].toISOString().slice(0, 10), name: texts.join(' ').trim(), paid: !/không lương/i.test(texts.join(' ')) })
    else if (dates.length === 2 && texts.length) lines.push(`${texts.join(' ')} nghỉ từ ${fmt(dates[0])} đến ${fmt(dates[1])}`)
    else lines.push(vals.map(v => v instanceof Date ? fmt(v) : String(v)).join(' '))
  }))
  const found = parseLe(lines.join('\n'), defYear)
  const seen = new Set(direct.map(d => d.day))
  return [...direct, ...found.filter(d => !seen.has(d.day))].sort((a, b) => a.day.localeCompare(b.day))
}

async function downloadTemplate() {
  const ExcelJS = (await import('exceljs')).default
  const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('Lịch nghỉ lễ')
  ws.columns = [{ header: 'Ngày nghỉ', key: 'd', width: 14, style: { numFmt: 'dd/mm/yyyy' } }, { header: 'Tên ngày lễ', key: 'n', width: 36 }]
  const y = new Date().getFullYear() + 1
  ws.addRow({ d: new Date(Date.UTC(y, 0, 1)), n: 'Tết Dương lịch' })
  ws.addRow({ d: new Date(Date.UTC(y, 3, 30)), n: 'Ngày Thống nhất 30/4' })
  ws.getRow(1).font = { bold: true }
  ws.getCell('D1').value = 'Mỗi dòng một ngày nghỉ. Xoá 2 dòng ví dụ, điền ngày thật rồi tải lên app.'
  const buf = await wb.xlsx.writeBuffer()
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([buf])); a.download = 'mau-lich-nghi-le.xlsx'; a.click()
}

const OFFICE = ['ke_toan', 'giam_doc']

// Đọc file người dùng chọn: PDF, ảnh gửi thẳng; Word (.docx) lấy chữ ra trước
async function readFile(f) {
  const b64 = async () => { const u = new Uint8Array(await f.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s) }
  if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) return { kind: 'pdf', data: await b64() }
  if (/^image\//.test(f.type)) return { kind: 'image', media_type: f.type === 'image/jpg' ? 'image/jpeg' : f.type, data: await b64() }
  if (/\.docx$/i.test(f.name)) {
    const { unzipSync, strFromU8 } = await import('fflate')
    const xml = strFromU8(unzipSync(new Uint8Array(await f.arrayBuffer()), { filter: x => x.name === 'word/document.xml' })['word/document.xml'] || new Uint8Array())
    const text = xml.replace(/<\/w:p>/g, '\n').replace(/<w:tab\/>/g, '\t').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    return { kind: 'text', text }
  }
  if (/\.doc$/i.test(f.name)) throw new Error('File .doc đời cũ: mở bằng Word, chọn Lưu thành .docx hoặc PDF rồi tải lại.')
  if (/^text\//.test(f.type)) return { kind: 'text', text: await f.text() }
  throw new Error('Chỉ nhận PDF, Word (.docx) hoặc ảnh chụp thông báo.')
}

export default function NgayLe({ me }) {
  const office = OFFICE.includes(me.role)
  const manager = me.role !== 'nhan_vien'
  const [year, setYear] = useState(Number(todayVN().slice(0, 4)))
  const [hol, setHol] = useState([])
  const [staff, setStaff] = useState([])
  const [duty, setDuty] = useState([])
  const [deNghi, setDeNghi] = useState([])
  const [pick, setPick] = useState('')
  const [add, setAdd] = useState({ day: '', name: '' })
  const [draft, setDraft] = useState(null)
  const [ai, setAi] = useState(false)
  const [paste, setPaste] = useState('')
  useEffect(() => { fetch('/api/config').then(r => r.json()).then(c => setAi(!!c.ai)).catch(() => {}) }, [])
  const [err, setErr] = useState(''); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false)

  async function load() {
    setErr('')
    const [h, e, d] = await Promise.all([
      sb.from('holidays').select('*').gte('day', `${year}-01-01`).lte('day', `${year}-12-31`).order('day'),
      sb.from('employees').select('id,full_name,main_site,kieu').eq('active', true).neq('kieu', 'co_dinh').order('full_name'),
      sb.from('holiday_duty').select('*').gte('day', `${year}-01-01`).lte('day', `${year}-12-31`),
    ])
    sb.from('de_nghi_truc_le').select('*').eq('created_by', me.id).gte('day', `${year}-01-01`).then(({ data }) => setDeNghi(data || []))
    if (h.error) return setErr(h.error.message)
    setHol(h.data || []); setDuty(d.data || [])
    setStaff((e.data || []).filter(x => x.id !== me.id || office))
  }
  useEffect(() => { load() }, [year])

  async function upload(ev) {
    const f = ev.target.files?.[0]; ev.target.value = ''; if (!f) return
    setErr(''); setMsg('Đang đọc thông báo…'); setBusy(true); setDraft(null)
    try {
      const defYear = Number(todayVN().slice(0, 4)) + (Number(todayVN().slice(5, 7)) >= 10 ? 1 : 0)
      if (/\.xlsx$/i.test(f.name)) return showLocal(await readExcel(f, defYear))
      const isAiOnly = f.type === 'application/pdf' || /\.pdf$/i.test(f.name) || /^image\//.test(f.type)
      const payload = await readFile(f)
      if (payload.kind === 'text' && !ai) return showLocal(parseLe(payload.text, defYear))
      if (isAiOnly && !ai) throw new Error('File PDF hoặc ảnh cần AI để đọc. Hãy dùng file Word (.docx) hoặc Excel, hoặc dán chữ thông báo vào ô bên dưới.')
      const { data: s } = await sb.auth.getSession()
      const r = await fetch('/api/doc-le', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + s.session.access_token }, body: JSON.stringify(payload) })
      const out = await r.json().catch(() => ({ error: 'Máy chủ trả lời lạ' }))
      if (!r.ok) throw new Error(out.error)
      if (!out.days.length) throw new Error('AI không tìm thấy ngày nghỉ nào trong file. Hãy kiểm tra file hoặc nhập tay.')
      setDraft({ days: out.days.map(d => ({ ...d, on: true })), note: out.note }); setMsg('')
    } catch (x) { setMsg(''); setErr(x.message || String(x)) } finally { setBusy(false) }
  }
  function showLocal(days) {
    setBusy(false); setMsg('')
    if (!days.length) return setErr('Không tìm thấy ngày nghỉ nào trong file. Kiểm tra lại file, hoặc thêm từng ngày bên dưới.')
    setDraft({ days: days.map(d => ({ ...d, on: true })), note: '' })
  }
  function readPasted() {
    setErr(''); const defYear = Number(todayVN().slice(0, 4)) + (Number(todayVN().slice(5, 7)) >= 10 ? 1 : 0)
    showLocal(parseLe(paste, defYear))
  }
  async function saveDraft() {
    const rows = draft.days.filter(d => d.on).map(({ day, name, paid }) => ({ day, name, paid }))
    setBusy(true)
    const { error } = await sb.from('holidays').upsert(rows, { onConflict: 'day' })
    setBusy(false)
    if (error) return setErr(error.message)
    setDraft(null); setMsg(`Đã lưu ${rows.length} ngày nghỉ lễ.`)
    const ys = [...new Set(rows.map(r => Number(r.day.slice(0, 4))))]; if (ys.length && !ys.includes(year)) setYear(ys[0]); else load()
  }
  async function addOne() {
    if (!add.day || !add.name.trim()) return setErr('Chọn ngày và ghi tên ngày lễ.')
    const { error } = await sb.from('holidays').upsert({ day: add.day, name: add.name.trim(), paid: true }, { onConflict: 'day' })
    if (error) return setErr(error.message)
    setAdd({ day: '', name: '' }); load()
  }
  async function del(day) {
    const { error } = await sb.from('holidays').delete().eq('day', day)
    if (error) setErr(error.code === '23503' ? 'Ngày này đã có người đăng ký trực, bỏ đăng ký trực trước.' : error.message); else load()
  }
  async function toggleDuty(empId, on) {
    const q = on ? sb.from('holiday_duty').insert({ employee_id: empId, day: pick }) : sb.from('holiday_duty').delete().eq('employee_id', empId).eq('day', pick)
    const { error } = await q; if (error) setErr(error.message); else load()
  }

  const dutyOn = new Set(duty.filter(d => d.day === pick).map(d => d.employee_id))
  const dutyCount = (day) => duty.filter(d => d.day === day).length

  return (
    <div style={{ display: 'grid', gap: 20 }}>
      <div className="row" style={{ margin: 0 }}>
        <div><label htmlFor="y">Năm</label>
          <select id="y" value={year} onChange={e => setYear(Number(e.target.value))}>{[year - 1, year, year + 1].map(y => <option key={y}>{y}</option>)}</select></div>
        {office && <>
          <input id="up" type="file" accept={ai ? '.pdf,.docx,.doc,.xlsx,image/*' : '.docx,.doc,.xlsx'} hidden onChange={upload} />
          <button className="btn pri" disabled={busy} onClick={() => document.getElementById('up').click()}>{busy ? 'Đang đọc…' : 'Tải file thông báo (Word, Excel)'}</button>
          <button className="btn" onClick={downloadTemplate}>Tải file Excel mẫu</button>
        </>}
      </div>
      {msg && <p className="note" style={{ margin: 0 }}>{msg}</p>}
      {me.role === 'giam_doc' && <DeNghiChoGD onXong={m => { setMsg(m); load() }} />}
      {err && <p className="err" style={{ margin: 0 }}>{err}</p>}

      {office && !draft && (
        <details className="panel">
          <summary style={{ cursor: 'pointer', fontWeight: 600 }}>Hoặc dán chữ thông báo vào đây</summary>
          <textarea rows={6} style={{ width: '100%', marginTop: 10 }} value={paste} onChange={e => setPaste(e.target.value)} placeholder="Ví dụ: Tết Nguyên đán nghỉ từ ngày 04/02/2027 đến hết ngày 10/02/2027." />
          <button className="btn pri" disabled={!paste.trim()} onClick={readPasted}>Tìm ngày nghỉ</button>
        </details>
      )}

      {draft && (
        <div className="panel">
          <h2>Tìm thấy {draft.days.length} ngày nghỉ, kiểm tra lại trước khi lưu</h2>
          {draft.note && <p className="note">Ghi chú: {draft.note}</p>}
          <ul className="hist">
            {draft.days.map((d, i) => (
              <li key={i}><label style={{ display: 'flex', gap: 10, alignItems: 'center', margin: 0, color: 'inherit', fontSize: 15 }}>
                <input type="checkbox" style={{ minHeight: 0 }} checked={d.on} onChange={e => setDraft({ ...draft, days: draft.days.map((x, j) => j === i ? { ...x, on: e.target.checked } : x) })} />
                {weekday(d.day)} {d.day.split('-').reverse().join('/')}</label>
                <span>{d.name}{!d.paid && <span className="note"> (không lương)</span>}</span></li>
            ))}
          </ul>
          <p className="note">Bỏ tick ngày nào không đúng. Ngày đã có sẵn sẽ được ghi đè tên mới.</p>
          <div className="row" style={{ margin: 0 }}>
            <button className="btn pri" disabled={busy} onClick={saveDraft}>Lưu các ngày đã tick</button>
            <button className="btn" onClick={() => setDraft(null)}>Bỏ</button>
          </div>
        </div>
      )}

      <div className="panel">
        <h2>Ngày nghỉ lễ năm {year}</h2>
        {hol.length === 0 && <p className="note">Chưa có ngày lễ nào.{office ? ' Tải file thông báo hoặc thêm từng ngày bên dưới.' : ''}</p>}
        <ul className="hist">
          {hol.map(h => (
            <li key={h.day} className="le-row">
              <NgayTag day={h.day} /><span style={{ flex: 1 }}><b>{h.name}</b>{manager && dutyCount(h.day) > 0 && <span className="note"> · {dutyCount(h.day)} người trực</span>}</span>
              <span className="acts">
                {manager
                  ? <button className="btn sm" onClick={() => setPick(pick === h.day ? '' : h.day)}>{pick === h.day ? 'Đóng' : 'Đăng ký trực'}</button>
                  : duty.some(d => d.day === h.day && d.employee_id === me.id && d.trang_thai === 'da_duyet') ? <span className="chip ok">Bạn trực ngày này</span>
                  : duty.some(d => d.day === h.day && d.employee_id === me.id) && <span className="chip wait">Dự kiến trực, chờ duyệt</span>}
                {office && <button className="btn sm ghost" onClick={() => del(h.day)} aria-label="Xoá ngày lễ">Xoá</button>}
              </span>
            </li>
          ))}
        </ul>
        {office && (
          <div className="row addbox">
            <div><label htmlFor="ad">Thêm ngày</label><input id="ad" type="date" value={add.day} onChange={e => setAdd({ ...add, day: e.target.value })} /></div>
            <div style={{ flex: '1 1 12em' }}><label htmlFor="an">Tên ngày lễ</label><input id="an" style={{ width: '100%' }} value={add.name} onChange={e => setAdd({ ...add, name: e.target.value })} /></div>
            <button className="btn pri" onClick={addOne}>Thêm</button>
          </div>
        )}
      </div>

      {manager && pick && (
        <div className="panel">
          <h2>Trực lễ {weekday(pick)} {dmy(pick)}</h2>
          <p className="note">{me.role === 'giam_doc' ? 'Tick người đi làm ngày lễ này. Chị tick là duyệt luôn.' : 'Bước 1: tick người đi làm ngày lễ. Bước 2: bấm Gửi đề nghị cho Giám đốc, trả lời 3 câu kiểm tra rồi xác nhận. Giám đốc duyệt xong mới tính 500.000 đ/ngày.'}</p>
          <ul className="hist">
            {staff.map(s => {
              const r = duty.find(d => d.day === pick && d.employee_id === s.id)
              const khoa = r && r.trang_thai !== 'nhap' && me.role !== 'giam_doc'
              return (
                <li key={s.id}><label style={{ display: 'flex', gap: 10, alignItems: 'center', margin: 0, color: 'inherit', fontSize: 15 }}>
                  <input type="checkbox" style={{ minHeight: 0 }} checked={dutyOn.has(s.id)} disabled={khoa} onChange={e => toggleDuty(s.id, e.target.checked)} />{s.full_name}</label>
                  <span className="note">{s.main_site}{r && <> <span className={'chip ' + TT_TRUC[r.trang_thai || 'da_duyet'][1]}>{TT_TRUC[r.trang_thai || 'da_duyet'][0]}</span></>}</span></li>
              )
            })}
          </ul>
          {me.role !== 'giam_doc' && <GuiDeNghi day={pick} nguoi={staff.filter(s => dutyOn.has(s.id)).map(s => ({ ...s, trang_thai: duty.find(d => d.day === pick && d.employee_id === s.id)?.trang_thai }))} deNghi={deNghi.find(x => x.day === pick)} onXong={m => { setMsg(m); load() }} />}
        </div>
      )}
      {office && <ChiTienLe me={me} />}
    </div>
  )
}
