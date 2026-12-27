import { useEffect, useState } from 'react'
import { sb } from '../supabase.js'
import { todayVN, dmy, weekday, hhmm, monthStart, addDays, daysInMonth } from '../lib/time.js'
import { NutChon } from '../lib/ui.jsx'
import { GioLam, useNguong } from '../lib/gioLam.jsx'

// Kế toán, Giám đốc: ai đã gửi lịch ca tuần sau
function LichTuanGui() {
  const tuanSau = addDays(todayVN(), 7 - ((new Date(todayVN() + 'T12:00:00+07:00').getUTCDay() + 6) % 7))
  const [rows, setRows] = useState(null)
  useEffect(() => {
    Promise.all([
      sb.from('employees').select('id,full_name,role,department,main_site').eq('active', true).in('role', ['quan_ly_cua_hang', 'quan_ly_chuoi', 'truong_bo_phan']).order('full_name'),
      sb.from('lich_tuan_gui').select('*').eq('week', tuanSau),
    ]).then(([e, g]) => { const m = Object.fromEntries((g.data || []).map(x => [x.created_by, x])); setRows((e.data || []).map(x => ({ ...x, g: m[x.id] }))) })
  }, [])
  if (!rows?.length) return null
  const da = rows.filter(r => r.g).length
  return (
    <div className="panel">
      <h2>📅 Lịch ca tuần {dmy(tuanSau)}: {da}/{rows.length} quản lý đã gửi</h2>
      <ul className="hist">{rows.map(r => (
        <li key={r.id}><span><b>{r.full_name}</b><br /><span className="note">{r.department}{r.main_site ? ' · ' + r.main_site : ''}</span></span>
          {r.g ? <span className={'chip ' + (r.g.dung_han ? 'ok' : 'wait')}>Đã gửi {hhmm(r.g.gui_luc)} {dmy(r.g.gui_luc.slice(0, 10))}{r.g.dung_han ? '' : ' (trễ)'}</span> : <span className="chip bad">Chưa gửi</span>}</li>
      ))}</ul>
      <p className="note" style={{ marginBottom: 0 }}>Hạn 12:00 Chủ nhật. App tự nhắc quản lý chưa gửi vào chiều Thứ Bảy và sáng Chủ nhật.</p>
    </div>
  )
}

// Giờ làm cả tháng của từng người: thực tế (theo chấm công) hoặc theo lịch xếp
function GioThang() {
  const today = todayVN()
  const [m, setM] = useState(monthStart(today))
  const [xem, setXem] = useState('lam')
  const [rows, setRows] = useState(null); const [err, setErr] = useState('')
  const [nguong] = useNguong()
  useEffect(() => {
    const cuoi = addDays(m, daysInMonth(m) - 1)
    setRows(null); setErr('')
    sb.rpc('gio_lam', { d1: m, d2: cuoi }).then(({ data, error }) => error ? setErr(error.message) : setRows(data || []))
  }, [m])
  const data = (rows || []).map(r => ({ ...r, gio: Number(xem === 'lam' ? r.gio_lam : r.gio_xep) }))
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <div className="row" style={{ margin: 0 }}>
        <div><label htmlFor="gm">Giờ làm tháng</label><input id="gm" type="month" value={m.slice(0, 7)} max={today.slice(0, 7)} onChange={e => e.target.value && setM(e.target.value + '-01')} /></div>
        <NutChon value={xem} onChange={setXem} options={[['lam', 'Giờ làm thực tế'], ['xep', 'Giờ theo lịch xếp']]} />
      </div>
      {err && <p className="err">{err}</p>}
      {!rows ? <p className="note">Đang tải…</p> : data.length > 1 &&
        <GioLam rows={data} nguong={nguong} tieuDe={xem === 'lam' ? 'Giờ làm thực tế (theo chấm công)' : 'Giờ theo lịch xếp ca'}
          ghiChu={`So từng người với trung bình cùng cửa hàng / bộ phận. Lệch quá ${nguong}% thì app gợi ý điều chỉnh lịch. Người nghỉ phép dài ngày có thể bị báo ít giờ, quản lý tự xem xét.`} />}
    </div>
  )
}

const NGHI = { phep_co_luong: 'Nghỉ phép', nua_ngay_co_luong: 'Phép nửa ngày', khong_luong: 'Nghỉ không lương', nua_ngay_khong_luong: 'Nửa ngày không lương', cong_tac: '🧳 Công tác' }

