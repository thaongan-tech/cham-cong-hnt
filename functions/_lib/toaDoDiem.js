// Toạ độ các điểm chấm công chị Ngân gửi (lấy từ link Google Maps, 19/12/2026).
// Chạy theo lịch 5 phút: chỉ điền cho điểm CÒN TRỐNG toạ độ, không ghi đè điểm đã có (chị sửa trong app vẫn giữ).
import { createClient } from '@supabase/supabase-js'

const TOA_DO = {
  HO: [10.8080239, 106.6844904],
  DP: [10.7913876, 106.8095067],
  RC: [10.7868243, 106.801446],
  Q2: [10.7894295, 106.7568548],
  PN: [10.8096378, 106.6742787],
  TP: [10.7725328, 106.6243737],
  RVS: [10.7214022, 106.7424721],
}

export async function dienToaDoDiem(env) {
  if (!env.VITE_SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return
  const admin = createClient(env.VITE_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
  const { data } = await admin.from('sites').select('code').is('lat', null)
  for (const { code } of data || []) {
    const t = TOA_DO[code]; if (!t) continue
    await admin.from('sites').update({ lat: t[0], lng: t[1], radius_m: 100 }).eq('code', code).is('lat', null)
  }
}
