// Cloudflare Pages Function (POST /api/create-user): tạo hoặc đặt lại tài khoản đăng nhập cho nhân viên.
// Chỉ kế toán, giám đốc gọi được. Khoá SUPABASE_SERVICE_ROLE_KEY chỉ nằm trong biến môi trường (Secret) của Cloudflare.
import { createClient } from '@supabase/supabase-js'

const json = (body, status = 200) => Response.json(body, { status })

function sixDigits() {
  const a = new Uint32Array(1)
  crypto.getRandomValues(a)
  return String(100000 + (a[0] % 900000))   // 6 số, nhân viên tự đổi sau
}

export async function onRequestPost({ request, env }) {
  const url = env.VITE_SUPABASE_URL, service = env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !service) return json({ error: 'Máy chủ chưa cấu hình khoá Supabase' }, 500)
  const admin = createClient(url, service, { auth: { persistSession: false } })

  const token = (request.headers.get('authorization') || '').replace(/^Bearer /, '')
  const { data: u } = await admin.auth.getUser(token)
  if (!u?.user) return json({ error: 'Chưa đăng nhập' }, 401)
  const { data: caller } = await admin.from('employees').select('role').eq('auth_user_id', u.user.id).maybeSingle()
  if (!caller || !['ke_toan', 'giam_doc'].includes(caller.role)) return json({ error: 'Chỉ kế toán, giám đốc được tạo tài khoản' }, 403)

  let body = {}
  try { body = await request.json() } catch { /* để trống */ }
  const { data: e } = await admin.from('employees').select('id,phone,auth_user_id,full_name').eq('id', body.employee_id).maybeSingle()
  if (!e) return json({ error: 'Không thấy nhân viên' }, 404)

  const password = sixDigits()
  const email = e.phone.replace(/\D/g, '') + '@hnt.local'
  if (e.auth_user_id) {
    const { error } = await admin.auth.admin.updateUserById(e.auth_user_id, { password })
    if (error) return json({ error: error.message }, 400)
  } else {
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { name: e.full_name } })
    if (error) return json({ error: error.message }, 400)
    await admin.from('employees').update({ auth_user_id: data.user.id }).eq('id', e.id)
  }
  return json({ password })
}

export const onRequest = () => json({ error: 'Chỉ nhận POST' }, 405)
