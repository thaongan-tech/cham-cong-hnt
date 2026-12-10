import { lazy, Suspense, useEffect, useState } from 'react'
import { sb, configured } from './supabase.js'
import Login from './pages/Login.jsx'
import ChamCong from './pages/ChamCong.jsx'
const Duyet = lazy(() => import('./pages/Duyet.jsx'))
const XepCa = lazy(() => import('./pages/XepCa.jsx'))
const BangCong = lazy(() => import('./pages/BangCong.jsx'))
const VinhDanh = lazy(() => import('./pages/VinhDanh.jsx'))
const NhanVien = lazy(() => import('./pages/NhanVien.jsx'))
const CuaToi = lazy(() => import('./pages/CuaToi.jsx'))
const DuyetDon = lazy(() => import('./pages/DuyetDon.jsx'))
const NgayLe = lazy(() => import('./pages/NgayLe.jsx'))
const LichLam = lazy(() => import('./pages/LichLam.jsx'))
const TienCong = lazy(() => import('./pages/TienCong.jsx'))
const TongQuan = lazy(() => import('./pages/TongQuan.jsx'))

const QL = ['quan_ly_cua_hang', 'quan_ly_chuoi', 'truong_bo_phan', 'ke_toan', 'giam_doc']

const VIEWS = [
  { k: 'cham', ic: '📸', n: 'Chấm công', roles: null, C: ChamCong },
  { k: 'tq', ic: '📊', n: 'Tổng quan', roles: QL, C: TongQuan },
  { k: 'toi', ic: '🗓️', n: 'Công của tôi', roles: null, C: CuaToi },
  { k: 'lich', ic: '🕒', n: 'Lịch làm', roles: null, C: LichLam },
  { k: 'tien', ic: '💰', n: 'Tiền công', roles: null, C: TienCong },
  { k: 'vinh', ic: '🏆', n: 'Vinh danh', roles: null, C: VinhDanh },
  { k: 'le', ic: '🎉', n: 'Ngày lễ', roles: null, C: NgayLe },
  { k: 'don', ic: '📝', n: 'Duyệt đơn', roles: QL, C: DuyetDon },
  { k: 'duyet', ic: '✅', n: 'Duyệt công', roles: QL, C: Duyet },
  { k: 'xepca', ic: '🧩', n: 'Xếp ca', roles: QL, C: XepCa },
  { k: 'bang', ic: '📑', n: 'Bảng công tháng', roles: ['ke_toan', 'giam_doc'], C: BangCong },
  { k: 'nv', ic: '👥', n: 'Nhân viên', roles: ['ke_toan', 'giam_doc'], C: NhanVien },
]

export default function App() {
  const [session, setSession] = useState(null)
  const [me, setMe] = useState(null)
  const [err, setErr] = useState('')
  const [view, setView] = useState(() => location.hash.slice(1) || 'cham')

  useEffect(() => {
    if (!configured) return
    sb.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = sb.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!session) { setMe(null); return }
    const ck = 'cc_me_' + session.user.id
    const cached = JSON.parse(localStorage.getItem(ck) || 'null')
    if (cached) setMe(cached)
    sb.from('employees').select('*').eq('auth_user_id', session.user.id).maybeSingle()
      .then(({ data, error }) => {
        if (error) setErr(error.message)
        else if (!data) setErr('Tài khoản chưa gắn với nhân viên nào. Báo kế toán kiểm tra.')
        else { setMe(data); localStorage.setItem(ck, JSON.stringify(data)) }
      })
  }, [session])

  useEffect(() => { const f = () => setView(location.hash.slice(1) || 'cham'); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])

  if (!configured) return <div className="wrap"><h1>HNT Staff Connect</h1><p className="err">Chưa cấu hình Supabase. Cần dán địa chỉ và khoá Supabase vào Cloudflare (xem README).</p></div>
  if (!session) return <Login />
  if (err) return <div className="wrap"><p className="err">{err}</p><button className="btn" onClick={() => sb.auth.signOut()}>Đăng xuất</button></div>
  if (!me) return <div className="wrap"><p className="note">Đang tải…</p></div>

  const allowed = VIEWS.filter(v => !v.roles || v.roles.includes(me.role))
  const cur = allowed.find(v => v.k === view) || allowed[0]
  const ten = me.full_name.trim().split(/\s+/)
  const tat = (ten.length > 1 ? ten[ten.length - 2][0] : '') + ten[ten.length - 1][0]
  return (
    <>
      <div className="appbar">
        <div className="appbar-in">
          <div className="brand">
            <div className="logo"><i>HNT</i><span>HNT Staff Connect</span></div>
            <div className="who">
              <span className="nm"><b>{me.full_name}</b><span className="note">{me.title || me.role}</span></span>
              <span className="ava" aria-hidden="true">{tat.toUpperCase()}</span>
              <button className="iconbtn" title="Đăng xuất" aria-label="Đăng xuất" onClick={() => sb.auth.signOut()} style={{ width: "auto", padding: "0 10px", fontSize: 13, fontWeight: 600 }}>Đăng xuất</button>
            </div>
          </div>
          {allowed.length > 1 && (
            <nav className="tabs">
              {allowed.map(v => <button key={v.k} className={v === cur ? 'on' : ''} aria-current={v === cur ? 'page' : undefined} onClick={() => { location.hash = v.k }} ref={el => { if (el && v === cur) el.scrollIntoView({ block: 'nearest', inline: 'nearest' }) }}><span className="ic" aria-hidden="true">{v.ic}</span>{v.n}</button>)}
            </nav>
          )}
        </div>
      </div>
      <div className="wrap">
        <div className="pagehead"><h1>{cur.n}</h1></div>
        <Suspense fallback={<p className="note">Đang tải…</p>}><cur.C me={me} /></Suspense>
      </div>
    </>
  )
}
