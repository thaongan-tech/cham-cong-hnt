// Trực lễ: quản lý gửi đề nghị (có câu hỏi kiểm tra), Giám đốc xác nhận; đề xuất chi tiền lễ khi hết kỳ lễ
import { useEffect, useState } from 'react'
import { sb } from './supabase.js'
import { dmy, weekday, vnd } from './lib/time.js'
import { NutChon } from './lib/ui.jsx'

export const TT_TRUC = { nhap: ['Nháp, chưa gửi', 'wait'], cho_gd: ['Chờ Giám đốc', 'wait'], da_duyet: ['GĐ đã duyệt', 'ok'] }
const HANG = { it: 'Ít', vua: 'Vừa', nhieu: 'Nhiều' }

// Bước kiểm tra trước khi gửi Giám đốc
export function GuiDeNghi({ day, nguoi, deNghi, onXong }) {
  const [mo, setMo] = useState(false)
  const [f, setF] = useState({ hang: '', du: false, khong_doi: false, ghi_chu: '' })
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false)
  const nhap = nguoi.filter(n => n.trang_thai === 'nhap')
  const theoDiem = {}; for (const n of nguoi) (theoDiem[n.main_site || '—'] ||= []).push(n.full_name)
  async function gui() {
    setBusy(true); setErr('')
    const { error } = await sb.rpc('gui_de_nghi_truc', { d: day, hang: f.hang, ghi_chu: f.ghi_chu })
    setBusy(false)
    if (error) return setErr(error.message)
    setMo(false); setF({ hang: '', du: false, khong_doi: false, ghi_chu: '' }); onXong('Đã gửi đề nghị trực lễ cho Giám đốc.')
  }
  return (
    <div style={{ marginTop: 12 }}>
      {deNghi && <p className="note">Đề nghị đã gửi: <span className={'chip ' + (deNghi.status === 'da_duyet' ? 'ok' : deNghi.status === 'tra_lai' ? 'bad' : 'wait')}>{deNghi.status === 'da_duyet' ? 'Giám đốc đã duyệt' : deNghi.status === 'tra_lai' ? 'Giám đốc trả lại' : 'Chờ Giám đốc'}</span>
        {deNghi.gd_note && <><br />Giám đốc ghi: <b>{deNghi.gd_note}</b></>}</p>}
      {nhap.length > 0 && !mo && <button className="btn pri" onClick={() => setMo(true)}>Gửi đề nghị cho Giám đốc ({nhap.length} người mới)</button>}
      {mo && (
        <div className="warn-box form-mau">
          <b>Kiểm tra lại trước khi gửi</b>
          <p className="note" style={{ margin: '4px 0' }}>Ngày {weekday(day)} {dmy(day)}: {nguoi.length} người trực.{' '}
            {Object.entries(theoDiem).map(([d, ds]) => `${d}: ${ds.length} người (${ds.join(', ')})`).join(' · ')}</p>
          <label>1. Hàng, khách ngày lễ dự kiến thế nào?</label>
          <NutChon value={f.hang} onChange={v => setF({ ...f, hang: v })} options={[['it', 'Ít'], ['vua', 'Vừa'], ['nhieu', 'Nhiều']]} />
          <label>2. Số người như vậy đã hợp lý chưa?</label>
          <NutChon value={f.du ? 'co' : ''} onChange={v => setF({ ...f, du: v === 'co' })} options={[['co', 'Hợp lý, đủ người cho từng ca']]} />
          {f.hang === 'nhieu' && nguoi.length < 2 && <p className="late" style={{ margin: '6px 0 0' }}>Hàng nhiều mà chỉ có {nguoi.length} người, cân nhắc thêm người.</p>}
          {f.hang === 'it' && nguoi.length > 3 && <p className="late" style={{ margin: '6px 0 0' }}>Hàng ít mà có {nguoi.length} người, cân nhắc bớt người.</p>}
          <label>3. Có cần điều chỉnh gì nữa không?</label>
          <NutChon value={f.khong_doi ? 'khong' : ''} onChange={v => setF({ ...f, khong_doi: v === 'khong' })} options={[['khong', 'Không cần điều chỉnh']]} />
          <div style={{ marginTop: 8 }}><label htmlFor="gcn">Ghi chú cho Giám đốc (không bắt buộc)</label><input id="gcn" style={{ width: '100%' }} value={f.ghi_chu} onChange={e => setF({ ...f, ghi_chu: e.target.value })} placeholder="Ví dụ: cửa hàng PN dự kiến đông từ 17h" /></div>
          {err && <p className="err">{err}</p>}
          <div className="row" style={{ margin: '12px 0 0' }}>
            <button className="btn pri" disabled={busy || !f.hang || !f.du || !f.khong_doi} onClick={gui}>Xác nhận, gửi Giám đốc</button>
            <button className="btn" onClick={() => setMo(false)}>Quay lại điều chỉnh</button>
          </div>
        </div>
      )}
    </div>
  )
}

