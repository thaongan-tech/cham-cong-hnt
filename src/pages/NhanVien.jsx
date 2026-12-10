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

  const list = emps.filter(e => !q || (e.full_name + e.code + e.phone).toLowerCase().includes(q.toLowerCase()))
  return (
    <div>
      <div className="row"><div><label htmlFor="q">Tìm</label><input id="q" value={q} onChange={e => setQ(e.target.value)} placeholder="Tên, mã, số điện thoại" /></div></div>
      {msg && <p className="panel" style={{ fontWeight: 600 }}>{msg}</p>}
      {err && <p className="err">{err}</p>}
      <div className="panel scroll">
        <table className="stack">
          <thead><tr><th>Mã</th><th>Họ tên</th><th>Điện thoại</th><th>Vai trò</th><th>Điểm chính</th><th>Kiểu công</th><th>Người duyệt</th><th>Tài khoản</th></tr></thead>
          <tbody>
            {list.map(e => (
              <tr key={e.id}>
                <td data-l="Mã" className="td-ma"><span className="chip ok">{e.code}</span></td>
                <td data-l="Họ tên" className="td-ten"><b>{e.full_name}</b><br /><span className="note">{e.title}</span>
                  <input aria-label="Tên trong file lương" title="Tên trong file lương Excel cũ" placeholder="Tên trong file lương" defaultValue={e.ten_excel || ''} className="ten-excel" onBlur={x => (x.target.value.trim() || null) !== (e.ten_excel || null) && patch(e, { ten_excel: x.target.value.trim() || null })} /></td>
                <td data-l="Điện thoại" className="t">{e.phone}</td>
                <td data-l="Vai trò"><select value={e.role} onChange={x => patch(e, { role: x.target.value })}>{ROLE.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></td>
                <td data-l="Điểm chính"><select value={e.main_site || ''} onChange={x => patch(e, { main_site: x.target.value })}>{sites.map(s => <option key={s.code} value={s.code}>{s.code}</option>)}</select></td>
                <td data-l="Kiểu công"><select value={e.kieu} onChange={x => patch(e, { kieu: x.target.value })}>{KIEU.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></td>
                <td data-l="Người duyệt"><select value={e.approver_id || ''} onChange={x => patch(e, { approver_id: x.target.value || null })}><option value="">Theo quy tắc chung</option>{emps.filter(m => m.role !== 'nhan_vien' && m.id !== e.id).map(m => <option key={m.id} value={m.id}>{m.full_name}</option>)}</select></td>
                <td data-l="Tài khoản"><button className="btn" onClick={() => account(e)}>{e.auth_user_id ? 'Đặt lại mật khẩu' : 'Tạo tài khoản'}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="note">Ô "Tên trong file lương": chỉ điền khi tên trong file lương Excel cũ khác họ tên (ví dụ Nguyễn T. Thảo Ngân), để nút Excel mẫu cũ khớp công thức của kế toán.</p>
      <CaiDat me={me} />
      <Zalo />
    </div>
  )
}
