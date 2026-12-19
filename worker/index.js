// Cloudflare Workers: phục vụ trang app và các hàm máy chủ trong thư mục functions/.
import { onRequestPost as createUser } from '../functions/api/create-user.js'
import { onRequestGet as config } from '../functions/api/config.js'
import { onRequestPost as docLe } from '../functions/api/doc-le.js'
import { onRequestPost as xoaChayThu } from '../functions/api/xoa-chay-thu.js'
import { onRequestGet as pushKey } from '../functions/api/push-key.js'
import { nhacChamCong } from '../functions/_lib/nhac.js'
import { dienToaDoDiem } from '../functions/_lib/toaDoDiem.js'

const ROUTES = {
  'GET /api/config': config,
  'POST /api/create-user': createUser,
  'POST /api/doc-le': docLe,
  'GET /api/push-key': pushKey,
  'POST /api/xoa-chay-thu': xoaChayThu,
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url)
    if (pathname.startsWith('/api/')) {
      const h = ROUTES[request.method + ' ' + pathname]
      if (!h) return Response.json({ error: 'Không có' }, { status: 404 })
      try { return await h({ request, env }) } catch (e) { return Response.json({ error: 'Lỗi máy chủ: ' + e.message }, { status: 500 }) }
    }
    return env.ASSETS.fetch(request)
  },
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(nhacChamCong(env))
    ctx.waitUntil(dienToaDoDiem(env).catch(() => {}))
  },
}
