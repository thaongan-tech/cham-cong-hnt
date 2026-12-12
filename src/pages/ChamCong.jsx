import { useEffect, useRef, useState } from 'react'
import { sb } from '../supabase.js'
import { hhmm, todayVN, addDays, dmy, weekday } from '../lib/time.js'
import { NgayTag, NutChon } from '../lib/ui.jsx'

const LY_DO_VI_TRI = ['Đi giao hàng, công tác bên ngoài', 'Hỗ trợ ở điểm khác', 'Định vị điện thoại bị lệch', 'Quên chấm khi ở chỗ làm', 'Khác']
import { useNoiCham, NoiCham } from '../lib/noiCham.jsx'

// Thu nhỏ ảnh trước khi tải lên (cạnh dài 800 px, JPEG)
async function shrink(file) {
  const img = await createImageBitmap(file)
  const k = Math.min(1, 800 / Math.max(img.width, img.height))
  const c = document.createElement('canvas'); c.width = img.width * k; c.height = img.height * k
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
  return new Promise(r => c.toBlob(r, 'image/jpeg', 0.7))
}
// Lấy vị trí sẵn ngay khi mở trang, để lúc bấm chấm công không phải chờ lâu
let warm = null
function warmUp() {
  if (!navigator.geolocation) return
  navigator.geolocation.getCurrentPosition(p => { warm = { c: p.coords, t: Date.now() } }, () => {}, { enableHighAccuracy: true, timeout: 20000, maximumAge: 30000 })
}
function locate() {
  if (warm && Date.now() - warm.t < 60000) return Promise.resolve(warm.c)
  return new Promise((ok, no) => navigator.geolocation
    ? navigator.geolocation.getCurrentPosition(p => ok(p.coords), e => no(e), { enableHighAccuracy: true, timeout: 20000, maximumAge: 30000 })
    : no(new Error('Điện thoại không hỗ trợ định vị')))
}

