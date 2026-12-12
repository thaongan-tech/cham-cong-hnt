import { useEffect, useState } from 'react'
import { sb } from '../supabase.js'

// Nơi chấm công của chính mình: tên điểm + khoảng cách lúc chụp, cho từng lượt vào / ra
export function useNoiCham(me, from, to) {
  const [ps, setPs] = useState([]); const [ten, setTen] = useState({})
  useEffect(() => {
    if (!me) return
    sb.from('sites').select('code,name').then(r => setTen(Object.fromEntries((r.data || []).map(s => [s.code, s.name || s.code]))))
    sb.from('punches').select('kind,at,site,distance_m,lat,lng').eq('employee_id', me.id)
      .gte('at', from + 'T00:00:00+07:00').lte('at', to + 'T23:59:59+07:00').order('at').then(r => setPs(r.data || []))
  }, [me?.id, from, to])
  // tìm lượt chấm khớp giờ vào/ra của ngày công (lệch tối đa 2 phút)
  const tim = (kind, t) => t ? ps.find(p => p.kind === kind && Math.abs(new Date(p.at) - new Date(t)) < 120e3) : null
  return (d) => ({ vao: tim('vao', d.in_at), ra: tim('ra', d.out_at), ten })
}

export function NoiCham({ v, ra, ten }) {
  if (!v && !ra) return null
  const mot = (p, nhan) => p && (
    <span className="noi">
      {nhan} 📍 {ten[p.site] || p.site || 'Không rõ điểm'}{p.distance_m != null && <> · cách {Math.round(p.distance_m)} m</>}
      {p.lat != null && <> · <a href={`https://maps.google.com/?q=${p.lat},${p.lng}`} target="_blank" rel="noreferrer">bản đồ</a></>}
    </span>)
  const cung = v && ra && v.site === ra.site
  return <span className="noi-wrap">{cung ? mot(v, 'Vào, ra:') : <>{mot(v, 'Vào:')}{mot(ra, 'Ra:')}</>}</span>
}
