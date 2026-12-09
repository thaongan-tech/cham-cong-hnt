// Chạy theo lịch (mỗi 5 phút): nhắc ai sắp tới giờ vào ca mà chưa chấm công
import { vapidKeys } from '../api/push-key.js'
import { sendPush } from './webpush.js'

export async function nhacChamCong(env) {
  const { admin, vapid, origin } = await vapidKeys(env)
  const { data, error } = await admin.rpc('can_nhac')
  if (error) { console.log('can_nhac lỗi', error.message); return }
  for (const r of data || []) {
    try {
      const st = await sendPush(r, { title: 'Nhắc chấm công', body: `${r.ten}, ca của bạn bắt đầu lúc ${r.gio}. Nhớ chụp ảnh vào ca nhé.`, url: '/' }, vapid, origin || 'mailto:admin@example.com')
      if (st === 404 || st === 410) await admin.from('push_subscriptions').delete().eq('endpoint', r.endpoint)
      else if (st >= 300) console.log('push lỗi', st)
    } catch (e) { console.log('push lỗi', e.message) }
  }
}
