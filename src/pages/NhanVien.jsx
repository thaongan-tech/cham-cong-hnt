import { useEffect, useState } from 'react'
import { sb } from '../supabase.js'
import Zalo from '../Zalo.jsx'
import CaiDat from '../CaiDat.jsx'

const KIEU = [['hanh_chinh', 'Hành chính'], ['ca_7', 'Ca 7 giờ'], ['ca_8', 'Ca 8 giờ'], ['tai_xe', 'Tài xế 7,5 giờ'], ['truc_24_48', 'Trực 24/48'], ['truc_48_48', 'Trực 48/48'], ['co_dinh', 'Lương cố định']]
const ROLE = [['nhan_vien', 'Nhân viên'], ['quan_ly_cua_hang', 'Quản lý cửa hàng'], ['quan_ly_chuoi', 'Quản lý chuỗi'], ['truong_bo_phan', 'Trưởng bộ phận'], ['ke_toan', 'Kế toán'], ['giam_doc', 'Giám đốc']]

export default function NhanVien({ me }) {
  const [emps, setEmps] = useState([])
  const [sites, setSites] = useState([])
  const [q, setQ] = useState('')
  const [msg, setMsg] = useState(''); const [err, setErr] = useState('')

  async function load() {
    const [e, s] = await Promise.all([sb.from('employees').select('*').order('code'), sb.from('sites').select('code,name').order('code')])
    setEmps(e.data || []); setSites(s.data || [])
  }
  useEffect(() => { load() }, [])

  async function patch(e, f) {
    setErr('')
    const { error } = await sb.from('employees').update(f).eq('id', e.id)
    if (error) setErr(error.message); else setEmps(emps.map(x => x.id === e.id ? { ...x, ...f } : x))
  }
  // Tạo hoặc đặt lại mật khẩu tài khoản đăng nhập (qua hàm máy chủ Cloudflare)
  async function account(e) {
    setErr(''); setMsg('')
    const { data: { session } } = await sb.auth.getSession()
    const r = await fetch('/api/create-user', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + session.access_token }, body: JSON.stringify({ employee_id: e.id }) })
    const j = await r.json().catch(() => ({}))
    if (!r.ok) return setErr(j.error || 'Không tạo được tài khoản')
    setMsg(`${e.full_name}: đăng nhập bằng ${e.phone}, mật khẩu tạm ${j.password}. Báo riêng cho nhân viên và nhắc đổi mật khẩu.`)
    load()
  }

  const [mo, setMo] = useState(null)
  const [bp, setBp] = useState('')
  const [depts, setDepts] = useState({})
  useEffect(() => { sb.from('departments').select('*').then(r => setDepts(Object.fromEntries((r.data || []).map(d => [d.code, d.name])))) }, [])
  const tenVT = Object.fromEntries(ROLE), tenKieu = Object.fromEntries(KIEU)
  const tenDiem = Object.fromEntries(sites.map(s => [s.code, s.name || s.code]))
  const list = emps.filter(e => (!q || (e.full_name + e.code + (e.phone || '')).toLowerCase().includes(q.toLowerCase())) && (!bp || e.department === bp))
  const nhom = [...new Set(list.map(e => e.department || ''))]
  const tat = (n) => n.split(' ').filter(Boolean).slice(-2).map(w => w[0]).join('').toUpperCase()
  return (
    <div>
      <div className="nv-tool">
        <div style={{ flex: '2 1 16em' }}><label htmlFor="q">Tìm</label><input id="q" value={q} onChange={e => setQ(e.target.value)} placeholder="🔍 Tên, mã, số điện thoại" /></div>
        <div style={{ flex: '1 1 12em' }}><label htmlFor="bp">Bộ phận</label><select id="bp" value={bp} onChange={e => setBp(e.target.value)}><option value="">Tất cả bộ phận</option>{Object.entries(depts).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></div>
        <span className="chip ok" style={{ alignSelf: 'end', marginBottom: 10 }}>{list.length} người</span>
      </div>
      {msg && <p className="ok-box" style={{ fontWeight: 600 }}>{msg}</p>}
      {err && <p className="err">{err}</p>}
      {nhom.map(g => (
        <div key={g} className="panel nv-g">
          <h2>{depts[g] || g || 'Chưa xếp bộ phận'} <span className="note" style={{ fontWeight: 500 }}>· {list.filter(e => (e.department || '') === g).length} người</span></h2>
          {list.filter(e => (e.department || '') === g).map(e => (
            <div key={e.id} className={'nv' + (mo === e.id ? ' mo' : '')}>
              <div className="nv-hang">
                <span className="nv-ava">{tat(e.full_name)}</span>
                <div className="nv-ten">
                  <b>{e.full_name}</b>
                  <span className="note">{e.title || '—'}</span>
                  <span className="nv-ma"><span className="chip ok">{e.code}</span>{e.phone && <span className="note">📞 {e.phone}</span>}</span>
                </div>
                <div className="nv-tt">
                  <span className="tag">{tenVT[e.role] || e.role}</span>
                  <span className="tag">📍 {tenDiem[e.main_site] || e.main_site || '—'}</span>
                  <span className="tag">⏱ {tenKieu[e.kieu] || e.kieu}</span>
                  {e.auth_user_id ? <span className="tag xanh">✓ Có tài khoản</span> : <span className="tag vang">Chưa có tài khoản</span>}
                </div>
                <button className={'btn sm' + (mo === e.id ? ' pri' : '')} onClick={() => setMo(mo === e.id ? null : e.id)}>{mo === e.id ? 'Đóng' : '✏️ Sửa'}</button>
              </div>
              {mo === e.id && (
                <div className="nv-sua">
                  <div><label>Vai trò</label><select value={e.role} onChange={x => patch(e, { role: x.target.value })}>{ROLE.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></div>
                  <div><label>Điểm chính</label><select value={e.main_site || ''} onChange={x => patch(e, { main_site: x.target.value })}>{sites.map(s => <option key={s.code} value={s.code}>{s.name || s.code}</option>)}</select></div>
                  <div><label>Kiểu công</label><select value={e.kieu} onChange={x => patch(e, { kieu: x.target.value })}>{KIEU.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></div>
                  <div><label>Người duyệt</label><select value={e.approver_id || ''} onChange={x => patch(e, { approver_id: x.target.value || null })}><option value="">Theo quy tắc chung</option>{emps.filter(m => m.role !== 'nhan_vien' && m.id !== e.id).map(m => <option key={m.id} value={m.id}>{m.full_name}</option>)}</select></div>
                  <div><label>Tên trong file lương cũ</label><input placeholder="Để trống nếu giống họ tên" defaultValue={e.ten_excel || ''} onBlur={x => (x.target.value.trim() || null) !== (e.ten_excel || null) && patch(e, { ten_excel: x.target.value.trim() || null })} /></div>
                  <div><label>Tài khoản đăng nhập</label><button className="btn" onClick={() => account(e)}>{e.auth_user_id ? '🔑 Đặt lại mật khẩu' : '➕ Tạo tài khoản'}</button></div>
                  <p className="note" style={{ gridColumn: '1/-1', margin: 0 }}>Đổi ô nào là app lưu ngay, không cần bấm Lưu.</p>
                </div>
              )}
            </div>
          ))}
        </div>
      ))}
      {list.length === 0 && <p className="panel note">Không tìm thấy ai.</p>}
      <p className="note">Ô "Tên trong file lương": chỉ điền khi tên trong file lương Excel cũ khác họ tên (ví dụ Nguyễn T. Thảo Ngân), để nút Excel mẫu cũ khớp công thức của kế toán.</p>
      <CaiDat me={me} />
      <Zalo />
    </div>
  )
}
