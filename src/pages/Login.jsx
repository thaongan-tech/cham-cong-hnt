import { useState } from 'react'
import { sb, phoneEmail, tamClient } from '../supabase.js'

const emailOf = (phone) => phone.includes('@') ? phone.trim().toLowerCase() : phoneEmail(phone)

export default function Login() {
  const [doi, setDoi] = useState(false)   // đang ở màn hình đổi mật khẩu
  const [phone, setPhone] = useState('')
  const [pw, setPw] = useState('')
  const [moi, setMoi] = useState(''); const [moi2, setMoi2] = useState('')
  const [err, setErr] = useState(''); const [ok, setOk] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e) {
    e.preventDefault(); setBusy(true); setErr(''); setOk('')
    const { error } = await sb.auth.signInWithPassword({ email: emailOf(phone), password: pw })
    setBusy(false)
    if (error) setErr('Sai số điện thoại (hoặc email) hoặc mật khẩu.')
  }

  async function doiMatKhau(e) {
    e.preventDefault(); setErr(''); setOk('')
    if (moi.length < 6) return setErr('Mật khẩu mới phải có ít nhất 6 ký tự.')
    if (moi !== moi2) return setErr('Hai lần nhập mật khẩu mới chưa giống nhau.')
    if (moi === pw) return setErr('Mật khẩu mới phải khác mật khẩu cũ.')
    setBusy(true)
    const t = tamClient()
    const { error } = await t.auth.signInWithPassword({ email: emailOf(phone), password: pw })
    if (error) { setBusy(false); return setErr('Sai số điện thoại hoặc mật khẩu đang dùng.') }
    const { error: e2 } = await t.auth.updateUser({ password: moi })
    await t.auth.signOut({ scope: 'local' }).catch(() => {})
    setBusy(false)
    if (e2) return setErr('Chưa đổi được: ' + (/weak|short|characters/i.test(e2.message) ? 'mật khẩu quá dễ đoán, chọn mật khẩu khác.' : e2.message))
    setPw(''); setMoi(''); setMoi2(''); setDoi(false)
    setOk('Đã đổi mật khẩu. Bạn đăng nhập bằng mật khẩu mới nhé.')
  }

  const o = { width: '100%', marginBottom: 12 }
  return (
    <div className="login-bg">
    <form className="login panel" onSubmit={doi ? doiMatKhau : submit}>
      <div className="logo"><img src="/logo.png" alt="HNT - We are your trust" /></div>
      <h1>{doi ? 'Đổi mật khẩu' : 'HNT Connect'}</h1>
      <p className="sub">{doi ? 'Đặt mật khẩu của riêng bạn' : 'App nhân sự HNT Logistics · Khải San Food'}</p>
      {ok && <p className="ok-box">{ok}</p>}
      <label htmlFor="phone">Số điện thoại hoặc email</label>
      <input id="phone" type="text" inputMode={phone.includes('@') ? 'email' : 'tel'} autoComplete="username" value={phone} onChange={e => setPhone(e.target.value)} style={o} required />
      <label htmlFor="pw">{doi ? 'Mật khẩu đang dùng' : 'Mật khẩu'}</label>
      <input id="pw" type="password" autoComplete="current-password" value={pw} onChange={e => setPw(e.target.value)} style={o} required />
      {doi && <>
        <label htmlFor="moi">Mật khẩu mới (ít nhất 6 ký tự)</label>
        <input id="moi" type="password" autoComplete="new-password" value={moi} onChange={e => setMoi(e.target.value)} style={o} required />
        <label htmlFor="moi2">Nhập lại mật khẩu mới</label>
        <input id="moi2" type="password" autoComplete="new-password" value={moi2} onChange={e => setMoi2(e.target.value)} style={o} required />
      </>}
      {err && <p className="err">{err}</p>}
      <button className="big" disabled={busy}>{busy ? 'Đang xử lý…' : doi ? 'Đổi mật khẩu' : 'Đăng nhập'}</button>
      <button type="button" className="btn" style={{ width: '100%', marginTop: 10 }} onClick={() => { setDoi(!doi); setErr(''); setOk('') }}>
        {doi ? '‹ Quay lại đăng nhập' : 'Đổi mật khẩu'}
      </button>
      <p className="note">Quên mật khẩu: báo kế toán đặt lại, rồi vào Đổi mật khẩu để đặt mật khẩu của riêng bạn.</p>
    </form>
    </div>
  )
}
