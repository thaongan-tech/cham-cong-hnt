import { useEffect, useState } from 'react'
import { sb } from '../supabase.js'
import { hhmm, todayVN, addDays, dmy, weekday, vnISO } from '../lib/time.js'
import { GioChon, LY_DO_SUA } from '../lib/ui.jsx'

export default function Duyet({ me }) {
  const [day, setDay] = useState(todayVN())
  const [site, setSite] = useState('')
  const [sites, setSites] = useState([])
  const [rows, setRows] = useState([])
  const [photos, setPhotos] = useState({})
  const [edit, setEdit] = useState(null)
  const [err, setErr] = useState('')

  useEffect(() => { sb.from('sites').select('code,name').order('code').then(({ data }) => setSites(data || [])) }, [])

  async function load() {
    setErr('')
    await sb.rpc('mark_absent_range', { d1: day, d2: day })
    const [emps, att, pun] = await Promise.all([
      sb.from('employees').select('id,code,full_name,title,main_site,kieu,deduct_late').eq('active', true).neq('id', me.id).neq('kieu', 'co_dinh'),
      sb.from('attendance_days').select('*').eq('work_date', day),
      sb.from('punches').select('employee_id,kind,at,photo_path,distance_m,site,lat,lng,ngoai_vung,ly_do_vi_tri')
        .gte('at', vnISO(addDays(day, -1), '20:00')).lte('at', vnISO(addDays(day, 2), '12:00')).order('at'),
    ])
    // chưa chạy SQL 14 (chưa có cột ngoai_vung) thì lấy như cũ
    let pun2 = pun
    if (pun.error) pun2 = await sb.from('punches').select('employee_id,kind,at,photo_path,distance_m,site')
      .gte('at', vnISO(addDays(day, -1), '20:00')).lte('at', vnISO(addDays(day, 2), '12:00')).order('at')
    if (emps.error) return setErr(emps.error.message)
    const byE = Object.fromEntries((att.data || []).map(a => [a.employee_id, a]))
    const pByE = {}; for (const p of pun2.data || []) (pByE[p.employee_id] ||= []).push(p)
    const list = emps.data.filter(e => !site || e.main_site === site).map(e => ({ e, a: byE[e.id], p: pByE[e.id] || [] }))
      .filter(r => r.a || r.p.length)
    setRows(list)
    const paths = list.flatMap(r => r.p.map(p => p.photo_path))
    if (paths.length) {
      const { data } = await sb.storage.from('punch-photos').createSignedUrls(paths, 3600)
      setPhotos(Object.fromEntries((data || []).map(x => [x.path, x.signedUrl])))
    }
  }
  useEffect(() => { load() }, [day, site])

  // Duyệt xuống ca = duyệt cả ngày; duyệt vào ca = chỉ xác nhận lượt vào
  async function approve(ids) {
    const now = new Date().toISOString()
    const { error } = await sb.from('attendance_days').update({ status: 'da_duyet', approved_by: me.id, approved_at: now })
      .eq('work_date', day).in('employee_id', ids)
    if (error) return setErr(error.message)
    await sb.from('attendance_days').update({ duyet_vao_by: me.id, duyet_vao_at: now }).eq('work_date', day).in('employee_id', ids).is('duyet_vao_at', null)
    load()
  }
  async function approveIn(ids) {
    const { error } = await sb.from('attendance_days').update({ duyet_vao_by: me.id, duyet_vao_at: new Date().toISOString() })
      .eq('work_date', day).in('employee_id', ids)
    if (error) setErr(error.message); else load()
  }
  async function approveAll() {
    if (pendingOut.length) await approve(pendingOut)
    if (pendingIn.length) await approveIn(pendingIn)
  }
  async function saveEdit() {
    const { e, i, o } = edit; const reason = (edit.reason || '').trim()
    if (!reason) return setErr('Chọn lý do sửa giờ.')
    const { error } = await sb.rpc('edit_day', { emp: e.id, d: day, i: i ? vnISO(day, i) : null, o: o ? vnISO(o < i ? addDays(day, 1) : day, o) : null, reason })
    if (error) setErr(error.message); else { setEdit(null); load() }
  }
  const cho = rows.filter(r => r.a && r.a.status === 'cho_duyet' && !r.a.absent)
  const pendingOut = cho.filter(r => r.a.out_at && !r.a.ngoai_vung).map(r => r.e.id)
  const pendingIn = cho.filter(r => !r.a.out_at && !r.a.duyet_vao_at && !r.a.ngoai_vung).map(r => r.e.id)
  const pending = [...pendingOut, ...pendingIn]

  return (
    <div>
      <div className="row">
        <div><label htmlFor="d">Ngày</label><input id="d" type="date" value={day} max={todayVN()} onChange={e => setDay(e.target.value)} /></div>
        <div><label htmlFor="s">Điểm làm việc</label>
          <select id="s" value={site} onChange={e => setSite(e.target.value)}><option value="">Tất cả người tôi duyệt</option>{sites.map(s => <option key={s.code} value={s.code}>{s.name}</option>)}</select></div>
        <button className="btn pri" disabled={!pending.length} onClick={approveAll}>Duyệt tất cả ({pending.length})</button>
      </div>
      <p className="note">{weekday(day)} {dmy(day)}. Bấm vào ảnh để xem lớn. Sửa giờ cần ghi lý do; app lưu tên người sửa.</p>
      {err && <p className="err">{err}</p>}
      <div className="panel scroll">
        <table className="stack">
          <thead><tr><th>Ảnh</th><th>Nhân viên</th><th>Vào</th><th>Ra</th><th className="n">Trễ/sớm</th><th className="n">Cách</th><th className="n">Công</th><th>Trạng thái</th><th></th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan="9" className="note">Không có ai chấm công hoặc vắng trong ngày này.</td></tr>}
            {rows.map(({ e, a, p }) => {
              const pin = p.find(x => x.kind === 'vao'), pout = [...p].reverse().find(x => x.kind === 'ra')
              const isEd = edit?.e.id === e.id
              return (
                <tr key={e.id}>
                  <td data-l="Ảnh" style={{ display: 'flex', gap: 4 }}>
                    {[pin, pout].filter(Boolean).map(x => <a key={x.photo_path} href={photos[x.photo_path]} target="_blank" rel="noreferrer"><img className="av" src={photos[x.photo_path]} alt={x.kind} /></a>)}
                  </td>
                  <td data-l="Nhân viên"><b>{e.full_name}</b><br /><span className="note">{e.title}{a?.edit_reason ? ' · đã sửa: ' + a.edit_reason : ''}</span>
                    {p.filter(x => x.ngoai_vung).map(x => <div key={x.at} className="ngoai-tag">⚠️ {x.kind === 'vao' ? 'Vào' : 'Ra'} ngoài vị trí, cách {Math.round(x.distance_m)} m. Lý do: {x.ly_do_vi_tri}{x.lat != null && <> · <a href={`https://maps.google.com/?q=${x.lat},${x.lng}`} target="_blank" rel="noreferrer">bản đồ</a></>}</div>)}</td>
                  <td data-l="Vào" className="t">{isEd ? <GioChon id="ei" value={edit.i} from="00:00" onChange={v => setEdit({ ...edit, i: v })} /> : a?.absent ? '—' : hhmm(a?.in_at || pin?.at)}</td>
                  <td data-l="Ra" className="t">{isEd ? <GioChon id="eo" value={edit.o} from="00:00" onChange={v => setEdit({ ...edit, o: v })} /> : a?.absent ? '—' : (a?.out_at ? hhmm(a.out_at) : '…')}</td>
                  <td data-l="Trễ/sớm" className={'n' + (a && e.deduct_late && a.late_min + a.early_min ? ' late' : '')}>{a ? a.late_min + a.early_min + '′' : ''}</td>
                  <td data-l="Cách" className="n">{pin?.distance_m != null ? pin.distance_m + ' m' : '—'}</td>
                  <td data-l="Công" className="n">{a ? Number(a.cong).toFixed(2) : ''}</td>
                  <td data-l="Trạng thái">{a?.absent ? <span className="chip bad">Vắng</span> : a?.status === 'da_duyet' ? <span className="chip ok">{a.tu_duyet && !a.approved_by ? 'App tự duyệt' : 'Đã duyệt'}</span> : a?.duyet_vao_at ? <span className="chip ok">{a.tu_duyet ? 'App tự duyệt vào ca' : 'Đã duyệt vào ca'}</span> : <span className="chip wait">Chờ duyệt</span>}</td>
                  <td>
                    {isEd ? <div style={{ display: 'grid', gap: 6 }}>
                      <select aria-label="Lý do sửa" value={LY_DO_SUA.includes(edit.reason) ? edit.reason : (edit.reason ? 'khac' : '')} onChange={x => setEdit({ ...edit, reason: x.target.value === 'khac' ? ' ' : x.target.value })}>
                        <option value="">— Chọn lý do sửa —</option>{LY_DO_SUA.map(l => <option key={l}>{l}</option>)}<option value="khac">Lý do khác…</option>
                      </select>
                      {edit.reason && !LY_DO_SUA.includes(edit.reason) && <input placeholder="Ghi lý do" value={edit.reason.trim()} onChange={x => setEdit({ ...edit, reason: x.target.value || ' ' })} />}
                      <div style={{ display: 'flex', gap: 6 }}><button className="btn pri" onClick={saveEdit}>Lưu</button><button className="btn" onClick={() => setEdit(null)}>Huỷ</button></div>
                    </div> : <div style={{ display: 'flex', gap: 6 }}>
                      {a && !a.absent && a.status !== 'da_duyet' && !a.out_at && !a.duyet_vao_at && <button className="btn pri" onClick={() => approveIn([e.id])}>Duyệt vào ca</button>}
                      {a && !a.absent && a.status !== 'da_duyet' && a.out_at && <button className="btn pri" onClick={() => approve([e.id])}>Duyệt xuống ca</button>}
                      <button className="btn" onClick={() => setEdit({ e, i: a?.in_at ? hhmm(a.in_at) : '', o: a?.out_at ? hhmm(a.out_at) : '', reason: '' })}>Sửa</button>
                    </div>}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
