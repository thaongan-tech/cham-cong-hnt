// GET /api/push-key: khoá công khai để điện thoại đăng ký nhận nhắc chấm công.
// Cặp khoá được tạo một lần và cất trong bảng app_secrets (chỉ máy chủ đọc được).
import { createClient } from '@supabase/supabase-js'
import { newVapidKeys } from '../_lib/webpush.js'

export async function vapidKeys(env, origin) {
  const admin = createClient(env.VITE_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
  const { data } = await admin.from('app_secrets').select('k,v').in('k', ['vapid', 'app_origin'])
  const m = Object.fromEntries((data || []).map(r => [r.k, r.v]))
  if (origin && m.app_origin !== origin) await admin.from('app_secrets').upsert({ k: 'app_origin', v: origin })
  if (m.vapid) return { admin, vapid: JSON.parse(m.vapid), origin: origin || m.app_origin }
  const vapid = await newVapidKeys()
  const ins = await admin.from('app_secrets').insert({ k: 'vapid', v: JSON.stringify(vapid) })
  if (ins.error) {   // máy chủ khác vừa tạo cùng lúc: dùng bản đã lưu
    const again = await admin.from('app_secrets').select('v').eq('k', 'vapid').single()
    return { admin, vapid: JSON.parse(again.data.v), origin }
  }
  return { admin, vapid, origin }
}

export async function onRequestGet({ request, env }) {
  const { vapid } = await vapidKeys(env, new URL(request.url).origin)
  return Response.json({ key: vapid.publicKey })
}
