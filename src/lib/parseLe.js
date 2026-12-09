// Tìm ngày nghỉ lễ trong chữ của thông báo (không dùng AI).
// Hiểu được: "từ ngày 04/02/2027 đến hết ngày 10/02/2027", "ngày 01/01/2027",
// "ngày 04 tháng 02 năm 2027", "16/4/2027". Bỏ qua dòng nói về "làm bù".
const NAMES = [
  [/giỗ tổ|hùng vương/i, 'Giỗ Tổ Hùng Vương'],
  [/tết dương lịch|năm mới/i, 'Tết Dương lịch'],
  [/nguyên đán|tết âm lịch|tết cổ truyền/i, 'Tết Nguyên đán'],
  [/30\s*\/\s*0?4|thống nhất|giải phóng miền nam/i, 'Ngày Thống nhất 30/4'],
  [/0?1\s*\/\s*0?5|lao động|quốc tế lao/i, 'Quốc tế Lao động 1/5'],
  [/quốc khánh|0?2\s*\/\s*0?9/i, 'Quốc khánh 2/9'],
  [/văn hóa|văn hoá|24\s*\/\s*11/i, 'Ngày Văn hóa Việt Nam'],
]
const pad = (n) => String(n).padStart(2, '0')
const iso = (d, m, y) => `${y}-${pad(m)}-${pad(d)}`
const valid = (d, m, y) => { const t = new Date(Date.UTC(y, m - 1, d)); return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d }
const nameOf = (s) => NAMES.filter(([re]) => re.test(s)).map(x => x[1]).join(' và ') || null

// Một ngày dương lịch: dd/mm/yyyy, dd-mm-yyyy, dd.mm.yyyy, "ngày d tháng m năm yyyy", dd/mm (năm lấy sau)
const DATE = /(\d{1,2})\s*[\/.\-]\s*(\d{1,2})(?:\s*[\/.\-]\s*(\d{4}))?|ngày\s+(\d{1,2})\s+tháng\s+(\d{1,2})(?:\s+năm\s+(\d{4}))?/gi

function datesIn(line, defYear) {
  const out = []
  for (const m of line.matchAll(DATE)) {
    const d = Number(m[1] ?? m[4]), mo = Number(m[2] ?? m[5]); let y = m[3] ?? m[6]
    // "ngày 29 tháng Chạp năm Bính Ngọ" (âm lịch) không khớp vì cần số; bỏ qua ngày trong ngoặc âm lịch
    const before = line.slice(Math.max(0, m.index - 12), m.index), after = line.slice(m.index + m[0].length, m.index + m[0].length + 12)
    if (/tức\s*(ngày\s*)?$/i.test(before) || /^\s*(âm lịch|AL\b)/i.test(after)) continue
    out.push({ d, mo, y: y ? Number(y) : null, at: m.index, end: m.index + m[0].length })
  }
  for (const x of out) if (!x.y) x.y = out.find(o => o.y && o.at > x.at)?.y || defYear
  return out.filter(x => valid(x.d, x.mo, x.y))
}

export function parseLe(text, defYear = new Date().getFullYear() + 1) {
  const res = new Map()
  const lines = text.replace(/\r/g, '').split(/\n|(?<=[.;])\s+(?=[A-ZĐÂĂÊÔƠƯ-])/)
  let ctx = 'Nghỉ lễ'
  for (const raw of lines) {
    const line = raw.trim(); if (!line) continue
    const nm = nameOf(line)
    if (nm) ctx = nm
    if (/làm bù|đi làm bù|làm việc bù/i.test(line)) continue
    const ds = datesIn(line, defYear)
    if (!ds.length) continue
    const froms = [...line.matchAll(/(?:^|\s)từ(?=\s)/gi)].map(m => m.index)
    const range = froms.length && /đến|tới|–/.test(line)
    if (range) {
      for (const f of froms) {
        const two = ds.filter(x => x.at > f).slice(0, 2); if (two.length < 2) continue
        let a = new Date(Date.UTC(two[0].y, two[0].mo - 1, two[0].d)), b = new Date(Date.UTC(two[1].y, two[1].mo - 1, two[1].d))
        if (b < a) continue
        for (let n = 0; a <= b && n < 15; n++, a = new Date(a.getTime() + 864e5)) {
          const k = a.toISOString().slice(0, 10); if (!res.has(k)) res.set(k, nm || ctx)
        }
      }
    } else if (/nghỉ|lễ|tết/i.test(line) || nm) {
      const k0 = line.search(/nghỉ/i)
      for (const x of ds.filter(x => k0 < 0 || x.at > k0)) { const k = iso(x.d, x.mo, x.y); if (!res.has(k)) res.set(k, nm || ctx) }
    }
  }
  return [...res].sort(([a], [b]) => a.localeCompare(b)).map(([day, name]) => ({ day, name, paid: true }))
}