// Tổng quan một ngày: ai đã vào ca, ai trễ, ai chưa vào, ai nghỉ; số đơn đang chờ duyệt
export default function TongQuan({ me }) {
  const today = todayVN()
  const [day, setDay] = useState(today)
  const [rows, setRows] = useState(null)
  const [cho, setCho] = useState({ don: 0, ca: 0, cong: 0 })
  const [err, setErr] = useState('')

  async function load() {
    setErr('')
    const [t, l, r, a, c, o] = await Promise.all([
      sb.rpc('tong_quan', { d: day }),
      sb.from('leaves').select('id', { count: 'exact', head: true }).eq('status', 'cho_duyet').neq('employee_id', me.id),
      sb.from('shift_requests').select('id', { count: 'exact', head: true }).eq('status', 'cho_duyet').neq('employee_id', me.id),
      sb.from('attendance_days').select('employee_id', { count: 'exact', head: true }).eq('status', 'cho_duyet').eq('absent', false).neq('employee_id', me.id).eq('work_date', day),
      sb.from('cong_tac').select('id', { count: 'exact', head: true }).eq('status', 'cho_duyet').neq('employee_id', me.id),
      sb.from('dang_ky_off').select('id', { count: 'exact', head: true }).eq('status', 'cho_duyet').neq('employee_id', me.id),
    ])
    if (t.error) return setErr(t.error.message)
    setRows(t.data || []); setCho({ don: (l.count || 0) + (c.count || 0) + (o.count || 0), ca: r.count || 0, cong: a.count || 0 })
  }
  useEffect(() => { load(); if (day !== today) return; const id = setInterval(load, 60_000); return () => clearInterval(id) }, [day])

  if (!rows) return <p className="note">{err || 'Đang tải…'}</p>
  const now = Date.now()
  const coLich = rows.filter(r => !r.off)
  const nghi = rows.filter(r => r.nghi)
  const vao = coLich.filter(r => r.in_at)
  const tre = vao.filter(r => r.late_min > 0)
  const chua = coLich.filter(r => !r.in_at && !r.nghi && (r.absent || (r.s && new Date(r.s).getTime() <= now)))
  const sap = coLich.filter(r => !r.in_at && !r.nghi && !r.absent && r.s && new Date(r.s).getTime() > now)
  const dangLam = vao.filter(r => !r.out_at)

  const List = ({ title, items, right, cls }) => (
    <div className="panel">
      <h2>{title} ({items.length})</h2>
      {items.length === 0 ? <p className="note" style={{ margin: 0 }}>Không có ai.</p> : (
        <ul className="hist">{items.map(r => <li key={r.employee_id}><span><b>{r.full_name}</b><br /><span className="note">{r.site}</span></span><span className={cls} style={{ textAlign: 'right' }}>{right(r)}</span></li>)}</ul>
      )}
    </div>
  )

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <div className="row" style={{ margin: 0 }}>
        <div><label htmlFor="tqd">Ngày</label><input id="tqd" type="date" value={day} max={today} onChange={e => e.target.value && setDay(e.target.value)} /></div>
        <span className="note">{weekday(day)} {dmy(day)}{day === today ? ' · tự cập nhật mỗi phút' : ''}</span>
      </div>
      {err && <p className="err">{err}</p>}
      <div className="kpis">
        <div className="kpi"><b>{vao.length}/{coLich.length - nghi.length}</b><span>đã vào ca / cần đi làm</span></div>
        <div className="kpi"><b className={tre.length ? 'late' : ''}>{tre.length}</b><span>đi trễ</span></div>
        <div className="kpi"><b className={chua.length ? 'late' : ''}>{chua.length}</b><span>{day === today ? 'quá giờ chưa vào' : 'vắng'}</span></div>
        <div className="kpi"><b>{nghi.length}</b><span>nghỉ phép, công tác</span></div>
      </div>
      {(cho.don + cho.ca + cho.cong) > 0 && (
        <div className="panel row" style={{ margin: 0, justifyContent: 'space-between' }}>
          <span>Đang chờ bạn duyệt: <b>{cho.don}</b> ngày nghỉ, <b>{cho.ca}</b> đơn đổi ca, <b>{cho.cong}</b> lượt công ngày này.</span>
          <span className="row" style={{ margin: 0 }}>
            <button className="btn pri" onClick={() => { location.hash = 'don' }}>Duyệt đơn</button>
            <button className="btn" onClick={() => { location.hash = 'duyet' }}>Duyệt công</button>
          </span>
        </div>
      )}
      <List title={day === today ? 'Quá giờ chưa vào ca' : 'Vắng'} items={chua} cls="late" right={r => r.s ? 'ca ' + hhmm(r.s) : 'vắng'} />
      <List title="Đi trễ" items={tre} cls="late" right={r => `vào ${hhmm(r.in_at)} · trễ ${r.late_min}′`} />
      {day === today && <List title="Đang làm" items={dangLam} right={r => 'vào ' + hhmm(r.in_at)} />}
      {day === today && sap.length > 0 && <List title="Chưa tới giờ vào ca" items={sap} right={r => 'ca ' + hhmm(r.s)} />}
      <List title="Nghỉ phép, công tác" items={nghi} right={r => NGHI[r.nghi] || r.nghi} />
      {['ke_toan', 'giam_doc'].includes(me.role) && <LichTuanGui />}
      <GioThang />
    </div>
  )
}
