import { useEffect, useState } from 'react'
import { sb } from '../supabase.js'
import { todayVN, monthStart, daysInMonth, weekday, vnd, addDays, hhmm } from '../lib/time.js'
import { luuFile, NgayTag } from '../lib/ui.jsx'

const KIEU = { hanh_chinh: 'Hành chính', ca_7: 'Ca 7 giờ', ca_8: 'Ca 8 giờ', tai_xe: 'Tài xế 7,5 giờ', truc_24_48: 'Trực 24/48', truc_48_48: 'Trực 48/48', co_dinh: 'Lương cố định' }
// Supabase trả tối đa 1000 dòng mỗi lần: lấy từng trang cho đủ cả tháng
async function all(q) {
  const out = []
  for (let i = 0; ; i += 1000) {
    const { data, error } = await q().range(i, i + 999)
    if (error) return { data: out, error }
    out.push(...data); if (data.length < 1000) return { data: out }
  }
}
const DEPT_ORDER = ['BGD', 'KT', 'CT', 'OPS', 'DEPOT', 'KSF_CH', 'KSF_MKT', 'KSF_GH']

function sym(e, a, leave) {
  if (leave) return leave.loai.startsWith('nua') ? 'P/2' : leave.loai === 'khong_luong' ? 'KL' : 'P'
  if (!a) return ''
  if (a.cong_tac) return 'CT'
  if (a.absent) return 'V'
  if (e.kieu.startsWith('truc')) return 'T'
  if (['ca_7', 'ca_8', 'tai_xe'].includes(e.kieu)) return (a.worked_min / 60).toFixed(1).replace('.0', '')
  return Number(a.cong) === 0.5 ? '−' : Number(a.cong) >= 1 ? '+' : '…'
}

// Các dòng của phiếu lương (dùng chung cho file Excel và xem trên màn hình)
// mỗi dòng: [nhãn, giá trị, kiểu] kiểu: 'h' tiêu đề nhóm, 'b' đậm, 'm' tiền, 'mb' tiền đậm, 't' tổng, '' thường
function dongPhieu(e, p, s, mins, late, tenBP) {
  const R = []
  R.push(['Mã nhân viên', e.code, ''], ['Họ tên', e.full_name, 'b'], ['Chức vụ', e.title || '', ''], ['Bộ phận', tenBP || e.department, ''], ['Kiểu công', KIEU[e.kieu], ''])
  R.push(['CÁC KHOẢN THU NHẬP (THEO THÁNG)', '', 'h'])
  for (const [k, v] of [['Lương cơ bản', s.base], ['Trách nhiệm', s.trach_nhiem], ['Ăn trưa', s.an_trua], ['Điện thoại', s.dien_thoai], ['Xăng xe', s.xang_xe], ['Nhà ở', s.nha_o], ['Hỗ trợ thêm', s.ho_tro_them]]) if (Number(v)) R.push([k, Number(v), 'm'])
  R.push(['Tổng thu nhập', Number(p.tong_thu_nhap), 'mb'])
  R.push(['NGÀY CÔNG', '', 'h'], ['Ngày công chuẩn', Number(p.chuan), ''], ['Ngày công thực tế', Number(p.cong), 'b'])
  if (['ca_7', 'ca_8', 'tai_xe'].includes(e.kieu)) R.push(['Tổng giờ làm', +(mins / 60).toFixed(1), ''])
  if (late) R.push(['Phút đi trễ / về sớm', late, ''])
  if (Number(p.phep_con) || p.phep_con === 0) R.push(['Phép năm còn lại', Number(p.phep_con), ''])
  R.push(['TIỀN LƯƠNG', '', 'h'])
  R.push(['Lương theo ngày công', Number(p.luong) - Number(p.truc_le) - Number(p.tien_lt || 0) + Number(p.da_chi_le || 0), 'm'])
  if (Number(p.tien_lt)) R.push([`Làm thêm giờ (${Number(p.gio_lt)} giờ)`, Number(p.tien_lt), 'm'])
  if (Number(p.truc_le)) R.push(['Đi làm ngày lễ (+500.000 đ/ngày)', Number(p.truc_le), 'm'])
  if (Number(p.da_chi_le)) R.push(['Trừ tiền lễ đã chi trước', -Number(p.da_chi_le), 'm'])
  R.push(['LƯƠNG THỰC TẾ (TẠM TÍNH)', Number(p.luong), 't'])
  return R
}

