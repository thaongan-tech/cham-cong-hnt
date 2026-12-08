// Vercel Serverless Function: tạo hoặc đặt lại tài khoản đăng nhập cho nhân viên.
// Chỉ kế toán, giám đốc gọi được. Khoá SUPABASE_SERVICE_ROLE_KEY chỉ nằm trong biến môi trường Vercel.
import { createClient } from '@supabase/supabase-js'
import { randomInt } from 'node:crypto'

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Chỉ nhận POST' })
  const url = process.env.VITE_SUPABASE_URL, service = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !service) return res.status(500).json({ error: 'Máy chủ chưa cấu hình khoá Supabase' })
  const admin = createClient(url, service, { auth: { persistSession: false } })

  const token = (req.headers.authorization || '').replace(/^Bearer /, '')
  const { data: u } = await admin.auth.getUser(token)
  if (!u?.user) return res.status(401).json({ error: 'Chưa đăng nhập' })
  const { data: caller } = await admin.from('employees').select('role').eq('auth_user_id', u.user.id).maybeSingle()
  if (!caller || !['ke_toan', 'giam_doc'].includes(caller.role)) return res.status(403).json({ error: 'Chỉ kế toán, giám đốc được tạo tài khoản' })

  const { employee_id } = req.body || {}
  const { data: e } = await admin.from('employees').select('id,phone,auth_user_id,full_name').eq('id', employee_id).maybeSingle()
  if (!e) return res.status(404).json({ error: 'Không thấy nhân viên' })

  const password = String(randomInt(100000, 1000000))   // 6 số, nhân viên tự đổi sau
  const email = e.phone.replace(/\D/g, '') + '@hnt.local'
  if (e.auth_user_id) {
    const { error } = await admin.auth.admin.updateUserById(e.auth_user_id, { password })
    if (error) return res.status(400).json({ error: error.message })
  } else {
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { name: e.full_name } })
    if (error) return res.status(400).json({ error: error.message })
    await admin.from('employees').update({ auth_user_id: data.user.id }).eq('id', e.id)
  }
  return res.status(200).json({ password })
}
