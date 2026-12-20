import { useEffect, useState } from 'react'
import { sb } from '../supabase.js'
import Zalo from '../Zalo.jsx'
import CaiDat from '../CaiDat.jsx'
import DiemCham from '../DiemCham.jsx'
import { luuFile } from '../lib/ui.jsx'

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
  // Xuất file tên đăng nhập + mật khẩu. Mật khẩu cũ lưu mã hoá, không đọc lại được: chỉ có mật khẩu khi cấp mới.
  const [cap, setCap] = useState('chua')   // 'chua' = chỉ người chưa có tài khoản, 'tat_ca' = đặt lại cả người đã có
  const [dangCap, setDangCap] = useState('')
  async function goiAPI(body) {
    const { data: { session } } = await sb.auth.getSession()
    const r = await fetch('/api/create-user', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + session.access_token }, body: JSON.stringify(body) })
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Lỗi máy chủ'); return j
  }
  async function xuatFile(rows, coMK) {
    const ExcelJS = (await import('exceljs')).default
    const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('Tài khoản', { pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 } })
    const F = { name: 'Times New Roman', size: 12 }
    ws.columns = [{ width: 6 }, { width: 10 }, { width: 28 }, { width: 22 }, { width: 30 }, { width: 16 }, { width: 44 }]
    const homNay = new Date().toLocaleDateString('vi-VN')
    ws.mergeCells('A1:G1'); ws.getCell('A1').value = 'DANH SÁCH TÀI KHOẢN ĐĂNG NHẬP APP HNT CONNECT'; ws.getCell('A1').font = { ...F, size: 14, bold: true, color: { argb: 'FF201145' } }; ws.getCell('A1').alignment = { horizontal: 'center' }
    ws.mergeCells('A2:G2'); ws.getCell('A2').value = `Xuất ngày ${homNay} · Địa chỉ app: cham-cong-hnt.thaongan.workers.dev`; ws.getCell('A2').font = { ...F, italic: true }; ws.getCell('A2').alignment = { horizontal: 'center' }
    ws.mergeCells('A3:G3'); ws.getCell('A3').value = 'BẢO MẬT: file có mật khẩu. Báo riêng từng người, không gửi cả file vào nhóm chung. Nhân viên nên đổi mật khẩu ngay lần đầu đăng nhập.'; ws.getCell('A3').font = { ...F, bold: true, color: { argb: 'FFC8352B' } }; ws.getCell('A3').alignment = { horizontal: 'center', wrapText: true }; ws.getRow(3).height = 32
    ws.addRow([])
    const hd = ws.addRow(['STT', 'Mã NV', 'Họ tên', 'Bộ phận', 'Tên đăng nhập', 'Mật khẩu', 'Ghi chú'])
    hd.eachCell(c => { c.font = { ...F, bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF201145' } }; c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true } }); hd.height = 22
    rows.forEach((r, i) => {
      const row = ws.addRow([i + 1, r.code, r.name, r.bp, r.login, r.mk, r.note])
      row.eachCell({ includeEmpty: true }, (c, k) => {
        c.font = { ...F, bold: k === 6 && coMK && !!r.mkMoi }; c.alignment = { vertical: 'middle', wrapText: true, horizontal: [1, 2, 6].includes(k) ? 'center' : 'left' }
        c.border = { top: { style: 'thin', color: { argb: 'FFBFBFD9' } }, bottom: { style: 'thin', color: { argb: 'FFBFBFD9' } }, left: { style: 'thin', color: { argb: 'FFBFBFD9' } }, right: { style: 'thin', color: { argb: 'FFBFBFD9' } } }
        if (i % 2) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEEEDF8' } }
      })
      ws.getCell('F' + row.number).numFmt = '@'; ws.getCell('E' + row.number).numFmt = '@'
    })
    ws.views = [{ state: 'frozen', ySplit: 5 }]
    await luuFile(await wb.xlsx.writeBuffer(), `tai-khoan-HNT-Connect-${new Date().toISOString().slice(0, 10)}.xlsx`)
  }
  async function danhSachDN() {
    setErr(''); setMsg(''); setDangCap('Đang lấy danh sách…')
    try {
      const { logins } = await goiAPI({ xem: true })
      await xuatFile(emps.map(e => ({ code: e.code, name: e.full_name, bp: depts[e.department] || e.department || '', login: logins[e.id] || e.phone || '',
        mk: e.auth_user_id ? '(đang dùng)' : '—', note: e.auth_user_id ? 'Mật khẩu lưu mã hoá, không ai xem lại được. Quên thì bấm ✏️ Sửa → Đặt lại mật khẩu' : 'Chưa có tài khoản' })), false)
      setMsg('Đã xuất danh sách tên đăng nhập.')
    } catch (x) { setErr(x.message) }
    setDangCap('')
  }
  async function capMoi() {
    const ds = emps.filter(e => e.id !== me.id && e.active !== false && e.phone && e.kieu !== 'co_dinh' && (cap === 'tat_ca' || !e.auth_user_id))
    if (!ds.length) return setMsg('Mọi người đều đã có tài khoản. Muốn cấp lại mật khẩu cho tất cả, chọn "Đặt lại cả người đã có tài khoản".')
    if (!confirm(cap === 'tat_ca' ? `Cấp mật khẩu MỚI cho ${ds.length} người (trừ chị)? Mật khẩu họ đang dùng sẽ hết hiệu lực.` : `Tạo tài khoản cho ${ds.length} người chưa có tài khoản?`)) return
    setErr(''); setMsg(''); const kq = {}; const loi = []
    for (const [i, e] of ds.entries()) {
      setDangCap(`Đang cấp ${i + 1}/${ds.length}: ${e.full_name}`)
      try { kq[e.id] = await goiAPI({ employee_id: e.id }) } catch (x) { loi.push(e.full_name + ': ' + x.message) }
    }
    let logins = {}; try { logins = (await goiAPI({ xem: true })).logins } catch { /* dùng SĐT */ }
    await xuatFile(emps.map(e => {
      const k = kq[e.id]
      return { code: e.code, name: e.full_name, bp: depts[e.department] || e.department || '', login: k?.login || logins[e.id] || e.phone || '', mk: k ? k.password : e.auth_user_id ? '(đang dùng)' : '—', mkMoi: !!k,
        note: k ? 'Mật khẩu tạm, đổi ngay lần đầu đăng nhập' : e.id === me.id ? 'Tài khoản của chị, giữ nguyên' : e.auth_user_id ? 'Giữ mật khẩu đang dùng (không xem lại được)' : e.kieu === 'co_dinh' ? 'Lương cố định, không chấm công' : 'Chưa có tài khoản' }
    }), true)
    setDangCap(''); load()
    setMsg(`Đã cấp ${Object.keys(kq).length} tài khoản và xuất file.` + (loi.length ? ' Lỗi: ' + loi.join('; ') : ''))
  }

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
      <div className="panel" style={{ marginBottom: 14 }}>
        <h2>🔑 Tài khoản đăng nhập</h2>
        <p className="note" style={{ marginTop: 0 }}>Mật khẩu lưu dạng mã hoá nên không ai xem lại được, kể cả Giám đốc. Muốn có file mật khẩu thì app cấp mật khẩu mới rồi ghi vào file.</p>
        <div className="seg" style={{ marginBottom: 10 }}>
          <button className={cap === 'chua' ? 'on' : ''} onClick={() => setCap('chua')}>Chỉ người chưa có tài khoản</button>
          <button className={cap === 'tat_ca' ? 'on' : ''} onClick={() => setCap('tat_ca')}>Đặt lại cả người đã có tài khoản</button>
        </div>
        <div className="row" style={{ margin: 0 }}>
          <button className="btn pri" disabled={!!dangCap} onClick={capMoi}>🔑 Cấp mật khẩu và xuất file</button>
          <button className="btn" disabled={!!dangCap} onClick={danhSachDN}>📥 Chỉ xuất tên đăng nhập</button>
          {dangCap && <span className="note">{dangCap}</span>}
        </div>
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
                  <div><label>Việc thứ 2 (thêm 1 dòng ở Xếp ca)</label><select value={e.viec_phu ? (e.site_phu || '') : '-'} onChange={x => patch(e, x.target.value === '-' ? { viec_phu: null, site_phu: null } : { viec_phu: 'Giao hàng', site_phu: x.target.value })}>
                    <option value="-">Không có</option>{sites.map(s => <option key={s.code} value={s.code}>🚚 Giao hàng tại {s.name || s.code}</option>)}</select></div>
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
      <DiemCham />
      <CaiDat me={me} />
      <Zalo />
    </div>
  )
}
