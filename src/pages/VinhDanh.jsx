import { useEffect, useState } from 'react'
import { sb } from '../supabase.js'
import { todayVN, monthStart, addDays } from '../lib/time.js'
import { NutChon } from '../lib/ui.jsx'
import { tenNhom } from '../lib/gioLam.jsx'

const nhom = (r) => tenNhom((r.department || '') + (r.department === 'KSF_CH' && r.site ? ' · ' + r.site : ''))

// Bảng vinh danh: người làm đủ công cả tháng, người tăng ca. Chỉ có tên và số giờ, không có tiền.
export default function VinhDanh({ me }) {
  const thangNay = monthStart(todayVN())
  const thangTruoc = monthStart(addDays(thangNay, -1))
  const [m, setM] = useState(thangTruoc)
  const [rows, setRows] = useState(null); const [err, setErr] = useState('')
  useEffect(() => {
    setRows(null); setErr('')
    sb.rpc('bieu_duong', { m }).then(({ data, error }) => error ? setErr(error.message) : setRows(data || []))
  }, [m])

  const du = (rows || []).filter(r => r.du_cong).sort((a, b) => (b.dung_gio - a.dung_gio) || a.full_name.localeCompare(b.full_name))
  const tc = (rows || []).filter(r => Number(r.gio_tang_ca) > 0).sort((a, b) => b.gio_tang_ca - a.gio_tang_ca)
  const toi = (rows || []).find(r => r.employee_id === me.id)
  const ten = `tháng ${m.slice(5, 7)}/${m.slice(0, 4)}`

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <NutChon value={m} onChange={setM} options={[[thangTruoc, 'Tháng trước'], [thangNay, 'Tháng này (tới hôm nay)']]} />
      {err && <p className="err">{err}</p>}
      {!rows && !err && <p className="note">Đang tải…</p>}
      {toi && (
        <div className="panel hero">
          <h2 style={{ margin: 0 }}>🎉 Cảm ơn {me.full_name.split(' ').pop()}!</h2>
          <p style={{ margin: '6px 0 0' }}>
            {toi.du_cong && <>Bạn đã làm <b>đủ công {ten}</b>{toi.dung_gio ? ', không đi trễ, về sớm buổi nào' : ''}. </>}
            {Number(toi.gio_tang_ca) > 0 && <>Bạn đã <b>tăng ca {Number(toi.gio_tang_ca)} giờ</b>. </>}
            Công ty ghi nhận sự chăm chỉ của bạn.
          </p>
        </div>
      )}
      {rows && (
        <>
          <div className="panel">
            <h2>🏆 Làm đủ công {ten} ({du.length})</h2>
            {du.length === 0 ? <p className="note" style={{ margin: 0 }}>{m === thangNay ? 'Tháng chưa hết, cuối tháng xem lại nhé.' : 'Chưa có ai.'}</p> : (
              <ul className="hist">{du.map(r => (
                <li key={r.employee_id}><span><b>{r.full_name}</b><br /><span className="note">{nhom(r)}</span></span>
                  <span>{r.dung_gio ? <span className="chip ok">⭐ Đủ công, đúng giờ</span> : <span className="chip ok">Đủ công</span>}</span></li>
              ))}</ul>
            )}
          </div>
          <div className="panel">
            <h2>💪 Tăng ca {ten} ({tc.length})</h2>
            {tc.length === 0 ? <p className="note" style={{ margin: 0 }}>Chưa có ai tăng ca (chỉ tính đơn tăng ca đã duyệt).</p> : (
              <ul className="hist">{tc.map((r, i) => (
                <li key={r.employee_id}><span><b>{i < 3 ? ['🥇', '🥈', '🥉'][i] + ' ' : ''}{r.full_name}</b><br /><span className="note">{nhom(r)}</span></span>
                  <span className="chip wait" style={{ whiteSpace: 'nowrap' }}>{Number(r.gio_tang_ca)} giờ</span></li>
              ))}</ul>
            )}
          </div>
          <p className="note">Đủ công: không vắng, không nghỉ phép, đủ số công chuẩn của tháng. Tăng ca: giờ làm thêm theo đơn tăng ca đã được duyệt.</p>
        </>
      )}
    </div>
  )
}
