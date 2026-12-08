export const TZ = 'Asia/Ho_Chi_Minh'
const fmt = (opts) => new Intl.DateTimeFormat('vi-VN', { timeZone: TZ, ...opts })
export const hhmm = (t) => (t ? fmt({ hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(t)) : '—')
export const dmy = (d) => fmt({ day: '2-digit', month: '2-digit' }).format(new Date(d + 'T12:00:00+07:00'))
export const weekday = (d) => ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'][new Date(d + 'T12:00:00+07:00').getUTCDay()]
// Ngày hôm nay theo giờ Việt Nam, dạng YYYY-MM-DD
export const todayVN = () => fmt({ year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()).split('/').reverse().join('-')
export const addDays = (d, n) => { const x = new Date(d + 'T12:00:00+07:00'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
export const monthStart = (d) => d.slice(0, 8) + '01'
export const daysInMonth = (m) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo, 0)).getUTCDate() }
export const mondayOf = (d) => { const wd = new Date(d + 'T12:00:00+07:00').getUTCDay(); return addDays(d, wd === 0 ? -6 : 1 - wd) }
// "07:00" + ngày -> ISO có múi giờ +07:00
export const vnISO = (d, t) => new Date(`${d}T${t}:00+07:00`).toISOString()
export const vnd = (x) => Math.round(Number(x) || 0).toLocaleString('vi-VN') + ' đ'
