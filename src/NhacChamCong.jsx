import { useEffect, useState } from 'react'
import { sb } from './supabase.js'

const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0))
const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone

// Nút bật nhắc chấm công: điện thoại báo khi gần tới giờ vào ca mà chưa chấm
export default function NhacChamCong({ me }) {
  const [state, setState] = useState('checking')   // checking | off | on | unsupported | ios-install | denied
  const [err, setErr] = useState('')

  useEffect(() => {
    (async () => {
      if (!supported()) return setState(/iPhone|iPad/.test(navigator.userAgent) && !standalone() ? 'ios-install' : 'unsupported')
      if (Notification.permission === 'denied') return setState('denied')
      const reg = await navigator.serviceWorker.getRegistration()
      const sub = await reg?.pushManager.getSubscription()
      setState(sub ? 'on' : 'off')
    })().catch(() => setState('off'))
  }, [])

  async function turnOn() {
    setErr('')
    try {
      if (await Notification.requestPermission() !== 'granted') return setState('denied')
      const reg = await navigator.serviceWorker.register('/sw.js'); await navigator.serviceWorker.ready
      const { key } = await (await fetch('/api/push-key')).json()
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: unb64u(key) })
      const j = sub.toJSON()
      const { error } = await sb.from('push_subscriptions').upsert({ endpoint: j.endpoint, employee_id: me.id, p256dh: j.keys.p256dh, auth: j.keys.auth })
      if (error) throw error
      setState('on')
    } catch (x) { setErr(x.message || String(x)) }
  }
  async function turnOff() {
    const reg = await navigator.serviceWorker.getRegistration(); const sub = await reg?.pushManager.getSubscription()
    if (sub) { await sb.from('push_subscriptions').delete().eq('endpoint', sub.endpoint); await sub.unsubscribe() }
    setState('off')
  }

  if (state === 'checking' || state === 'unsupported') return null
  return (
    <div className="panel" style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', justifyContent: 'space-between' }}>
      <span>
        {state === 'on' && <>🔔 <b>Đã bật nhắc chấm công</b> trên máy này. Gần tới giờ vào ca mà chưa chấm, điện thoại sẽ báo.</>}
        {state === 'off' && <>🔔 Bật nhắc để điện thoại báo khi gần tới giờ vào ca mà bạn chưa chấm công.</>}
        {state === 'denied' && <>Điện thoại đang chặn thông báo của app. Vào Cài đặt, mục Thông báo, cho phép app này rồi mở lại.</>}
        {state === 'ios-install' && <>Trên iPhone: bấm nút Chia sẻ, chọn <b>Thêm vào MH chính</b>, mở app từ màn hình chính rồi bật nhắc chấm công.</>}
        {err && <><br /><span className="err">{err}</span></>}
      </span>
      {state === 'off' && <button className="btn pri" onClick={turnOn}>Bật nhắc</button>}
      {state === 'on' && <button className="btn" onClick={turnOff}>Tắt nhắc</button>}
    </div>
  )
}
