import { useEffect, useState } from 'react'
import { sb } from './supabase.js'
import { NutChon } from './lib/ui.jsx'
import { useNguong } from './lib/gioLam.jsx'

// Cài đặt chung (chị Ngân, kế toán): bật/tắt thông báo cả công ty, ngưỡng chênh lệch giờ làm, xoá dữ liệu chạy thử
export default function CaiDat({ me }) {
  const [tb, setTb] = useState(null)
  const [nguong, luuNguong] = useNguong()
  const [msg, setMsg] = useState(''); const [err, setErr] = useState('')
  const [buoc, setBuoc] = useState(0); const [go, setGo] = useState('')
  const [lt, setLt] = useState(null)
  useEffect(() => { sb.from('cai_dat').select('k,v').in('k', ['lt_thuong', 'lt_nghi', 'lt_le']).then(({ data }) => setLt(Object.fromEntries((data || []).map(r => [r.k, r.v])))) }, [])
  async function doiLt(k, v) {
    setErr(''); setMsg('')
    const { error } = await sb.from('cai_dat').upsert({ k, v })
    if (error) setErr(error.message); else { setLt({ ...lt, [k]: v }); setMsg('Đã lưu hệ số làm thêm giờ.') }
  }

  useEffect(() => { sb.from('cai_dat').select('v').eq('k', 'thong_bao_bat').maybeSingle().then(({ data }) => setTb(data?.v || 'co')) }, [])
  async function doiTb(v) {
    setErr(''); setMsg('')
    const { error } = await sb.from('cai_dat').upsert({ k: 'thong_bao_bat', v })
    if (error) setErr(error.message); else { setTb(v); setMsg(v === 'co' ? 'Đã bật thông báo cho cả công ty.' : 'Đã tắt thông báo cho cả công ty. Không ai nhận nhắc hay báo cho tới khi bật lại.') }
  }
  async function doiNguong(v) {
    setErr(''); setMsg('')
    const e = await luuNguong(v); if (e) setErr(e.message); else setMsg(`Đã đặt ngưỡng chênh lệch giờ làm: ${v}%.`)
  }
  async function xoa() {
    setErr(''); setMsg('')
    const { data: { session } } = await sb.auth.getSession()
    const r = await fetch('/api/xoa-chay-thu', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + session.access_token }, body: JSON.stringify({ xac_nhan: go.trim().toUpperCase() }) })
    const j = await r.json().catch(() => ({}))
    setBuoc(0); setGo('')
    if (!r.ok) return setErr(j.error || 'Không xoá được')
    setMsg(`Đã xoá dữ liệu chạy thử: ${j.cham_cong} lượt chấm công, ${j.anh} ảnh/file, ${j.cong_ngay} ngày công, ${j.don_nghi} đơn nghỉ, ${j.don_ca} đơn đổi ca, ${j.lich} ô lịch. Lượt chấm công đầu tiên sau đây sẽ là ngày bắt đầu dùng chính thức.`)
  }

  return (
    <div className="panel" style={{ marginTop: 16 }}>
      <h2>Cài đặt chung</h2>
      {msg && <p className="ok-box">{msg}</p>}{err && <p className="err">{err}</p>}

      <label>Thông báo nhắc chấm công và báo quản lý (cả công ty)</label>
      {tb && <NutChon value={tb} onChange={doiTb} options={[['co', '🔔 Bật'], ['khong', '🔕 Tắt']]} />}
      <p className="note">Tắt trong lúc chạy thử để không ai bị báo. Từng người vẫn có thể tự tắt trên máy mình ở mục Công của tôi.</p>

      <label>Báo chênh lệch giờ làm khi một người lệch quá</label>
      <NutChon value={String(nguong)} onChange={v => doiNguong(Number(v))} options={[['10', '10%'], ['15', '15%'], ['20', '20%'], ['30', '30%'], ['40', '40%']]} />
      <p className="note">So với trung bình giờ làm của những người cùng cửa hàng / bộ phận. Trưởng bộ phận thấy gợi ý ở mục Xếp ca và Tổng quan.</p>

      <label>Tiền làm thêm giờ (chỉ tính đơn tăng ca đã duyệt)</label>
      {lt && [['lt_thuong', 'Ngày thường', ['100', '150']], ['lt_nghi', 'Ngày nghỉ hằng tuần', ['100', '150', '200']], ['lt_le', 'Ngày lễ', ['100', '200', '300']]].map(([k, ten, opts]) => (
        <div key={k} className="row" style={{ margin: '4px 0' }}><span style={{ minWidth: 150 }}>{ten}</span>
          <NutChon value={lt[k] || ''} onChange={v => doiLt(k, v)} options={opts.map(o => [o, o + '%'])} /></div>
      ))}
      <p className="note">Theo Bộ luật Lao động: ngày thường 150%, ngày nghỉ tuần 200%, ngày lễ 300% tiền một giờ làm. Tiền một giờ = tổng thu nhập ÷ công chuẩn ÷ số giờ một ngày.</p>

      {me?.role === 'giam_doc' && (
        <div className="warn-box" style={{ marginTop: 16 }}>
          <b>Xoá dữ liệu chạy thử</b> (dùng một lần trước ngày dùng chính thức)
          <p className="note" style={{ margin: '6px 0' }}>
            <b>Xoá:</b> chấm công và ảnh, công từng ngày, đơn nghỉ, đơn đổi ca, lịch xếp ca, trực lễ, chốt tháng.<br />
            <b>Giữ lại:</b> nhân viên, tài khoản đăng nhập, mức lương, điểm làm việc, ca mẫu, lịch trực OPS/depot, ngày lễ, phép năm, cài đặt.
          </p>
          {buoc === 0 && <button className="btn" onClick={() => setBuoc(1)}>Xoá dữ liệu chạy thử…</button>}
          {buoc === 1 && (
            <div className="row">
              <span>Chắc chắn xoá? Không lấy lại được.</span>
              <button className="btn" onClick={() => setBuoc(2)}>Có, tiếp tục</button>
              <button className="btn pri" onClick={() => setBuoc(0)}>Thôi</button>
            </div>
          )}
          {buoc === 2 && (
            <div className="row">
              <div><label htmlFor="xoa-go">Gõ chữ XOA để xác nhận lần cuối</label><input id="xoa-go" value={go} onChange={e => setGo(e.target.value)} autoComplete="off" /></div>
              <button className="btn" style={{ background: '#b42318', color: '#fff' }} disabled={go.trim().toUpperCase() !== 'XOA'} onClick={xoa}>Xoá ngay</button>
              <button className="btn pri" onClick={() => { setBuoc(0); setGo('') }}>Thôi</button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
