import { createClient } from '@supabase/supabase-js'
// Địa chỉ và khoá công khai của Supabase: lấy lúc build (VITE_...) hoặc, nếu không có,
// hỏi máy chủ Cloudflare qua /api/config (khoá chỉ cần dán một chỗ trong Cloudflare).
let url = import.meta.env.VITE_SUPABASE_URL
let key = import.meta.env.VITE_SUPABASE_ANON_KEY
if (!url || !key) {
  try {
    const r = await fetch('/api/config')
    if (r.ok) ({ url, key } = await r.json())
  } catch { /* chưa cấu hình */ }
}
export const configured = Boolean(url && key)
export const sb = configured ? createClient(url, key) : null
// Đăng nhập bằng số điện thoại: mỗi số điện thoại ứng với một email nội bộ
export const phoneEmail = (phone) => phone.replace(/\D/g, '') + '@hnt.local'
