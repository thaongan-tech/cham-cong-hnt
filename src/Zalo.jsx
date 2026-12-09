import { useEffect, useState } from 'react'
import { sb } from './supabase.js'

// Báo cho quản lý qua Zalo OA (tin ZNS, Zalo tính phí từng tin). Mặc định TẮT.
// Thông báo trên app (miễn phí) luôn chạy, không phụ thuộc công tắc này.
export default function Zalo() {
  const [c, setC] = useState(null)
  const [k, setK] = useState({ app_id: '', secret_key: '', refresh_token: '' })
  const [msg, setMsg] = useState(''); const [err, setErr] = useState('')

  async function load() {
    const { data, error } = await sb.from('cai_dat').select('k,v').like('k', 'zalo_%')
    if (error) return setErr(error.message)
    setC(Object.fromEntries((data || []).map(r => [r.k, r.v || ''])))
  }
  useEffect(() => { load() }, [])
  async function set(key, v) {
    setErr(''); setMsg('')
    const { error } = await sb.from('cai_dat').upsert({ k: key, v })
    if (error) setErr(error.message); else { setC({ ...c, [key]: v }); setMsg('Đã lưu.') }
  }
  async function saveKeys() {
    setErr(''); setMsg('')
    if (!k.app_id.trim() || !k.secret_key.trim() || !k.refresh_token.trim()) return setErr('Điền đủ 3 ô.')
    const { error } = await sb.rpc('luu_khoa_zalo', { app_id: k.app_id.trim(), secret_key: k.secret_key.trim(), refresh_token: k.refresh_token.trim() })
    if (error) return setErr(error.message)
    setK({ app_id: '', secret_key: '', refresh_token: '' }); setMsg('Đã lưu khoá Zalo. Khoá được cất kín, không hiện lại.'); load()
  }
  if (!c) return null
  const on = c.zalo_bat === 'co', ready = c.zalo_da_co_khoa === 'co' && (c.zalo_mau_don || c.zalo_mau_tre)

  return (
    <details className="panel" style={{ marginTop: 20 }}>
      <summary style={{ cursor: 'pointer', fontWeight: 700 }}>Báo cho quản lý qua Zalo: {on ? <span className="chip ok">Đang bật</span> : <span className="chip wait">Đang tắt</span>}</summary>
      <p className="note">App luôn báo miễn phí bằng thông báo trên điện thoại khi có đơn mới hoặc nhân viên quá giờ chưa vào ca. Bật Zalo thì quản lý nhận thêm tin Zalo từ OA công ty, Zalo tính phí từng tin.</p>
      <div className="row">
        <div style={{ flex: 1 }}><label htmlFor="zid">Khoá ứng dụng (App ID)</label><input id="zid" style={{ width: '100%' }} value={k.app_id} onChange={e => setK({ ...k, app_id: e.target.value })} placeholder={c.zalo_da_co_khoa === 'co' ? 'Đã có, điền lại nếu muốn đổi' : ''} /></div>
        <div style={{ flex: 1 }}><label htmlFor="zsk">Khoá bí mật (Secret Key)</label><input id="zsk" type="password" style={{ width: '100%' }} value={k.secret_key} onChange={e => setK({ ...k, secret_key: e.target.value })} /></div>
        <div style={{ flex: 1 }}><label htmlFor="zrt">Refresh Token</label><input id="zrt" type="password" style={{ width: '100%' }} value={k.refresh_token} onChange={e => setK({ ...k, refresh_token: e.target.value })} /></div>
        <button className="btn" onClick={saveKeys}>Lưu khoá</button>
      </div>
      <div className="row">
        <div><label htmlFor="zm1">Mã mẫu tin "Có đơn chờ duyệt"</label><input id="zm1" defaultValue={c.zalo_mau_don} onBlur={e => e.target.value.trim() !== c.zalo_mau_don && set('zalo_mau_don', e.target.value.trim())} /></div>
        <div><label htmlFor="zm2">Mã mẫu tin "Nhân viên chưa vào ca"</label><input id="zm2" defaultValue={c.zalo_mau_tre} onBlur={e => e.target.value.trim() !== c.zalo_mau_tre && set('zalo_mau_tre', e.target.value.trim())} /></div>
      </div>
      <p className="note">Mẫu tin đăng ký với Zalo cần có một biến tên <b>danh_sach</b> (tên nhân viên). Tin gửi tới số điện thoại của quản lý trong mục này.</p>
      <div className="row" style={{ margin: 0 }}>
        <button className={'btn' + (on ? '' : ' pri')} disabled={!on && !ready} onClick={() => set('zalo_bat', on ? 'khong' : 'co')}>{on ? 'Tắt báo qua Zalo' : 'Bật báo qua Zalo'}</button>
        {!ready && <span className="note">Cần lưu khoá và ít nhất một mã mẫu tin trước khi bật.</span>}
      </div>
      {msg && <p className="note">{msg}</p>}
      {err && <p className="err">{err}</p>}
    </details>
  )
}
