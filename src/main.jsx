import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import './style.css'
createRoot(document.getElementById('root')).render(<App />)

// Tự cập nhật: khi mở lại app (kể cả app trên màn hình chính iPhone), nếu có bản mới thì tải lại trang
const banHienTai = [...document.scripts].map(s => s.src).find(s => s.includes('/assets/'))
async function kiemTraBanMoi() {
  try {
    const html = await (await fetch('/?v=' + Date.now(), { cache: 'no-store' })).text()
    const m = html.match(/\/assets\/index-[^"']+\.js/)
    if (m && banHienTai && !banHienTai.endsWith(m[0])) location.reload()
  } catch { /* mất mạng thì bỏ qua */ }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') kiemTraBanMoi() })
setInterval(kiemTraBanMoi, 10 * 60 * 1000)
