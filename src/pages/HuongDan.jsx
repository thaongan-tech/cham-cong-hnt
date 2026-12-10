import { useState } from 'react'

// Hướng dẫn sử dụng + quy ước của app. Ai đăng nhập cũng xem; phần quản lý, văn phòng chỉ hiện cho đúng vai trò.
const QL = ['quan_ly_cua_hang', 'quan_ly_chuoi', 'truong_bo_phan', 'ke_toan', 'giam_doc']
const VP = ['ke_toan', 'giam_doc']

import { BAT_DAU, NHAN_VIEN, QUAN_LY, VAN_PHONG, QUY_UOC } from '../lib/huongDanData.js'

function Bang({ cot, rows }) {
  return (
    <table className="stack hd-bang">
      <thead><tr>{cot.map(c => <th key={c}>{c}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i}>{r.map((x, j) => <td key={j} data-l={cot[j]}>{j === 0 ? <b>{x}</b> : x}</td>)}</tr>)}</tbody>
    </table>
  )
}

function Muc({ id, mo, setMo, tieuDe, children }) {
  const open = mo === id
  return (
    <details className="panel" open={open} onToggle={e => { if (e.target.open !== open) setMo(e.target.open ? id : null) }}>
      <summary><b style={{ fontSize: 17 }}>{tieuDe}</b></summary>
      {children}
    </details>
  )
}

export default function HuongDan({ me }) {
  const [mo, setMo] = useState(new URLSearchParams(location.search).get('mo') || 'bd')
  const ql = QL.includes(me.role), vp = VP.includes(me.role)
  return (
    <div className="hd-wrap" style={{ display: 'grid', gap: 14 }}>
      <p className="note" style={{ margin: 0 }}>Bấm vào từng phần để mở. Phần quy ước áp dụng cho toàn công ty.</p>
      <Muc id="bd" mo={mo} setMo={setMo} tieuDe="🚀 Bắt đầu">
        <ol className="hd-buoc">{BAT_DAU.map(([a, b]) => <li key={a}><b>{a}</b><br /><span>{b}</span></li>)}</ol>
      </Muc>
      <Muc id="nv" mo={mo} setMo={setMo} tieuDe="🙋 Việc của mọi người">
        <Bang cot={['Muốn làm gì', 'Vào mục', 'Làm thế nào']} rows={NHAN_VIEN} />
      </Muc>
      {ql && <Muc id="ql" mo={mo} setMo={setMo} tieuDe="🧭 Việc của quản lý">
        <p className="note">Quản lý thấy và duyệt công, ca, đơn của người mình quản lý, không thấy lương của họ.</p>
        <Bang cot={['Muốn làm gì', 'Vào mục', 'Làm thế nào']} rows={QUAN_LY} />
      </Muc>}
      {vp && <Muc id="vp" mo={mo} setMo={setMo} tieuDe="🗂️ Việc của kế toán, Giám đốc">
        <Bang cot={['Muốn làm gì', 'Vào mục', 'Làm thế nào']} rows={VAN_PHONG} />
      </Muc>}
      {QUY_UOC.map(([t, rows], i) => (
        <Muc key={t} id={'q' + i} mo={mo} setMo={setMo} tieuDe={'📏 Quy ước: ' + t}>
          <Bang cot={['Nội dung', 'Quy ước', 'Áp dụng cho']} rows={rows} />
        </Muc>
      ))}
      <p className="note">Có thắc mắc về quy ước, hỏi quản lý trực tiếp hoặc kế toán.</p>
    </div>
  )
}
