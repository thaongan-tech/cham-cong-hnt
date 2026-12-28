import { useEffect, useState } from 'react'
import { sb } from '../supabase.js'
import { todayVN, addDays } from './time.js'

const QL = ['quan_ly_cua_hang', 'quan_ly_chuoi', 'truong_bo_phan', 'ke_toan', 'giam_doc']
const dem = (r) => r?.error ? 0 : (r?.count || 0)
const nguoi = (r) => r?.error ? 0 : new Set((r?.data || []).map(x => x.employee_id)).size

// Đếm việc đang chờ mình duyệt (app tự cập nhật mỗi phút và mỗi lần mở lại app)
export function useChoDuyet(me) {
  const [c, setC] = useState({ don: 0, duyet: 0, le: 0, tong: 0 })
  useEffect(() => {
    if (!me || !QL.includes(me.role)) return
    let huy = false
    async function tai() {
      if (document.hidden) return
      const head = { count: 'exact', head: true }
      const gd = me.role === 'giam_doc', kt = me.role === 'ke_toan'
      const [l, r, ct, of, a, tl, cl] = await Promise.all([
        sb.from('leaves').select('employee_id').eq('status', 'cho_duyet').neq('employee_id', me.id).limit(1000),
        sb.from('shift_requests').select('id', head).eq('status', 'cho_duyet').neq('employee_id', me.id),
        sb.from('cong_tac').select('id', head).eq('status', 'cho_duyet').neq('employee_id', me.id),
        sb.from('dang_ky_off').select('id', head).eq('status', 'cho_duyet').neq('employee_id', me.id),
        sb.from('attendance_days').select('employee_id', head).eq('status', 'cho_duyet').eq('absent', false).neq('employee_id', me.id).gte('work_date', addDays(todayVN(), -7)),
        gd ? sb.from('de_nghi_truc_le').select('id', head).eq('status', 'cho_gd') : null,
        gd || kt ? sb.from('chi_tien_le').select('employee_id', head).eq('status', gd ? 'de_xuat' : 'da_duyet') : null,
      ])
      if (huy) return
      const don = nguoi(l) + dem(r) + dem(ct) + dem(of), duyet = dem(a), le = dem(tl) + (dem(cl) ? 1 : 0)
      const tong = don + duyet + le
      setC({ don, duyet, le, tong })
      try { if (navigator.setAppBadge) tong ? navigator.setAppBadge(tong) : navigator.clearAppBadge() } catch { /* không hỗ trợ */ }
    }
    tai()
    const id = setInterval(tai, 60_000)
    const f = () => tai()
    document.addEventListener('visibilitychange', f); addEventListener('hashchange', f)
    return () => { huy = true; clearInterval(id); document.removeEventListener('visibilitychange', f); removeEventListener('hashchange', f) }
  }, [me?.id, me?.role])
  return c
}
