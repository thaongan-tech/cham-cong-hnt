// Dùng khi triển khai bằng Cloudflare Workers (thay cho Pages): cùng 2 hàm máy chủ như thư mục functions/.
import { onRequestPost as createUser } from '../functions/api/create-user.js'
import { onRequestGet as config } from '../functions/api/config.js'

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url)
    if (pathname === '/api/config' && request.method === 'GET') return config({ request, env })
    if (pathname === '/api/create-user') {
      if (request.method !== 'POST') return Response.json({ error: 'Chỉ nhận POST' }, { status: 405 })
      return createUser({ request, env })
    }
    if (pathname.startsWith('/api/')) return Response.json({ error: 'Không có' }, { status: 404 })
    return env.ASSETS.fetch(request)
  }
}
