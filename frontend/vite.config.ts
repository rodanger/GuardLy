import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Un solo valor para el puerto de Vite y el del websocket de recarga en caliente: si no
// coinciden, el panel servido a través de Django no carga.
const port = Number(process.env.VITE_PORT) || 5173

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port,
    strictPort: true,
    // Si abres el panel directamente en :5173, /api va al Django local (evita CORS).
    proxy: { '/api': 'http://127.0.0.1:8000' },
    // Si lo abres a través de Django (:8000), el websocket de recarga en caliente conecta
    // directo con Vite: runserver no puede reenviar websockets.
    hmr: { clientPort: port },
  },
})
