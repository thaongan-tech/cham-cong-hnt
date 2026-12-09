// Gửi tin Zalo ZNS (làm sẵn, chỉ chạy khi kế toán/giám đốc bật trong app và đã dán khoá Zalo OA).
// Tài liệu: Zalo OA OAuth v4 + ZNS. Mỗi tin ZNS Zalo tính phí.
const OAUTH = 'https://oauth.zaloapp.com/v4/oa/access_token'
const ZNS = 'https://business.openapi.zalo.me/message/template'

async function secrets(admin) {
  const { data } = await admin.from('app_secrets').select('k,v').like('k', 'zalo_%')
  return Object.fromEntries((data || []).map(r => [r.k, r.v]))
}

// Lấy access token còn hạn; hết hạn thì đổi bằng refresh token (refresh token mới được lưu lại)
async function accessToken(admin) {
  const s = await secrets(admin)
  if (s.zalo_access_token && Number(s.zalo_access_het) > Date.now() + 60_000) return s.zalo_access_token
  if (!s.zalo_app_id || !s.zalo_secret_key || !s.zalo_refresh_token) throw new Error('Chưa có khoá Zalo')
  const r = await fetch(OAUTH, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', secret_key: s.zalo_secret_key },
    body: new URLSearchParams({ refresh_token: s.zalo_refresh_token, app_id: s.zalo_app_id, grant_type: 'refresh_token' }),
  })
  const j = await r.json().catch(() => ({}))
  if (!j.access_token) throw new Error('Zalo không cấp token: ' + JSON.stringify(j).slice(0, 200))
  const het = Date.now() + (Number(j.expires_in) || 3600) * 1000
  await admin.from('app_secrets').upsert([
    { k: 'zalo_access_token', v: j.access_token },
    { k: 'zalo_access_het', v: String(het) },
    ...(j.refresh_token ? [{ k: 'zalo_refresh_token', v: j.refresh_token }] : []),
  ])
  return j.access_token
}

// "0912 345 678" -> "84912345678"
export const sdtZalo = (p) => { const d = String(p || '').replace(/\D/g, ''); return d.startsWith('0') ? '84' + d.slice(1) : d }

export async function zaloCaiDat(admin) {
  const { data } = await admin.from('cai_dat').select('k,v').like('k', 'zalo_%')
  const c = Object.fromEntries((data || []).map(r => [r.k, r.v]))
  return { bat: c.zalo_bat === 'co', mau: { don: c.zalo_mau_don, tre: c.zalo_mau_tre } }
}

export async function guiZalo(admin, phone, templateId, data, tracking) {
  const token = await accessToken(admin)
  const r = await fetch(ZNS, {
    method: 'POST',
    headers: { 'content-type': 'application/json', access_token: token },
    body: JSON.stringify({ phone: sdtZalo(phone), template_id: String(templateId), template_data: data, tracking_id: tracking }),
  })
  const j = await r.json().catch(() => ({}))
  if (j.error) throw new Error('Zalo lỗi ' + j.error + ': ' + (j.message || ''))
  return j
}
