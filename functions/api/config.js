// Trả về địa chỉ và khoá công khai (anon) của Supabase cho trình duyệt. Khoá anon vốn công khai.
export function onRequestGet({ env }) {
  return Response.json({ url: env.VITE_SUPABASE_URL || '', key: env.VITE_SUPABASE_ANON_KEY || '', ai: Boolean(env.ANTHROPIC_API_KEY) })
}
