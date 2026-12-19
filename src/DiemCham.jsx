import { useEffect, useState } from 'react'
import { sb } from './supabase.js'

// Toạ độ + bán kính từng điểm chấm công. Kế toán, Giám đốc chỉnh.
// Cách nhập: đứng tại chỗ bấm "Lấy vị trí tại đây", hoặc dán toạ độ / link Google Maps đầy đủ.
function docToaDo(t) {
  const s = decodeURIComponent(t || '')
  // ưu tiên toạ độ đúng của địa điểm (!3d…!4d…); số sau @ chỉ là tâm khung nhìn bản đồ
  const m = s.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/) || s.match(/@(-?\d+\.\d+),\s*(-?\d+\.\d+)/)
    || s.match(/[?&](?:q|ll|query)=(-?\d+\.\d+),\s*(-?\d+\.\d+)/) || s.match(/(-?\d{1,2}\.\d{3,})\s*[,;\s]\s*(-?\d{2,3}\.\d{3,})/)
  if (!m) return null
  const lat = +m[1], lng = +m[2]
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null
}

export default function DiemCham() {
  const [ds, setDs] = useState([]); const [nhap, setNhap] = useState({}); const [tb, setTb] = useState({})
  const load = () => sb.from('sites').select('*').order('code').then(r => setDs(r.data || []))
  useEffect(() => { load() }, [])
  const bao = (code, t) => setTb(x => ({ ...x, [code]: t }))
  async function luu(s, f) {
    const { error } = await sb.from('sites').update(f).eq('code', s.code)
    if (error) return bao(s.code, '❌ ' + error.message)
    bao(s.code, '✅ Đã lưu'); setNhap(x => ({ ...x, [s.code]: '' })); load()
  }
  function dan(s) {
    const t = nhap[s.code] || ''
    if (/share\.google|goo\.gl|maps\.app/.test(t) && !docToaDo(t)) return bao(s.code, 'Link rút gọn này không đọc được toạ độ. Mở Google Maps, giữ ngón tay lên đúng toà nhà, chép dãy số toạ độ hiện ra (ví dụ 10.7895, 106.6837) rồi dán vào đây.')
    const p = docToaDo(t); if (!p) return bao(s.code, 'Chưa thấy toạ độ. Dán dạng 10.7895, 106.6837')
    luu(s, { lat: p.lat, lng: p.lng })
  }
  function taiCho(s) {
    if (!navigator.geolocation) return bao(s.code, 'Máy không hỗ trợ định vị')
    bao(s.code, 'Đang lấy vị trí…')
    navigator.geolocation.getCurrentPosition(p => {
      if (p.coords.accuracy > 60) return bao(s.code, `Định vị chưa chính xác (sai số ${Math.round(p.coords.accuracy)} m). Ra gần cửa, bật GPS rồi bấm lại.`)
      if (!confirm(`Lưu vị trí đang đứng làm toạ độ của ${s.name}?`)) return bao(s.code, '')
      luu(s, { lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6) })
    }, e => bao(s.code, e.code === 1 ? 'Chưa cho phép định vị' : 'Không lấy được vị trí'), { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 })
  }
  return (
    <div className="panel" style={{ marginTop: 16 }}>
      <h2>📍 Toạ độ điểm chấm công</h2>
      <p className="note" style={{ marginTop: 0 }}>Cách dễ nhất: đứng tại điểm đó, bấm <b>Lấy vị trí tại đây</b>. Hoặc mở Google Maps, giữ ngón tay lên đúng toà nhà, chép dãy số toạ độ rồi dán vào ô.</p>
      {ds.map(s => (
        <div key={s.code} className="diem">
          <div className="diem-hd">
            <b>{s.name}</b> <span className="note">({s.code})</span>
            {s.lat != null
              ? <span className="chip ok">✓ {s.lat.toFixed(5)}, {s.lng.toFixed(5)} · <a href={`https://maps.google.com/?q=${s.lat},${s.lng}`} target="_blank" rel="noreferrer">xem bản đồ</a></span>
              : <span className="chip wait">Chưa có toạ độ</span>}
            <span className="note">Bán kính {s.radius_m} m</span>
          </div>
          <div className="row" style={{ margin: '8px 0 0' }}>
            <button className="btn" onClick={() => taiCho(s)}>📍 Lấy vị trí tại đây</button>
            <input style={{ flex: '1 1 14em' }} placeholder="Dán toạ độ, ví dụ 10.7895, 106.6837" value={nhap[s.code] || ''} onChange={e => setNhap({ ...nhap, [s.code]: e.target.value })} />
            <button className="btn pri" disabled={!nhap[s.code]} onClick={() => dan(s)}>Lưu</button>
          </div>
          {tb[s.code] && <p className="note" style={{ margin: '6px 0 0' }}>{tb[s.code]}</p>}
        </div>
      ))}
    </div>
  )
}
