import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
// Ghi ngày giờ đóng gói (giờ Việt Nam) để biết điện thoại đang chạy bản nào
const ban = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 16).replace('T', ' ')
export default defineConfig({ plugins: [react()], define: { __BAN__: JSON.stringify(ban) } })