// Giám đốc: các đề nghị trực lễ chờ xác nhận
export function DeNghiChoGD({ onXong }) {
  const [ds, setDs] = useState([]); const [note, setNote] = useState({}); const [err, setErr] = useState('')
  async function load() {
    const { data: d } = await sb.from('de_nghi_truc_le').select('*').eq('status', 'cho_gd').order('day')
    if (!d?.length) return setDs([])
    const [{ data: h }, { data: e }] = await Promise.all([
      sb.from('holiday_duty').select('employee_id,de_nghi_id,day').in('de_nghi_id', d.map(x => x.id)),
      sb.from('employees').select('id,full_name,main_site'),
    ])
    const nm = Object.fromEntries((e || []).map(x => [x.id, x]))
    setDs(d.map(x => ({ ...x, gui: nm[x.created_by]?.full_name, nguoi: (h || []).filter(r => r.de_nghi_id === x.id).map(r => nm[r.employee_id]) })))
  }
  useEffect(() => { load() }, [])
  async function xl(id, ok) {
    setErr('')
    const { error } = await sb.rpc('gd_duyet_truc', { dn: id, dong_y: ok, ghi_chu: note[id] || '' })
    if (error) setErr(error.message); else { load(); onXong(ok ? 'Đã duyệt lịch trực lễ.' : 'Đã trả lại cho quản lý điều chỉnh.') }
  }
  if (!ds.length) return null
  return (
    <div className="panel" style={{ borderColor: 'var(--amber)' }}>
      <h2>📝 Đề nghị trực lễ chờ chị xác nhận ({ds.length})</h2>
      {err && <p className="err">{err}</p>}
      <ul className="hist">
        {ds.map(x => (
          <li key={x.id} style={{ flexWrap: 'wrap' }}>
            <span style={{ flexBasis: '100%' }}><b>{weekday(x.day)} {dmy(x.day)}</b> · {x.gui} đề nghị {x.nguoi.length} người · hàng dự kiến <b>{HANG[x.hang] || '—'}</b>
              <br /><span className="note">{x.nguoi.map(n => `${n?.full_name} (${n?.main_site})`).join(', ')}</span>
              {x.ghi_chu && <><br /><span className="note">Ghi chú: {x.ghi_chu}</span></>}</span>
            <span className="row" style={{ margin: '6px 0 0', flexBasis: '100%' }}>
              <input aria-label="Ghi chú" placeholder="Ghi chú (bắt buộc khi trả lại)" value={note[x.id] || ''} onChange={e => setNote({ ...note, [x.id]: e.target.value })} style={{ flex: 1 }} />
              <button className="btn pri" onClick={() => xl(x.id, true)}>Duyệt</button>
              <button className="btn" onClick={() => xl(x.id, false)}>Trả lại</button>
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

// Kế toán, Giám đốc: đề xuất chi tiền lễ 500.000 đ/ngày ngay khi hết kỳ lễ
export function ChiTienLe({ me }) {
  const [rows, setRows] = useState(null); const [nm, setNm] = useState({}); const [err, setErr] = useState(''); const [msg, setMsg] = useState('')
  async function load() {
    const [c, e] = await Promise.all([
      sb.from('chi_tien_le').select('*').order('ky_tu', { ascending: false }).limit(500),
      sb.from('employees').select('id,full_name,main_site,department'),
    ])
    if (c.error) return setErr(c.error.message)
    setRows(c.data || []); setNm(Object.fromEntries((e.data || []).map(x => [x.id, x])))
  }
  useEffect(() => { load() }, [])
  async function lap() {
    setErr(''); setMsg('')
    const { data, error } = await sb.rpc('tao_de_xuat_chi_le')
    if (error) setErr(error.message); else { setMsg(data ? `Đã lập ${data} đề xuất chi mới.` : 'Chưa có kỳ lễ nào vừa kết thúc cần lập (hoặc đã lập rồi).'); load() }
  }
  async function xl(ky, buoc) {
    setErr('')
    const { error } = await sb.rpc('xu_ly_chi_le', { ky, buoc })
    if (error) setErr(error.message); else load()
  }
  if (!rows) return null
  const ky = {}; for (const r of rows) (ky[r.ky_tu] ||= []).push(r)
  return (
    <div className="panel">
      <div className="row" style={{ justifyContent: 'space-between', margin: 0 }}>
        <h2 style={{ margin: 0 }}>💵 Đề xuất chi tiền lễ</h2>
        <button className="btn" onClick={lap}>Lập đề xuất cho kỳ lễ vừa hết</button>
      </div>
      <p className="note">Hết kỳ lễ, app tự lập danh sách và báo chị, kế toán: mỗi người 500.000 đ cho mỗi ngày lễ đi làm (lịch trực đã duyệt hoặc có chấm công). Giám đốc duyệt, kế toán chi xong bấm Đã chi. Khoản đã chi không cộng lại vào lương cuối tháng.</p>
      {msg && <p className="ok-box">{msg}</p>}{err && <p className="err">{err}</p>}
      {Object.keys(ky).length === 0 && <p className="note">Chưa có đề xuất nào.</p>}
      {Object.entries(ky).map(([tu, ds]) => {
        const st = ds[0].status, tong = ds.reduce((s, r) => s + Number(r.so_tien), 0)
        return (
          <details key={tu} open={st !== 'da_chi'} style={{ borderTop: '1px solid var(--line)', paddingTop: 8 }}>
            <summary><b>Kỳ lễ {dmy(tu)} – {dmy(ds[0].ky_den)}</b> · {ds.length} người · <b>{vnd(tong)}</b>{' '}
              <span className={'chip ' + (st === 'da_chi' ? 'ok' : 'wait')}>{st === 'de_xuat' ? 'Chờ Giám đốc duyệt' : st === 'da_duyet' ? 'Đã duyệt, chờ chi' : 'Đã chi'}</span></summary>
            <ul className="hist">
              {ds.map(r => <li key={r.employee_id}><span>{nm[r.employee_id]?.full_name}<br /><span className="note">{nm[r.employee_id]?.main_site} · {r.so_ngay} ngày</span></span><span style={{ whiteSpace: 'nowrap' }}>{vnd(r.so_tien)}</span></li>)}
            </ul>
            <div className="row" style={{ margin: '8px 0' }}>
              {st === 'de_xuat' && me.role === 'giam_doc' && <button className="btn pri" onClick={() => xl(tu, 'duyet')}>Duyệt chi {vnd(tong)}</button>}
              {st === 'de_xuat' && me.role !== 'giam_doc' && <span className="note">Chờ Giám đốc duyệt.</span>}
              {st === 'da_duyet' && <button className="btn pri" onClick={() => xl(tu, 'da_chi')}>Đã chi xong</button>}
            </div>
          </details>
        )
      })}
    </div>
  )
}
