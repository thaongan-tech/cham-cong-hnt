import { useEffect, useState } from 'react'
import { sb } from './supabase.js'
import { todayVN, addDays, dmy, weekday } from './lib/time.js'

const TT = { cho_duyet: ['Chờ duyệt', 'wait'], da_duyet: ['Đã duyệt', 'ok'], tu_choi: ['Từ chối', 'bad'] }

// Quản lý tự đăng ký ngày Off của mình (có thể chọn ngày đi làm thay). Cấp trên duyệt ở Duyệt đơn.
export default function OffCuaToi({ me }) {
  const today = todayVN()
  const [ds, setDs] = useState([])
  const [form, setForm] = useState(null)
  const [err, setErr] = useState(''); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false)

  async function load() {
    const { data, error } = await sb.from('dang_ky_off').select('*').eq('employee_id', me.id).gte('ngay_off', addDays(today, -31)).order('ngay_off', { ascending: false })
    if (!error) setDs(data || [])
  }
  useEffect(() => { load() }, [])

  async function gui() {
    const { off, thay, note } = form
    if (!off) return setErr('Chọn ngày muốn nghỉ.')
    if (thay && thay === off) return setErr('Ngày đi làm thay phải khác ngày nghỉ.')
    setBusy(true); setErr('')
    const { error } = await sb.from('dang_ky_off').insert({ employee_id: me.id, ngay_off: off, lam_thay: thay || null, note: note?.trim() || null })
    setBusy(false)
    if (error) return setErr(error.message)
    setForm(null); setMsg('Đã gửi. Cấp trên duyệt xong, lịch của bạn tự đổi.'); load()
  }
  async function huy(id) { const { error } = await sb.from('dang_ky_off').delete().eq('id', id); if (error) setErr(error.message); else load() }

  return (
    <details className="panel" open={ds.some(x => x.status === 'cho_duyet') || !!form}>
      <summary><b>🗓️ Ngày Off của tôi</b> <span className="note">(quản lý tự chọn ngày nghỉ, cấp trên duyệt)</span></summary>
      {msg && <p className="note">{msg}</p>}{err && <p className="err">{err}</p>}
      {!form && <button className="btn pri" style={{ marginTop: 8 }} onClick={() => { setMsg(''); setErr(''); setForm({ off: addDays(today, 1), thay: '' }) }}>➕ Đăng ký ngày Off</button>}
      {form && (
        <div className="form-mau" style={{ marginTop: 8 }}>
          <div className="row">
            <div><label htmlFor="off1">Ngày muốn nghỉ</label><input id="off1" type="date" min={today} value={form.off} onChange={e => setForm({ ...form, off: e.target.value })} /></div>
            <div><label htmlFor="off2">Đi làm thay vào ngày (không bắt buộc)</label><input id="off2" type="date" min={today} value={form.thay} onChange={e => setForm({ ...form, thay: e.target.value })} /></div>
          </div>
          <p className="note">Ví dụ: nghỉ Thứ Ba, đi làm Chủ nhật thay. Ngày làm thay tính giờ 8:00–17:30. Không chọn ngày làm thay thì ngày nghỉ này không tính công (muốn hưởng lương thì xin nghỉ phép).</p>
          <div><label htmlFor="off3">Ghi chú (không bắt buộc)</label><input id="off3" style={{ width: '100%' }} value={form.note || ''} onChange={e => setForm({ ...form, note: e.target.value })} placeholder="Ví dụ: cuối tuần cửa hàng đông, nghỉ giữa tuần" /></div>
          <div className="row" style={{ margin: '10px 0 0' }}>
            <button className="btn pri" disabled={busy} onClick={gui}>{busy ? 'Đang gửi…' : 'Gửi'}</button>
            <button className="btn" onClick={() => setForm(null)}>Huỷ</button>
          </div>
        </div>
      )}
      {ds.length > 0 && (
        <ul className="hist">
          {ds.map(x => (
            <li key={x.id}>
              <span>Nghỉ <b>{weekday(x.ngay_off)} {dmy(x.ngay_off)}</b>{x.lam_thay && <>, làm thay {weekday(x.lam_thay)} {dmy(x.lam_thay)}</>}</span>
              <span className="acts"><span className={'chip ' + TT[x.status][1]}>{TT[x.status][0]}</span>{x.status === 'cho_duyet' && <button className="btn sm" onClick={() => huy(x.id)}>Huỷ</button>}</span>
            </li>
          ))}
        </ul>
      )}
    </details>
  )
}
