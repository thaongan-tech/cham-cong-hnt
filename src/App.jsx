import { lazy, Suspense, useEffect, useState } from 'react'
import { sb, configured } from './supabase.js'
import Login from './pages/Login.jsx'
import ChamCong from './pages/ChamCong.jsx'
const Duyet = lazy(() => import('./pages/Duyet.jsx'))
const XepCa = lazy(() => import('./pages/XepCa.jsx'))
const BangCong = lazy(() => import('./pages/BangCong.jsx'))
const NhanVien = lazy(() => import('./pages/NhanVien.jsx'))
const CuaToi = lazy(() => import('./pages/CuaToi.jsx'))
const DuyetDon = lazy(() => import('./pages/DuyetDon.jsx'))
const NgayLe = lazy(() => import('./pages/NgayLe.jsx'))
const LichLam = lazy(() => import('./pages/LichLam.jsx'))
const TienCong = lazy(() => import('./pages/TienCong.jsx'))
const TongQuan = lazy(() => import('./pages/TongQuan.jsx'))

const QL = ['quan_ly_cua_hang', 'quan_ly_chuoi', 'truong_bo_phan', 'ke_toan', 'giam_doc']

const VIEWS = [
  { k: 'cham', n: 'Chấm công', roles: null, C: ChamCong },
  { k: 'tq', n: 'Tổng quan', roles: QL, C: TongQuan },
  { k: 'toi', n: 'Công của tôi', roles: null, C: CuaToi },
  { k: 'lich', n: 'Lịch làm', roles: null, C: LichLam },
  { k: 'tien', n: 'Tiền công', roles: null, C: TienCong },
  { k: 'le', n: 'Ngày lễ', roles: null, C: NgayLe },
  { k: 'don', n: 'Duyệt đơn', roles: QL, C: DuyetDon },
  { k: 'duyet', n: 'Duyệt công', roles: QL, C: Duyet },
  { k: 'xepca', n: 'Xếp ca', roles: QL, C: XepCa },
  { k: 'bang', n: 'Bảng công tháng', roles: ['ke_toan', 'giam_doc'], C: BangCong },
  { k: 'nv', n: 'Nhân viên', roles: ['ke_toan', 'giam_doc'], C: NhanVien },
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

  if (!configured) return <div className="wrap"><h1>Chấm công HNT</h1><p className="err">Chưa cấu hình Supabase. Cần dán địa chỉ và khoá Supabase vào Cloudflare (xem README).</p></div>
  if (!session) return <Login />
  if (err) return <div className="wrap"><p className="err">{err}</p><button className="btn" onClick={() => sb.auth.signOut()}>Đăng xuất</button></div>
  if (!me) return <div className="wrap"><p className="note">Đang tải…</p></div>

  const allowed = VIEWS.filter(v => !v.roles || v.roles.includes(me.role))
  const cur = allowed.find(v => v.k === view) || allowed[0]
  return (
    <div className="wrap">
      <header className="top">
        <h1>Chấm công HNT</h1>
        <div className="row" style={{ margin: 0 }}>
          <span className="note">{me.full_name} · {me.title || me.role}</span>
          <button className="btn" onClick={() => sb.auth.signOut()}>Đăng xuất</button>
        </div>
      </header>
      {allowed.length > 1 && (
        <nav className="tabs">
          {allowed.map(v => <button key={v.k} className={v === cur ? 'on' : ''} onClick={() => { location.hash = v.k }}>{v.n}</button>)}
        </nav>
      )}
      <Suspense fallback={<p className="note">Đang tải…</p>}><cur.C me={me} /></Suspense>
    </div>
  )
}
