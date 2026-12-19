import { useEffect, useState } from 'react'
import { sb } from '../supabase.js'
import { hhmm, todayVN, addDays, dmy, weekday, monthStart, daysInMonth, vnISO } from '../lib/time.js'
import NhacChamCong from '../NhacChamCong.jsx'
import { useNoiCham, NoiCham } from '../lib/noiCham.jsx'
import { GioChon, NutChon, ChonFile, taiFile, moFile, LY_DO_NGHI, LY_DO_CA, LY_DO_CONG_TAC, NOI_CONG_TAC, NgayTag } from '../lib/ui.jsx'

const LOAI = { phep_co_luong: 'Nghỉ phép cả ngày', nua_ngay_co_luong: 'Nghỉ phép nửa ngày', khong_luong: 'Nghỉ không lương', nua_ngay_khong_luong: 'Nửa ngày không lương' }
const TT = { cho_duyet: ['Chờ duyệt', 'wait'], da_duyet: ['Đã duyệt', 'ok'], tu_choi: ['Từ chối', 'bad'] }
const Chip = ({ s }) => <span className={'chip ' + TT[s][1]}>{TT[s][0]}</span>

// Công của tôi + xin nghỉ phép + xin đổi ca / tăng ca
export default function CuaToi({ me }) {
  const today = todayVN()
  const [month, setMonth] = useState(monthStart(today))
  const [days, setDays] = useState([])
  const noi = useNoiCham(me, month, addDays(month, daysInMonth(month)))
  const [sum, setSum] = useState(null)
  const [leaves, setLeaves] = useState([])
  const [reqs, setReqs] = useState([])
  const [trips, setTrips] = useState([])
  const [form, setForm] = useState(null)
  const [tpl, setTpl] = useState([])
  useEffect(() => { sb.from('shift_templates').select('*').order('start_time').then(({ data }) => setTpl(data || [])) }, [])
  const [err, setErr] = useState(''); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false)
  const last = addDays(month, daysInMonth(month) - 1)
  const y = Number(today.slice(0, 4))

  async function load() {
    setErr('')
    const [a, c, ch, p, l, r, t] = await Promise.all([
      sb.from('attendance_days').select('*').eq('employee_id', me.id).gte('work_date', month).lte('work_date', last).order('work_date', { ascending: false }),
      sb.rpc('cong_thang', { emp: me.id, m: month }),
      sb.rpc('cong_chuan', { emp: me.id, m: month }),
      sb.rpc('phep_nam', { emp: me.id, y }),
      sb.from('leaves').select('*').eq('employee_id', me.id).gte('day', `${y}-01-01`).order('day', { ascending: false }),
      sb.from('shift_requests').select('*').eq('employee_id', me.id).order('work_date', { ascending: false }).limit(20),
      sb.from('cong_tac').select('*').eq('employee_id', me.id).order('tu', { ascending: false }).limit(20),
    ])
    setDays(a.data || []); setLeaves(l.data || []); setReqs(r.data || []); setTrips(t.data || [])
    setSum({ cong: c.data, chuan: ch.data, phep: p.data?.[0] || p.data })
  }
  useEffect(() => { load() }, [month])

  async function sendLeave() {
    const { from, to, ca, phep, buoi, lyDo, note, file } = form
    const nua = ca === 'nua'
    const den = nua ? from : to
    if (!from || !den || den < from) return setErr('Chọn ngày bắt đầu và ngày kết thúc.')
    if (nua && !buoi) return setErr('Chọn nghỉ buổi sáng hay buổi chiều.')
    if (!lyDo) return setErr('Chọn lý do nghỉ.')
    if (lyDo === 'Khác' && !note?.trim()) return setErr('Ghi rõ lý do vào ô Ghi thêm.')
    const loai = nua ? (phep ? 'nua_ngay_co_luong' : 'nua_ngay_khong_luong') : (phep ? 'phep_co_luong' : 'khong_luong')
    setBusy(true); setErr('')
    let dinh_kem = null
    try { dinh_kem = await taiFile(me, file) } catch (e) { setBusy(false); return setErr(e.message) }
    const ghi = [lyDo, note?.trim()].filter(Boolean).join(': ')
    const rows = []; for (let d = from; d <= den; d = addDays(d, 1)) rows.push({ employee_id: me.id, day: d, loai, buoi: nua ? buoi : null, ly_do: lyDo, note: ghi, dinh_kem })
    if (rows.length > 31) { setBusy(false); return setErr('Mỗi đơn tối đa 31 ngày.') }
    const { error } = await sb.from('leaves').insert(rows)
    setBusy(false)
    if (error) return setErr(error.code === '23505' ? 'Có ngày đã xin nghỉ rồi.' : error.message)
    setForm(null); setMsg('Đã gửi đơn nghỉ. Quản lý sẽ duyệt.'); load()
  }
  async function sendShift() {
    const { date, kind, ca, s: s0, e: e0, lyDo, note, file } = form
    const t = tpl.find(x => x.code === ca)
    const s = t ? t.start_time.slice(0, 5) : s0, e = t ? t.end_time.slice(0, 5) : e0
    if (!date || !s || !e) return setErr('Chọn ngày và ca (hoặc giờ bắt đầu, giờ kết thúc).')
    if (!lyDo) return setErr('Chọn lý do giúp quản lý duyệt nhanh hơn.')
    if (lyDo === 'Khác' && !note?.trim()) return setErr('Ghi rõ lý do vào ô Ghi thêm.')
    setBusy(true); setErr('')
    let dinh_kem = null
    try { dinh_kem = await taiFile(me, file) } catch (er) { setBusy(false); return setErr(er.message) }
    const { error } = await sb.from('shift_requests').insert({
      employee_id: me.id, work_date: date, kind, site: t?.site || me.main_site, reason: [lyDo, note?.trim()].filter(Boolean).join(': '),
      ly_do: lyDo, dinh_kem, start_at: vnISO(date, s), end_at: vnISO(e <= s ? addDays(date, 1) : date, e),
    })
    setBusy(false)
    if (error) return setErr(error.message)
    setForm(null); setMsg('Đã gửi yêu cầu. Quản lý sẽ duyệt.'); load()
  }
  async function sendTrip() {
    const { from, to, noi, noiKhac, lyDo, note, file } = form
    const noiDen = noi === 'Khác' ? noiKhac?.trim() : [noi, noiKhac?.trim()].filter(Boolean).join(', ')
    if (!from || !to || to < from) return setErr('Chọn ngày đi và ngày về.')
    if (!noiDen) return setErr('Chọn hoặc ghi nơi đến.')
    if (!lyDo) return setErr('Chọn lý do đi công tác.')
    if (lyDo === 'Khác' && !note?.trim()) return setErr('Ghi rõ lý do vào ô Ghi thêm.')
    setBusy(true); setErr('')
    let dinh_kem = null
    try { dinh_kem = await taiFile(me, file) } catch (e) { setBusy(false); return setErr(e.message) }
    const { error } = await sb.from('cong_tac').insert({ employee_id: me.id, tu: from, den: to, noi_den: noiDen, ly_do: lyDo, note: note?.trim() || null, dinh_kem })
    setBusy(false)
    if (error) return setErr(error.message.includes('check') ? 'Mỗi lần báo tối đa 60 ngày.' : error.message)
    setForm(null); setMsg('Đã gửi lịch công tác. Quản lý duyệt xong thì những ngày đó không cần chấm công.'); load()
  }
  async function cancel(table, id) {
    const { error } = await sb.from(table).delete().eq('id', id)
    if (error) setErr(error.message); else load()
  }
  const set = (k) => (ev) => setForm({ ...form, [k]: ev.target.value })
  const put = (k) => (v) => setForm({ ...form, [k]: v })
  const tplMinh = tpl.filter(t => t.site === me.main_site || (me.extra_sites || []).includes(t.site))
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
        <button className="btn pri" onClick={() => { setMsg(''); setErr(''); setForm({ t: 'leave', from: addDays(today, 1), to: addDays(today, 1), ca: 'ca', phep: true }) }}>Xin nghỉ phép</button>
        <button className="btn pri" onClick={() => { setMsg(''); setErr(''); setForm({ t: 'shift', date: today, kind: 'tang_ca', ca: 'G', s: '', e: '' }) }}>Xin đổi ca / tăng ca</button>
        <button className="btn pri" onClick={() => { setMsg(''); setErr(''); setForm({ t: 'trip', from: addDays(today, 1), to: addDays(today, 1) }) }}>🧳 Báo lịch công tác</button>
      </div>
      {msg && <p className="note" style={{ margin: 0 }}>{msg}</p>}
      {err && <p className="err" style={{ margin: 0 }}>{err}</p>}

      {form?.t === 'leave' && (
        <div className="panel form-mau">
          <h2>Đơn xin nghỉ</h2>
          <label>1. Nghỉ bao lâu?</label>
          <NutChon value={form.ca} onChange={put('ca')} options={[['ca', 'Cả ngày'], ['nua', 'Nửa ngày']]} />
          {form.ca === 'nua' && <NutChon value={form.buoi} onChange={put('buoi')} options={[['sang', 'Buổi sáng'], ['chieu', 'Buổi chiều']]} />}
          <div className="row">
            <div><label htmlFor="lf">{form.ca === 'nua' ? 'Ngày nghỉ' : 'Từ ngày'}</label><input id="lf" type="date" value={form.from} onChange={ev => setForm({ ...form, from: ev.target.value, to: form.to < ev.target.value ? ev.target.value : form.to })} /></div>
            {form.ca !== 'nua' && <div><label htmlFor="lt">Đến ngày</label><input id="lt" type="date" value={form.to} min={form.from} onChange={set('to')} /></div>}
          </div>
          <label>2. Tính vào đâu?</label>
          <NutChon value={form.phep ? 'p' : 'k'} onChange={v => setForm({ ...form, phep: v === 'p' })} options={[['p', `Trừ phép năm${ph ? ` (còn ${Number(ph.con_lai)})` : ''}`], ['k', 'Nghỉ không lương']]} />
          <label>3. Lý do</label>
          <NutChon value={form.lyDo} onChange={put('lyDo')} options={LY_DO_NGHI.map(x => [x, x])} />
          <div style={{ marginTop: 8 }}><label htmlFor="ln">Ghi thêm {form.lyDo === 'Khác' ? '(bắt buộc)' : '(không bắt buộc)'}</label><input id="ln" style={{ width: '100%' }} value={form.note || ''} onChange={set('note')} placeholder="Ví dụ: khám bệnh ở BV Chợ Rẫy" /></div>
          <div style={{ marginTop: 8 }}><ChonFile file={form.file} onChange={put('file')} /></div>
          <p className="note">Nghỉ ốm nên chụp giấy khám bệnh, đơn thuốc để quản lý duyệt nhanh.</p>
          <div className="row" style={{ margin: 0 }}>
            <button className="btn pri" disabled={busy} onClick={sendLeave}>{busy ? 'Đang gửi…' : 'Gửi đơn'}</button>
            <button className="btn" onClick={() => setForm(null)}>Huỷ</button>
          </div>
        </div>
      )}

      {form?.t === 'shift' && (
        <div className="panel form-mau">
          <h2>Đơn đổi ca / tăng ca</h2>
          <label>1. Bạn muốn</label>
          <NutChon value={form.kind} onChange={put('kind')} options={[['tang_ca', 'Tăng ca (làm thêm giờ)'], ['doi_ca', 'Đổi giờ ca']]} />
          <div className="row"><div><label htmlFor="sd">Ngày</label><input id="sd" type="date" value={form.date} onChange={set('date')} /></div></div>
          <label>2. {form.kind === 'tang_ca' ? 'Giờ làm cả ngày sau khi tăng ca' : 'Ca muốn làm'}</label>
          <NutChon value={form.ca} onChange={put('ca')} options={[...tplMinh.map(t => [t.code, `${t.name} ${t.start_time.slice(0, 5)}–${t.end_time.slice(0, 5)}`]), ['G', 'Chọn giờ']]} />
          {form.ca === 'G' && (
            <div className="row">
              <GioChon id="ss" label="Giờ bắt đầu" value={form.s} onChange={put('s')} />
              <GioChon id="se" label="Giờ kết thúc" from="00:00" value={form.e} onChange={put('e')} />
            </div>
          )}
          {form.kind === 'tang_ca' && <p className="note">Chọn giờ của cả ngày (ví dụ ca 8:00–17:00 xin làm thêm tới 19:00 thì chọn 08:00 và 19:00).</p>}
          <label>3. Lý do</label>
          <NutChon value={form.lyDo} onChange={put('lyDo')} options={LY_DO_CA.map(x => [x, x])} />
          <div style={{ marginTop: 8 }}><label htmlFor="sr">Ghi thêm {form.lyDo === 'Khác' ? '(bắt buộc)' : '(không bắt buộc)'}</label><input id="sr" style={{ width: '100%' }} value={form.note || ''} onChange={set('note')} placeholder="Ví dụ: đổi với bạn Lan" /></div>
          <div style={{ marginTop: 8 }}><ChonFile file={form.file} onChange={put('file')} /></div>
          <div className="row" style={{ margin: 0 }}>
            <button className="btn pri" disabled={busy} onClick={sendShift}>{busy ? 'Đang gửi…' : 'Gửi yêu cầu'}</button>
            <button className="btn" onClick={() => setForm(null)}>Huỷ</button>
          </div>
        </div>
      )}

      {form?.t === 'trip' && (
        <div className="panel form-mau">
          <h2>Báo lịch công tác</h2>
          <div className="row">
            <div><label htmlFor="cf">Ngày đi</label><input id="cf" type="date" value={form.from} onChange={ev => setForm({ ...form, from: ev.target.value, to: form.to < ev.target.value ? ev.target.value : form.to })} /></div>
            <div><label htmlFor="ct">Ngày về</label><input id="ct" type="date" value={form.to} min={form.from} onChange={set('to')} /></div>
          </div>
          <label>1. Đi đâu?</label>
          <NutChon value={form.noi} onChange={put('noi')} options={[...NOI_CONG_TAC, 'Khác'].map(x => [x, x])} />
          <div style={{ marginTop: 8 }}><label htmlFor="cn">{form.noi === 'Khác' ? 'Ghi nơi đến (bắt buộc)' : 'Ghi rõ nơi đến (không bắt buộc)'}</label><input id="cn" style={{ width: '100%' }} value={form.noiKhac || ''} onChange={set('noiKhac')} placeholder="Ví dụ: kho khách hàng ở KCN Sóng Thần" /></div>
          <label>2. Lý do</label>
          <NutChon value={form.lyDo} onChange={put('lyDo')} options={LY_DO_CONG_TAC.map(x => [x, x])} />
          <div style={{ marginTop: 8 }}><label htmlFor="cg">Ghi thêm {form.lyDo === 'Khác' ? '(bắt buộc)' : '(không bắt buộc)'}</label><input id="cg" style={{ width: '100%' }} value={form.note || ''} onChange={set('note')} placeholder="Ví dụ: đi cùng anh Cảnh" /></div>
          <div style={{ marginTop: 8 }}><ChonFile file={form.file} onChange={put('file')} /></div>
          <p className="note">Được duyệt rồi thì những ngày công tác không cần chấm công mà vẫn được tính đủ công, không trừ phép năm.</p>
          <div className="row" style={{ margin: 0 }}>
            <button className="btn pri" disabled={busy} onClick={sendTrip}>{busy ? 'Đang gửi…' : 'Gửi'}</button>
            <button className="btn" onClick={() => setForm(null)}>Huỷ</button>
          </div>
        </div>
      )}

      {(leaves.length > 0 || reqs.length > 0 || trips.length > 0) && (
        <div className="panel">
          <h2>Đơn của tôi</h2>
          <ul className="hist">
            {trips.map(t => (
              <li key={'t' + t.id}><NgayTag day={t.tu} /><span>🧳 Công tác {t.noi_den}{t.den !== t.tu && <>, đến {dmy(t.den)}</>}{t.dinh_kem && <> · <a href="#" onClick={ev => { ev.preventDefault(); moFile(t.dinh_kem) }}>file</a></>}</span>
                <span className="acts"><Chip s={t.status} />{t.status === 'cho_duyet' && <button className="btn sm" onClick={() => cancel('cong_tac', t.id)}>Huỷ</button>}</span></li>
            ))}
            {leaves.slice(0, 20).map(l => (
              <li key={'l' + l.id}><NgayTag day={l.day} /><span>{LOAI[l.loai]}{l.buoi ? (l.buoi === 'sang' ? ' (sáng)' : ' (chiều)') : ''}{l.dinh_kem && <> · <a href="#" onClick={ev => { ev.preventDefault(); moFile(l.dinh_kem) }}>file</a></>}</span>
                <span className="acts"><Chip s={l.status} />{l.status === 'cho_duyet' && <button className="btn sm" onClick={() => cancel('leaves', l.id)}>Huỷ</button>}</span></li>
            ))}
            {reqs.map(r => (
              <li key={'r' + r.id}><NgayTag day={r.work_date} /><span>{r.kind === 'tang_ca' ? 'Tăng ca' : 'Đổi ca'} {hhmm(r.start_at)}–{hhmm(r.end_at)}</span>
                <span className="acts"><Chip s={r.status} />{r.status === 'cho_duyet' && <button className="btn sm" onClick={() => cancel('shift_requests', r.id)}>Huỷ</button>}</span></li>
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
              <NgayTag day={d.work_date} today={today} />
              <span className="t" style={{ flex: 1 }}>
                {d.cong_tac && !d.in_at ? <span className="chip ct">🧳 {d.edit_reason || 'Công tác'} · {Number(d.cong) > 0 ? Number(d.cong) + ' công' : 'đủ công'}</span> : d.absent ? <span className="late">Vắng</span> : <>{hhmm(d.in_at)}–{d.out_at ? hhmm(d.out_at) : '…'} · {Number(d.cong)} công</>}
                {(d.late_min + d.early_min) > 0 && <span className={me.deduct_late ? 'late' : ''}> · {d.late_min + d.early_min}′</span>}
                {(() => { const n = noi(d); return <NoiCham v={n.vao} ra={n.ra} ten={n.ten} /> })()}
                </span>
              <Chip s={d.status} />
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
