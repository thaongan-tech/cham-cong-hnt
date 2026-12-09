import { useEffect, useState } from 'react'
import { sb } from '../supabase.js'
import { todayVN, dmy, weekday } from '../lib/time.js'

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
  const [year, setYear] = useState(Number(todayVN().slice(0, 4)))
  const [hol, setHol] = useState([])
  const [staff, setStaff] = useState([])
  const [duty, setDuty] = useState([])
  const [pick, setPick] = useState('')
  const [add, setAdd] = useState({ day: '', name: '' })
  const [draft, setDraft] = useState(null)
  const [ai, setAi] = useState(false)
  useEffect(() => { fetch('/api/config').then(r => r.json()).then(c => setAi(!!c.ai)).catch(() => {}) }, [])
  const [err, setErr] = useState(''); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false)

  async function load() {
    setErr('')
    const [h, e, d] = await Promise.all([
      sb.from('holidays').select('*').gte('day', `${year}-01-01`).lte('day', `${year}-12-31`).order('day'),
      sb.from('employees').select('id,full_name,main_site,kieu').eq('active', true).neq('kieu', 'co_dinh').order('full_name'),
      sb.from('holiday_duty').select('*').gte('day', `${year}-01-01`).lte('day', `${year}-12-31`),
    ])
    if (h.error) return setErr(h.error.message)
    setHol(h.data || []); setDuty(d.data || [])
    setStaff((e.data || []).filter(x => x.id !== me.id || office))
  }
  useEffect(() => { load() }, [year])

  async function upload(ev) {
    const f = ev.target.files?.[0]; ev.target.value = ''; if (!f) return
    setErr(''); setMsg('AI đang đọc thông báo, chờ khoảng nửa phút…'); setBusy(true); setDraft(null)
    try {
      const payload = await readFile(f)
      const { data: s } = await sb.auth.getSession()
      const r = await fetch('/api/doc-le', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + s.session.access_token }, body: JSON.stringify(payload) })
      const out = await r.json().catch(() => ({ error: 'Máy chủ trả lời lạ' }))
      if (!r.ok) throw new Error(out.error)
      if (!out.days.length) throw new Error('AI không tìm thấy ngày nghỉ nào trong file. Hãy kiểm tra file hoặc nhập tay.')
      setDraft({ days: out.days.map(d => ({ ...d, on: true })), note: out.note }); setMsg('')
    } catch (x) { setMsg(''); setErr(x.message || String(x)) } finally { setBusy(false) }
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
        {office && ai && <>
          <input id="up" type="file" accept=".pdf,.docx,.doc,image/*" hidden onChange={upload} />
          <button className="btn pri" disabled={busy} onClick={() => document.getElementById('up').click()}>{busy ? 'Đang đọc…' : 'Tải file thông báo nghỉ lễ'}</button>
        </>}
      </div>
      {msg && <p className="note" style={{ margin: 0 }}>{msg}</p>}
      {err && <p className="err" style={{ margin: 0 }}>{err}</p>}

      {draft && (
        <div className="panel">
          <h2>AI đọc được {draft.days.length} ngày nghỉ, chị kiểm tra lại</h2>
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
            <li key={h.day}>
              <span>{weekday(h.day)} {dmy(h.day)}/{h.day.slice(0, 4)} · {h.name}{dutyCount(h.day) > 0 && <span className="note"> · {dutyCount(h.day)} người trực</span>}</span>
              <span className="row" style={{ margin: 0 }}>
                <button className="btn" onClick={() => setPick(pick === h.day ? '' : h.day)}>{pick === h.day ? 'Đóng' : 'Đăng ký trực'}</button>
                {office && <button className="btn" onClick={() => del(h.day)}>Xoá</button>}
              </span>
            </li>
          ))}
        </ul>
        {office && (
          <div className="row" style={{ marginTop: 14, marginBottom: 0 }}>
            <div><label htmlFor="ad">Thêm ngày</label><input id="ad" type="date" value={add.day} onChange={e => setAdd({ ...add, day: e.target.value })} /></div>
            <div style={{ flex: 1 }}><label htmlFor="an">Tên ngày lễ</label><input id="an" style={{ width: '100%' }} value={add.name} onChange={e => setAdd({ ...add, name: e.target.value })} /></div>
            <button className="btn pri" onClick={addOne}>Thêm</button>
          </div>
        )}
      </div>

      {pick && (
        <div className="panel">
          <h2>Trực lễ {weekday(pick)} {dmy(pick)}</h2>
          <p className="note">Tick người đi làm ngày lễ này. Mỗi người trực được cộng 500.000 đ vào lương tháng.</p>
          <ul className="hist">
            {staff.map(s => (
              <li key={s.id}><label style={{ display: 'flex', gap: 10, alignItems: 'center', margin: 0, color: 'inherit', fontSize: 15 }}>
                <input type="checkbox" style={{ minHeight: 0 }} checked={dutyOn.has(s.id)} onChange={e => toggleDuty(s.id, e.target.checked)} />{s.full_name}</label>
                <span className="note">{s.main_site}</span></li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