export default function BangCong({ me }) {
  const [month, setMonth] = useState(monthStart(todayVN()))
  const [data, setData] = useState(null)
  const [locked, setLocked] = useState(false)
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false)
  const [xem, setXem] = useState(null)   // { e, tab }
  const [S, setS] = useState(null)       // mức lương đang áp dụng, tải khi mở phiếu
  async function moXem(e, tab = 'phieu') {
    setXem({ e, tab })
    if (!S) {
      const sal = await sb.from('salaries').select('*').lte('effective_month', month).order('effective_month', { ascending: false })
      const o = {}; for (const r of sal.data || []) if (!o[r.employee_id]) o[r.employee_id] = r
      setS(o)
    }
  }
  const n = daysInMonth(month)
  const days = Array.from({ length: n }, (_, i) => addDays(month, i))

  async function load() {
    setErr(''); setBusy(true)
    await sb.rpc('mark_absent_range', { d1: month, d2: days[n - 1] })
    const [e, a, l, pay, lk, dp] = await Promise.all([
      sb.from('employees').select('*').eq('active', true),
      all(() => sb.from('attendance_days').select('*').gte('work_date', month).lte('work_date', days[n - 1]).order('work_date').order('employee_id')),
      sb.from('leaves').select('*').eq('status', 'da_duyet').gte('day', month).lte('day', days[n - 1]),
      sb.rpc('luong_thang', { m: month }),
      sb.from('month_locks').select('*').eq('month', month).maybeSingle(),
      sb.from('departments').select('*'),
    ])
    setBusy(false)
    if (pay.error) return setErr(pay.error.message)
    const A = {}; for (const r of a.data || []) A[r.employee_id + '|' + r.work_date] = r
    const L = {}; for (const r of l.data || []) L[r.employee_id + '|' + r.day] = r
    const P = Object.fromEntries((pay.data || []).map(r => [r.employee_id, r]))
    const emps = (e.data || []).sort((x, y) => DEPT_ORDER.indexOf(x.department) - DEPT_ORDER.indexOf(y.department) || x.full_name.localeCompare(y.full_name, 'vi'))
    setData({ emps, A, L, P, depts: Object.fromEntries((dp.data || []).map(d => [d.code, d.name])) })
    setLocked(!!lk.data)
  }
  useEffect(() => { load(); setS(null); setXem(null) }, [month])

  async function toggleLock() {
    const mm = month.slice(5, 7) + '/' + month.slice(0, 4)
    if (!confirm(locked ? `Mở lại tháng ${mm}? Quản lý sẽ sửa, duyệt công tháng này được trở lại.` : `Chốt công tháng ${mm}? Sau khi chốt, không ai sửa được công, đơn nghỉ, lịch ca của tháng này cho tới khi mở lại.`)) return
    const q = locked ? sb.from('month_locks').delete().eq('month', month) : sb.from('month_locks').insert({ month, locked_by: me.id })
    const { error } = await q; if (error) setErr(error.message); else load()
  }
  async function exportXlsx() {
    const ExcelJS = (await import('exceljs')).default
    const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('Bảng công ' + month.slice(5, 7) + '-' + month.slice(0, 4))
    ws.addRow(['Mã NV', 'Họ tên', 'Chức vụ', 'Bộ phận', 'Kiểu công', ...days.map(d => d.slice(8)), 'Giờ làm', 'Phút trễ/sớm', 'Ngày công thực tế', 'Công chuẩn', 'Tổng thu nhập', 'Đi làm lễ (+500k)', 'Giờ làm thêm', 'Tiền làm thêm', 'Phép năm còn', 'Lương tạm tính'])
    for (const e of data.emps) {
      const p = data.P[e.id] || {}; let mins = 0, late = 0
      const cells = days.map(d => { const a = data.A[e.id + '|' + d]; if (a) { mins += a.worked_min; late += a.late_min + a.early_min } return sym(e, a, data.L[e.id + '|' + d]) })
      ws.addRow([e.code, e.full_name, e.title, data.depts[e.department], KIEU[e.kieu], ...cells, +(mins / 60).toFixed(1), late, Number(p.cong ?? 0), Number(p.chuan ?? 0), Number(p.tong_thu_nhap ?? 0), Number(p.truc_le ?? 0), Number(p.gio_lt ?? 0), Number(p.tien_lt ?? 0), Number(p.phep_con ?? 0), Number(p.luong ?? 0)])
    }
    ws.getRow(1).font = { bold: true }; ws.columns.forEach((c, i) => { c.width = i < 5 ? 18 : i < 5 + n ? 5 : 14 })

    // Sheet 2: chi tiết giờ vào, giờ ra từng ngày (để đối chiếu khi có thắc mắc)
    const pu = await all(() => sb.from('punches').select('employee_id,at,site').gte('at', addDays(month, -2)).lte('at', addDays(days[n - 1], 3)).order('id'))
    const siteAt = {}; for (const r of pu.data || []) siteAt[r.employee_id + '|' + new Date(r.at).getTime()] = r.site
    const byId = Object.fromEntries(data.emps.map(e => [e.id, e]))
    const t = (x) => x ? new Date(x).toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit' }) : ''
    const TT = { cho_duyet: 'Chờ duyệt', da_duyet: 'Đã duyệt', tu_choi: 'Từ chối' }
    const ws2 = wb.addWorksheet('Chi tiết vào ra')
    ws2.addRow(['Mã NV', 'Họ tên', 'Bộ phận', 'Ngày', 'Thứ', 'Giờ vào', 'Giờ ra', 'Nơi chấm', 'Giờ làm', 'Phút trễ', 'Phút về sớm', 'Công', 'Vắng', 'Trạng thái', 'Người duyệt', 'Lý do sửa'])
    const rows = Object.values(data.A).filter(a => byId[a.employee_id])
      .sort((x, y) => x.work_date.localeCompare(y.work_date) || byId[x.employee_id].full_name.localeCompare(byId[y.employee_id].full_name, 'vi'))
    for (const a of rows) {
      const e = byId[a.employee_id]
      ws2.addRow([e.code, e.full_name, data.depts[e.department], a.work_date.split('-').reverse().join('/'), weekday(a.work_date),
        t(a.in_at), t(a.out_at), a.in_at ? siteAt[e.id + '|' + new Date(a.in_at).getTime()] || '' : '',
        +(a.worked_min / 60).toFixed(2), a.late_min, a.early_min, Number(a.cong), a.absent ? 'Vắng' : '',
        TT[a.status] || a.status, byId[a.approved_by]?.full_name || '', a.edit_reason || ''])
    }
    ws2.getRow(1).font = { bold: true }; ws2.columns.forEach((c, i) => { c.width = [8, 24, 16, 11, 6][i] || 11 }); ws2.getColumn(15).width = 22; ws2.getColumn(16).width = 30
    ws2.views = [{ state: 'frozen', ySplit: 1 }]

    // Sheet 3: tổng hợp đi trễ, về sớm trong tháng
    const HRS = { ca_7: 7, ca_8: 8, tai_xe: 7.5, hanh_chinh: 8 }
    const ws3 = wb.addWorksheet('Trễ, về sớm')
    ws3.addRow(['Mã NV', 'Họ tên', 'Bộ phận', 'Số lần trễ', 'Phút trễ', 'Số lần về sớm', 'Phút về sớm', 'Tổng phút', 'Cách xử lý', 'Công bị trừ (ước tính)'])
    for (const e of data.emps) {
      let nl = 0, ml = 0, ne = 0, me2 = 0
      for (const d of days) { const a = data.A[e.id + '|' + d]; if (!a || a.absent) continue; if (a.late_min > 0) { nl++; ml += a.late_min } if (a.early_min > 0) { ne++; me2 += a.early_min } }
      if (!nl && !ne) continue
      const h = Number(e.hours_per_day) || HRS[e.kieu] || 8
      ws3.addRow([e.code, e.full_name, data.depts[e.department], nl, ml, ne, me2, ml + me2,
        e.deduct_late ? 'Trừ công theo phút' : 'Chỉ ghi nhận', e.deduct_late ? +((ml + me2) / 60 / h).toFixed(3) : 0])
    }
    if (ws3.rowCount === 1) ws3.addRow(['', 'Tháng này chưa có ai đi trễ hoặc về sớm'])
    ws3.getRow(1).font = { bold: true }; ws3.columns.forEach((c, i) => { c.width = [8, 24, 16][i] || 13 }); ws3.getColumn(9).width = 20
    ws3.views = [{ state: 'frozen', ySplit: 1 }]
    const buf = await wb.xlsx.writeBuffer()
    await luuFile(buf, `bang-cong-${month.slice(0, 7)}.xlsx`)
  }

  // Bảng chấm công đúng mẫu file lương cũ của kế toán (sheet T12, vùng tên CCT12_26 cho công thức VLOOKUP)
  async function exportMauCu() {
    setErr('')
    const hol = await sb.from('holidays').select('day,paid').gte('day', month).lte('day', days[n - 1])
    const H = new Set((hol.data || []).filter(h => h.paid).map(h => h.day))
    const ExcelJS = (await import('exceljs')).default
    const wb = new ExcelJS.Workbook()
    const mm = month.slice(5, 7), yy = month.slice(2, 4), sh = 'T' + Number(mm)
    const ws = wb.addWorksheet(sh, { pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 } })
    const font = { name: 'Times New Roman', size: 10 }
    const TH = ['C.Nhật', 'T.Hai', 'T.Ba', 'T.Tư', 'T.Năm', 'T.Sáu', 'T.Bảy']
    const CA = ['ca_7', 'ca_8', 'tai_xe']
    const KH = { phep_co_luong: 'P', nua_ngay_co_luong: 'P/2', khong_luong: 'Ro', nua_ngay_khong_luong: 'Ro/2' }
    ws.getCell('A1').value = 'BẢNG CHẤM CÔNG'
    ws.getCell('A2').value = 'CÔNG TY TNHH TM - GN VẬN TẢI HNT'
    ws.getCell('A3').value = `Tháng ${mm} năm ${month.slice(0, 4)}`
    ws.getCell('D4').value = Number(mm); ws.getCell('E4').value = Number(month.slice(0, 4))
    ws.getCell('A5').value = 'Số TT'; ws.getCell('B5').value = 'Họ và tên'; ws.getCell('C5').value = 'Chức danh'
    ws.getCell('D5').value = 'Ngày trong tháng / thứ trong tuần'; ws.getCell('AH5').value = 'Quy ra công'
    const H6 = { AH6: 'Công ngày', AI6: 'Công thứ 7', AJ6: 'Nửa buổi', AK6: 'Lương sản phẩm', AL6: 'Lương thời gian', AM6: 'Ghi chú' }
    for (const k in H6) ws.getCell(k).value = H6[k]
    days.forEach((d, i) => { ws.getCell(6, 4 + i).value = Number(d.slice(8)); ws.getCell(7, 4 + i).value = TH[new Date(d + 'T12:00:00+07:00').getUTCDay()] })
    let r = 8
    for (const e of data.emps) {
      const p = data.P[e.id] || {}
      const row = ws.getRow(r)
      row.getCell(1).value = r - 7
      row.getCell(2).value = e.ten_excel || e.full_name
      row.getCell(3).value = e.title || ''
      days.forEach((d, i) => {
        const a = data.A[e.id + '|' + d], l = data.L[e.id + '|' + d]
        let v = null
        if (l) v = KH[l.loai]
        else if (a && !a.absent) {
          if (CA.includes(e.kieu)) v = +(a.worked_min / 60).toFixed(1)
          else if (e.kieu.startsWith('truc') || Number(a.cong) >= 1) v = '+'
          else if (Number(a.cong) > 0) v = '-'
        } else if (H.has(d)) v = 'NL'
        row.getCell(4 + i).value = v
      })
      row.getCell(34).value = { formula: `COUNTIF(D${r}:AG${r},"+")` }
      row.getCell(35).value = { formula: `COUNTIF(D${r}:AG${r},"-")` }
      row.getCell(36).value = { formula: `AI${r}/2` }
      row.getCell(37).value = { formula: `IF(AH${r}+AJ${r}>0,AH${r}+AJ${r},"")` }
      row.getCell(38).value = Number(p.cong ?? 0)
      row.getCell(39).value = CA.includes(e.kieu) ? 'ô ngày = số giờ làm' : e.kieu === 'co_dinh' ? 'lương cố định' : null
      r++
    }
    const last = r - 1
    ws.getCell(`B${r}`).value = 'Tổng cộng'; ws.getCell(`AL${r}`).value = { formula: `SUM(AL8:AL${last})` }
    r += 2
    ws.getCell(`B${r++}`).value = 'Ký hiệu: + cả ngày, - nửa ngày, P phép có lương, P/2 phép nửa ngày, Ro việc riêng không lương, NL nghỉ lễ hưởng lương, ô trống = nghỉ hoặc vắng, số = giờ làm (nhân viên ca).'
    ws.getCell(`B${r++}`).value = `Cột AL (Lương thời gian) là số công app đã tính, gồm phép, lễ, trừ trễ. Công thức VLOOKUP(tên, CCT${mm}_${yy}, 37, 0) trong bảng lương lấy đúng cột này.`
    ws.eachRow(row => row.eachCell(c => { c.font = { ...font, bold: row.number <= 7 } }))
    ws.getCell('A1').font = { ...font, size: 14, bold: true }
    ws.getColumn(1).width = 5; ws.getColumn(2).width = 26; ws.getColumn(3).width = 16; ws.getColumn(39).width = 20
    for (let i = 4; i <= 33; i++) ws.getColumn(i).width = 5
    for (let i = 34; i <= 38; i++) ws.getColumn(i).width = 9
    const thin = { style: 'thin' }
    for (let y = 5; y <= last; y++) for (let x = 1; x <= 39; x++) {
      const c = ws.getCell(y, x); c.border = { top: thin, left: thin, bottom: thin, right: thin }
      if (y >= 6 && x >= 4 && x <= 38) c.alignment = { horizontal: 'center' }
    }
    ws.views = [{ state: 'frozen', xSplit: 3, ySplit: 7 }]
    wb.definedNames.add(`'${sh}'!$B$8:$AL$${last}`, `CCT${mm}_${yy}`)
    const buf = await wb.xlsx.writeBuffer()
    await luuFile(buf, `cham-cong-mau-cu-${sh}-${month.slice(0, 4)}.xlsx`)
  }

  // Phiếu lương: mỗi nhân viên một trang, để in hoặc gửi riêng từng người
  async function exportPayslips() {
    setErr('')
    const sal = await sb.from('salaries').select('*').lte('effective_month', month).order('effective_month', { ascending: false })
    if (sal.error) return setErr(sal.error.message)
    const S = {}; for (const r of sal.data || []) if (!S[r.employee_id]) S[r.employee_id] = r
    const ExcelJS = (await import('exceljs')).default
    const wb = new ExcelJS.Workbook()
    const mm = month.slice(5, 7) + '/' + month.slice(0, 4)
    const money = '#,##0'
    const used = new Set()
    for (const e of data.emps) {
      const p = data.P[e.id]; const s = S[e.id]; if (!p || !s) continue
      let mins = 0, late = 0
      for (const d of days) { const a = data.A[e.id + '|' + d]; if (a) { mins += a.worked_min; late += a.late_min + a.early_min } }
      let nm = (e.code + ' ' + e.full_name.split(' ').slice(-2).join(' ')).replace(/[\\/?*[\]:]/g, '').slice(0, 31)
      while (used.has(nm)) nm = nm.slice(0, 29) + '_' + used.size
      used.add(nm)
      const ws = wb.addWorksheet(nm, { pageSetup: { paperSize: 9, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 1 } })
      ws.columns = [{ width: 34 }, { width: 20 }]
      ws.addRow(['PHIẾU LƯƠNG THÁNG ' + mm]).font = { bold: true, size: 14 }
      ws.addRow(['HNT Logistics / Khải San Food'])
      for (const [k, v, t] of dongPhieu(e, p, s, mins, late, data.depts[e.department])) {
        if (t === 'h') ws.addRow([])
        const row = ws.addRow([k, v])
        if (t === 'h' || t === 'b' || t === 'mb' || t === 't') row.font = { bold: true }
        if (t.startsWith('m') || t === 't') row.getCell(2).numFmt = money
        if (t === 't') row.getCell(2).font = { bold: true, size: 12 }
      }
      ws.addRow([])
      ws.addRow(['Chưa trừ bảo hiểm và thuế thu nhập cá nhân (kế toán tính riêng).']).font = { italic: true, size: 9 }
    }
    if (!used.size) return setErr('Chưa có dữ liệu lương để xuất phiếu.')
    const buf = await wb.xlsx.writeBuffer()
    await luuFile(buf, `phieu-luong-${month.slice(0, 7)}.xlsx`)
  }

  if (!data) return <p className="note">{err || 'Đang tính bảng công…'}</p>
  const tot = data.emps.reduce((s, e) => s + Number(data.P[e.id]?.luong || 0), 0)
  const pend = Object.values(data.A).filter(a => a.status === 'cho_duyet' && !a.absent).length
  const vang = Object.values(data.A).filter(a => a.absent).length
  let lastDept = null, lastMob = null

  return (
    <div>
      <div className="kpis">
        <div className="kpi"><b>{data.emps.length}</b><span>nhân sự</span></div>
        <div className="kpi"><b>{pend}</b><span>lượt chờ duyệt</span></div>
        <div className="kpi"><b>{vang}</b><span>ca vắng</span></div>
        <div className="kpi"><b>{vnd(tot)}</b><span>quỹ lương tạm tính</span></div>
      </div>
      <div className="row">
        <div><label htmlFor="m">Tháng</label><input id="m" type="month" value={month.slice(0, 7)} onChange={e => setMonth(e.target.value + '-01')} /></div>
        <button className="btn" onClick={exportXlsx}>📥 Excel bảng công</button>
        <button className="btn" onClick={exportPayslips}>📥 Excel phiếu lương</button>
        <button className="btn" onClick={exportMauCu}>📥 Excel mẫu cũ</button>
        <button className="btn" onClick={toggleLock}>{locked ? 'Mở lại tháng' : 'Chốt công tháng'}</button>
        {busy && <span className="note">Đang cập nhật…</span>}
      </div>
      {locked && <p><span className="chip ok">Tháng đã chốt công: không ai sửa được công, đơn nghỉ, lịch ca của tháng này.</span></p>}
      {err && <p className="err">{err}</p>}
      {/* Điện thoại: danh sách gọn, mỗi người một dòng */}
      <div className="panel mob">
        <ul className="hist">
          {data.emps.map(e => {
            const p = data.P[e.id] || {}
            const v = days.filter(d => data.A[e.id + '|' + d]?.absent).length
            const g = e.department !== lastMob ? (lastMob = e.department, <li key={'g' + e.department} className="grp-li">{data.depts[e.department] || 'Chưa xếp bộ phận'}</li>) : null
            return [g, (
              <li key={e.id} className="bam" onClick={() => moXem(e)}>
                <span><b>{e.full_name}</b><br /><span className="note">{KIEU[e.kieu]}{v > 0 && <span className="late"> · vắng {v}</span>}</span></span>
                <span style={{ textAlign: 'right' }}><b>{Number(p.cong ?? 0).toLocaleString('vi-VN')}</b>/{Number(p.chuan ?? 0)} công<br /><span className="note">{p.luong != null ? vnd(p.luong) : 'chưa có mức lương'}{Number(p.gio_lt) ? ` · làm thêm ${Number(p.gio_lt)}h` : ''}{p.phep_con != null ? ` · phép còn ${Number(p.phep_con)}` : ''}</span></span>
                <span className="mui" aria-hidden="true">›</span>
              </li>)]
          })}
        </ul>
        <p className="note">Bấm vào tên từng người để xem phiếu lương và công từng ngày ngay trên điện thoại.</p>
      </div>
      <div className="panel scroll desk">
        <table>
          <thead><tr><th>Nhân viên</th>{days.map(d => <th key={d} className="c">{d.slice(8)}<br /><span className="note">{weekday(d)}</span></th>)}<th className="n">Công</th><th className="n">Chuẩn</th><th className="n">Làm thêm</th><th className="n">Phép còn</th><th className="n">Lương tạm tính</th></tr></thead>
          <tbody>
            {data.emps.map(e => {
              const p = data.P[e.id] || {}
              const head = e.department !== lastDept ? (lastDept = e.department, <tr className="grp" key={'g' + e.department}><td colSpan={n + 6}>{data.depts[e.department] || 'Chưa xếp bộ phận'}</td></tr>) : null
              return [head, (
                <tr key={e.id}>
                  <td style={{ whiteSpace: 'nowrap' }}><button className="lnk" onClick={() => moXem(e)}><b>{e.full_name}</b></button><br /><span className="note">{KIEU[e.kieu]}</span></td>
                  {days.map(d => { const s = sym(e, data.A[e.id + '|' + d], data.L[e.id + '|' + d]); return <td key={d} className={'c' + (s === 'V' ? ' late' : s === 'CT' ? ' ct' : '')}>{s}</td> })}
                  <td className="n"><b>{Number(p.cong ?? 0).toFixed(2)}</b></td>
                  <td className="n">{Number(p.chuan ?? 0)}</td>
                  <td className="n">{Number(p.gio_lt) ? <>{Number(p.gio_lt)} giờ<br /><span className="note">{vnd(p.tien_lt)}</span></> : ''}</td>
                  <td className="n">{p.phep_con != null ? Number(p.phep_con) : ''}</td>
                  <td className="n">{p.luong != null ? vnd(p.luong) : <span className="note">chưa có mức lương</span>}</td>
                </tr>)]
            })}
          </tbody>
        </table>
      </div>
      {xem && (() => {
        const e = xem.e, p = data.P[e.id] || {}, sl = S?.[e.id]
        let mins = 0, late = 0
        for (const d of days) { const a = data.A[e.id + '|' + d]; if (a) { mins += a.worked_min; late += a.late_min + a.early_min } }
        const fm = (v, t) => t.startsWith('m') || t === 't' ? vnd(v) : v
        return (
          <div className="sheet-bg" onClick={() => setXem(null)}>
            <div className="sheet" role="dialog" aria-label={'Chi tiết ' + e.full_name} onClick={ev => ev.stopPropagation()}>
              <div className="sheet-hd">
                <div><b>{e.full_name}</b><br /><span className="note">{e.code} · tháng {month.slice(5, 7)}/{month.slice(0, 4)}</span></div>
                <button className="iconbtn" aria-label="Đóng" onClick={() => setXem(null)}>✕</button>
              </div>
              <div className="seg" style={{ marginBottom: 12 }}>
                <button className={xem.tab === 'phieu' ? 'on' : ''} onClick={() => setXem({ ...xem, tab: 'phieu' })}>💰 Phiếu lương</button>
                <button className={xem.tab === 'ngay' ? 'on' : ''} onClick={() => setXem({ ...xem, tab: 'ngay' })}>📅 Công từng ngày</button>
              </div>
              {xem.tab === 'phieu' && (!S ? <p className="note">Đang tải…</p> : !sl || !data.P[e.id] ? <p className="note">Người này chưa có mức lương tháng này.</p> : (
                <div className="phieu">
                  {dongPhieu(e, p, sl, mins, late, data.depts[e.department]).map(([k, v, t], i) => t === 'h'
                    ? <div key={i} className="ph-h">{k}</div>
                    : <div key={i} className={'ph-r' + (t === 'b' || t === 'mb' ? ' dam' : '') + (t === 't' ? ' tong' : '')}><span>{k}</span><span>{fm(v, t)}</span></div>)}
                  <p className="note" style={{ marginTop: 10 }}>Chưa trừ bảo hiểm và thuế thu nhập cá nhân (kế toán tính riêng).</p>
                </div>
              ))}
              {xem.tab === 'ngay' && (
                <ul className="hist">
                  {days.map(d => {
                    const a = data.A[e.id + '|' + d], l = data.L[e.id + '|' + d], sy = sym(e, a, l)
                    return (
                      <li key={d}>
                        <NgayTag day={d} />
                        <span style={{ flex: 1 }}>{l ? (l.loai.startsWith('nua') ? 'Nghỉ phép nửa ngày' : l.loai === 'khong_luong' ? 'Nghỉ không lương' : 'Nghỉ phép') : !a ? <span className="note">—</span> : a.absent ? <span className="late">Vắng</span> : <>{hhmm(a.in_at)}–{a.out_at ? hhmm(a.out_at) : '…'}{(a.late_min + a.early_min) > 0 && <span className={e.deduct_late ? 'late' : 'note'}> · trễ/sớm {a.late_min + a.early_min}′</span>}</>}</span>
                        {sy && <span className={'chip ' + (sy === 'V' ? 'bad' : sy.startsWith('P') || sy === 'KL' ? 'wait' : sy === 'CT' ? 'ct' : 'ok')} style={{ minWidth: 44, justifyContent: 'center' }}>{sy}</span>}
                      </li>)
                  })}
                </ul>
              )}
            </div>
          </div>)
      })()}
      <p className="note">Ký hiệu: số = giờ làm, + cả ngày, − nửa ngày, T trực, V vắng, P phép, KL nghỉ không lương, CT công tác (đủ công).</p>
    </div>
  )
}
