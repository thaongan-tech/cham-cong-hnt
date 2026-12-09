// Bảng giờ làm từng người + đề xuất điều chỉnh khi chênh lệch quá xa so với trung bình nhóm
import { useEffect, useState } from 'react'
import { sb } from '../supabase.js'

const TEN_NHOM = { KT: 'Kế toán', CT: 'Chứng từ', OPS: 'OPS', DEPOT: 'Depot', KSF_CH: 'Cửa hàng', KSF_MKT: 'Marketing', KSF_GH: 'Giao hàng', BGD: 'Ban giám đốc' }
export const tenNhom = (n) => n.split(' · ').map((p, i) => i === 0 ? (TEN_NHOM[p] || p) : p).join(' · ')

export function useNguong() {
  const [n, setN] = useState(20)
  useEffect(() => { sb.from('cai_dat').select('v').eq('k', 'nguong_lech_gio').maybeSingle().then(({ data }) => { if (data?.v) setN(Number(data.v) || 20) }) }, [])
  async function luu(v) {
    const { error } = await sb.from('cai_dat').upsert({ k: 'nguong_lech_gio', v: String(v) })
    if (!error) setN(v)
    return error
  }
  return [n, luu]
}

// rows: [{employee_id, full_name, nhom, gio}] -> nhóm, trung bình, người lệch
export function phanTich(rows, nguong) {
  const g = {}
  for (const r of rows) (g[r.nhom] ||= []).push(r)
  return Object.entries(g).map(([nhom, ds]) => {
    const tb = ds.reduce((s, r) => s + r.gio, 0) / ds.length
    const ng = ds.map(r => ({ ...r, lech: ds.length > 1 && tb > 0 ? Math.round((r.gio - tb) / tb * 100) : 0 }))
    return { nhom, tb, ds: ng, nhieu: ng.filter(r => r.lech > nguong), it: ng.filter(r => r.lech < -nguong) }
  })
}

export function GioLam({ rows, nguong, tieuDe, ghiChu }) {
  const nhoms = phanTich(rows, nguong)
  const canChinh = nhoms.filter(n => n.nhieu.length || n.it.length)
  const max = Math.max(1, ...rows.map(r => r.gio))
  return (
    <div className="panel">
      <h2>{tieuDe}</h2>
      {ghiChu && <p className="note">{ghiChu}</p>}
      {canChinh.length === 0
        ? <p className="ok-box">Giờ làm giữa mọi người trong từng nhóm khá đều (lệch không quá {nguong}%).</p>
        : canChinh.map(n => (
          <div key={n.nhom} className="warn-box">
            <b>Đề xuất điều chỉnh: {tenNhom(n.nhom)}</b> (trung bình {n.tb.toFixed(1)} giờ/người)
            <ul>
              {n.nhieu.map(r => <li key={r.employee_id}>{r.full_name}: {r.gio} giờ, <b>nhiều hơn {r.lech}%</b></li>)}
              {n.it.map(r => <li key={r.employee_id}>{r.full_name}: {r.gio} giờ, <b>ít hơn {-r.lech}%</b></li>)}
            </ul>
            <span className="note">
              {n.nhieu.length && n.it.length
                ? `Gợi ý: chuyển bớt ca của ${n.nhieu.map(r => r.full_name).join(', ')} sang ${n.it.map(r => r.full_name).join(', ')}.`
                : n.nhieu.length ? `Gợi ý: giảm bớt ca cho ${n.nhieu.map(r => r.full_name).join(', ')}, chia cho người khác trong nhóm.`
                  : `Gợi ý: xếp thêm ca cho ${n.it.map(r => r.full_name).join(', ')} (nếu không phải đang nghỉ phép).`}
            </span>
          </div>
        ))}
      {nhoms.map(n => (
        <details key={n.nhom} open={nhoms.length <= 3}>
          <summary><b>{tenNhom(n.nhom)}</b> · {n.ds.length} người · TB {n.tb.toFixed(1)} giờ</summary>
          <ul className="hist">
            {n.ds.map(r => (
              <li key={r.employee_id}>
                <span style={{ flex: 1 }}>{r.full_name}
                  <span className="bar"><i style={{ width: (r.gio / max * 100) + '%' }} className={Math.abs(r.lech) > nguong ? 'lech' : ''} /></span>
                </span>
                <span style={{ textAlign: 'right', minWidth: 90 }} className={Math.abs(r.lech) > nguong ? 'late' : ''}>
                  {r.gio} giờ{r.lech ? <><br /><span className="note">{r.lech > 0 ? '+' : ''}{r.lech}%</span></> : null}
                </span>
              </li>
            ))}
          </ul>
        </details>
      ))}
    </div>
  )
}
