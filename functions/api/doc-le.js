// POST /api/doc-le: đọc file thông báo nghỉ lễ (PDF, ảnh, hoặc chữ trích từ Word) bằng Claude,
// trả về danh sách ngày nghỉ để kế toán xem lại rồi mới lưu. Chỉ kế toán, giám đốc gọi được.
import Anthropic from '@anthropic-ai/sdk'
import { createClient } from '@supabase/supabase-js'

const json = (body, status = 200) => Response.json(body, { status })
const SCHEMA = {
  type: 'object',
  properties: {
    days: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          day: { type: 'string', description: 'Ngày nghỉ, dạng YYYY-MM-DD' },
          name: { type: 'string', description: 'Tên dịp lễ, ví dụ "Tết Nguyên đán"' },
          paid: { type: 'boolean', description: 'true nếu là ngày nghỉ hưởng lương' },
        },
        required: ['day', 'name', 'paid'],
        additionalProperties: false,
      },
    },
    note: { type: 'string', description: 'Ghi chú ngắn nếu thông báo có điều gì chưa rõ, để trống nếu không có' },
  },
  required: ['days', 'note'],
  additionalProperties: false,
}
const PROMPT = `Đây là thông báo nghỉ lễ của một công ty ở Việt Nam. Liệt kê TỪNG NGÀY người lao động được nghỉ theo thông báo, mỗi ngày một dòng, kể cả thứ Bảy, Chủ nhật và ngày nghỉ bù nằm trong đợt nghỉ. Dùng năm ghi trong thông báo; nếu thông báo không ghi năm thì dùng năm gần nhất sắp tới. Không thêm ngày không có trong thông báo. Ngày làm bù (đi làm thay) thì không liệt kê, ghi vào note.`

export async function onRequestPost({ request, env }) {
  if (!env.ANTHROPIC_API_KEY) return json({ error: 'Chưa có khoá AI. Cần thêm ANTHROPIC_API_KEY trong Cloudflare.' }, 500)
  const admin = createClient(env.VITE_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
  const token = (request.headers.get('authorization') || '').replace(/^Bearer /, '')
  const { data: u } = await admin.auth.getUser(token)
  if (!u?.user) return json({ error: 'Chưa đăng nhập' }, 401)
  const { data: caller } = await admin.from('employees').select('role').eq('auth_user_id', u.user.id).maybeSingle()
  if (!caller || !['ke_toan', 'giam_doc'].includes(caller.role)) return json({ error: 'Chỉ kế toán, giám đốc được dùng' }, 403)

  let body; try { body = await request.json() } catch { return json({ error: 'Dữ liệu gửi lên không hợp lệ' }, 400) }
  const { kind, media_type, data, text } = body || {}
  let doc
  if (kind === 'pdf' && data) doc = { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data } }
  else if (kind === 'image' && data && /^image\/(jpeg|png|gif|webp)$/.test(media_type)) doc = { type: 'image', source: { type: 'base64', media_type, data } }
  else if (kind === 'text' && text?.trim()) doc = { type: 'text', text: 'NỘI DUNG THÔNG BÁO:\n' + text.slice(0, 50000) }
  else return json({ error: 'Chỉ nhận PDF, ảnh, hoặc file Word' }, 400)
  if (data && data.length > 14_000_000) return json({ error: 'File quá lớn (tối đa khoảng 10 MB)' }, 400)

  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY })
  try {
    const res = await client.beta.messages.create({
      model: 'claude-opus-5-5',
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
      messages: [{ role: 'user', content: [doc, { type: 'text', text: PROMPT }] }],
    })
    if (res.stop_reason === 'refusal') return json({ error: 'AI không đọc được file này. Hãy nhập tay.' }, 422)
    const out = res.content.find(b => b.type === 'text')?.text
    const parsed = JSON.parse(out || '{}')
    const days = (parsed.days || []).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d.day))
    return json({ days, note: parsed.note || '' })
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) return json({ error: 'Khoá AI không đúng. Kiểm tra lại ANTHROPIC_API_KEY.' }, 500)
    if (e instanceof Anthropic.RateLimitError) return json({ error: 'AI đang bận, thử lại sau ít phút.' }, 429)
    if (e instanceof Anthropic.APIError) return json({ error: 'AI báo lỗi: ' + e.message }, 502)
    if (e instanceof SyntaxError) return json({ error: 'AI trả kết quả không đọc được, thử lại.' }, 502)
    throw e
  }
}
