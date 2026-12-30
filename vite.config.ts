import basicSsl from '@vitejs/plugin-basic-ssl'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  // Browsers only let a page read video frames over HTTPS, also on a home network.
  plugins: [react(), basicSsl()],
})
