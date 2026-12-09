import { useState } from 'react'
import { sb, phoneEmail } from '../supabase.js'

export default function Login() {
  const [phone, setPhone] = useState('')
  const [pw, setPw] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(e) {
    e.preventDefault(); setBusy(true); setErr('')
    const { error } = await sb.auth.signInWithPassword({ email: phone.includes('@') ? phone.trim().toLowerCase() : phoneEmail(phone), password: pw })
    setBusy(false)
    if (error) setErr('Sai số điện thoại (hoặc email) hoặc mật khẩu.')
  }
  return (
    <form className="login panel" onSubmit={submit}>
      <h1 style={{ marginBottom: 16 }}>Chấm công HNT</h1>
      <label htmlFor="phone">Số điện thoại hoặc email</label>
      <input id="phone" type="text" autoComplete="username" value={phone} onChange={e => setPhone(e.target.value)} style={{ width: '100%', marginBottom: 12 }} required />
      <label htmlFor="pw">Mật khẩu</label>
      <input id="pw" type="password" autoComplete="current-password" value={pw} onChange={e => setPw(e.target.value)} style={{ width: '100%', marginBottom: 16 }} required />
      {err && <p className="err">{err}</p>}
      <button className="big" disabled={busy}>{busy ? 'Đang đăng nhập…' : 'Đăng nhập'}</button>
      <p className="note">Quên mật khẩu: báo kế toán đặt lại.</p>
    </form>
  )
}
