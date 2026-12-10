// Chạy theo lịch (mỗi 5 phút):
// 1. nhắc nhân viên sắp tới giờ vào ca mà chưa chấm công
// 2. báo quản lý khi có đơn mới chờ duyệt hoặc nhân viên quá giờ vào ca chưa chấm (thông báo app; Zalo nếu đã bật)
import { vapidKeys } from '../api/push-key.js'
import { sendPush } from './webpush.js'
import { zaloCaiDat, guiZalo } from './zalo.js'

async function push(admin, vapid, origin, sub, msg) {
  try {
    const st = await sendPush(sub, msg, vapid, origin || 'mailto:admin@example.com')
    if (st === 404 || st === 410) await admin.from('push_subscriptions').delete().eq('endpoint', sub.endpoint)
    else if (st >= 300) console.log('push lỗi', st)
  } catch (e) { console.log('push lỗi', e.message) }
}

export async function nhacChamCong(env) {
  const { admin, vapid, origin } = await vapidKeys(env)
  // Công tắc chung của công ty (mục Nhân viên): tắt thì không nhắc, không báo ai
  const { data: bat } = await admin.from('cai_dat').select('v').eq('k', 'thong_bao_bat').maybeSingle()
  if (bat?.v === 'khong') return
  const { data, error } = await admin.rpc('can_nhac')
  if (error) console.log('can_nhac lỗi', error.message)
  for (const r of data || []) {
    await push(admin, vapid, origin, r, { title: 'Nhắc chấm công', body: `${r.ten}, ca của bạn bắt đầu lúc ${r.gio}. Nhớ chụp ảnh vào ca nhé.`, url: '/' })
  }
  await baoQuanLy(admin, vapid, origin)
}

async function baoQuanLy(admin, vapid, origin) {
  const { data, error } = await admin.rpc('can_bao_quan_ly')
  if (error) { console.log('can_bao_quan_ly lỗi', error.message); return }
  if (!data?.length) return
  const ids = [...new Set(data.map(r => r.ql))]
  const { data: subs } = await admin.from('push_subscriptions').select('*').in('employee_id', ids)
  const zalo = await zaloCaiDat(admin).catch(() => ({ bat: false }))
  for (const r of data) {
    const msg = r.loai === 'don'
      ? { title: 'Có đơn mới chờ duyệt', body: `Đơn của ${r.danh_sach}. Mở app, vào mục Duyệt đơn.`, url: '/#don' }
      : r.loai === 'chi'
      ? { title: 'Đề xuất chi tiền lễ', body: 'Kỳ lễ vừa kết thúc. Mở app, vào mục Ngày lễ để duyệt chi 500.000 đ/ngày.', url: '/#le' }
      : r.loai === 'truc'
      ? { title: 'Đề nghị trực lễ chờ chị xác nhận', body: `${r.danh_sach}. Mở app, vào mục Ngày lễ.`, url: '/#le' }
      : r.loai === 'duyet'
      ? { title: 'Quá 1 giờ chưa duyệt chấm công', body: `${r.danh_sach}. Mở app, vào mục Duyệt công.`, url: '/#duyet' }
      : { title: 'Nhân viên chưa vào ca', body: `${r.danh_sach} chưa chấm công vào ca.`, url: '/#tq' }
    for (const s of (subs || []).filter(s => s.employee_id === r.ql)) await push(admin, vapid, origin, s, msg)
    const mau = zalo.bat && zalo.mau?.[r.loai]
    if (mau && r.phone) {
      try { await guiZalo(admin, r.phone, mau, { danh_sach: r.danh_sach.slice(0, 200) }, `${r.loai}_${r.ql}_${Date.now()}`) }
      catch (e) { console.log('zalo lỗi', e.message) }
    }
  }
}
