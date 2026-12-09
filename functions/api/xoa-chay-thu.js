// POST /api/xoa-chay-thu: xoá dữ liệu chạy thử trước ngày dùng chính thức. Chỉ Giám đốc.
// Giữ nguyên nhân viên, tài khoản, mức lương, điểm làm việc, ca mẫu, ngày lễ, phép năm, cài đặt.
import { createClient } from '@supabase/supabase-js'

const json = (body, status = 200) => Response.json(body, { status })

async function xoaHet(admin, bucket) {
  let n = 0
  const { data: thuMuc } = await admin.storage.from(bucket).list('', { limit: 1000 })
  for (const f of thuMuc || []) {
    for (;;) {
      const { data: files } = await admin.storage.from(bucket).list(f.name, { limit: 1000 })
      if (!files?.length) break
      const paths = files.filter(x => x.id).map(x => `${f.name}/${x.name}`)
      if (!paths.length) break
      await admin.storage.from(bucket).remove(paths)
      n += paths.length
      if (files.length < 1000) break
    }
  }
  return n
}

export async function onRequestPost({ request, env }) {
  const url = env.VITE_SUPABASE_URL, service = env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !service) return json({ error: 'Máy chủ chưa cấu hình khoá Supabase' }, 500)
  const admin = createClient(url, service, { auth: { persistSession: false } })
  const token = (request.headers.get('authorization') || '').replace(/^Bearer /, '')
  const { data: u } = await admin.auth.getUser(token)
  if (!u?.user) return json({ error: 'Chưa đăng nhập' }, 401)
  const { data: caller } = await admin.from('employees').select('role').eq('auth_user_id', u.user.id).maybeSingle()
  if (caller?.role !== 'giam_doc') return json({ error: 'Chỉ Giám đốc được xoá dữ liệu chạy thử' }, 403)
  let body = {}
  try { body = await request.json() } catch { /* trống */ }
  if (body.xac_nhan !== 'XOA') return json({ error: 'Chưa gõ chữ XOA để xác nhận' }, 400)

  const { data, error } = await admin.rpc('xoa_du_lieu_chay_thu')
  if (error) return json({ error: error.message }, 400)
  let anh = 0
  for (const b of ['punch-photos', 'don-dinh-kem']) { try { anh += await xoaHet(admin, b) } catch { /* bỏ qua */ } }
  return json({ ...data, anh })
}
