import { createClient } from '@supabase/supabase-js'
// Địa chỉ và khoá công khai của Supabase: lấy lúc build (VITE_...), hoặc từ bản đã lưu trên máy,
// hoặc hỏi máy chủ Cloudflare qua /api/config. Lần sau mở app không phải chờ bước này.
let url = import.meta.env.VITE_SUPABASE_URL
let key = import.meta.env.VITE_SUPABASE_ANON_KEY
if (!url || !key) {
  const saved = JSON.parse(localStorage.getItem('cc_cfg') || 'null')
  const fresh = fetch('/api/config').then(r => r.ok ? r.json() : null).then(c => {
    if (c?.url && c?.key) localStorage.setItem('cc_cfg', JSON.stringify(c))
    return c
  }).catch(() => null)
  const c = saved?.url && saved?.key ? saved : await fresh
  if (c) ({ url, key } = c)
}
export const configured = Boolean(url && key)
export const sb = configured ? createClient(url, key) : null
// Đăng nhập bằng số điện thoại: mỗi số điện thoại ứng với một email nội bộ
export const phoneEmail = (phone) => phone.replace(/\D/g, '') + '@hnt.local'
// Client tạm không lưu phiên: dùng để đổi mật khẩu ở màn hình đăng nhập mà không đăng nhập luôn
export const tamClient = () => createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, storageKey: 'cc_tam' } })
