/**
 * vite.config.js
 *
 * Configuracion de Vite para el frontend de Precision HelpDesk.
 *
 * Plugins:
 *   react       - soporte JSX, Fast Refresh y React DevTools
 *   tailwindcss - procesamiento de estilos Tailwind CSS v4 via plugin nativo
 *
 * optimizeDeps:
 *   pdfjs-dist se pre-optimiza explicitamente porque usa un worker de Web Worker
 *   que Vite necesita preparar antes de la primera ejecucion.
 *
 * Servidor de desarrollo:
 *   Puerto configurable via VITE_PORT (por defecto 5173).
 *   Proxy transparente hacia el backend (VITE_BACKEND_URL, por defecto http://localhost:3001) para:
 *     /api       - peticiones REST del backend
 *     /storage   - archivos estaticos (evidencias, manuales, fotos)
 *     /fotos     - fotos de perfil con autenticacion JWT
 *     /socket.io - conexion WebSocket de Socket.io (ws: true activa el proxy WS)
 *
 * @module client/vite.config
 * @requires vite
 * @requires @vitejs/plugin-react
 * @requires @tailwindcss/vite
 * @exports default
 */
// Carga client/.env (VITE_HOST, VITE_PORT, VITE_BACKEND_URL) en process.env antes de leer la configuración.
import 'dotenv/config'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { networkInterfaces } from 'os'

const IPS_PC = Object.values(networkInterfaces()).flat().filter(i => i && i.family === 'IPv4').map(i => i.address)
/** true si es una IPv4 concreta que esta PC ya no tiene (la PC cambió de red). */
const ipAjena = (host) => /^\d+\.\d+\.\d+\.\d+$/.test(host) && host !== '0.0.0.0' && !IPS_PC.includes(host)

// Si VITE_BACKEND_URL apunta a una IP que esta PC ya no tiene, el proxy no
// llegaba a la API (todas las peticiones daban 500): se usa localhost.
const BACKEND_LOCAL = `http://localhost:${process.env.PORT || 3001}`
const BACKEND_URL = (() => {
  try { return ipAjena(new URL(process.env.VITE_BACKEND_URL).hostname) ? BACKEND_LOCAL : process.env.VITE_BACKEND_URL }
  catch { return BACKEND_LOCAL }
})()
// 5174 y no 5173: el 5173 es del servidor de producción (scripts/iniciar-sistema.ps1).
const FRONTEND_PORT = parseInt(process.env.VITE_PORT || '5174', 10)
// Vite escucha en 0.0.0.0 (todas las interfaces) para que `npm run all`
// arranque siempre aunque Windows cambie la IP por DHCP.
// VITE_HOST fija la IP en la que escucha el frontend (p. ej. la IP fija de la PC).
// Si VITE_HOST es una IP que esta PC ya no tiene (cambió de red), Vite no
// arrancaba (EADDRNOTAVAIL): en ese caso se escucha en todas las interfaces.
const HOST_ENV = process.env.VITE_HOST || '0.0.0.0'
const FRONTEND_HOST = ipAjena(HOST_ENV) ? '0.0.0.0' : HOST_ENV

export default defineConfig({
  plugins: [react(), tailwindcss()],
  optimizeDeps: {
    include: ['pdfjs-dist'],
    exclude: ['pdfjs-dist/build/pdf.worker.mjs'],
  },
  assetsInclude: ['**/*.wasm'],
  // Pruebas de pantallas y utilidades del cliente (npm test -w client).
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.{js,jsx}'],
    setupFiles: ['tests/setup.js'],
  },
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    target: 'es2020',
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-react':  ['react', 'react-dom', 'react-router-dom'],
          'vendor-ui':     ['lucide-react'],
          'vendor-pdf':    ['pdfjs-dist'],
          'vendor-socket': ['socket.io-client'],
        },
      },
    },
  },
  server: {
    host: FRONTEND_HOST,
    port: FRONTEND_PORT,
    strictPort: true,
    allowedHosts: 'all',
    proxy: {
      // xfwd: envía X-Forwarded-Host/Proto para que el backend conozca el host real
      '/api':       { target: BACKEND_URL, changeOrigin: true, xfwd: true },
      '/storage':   { target: BACKEND_URL, changeOrigin: true },
      '/fotos':     { target: BACKEND_URL, changeOrigin: true },
      '/socket.io': {
        target: BACKEND_URL,
        changeOrigin: true,
        ws: true,
        configure: (proxy) => {
          proxy.on('error', () => {});
          proxy.on('proxyReqWs', (_, __, socket) => {
            socket.on('error', () => {});
          });
        },
      },
    },
  },
})