export default function ChamCong({ me }) {
  const [now, setNow] = useState(new Date())
  const [sites, setSites] = useState([])
  const [site, setSite] = useState(me.main_site)
  const [days, setDays] = useState([])
  const [shift, setShift] = useState(null)
  const [last, setLast] = useState(null)
  const [msg, setMsg] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false)
  const [preview, setPreview] = useState(null)
  const cam = useRef()
  const today = todayVN()
  const [ngoai, setNgoai] = useState(null)   // chấm ngoài bán kính: { path, pos, kind, thongBao, lyDo, ghiChu }
  const noi = useNoiCham(me, addDays(todayVN(), -7), todayVN())

  useEffect(() => { const t = setInterval(() => setNow(new Date()), 15000); return () => clearInterval(t) }, [])
  useEffect(() => {
    sb.from('sites').select('*').then(({ data }) => {
      const stores = ['PN', 'TP', 'Q2', 'RVS', 'RC']
      setSites((data || []).filter(s => s.code === me.main_site || me.extra_sites.includes(s.code) || (me.any_store && stores.includes(s.code))))
    })
  }, [me])
  async function load() {
    const from = addDays(today, -6)
    const [a, s, p] = await Promise.all([
      sb.from('attendance_days').select('*').eq('employee_id', me.id).gte('work_date', from).order('work_date', { ascending: false }),
      sb.from('schedules').select('*').eq('employee_id', me.id).eq('work_date', today).maybeSingle(),
      sb.from('punches').select('kind,at,site').eq('employee_id', me.id).order('at', { ascending: false }).limit(1),
    ])
    setDays(a.data || []); setShift(s.data); setLast(p.data?.[0] || null)
    if (s.data?.site) setSite(s.data.site)
  }
  useEffect(() => { load(); warmUp() }, [])

  // Đang trong ca nếu lượt gần nhất là "vào" trong vòng 50 giờ
  const inShift = last && last.kind === 'vao' && (Date.now() - new Date(last.at)) < 50 * 3600e3
  const kind = inShift ? 'ra' : 'vao'

  async function onPhoto(e) {
    const f = e.target.files?.[0]; if (!f) return
    // Chặn dùng ảnh cũ trong thư viện: ảnh phải vừa chụp (trong 3 phút)
    if (f.lastModified && Date.now() - f.lastModified > 3 * 60e3) {
      e.target.value = ''
      return setErr('Ảnh này không phải vừa chụp. Bấm lại nút và chụp ảnh mới bằng máy ảnh, không chọn ảnh có sẵn.')
    }
    setBusy(true); setErr(''); setMsg('Đang lấy vị trí…')
    try {
      const pos = await locate()
      setMsg('Đang gửi ảnh…')
      const blob = await shrink(f)
      setPreview(URL.createObjectURL(blob))
      const path = `${me.id}/${today}/${Date.now()}-${kind}.jpg`
      const up = await sb.storage.from('punch-photos').upload(path, blob, { contentType: 'image/jpeg' })
      if (up.error) throw up.error
      const { error } = await sb.from('punches').insert({
        employee_id: me.id, kind, site, lat: pos.latitude, lng: pos.longitude, accuracy_m: pos.accuracy,
        photo_path: path, device_info: navigator.userAgent.slice(0, 200),
      })
      if (error && /NGOAI_VUNG/.test(error.message)) {
        setMsg(''); setNgoai({ path, pos, kind, site, thongBao: error.message.split('|').pop(), lyDo: '', ghiChu: '' })
        return
      }
      if (error) { await sb.storage.from('punch-photos').remove([path]); throw error }
      setMsg(kind === 'vao' ? 'Đã vào ca. Ảnh và vị trí đã gửi quản lý.' : 'Đã ra ca. Hẹn gặp lại!')
      await load()
    } catch (x) {
      setMsg('')
      setErr(x.code === 1 ? 'Bạn chưa cho phép định vị. Vào cài đặt trình duyệt, bật vị trí cho trang này rồi thử lại.' : (x.message || String(x)))
    } finally { setBusy(false); e.target.value = '' }
  }

  async function guiNgoaiVung() {
    const n = ngoai
    if (!n.lyDo) return setErr('Chọn lý do trước khi gửi.')
    if (n.lyDo === 'Khác' && !n.ghiChu.trim()) return setErr('Ghi rõ lý do vào ô bên dưới.')
    setBusy(true); setErr('')
    const { error } = await sb.from('punches').insert({
      employee_id: me.id, kind: n.kind, site: n.site, lat: n.pos.latitude, lng: n.pos.longitude, accuracy_m: n.pos.accuracy,
      photo_path: n.path, device_info: navigator.userAgent.slice(0, 200), ly_do_vi_tri: n.lyDo + (n.ghiChu.trim() ? ': ' + n.ghiChu.trim() : ''),
    })
    setBusy(false)
    if (error) return setErr(error.message)
    setNgoai(null); setMsg((n.kind === 'vao' ? 'Đã vào ca' : 'Đã ra ca') + ' (ngoài vị trí). Quản lý sẽ xem lý do và duyệt.')
    load()
  }
  async function huyNgoaiVung() { await sb.storage.from('punch-photos').remove([ngoai.path]); setNgoai(null); setPreview(null) }

  return (
    <div className="grid2">
      <div className="panel hero" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div>
          <div className="clock">{hhmm(now)}</div>
          <div className="note">{weekday(today)}, {dmy(today)}</div>
        </div>
        <div>
          <label htmlFor="site">Nơi chấm công</label>
          <select id="site" value={site} onChange={e => setSite(e.target.value)} style={{ width: '100%' }} disabled={inShift}>
            {sites.map(s => <option key={s.code} value={s.code}>{s.name}</option>)}
          </select>
        </div>
        <div style={{ fontSize: 15 }}>
          {shift ? (shift.is_off ? 'Hôm nay nghỉ theo lịch' : <>Ca hôm nay: <b className="t">{hhmm(shift.start_at)}–{hhmm(shift.end_at)}</b></>) : <span className="note">Chưa có lịch ca riêng hôm nay</span>}
          {inShift && <div><span className="chip ok">Đang trong ca từ {hhmm(last.at)}</span></div>}
        </div>
        {preview && <img className="shot" src={preview} alt="Ảnh vừa chấm" />}
        <input ref={cam} type="file" accept="image/*" capture="user" hidden onChange={onPhoto} />
        <button className={'big' + (inShift ? ' out' : '')} disabled={busy || !!ngoai} onClick={() => cam.current.click()}>
          <span aria-hidden="true">{busy ? '⏳' : '📷'}</span>{busy ? 'Đang xử lý…' : inShift ? 'Chụp ảnh và ra ca' : 'Chụp ảnh và vào ca'}
        </button>
        {ngoai && (
          <div className="ngoai-box">
            <b>⚠️ Bạn đang ở ngoài vị trí chấm công</b>
            <p style={{ margin: '4px 0 10px' }}>{ngoai.thongBao}. Muốn chấm công ở đây, chọn lý do để gửi quản lý duyệt.</p>
            <NutChon value={ngoai.lyDo} onChange={v => setNgoai({ ...ngoai, lyDo: v })} options={LY_DO_VI_TRI.map(x => [x, x])} />
            <input placeholder={ngoai.lyDo === 'Khác' ? 'Ghi rõ lý do (bắt buộc)' : 'Ghi thêm (không bắt buộc)'} value={ngoai.ghiChu} onChange={e => setNgoai({ ...ngoai, ghiChu: e.target.value })} style={{ width: '100%', marginTop: 10 }} />
            <div className="row" style={{ margin: '10px 0 0' }}>
              <button className="btn pri" disabled={busy} onClick={guiNgoaiVung}>Gửi chấm công kèm lý do</button>
              <button className="btn" disabled={busy} onClick={huyNgoaiVung}>Huỷ, đến đúng chỗ rồi chấm lại</button>
            </div>
          </div>
        )}
        {msg && <p className="note" style={{ margin: 0 }}>{msg}</p>}
        {err && <p className="err" style={{ margin: 0, background: '#fff' }}>{err}</p>}
        <p className="note" style={{ margin: 0 }}>Ảnh cần thấy rõ khuôn mặt và nơi làm việc phía sau. Giờ chấm lấy theo máy chủ.</p>
      </div>
      <div className="panel">
        <h2>Công 7 ngày gần nhất</h2>
        <ul className="hist">
          {days.length === 0 && <li className="note">Chưa có dữ liệu</li>}
          {days.map(d => (
            <li key={d.work_date}>
              <NgayTag day={d.work_date} today={today} />
              <span className="t" style={{ flex: 1 }}>
                {d.absent ? <span className="late">Vắng</span> : <>{hhmm(d.in_at)}–{d.out_at ? hhmm(d.out_at) : '…'}</>}
                {(d.late_min + d.early_min) > 0 && <span className={me.deduct_late ? 'late' : ''}> · {d.late_min + d.early_min}′</span>}
                {(() => { const n = noi(d); return <NoiCham v={n.vao} ra={n.ra} ten={n.ten} /> })()}
              </span>
              <span>{d.status === 'da_duyet' ? <span className="chip ok">Đã duyệt</span> : d.duyet_vao_at ? <span className="chip ok">Đã duyệt vào ca</span> : <span className="chip wait">Chờ duyệt</span>}
              </span>
            </li>
          ))}
        </ul>
        <p className="note">{me.deduct_late ? 'Phút trễ và về sớm bị trừ vào giờ công.' : 'Phút trễ và về sớm chỉ ghi nhận.'}</p>
      </div>
    </div>
  )
}
