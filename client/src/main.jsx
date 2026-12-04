/**
 * main.jsx
 *
 * Punto de entrada del frontend de Precision HelpDesk.
 * Monta el arbol de React en el elemento #root del index.html.
 *
 * Responsabilidades:
 *
 * 1. Proveedores globales:
 *    - ThemeProvider  : gestiona el tema claro/oscuro y lo sincroniza con localStorage
 *    - ToastProvider  : expone la API de toasts visuales a todo el arbol
 *    - BrowserRouter  : provee el historial de navegacion del lado del cliente
 *    - ErrorBoundary  : captura errores de renderizado y muestra pantalla de error
 *
 * 2. Rutas protegidas:
 *    RutaAdmin  : redirige a /login si el usuario no tiene rol 'admin'
 *    RutaUsuario: redirige a /login si el usuario no tiene rol 'usuario'
 *
 * 3. Arbol de rutas:
 *    /login           - pantalla de autenticacion
 *    /admin/*         - dashboard completo del administrador (componente persistente)
 *    /usuario/*       - dashboard completo del usuario (componente persistente)
 *    /                - redirige segun el rol almacenado en sessionStorage
 *    /*               - cualquier ruta desconocida redirige a /login
 *
 * 4. Ciclo de sesion:
 *    - Al montar, renueva el JWT via POST /api/auth/refresh-token para detectar
 *      expiración despues de una recarga de pagina.
 *    - Al cerrar la pestana (evento pagehide), envia el logout con navigator.sendBeacon
 *      para cerrar la sesion del historial_acceso de forma no bloqueante.
 *    - El logout manual muestra PantallaSalida durante 1.2 segundos antes de redirigir.
 *
 * 5. Favicon:
 *    Se establece dinamicamente dentro de useEffect para evitar errores en entornos SSR.
 *
 * @module client/main
 * @requires react
 * @requires react-dom/client
 * @requires react-router-dom
 * @requires ./pages/Login.jsx
 * @requires ./pages/ZohoCallbackPage.jsx
 * @requires ./pages/Admin/Dashboard.jsx
 * @requires ./pages/Usuario/Dashboard.jsx
 * @requires ./services/api-client.js
 * @requires ./components/ErrorBoundary.jsx
 * @requires ./components/PantallaSalida.jsx
 * @requires ./components/Feedback.jsx
 * @requires ./context/theme-provider.jsx
 * @requires ./context/theme-context.js
 * @requires ./utils/session.js
 * @exports (ninguno: punto de entrada / efectos)
 */
import { useState, useEffect, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Routes, Route, Navigate, useNavigate } from 'react-router-dom'
import './assets/login.css'
import './assets/design-system.css'
import './orientation.css'
import Login            from './pages/Login.jsx'
import ZohoCallbackPage  from './pages/ZohoCallbackPage.jsx'
import AdminDashboard   from './pages/Admin/Dashboard.jsx'
import UsuarioDashboard from './pages/Usuario/Dashboard.jsx'
import API_BASE, { clearSession, apiFetch } from './services/api-client.js'
import ErrorBoundary   from './components/ErrorBoundary.jsx'
import PantallaSalida  from './components/PantallaSalida.jsx'
const PrintTicketPage     = lazy(() => import('./pages/print/PrintTicketPage.jsx'))
const PrintSolicitudPage  = lazy(() => import('./pages/print/PrintSolicitudPage.jsx'))
const PrintReportePage    = lazy(() => import('./pages/print/PrintReportePage.jsx'))
const PrintInventarioPage = lazy(() => import('./pages/print/PrintInventarioPage.jsx'))
const PrintHistorialPage  = lazy(() => import('./pages/print/PrintHistorialPage.jsx'))
const PrintEntradasPage   = lazy(() => import('./pages/print/PrintEntradasPage.jsx'))
const PrintSalidaPage     = lazy(() => import('./pages/print/PrintSalidaPage.jsx'))
const PrintIndicadoresPage = lazy(() => import('./pages/print/PrintIndicadoresPage.jsx'))
const MonitorHelpDesk      = lazy(() => import('./pages/Admin/MonitorHelpDesk.jsx'))
import { ToastProvider } from './components/Feedback.jsx'
import { ThemeProvider } from './context/theme-provider.jsx'
import { useTheme } from './context/theme-context.js'
import { getUsuario, setUsuario, setIdAcceso } from './utils/session.js'
import { limpiarSesionInactiva, useCierreInactividad, marcarActividad, minutosPara } from './utils/inactividad.js'

// Computadoras compartidas: si la sesión guardada lleva más de 30 min sin uso,
// se descarta antes de pintar nada (el siguiente usuario ve el login).
limpiarSesionInactiva()

// Al actualizar el sistema cambian los nombres de los archivos de cada pantalla.
// Si alguien tenía la página abierta desde antes, al abrir otra pantalla el
// navegador pediría un archivo que ya no existe: se recarga UNA vez para tomar
// la versión nueva (la marca evita recargar en bucle si el problema es otro).
window.addEventListener('vite:preloadError', (e) => {
  try {
    if (sessionStorage.getItem('recarga_version') === '1') return
    sessionStorage.setItem('recarga_version', '1')
  } catch { /* sin storage */ }
  e.preventDefault()
  window.location.reload()
})
// La marca se quita tras un minuto sin fallas: la siguiente actualización vuelve a poder recargar.
setTimeout(() => { try { sessionStorage.removeItem('recarga_version') } catch { /* sin storage */ } }, 60000)


const useThemeCtx = useTheme

// -- Rutas protegidas ------------------------------------------
function RutaAdmin({ onLogout, onUsuarioActualizado, usuarioActual }) {
  const u = getUsuario()
  if (!u || u.rol !== 'admin') return <Navigate to="/login" replace />
  return <AdminDashboard usuario={usuarioActual || u} onLogout={onLogout} onUsuarioActualizado={onUsuarioActualizado} />
}

function RutaUsuario({ onLogout, onUsuarioActualizado, usuarioActual }) {
  const u = getUsuario()
  if (!u || u.rol !== 'usuario') return <Navigate to="/login" replace />
  return <UsuarioDashboard usuario={usuarioActual || u} onLogout={onLogout} onUsuarioActualizado={onUsuarioActualizado} />
}

// -- App raíz --------------------------------------------------
function App() {
  const navigate   = useNavigate()
  const [saliendo, setSaliendo] = useState(false)
  const [usuarioActual, setUsuarioActual] = useState(getUsuario)

  // Fix #11: mover manipulación del favicon dentro de useEffect para evitar
  // errores en entornos SSR/testing y respetar el ciclo de vida de React
  useEffect(() => {
    let link = document.querySelector("link[rel='icon']");
    if (!link) {
      link = document.createElement("link");
      document.head.appendChild(link);
    }
    link.rel  = "icon";
    link.type = "image/x-icon";
    link.href = "/assets/img/logo.ico?v=3";
  }, [])

  // -- Renovar la sesión al recargar la página ----------------
  // La cookie de sesión la renueva el servidor (refresh-token). Solo se pide
  // si la última renovación tiene más de 30 min: antes se renovaba en CADA carga
  // (también en cada ventana de impresión) y se topaba con el límite.
  useEffect(() => {
    const u = getUsuario()
    if (!u) return
    const ultima = Number(localStorage.getItem('_sesion_renovada')) || 0
    if (ultima && Date.now() - ultima < 30 * 60 * 1000) return
    apiFetch('/api/auth/refresh-token', { method: 'POST' })
      .then((res) => {
        if (res.ok) localStorage.setItem('_sesion_renovada', String(Date.now()))
        // Si falla (401), apiFetch ya llama clearSession() automáticamente
      })
      .catch(() => {})
  }, [])

  const handleUsuarioActualizado = (nuevoUsuario) => {
    setUsuario(nuevoUsuario)
    setUsuarioActual(nuevoUsuario)
  }

  const handleLogout = () => {
    setSaliendo(true)
    const idAcceso = localStorage.getItem('id_acceso')
    if (idAcceso) {
      apiFetch('/api/auth/logout', {
        method: 'POST',
        body: { id_acceso: parseInt(idAcceso) },
      }).catch(() => {})
    }
    setTimeout(() => {
      clearSession()
      setSaliendo(false)
      navigate('/login', { replace: true })
    }, 1200)
  }

  // Cierre por inactividad (30 min sin mouse/teclado en ninguna pestaña).
  // 30 min para usuarios (computadoras compartidas); 8 h para administradores.
  const minutosInactividad = minutosPara(getUsuario())
  const { segundosRestantes, seguir } = useCierreInactividad(Boolean(getUsuario()), () => {
    const idAcceso = localStorage.getItem('id_acceso')
    if (idAcceso) {
      apiFetch('/api/auth/logout', { method: 'POST', body: { id_acceso: parseInt(idAcceso) } }).catch(() => {})
    }
    try { sessionStorage.setItem('motivo_salida', 'inactividad') } catch { /* sin storage */ }
    clearSession()
  }, minutosInactividad)

  // Con persistencia en localStorage el cierre de pestaña NO termina la sesión.
  // El logout solo ocurre de forma explícita (handleLogout) o por JWT expirado (401).
  // El worker de sesiones huérfanas en el backend cierra historial_acceso ≥ 12h sin salida.
  useEffect(() => {
    const cerrarAlSalir = (e) => {
      if (e.persisted) return  // bfcache — no es cierre real
      const idAcceso = localStorage.getItem('id_acceso')
      if (!idAcceso) return
      navigator.sendBeacon(
        `${API_BASE}/api/auth/logout`,
        new Blob(
          [JSON.stringify({ id_acceso: parseInt(idAcceso) })],
          { type: 'application/json' }
        )
      )
    }
    window.addEventListener('pagehide', cerrarAlSalir)
    return () => window.removeEventListener('pagehide', cerrarAlSalir)
  }, [])

  if (saliendo) return <PantallaSalida />

  return (
    <>
    {segundosRestantes != null && (
      <div role="alertdialog" aria-live="assertive" style={{
        position: 'fixed', inset: 0, zIndex: 10000, background: 'rgba(15,23,42,0.55)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16,
      }}>
        <div style={{ background: '#fff', color: '#1D1D1B', borderRadius: 12, maxWidth: 380, width: '100%',
          padding: '22px 22px 18px', borderTop: '4px solid #F47920', boxShadow: '0 20px 50px rgba(0,0,0,0.35)', textAlign: 'center' }}>
          <p style={{ margin: 0, fontSize: "calc(16px + var(--fs-boost))", fontWeight: 800 }}>¿Sigues ahí?</p>
          <p style={{ margin: '8px 0 16px', fontSize: "calc(13px + var(--fs-boost))", color: '#475569', lineHeight: 1.45 }}>
            Por seguridad, tu sesión se cerrará en <b>{segundosRestantes} s</b> por {minutosInactividad >= 60 ? `${minutosInactividad / 60} horas` : `${minutosInactividad} minutos`} sin actividad.
          </p>
          <button onClick={seguir} autoFocus style={{ background: '#F47920', color: '#fff', border: 0, borderRadius: 8,
            padding: '10px 18px', fontSize: "calc(13px + var(--fs-boost))", fontWeight: 700, cursor: 'pointer' }}>
            Seguir trabajando
          </button>
        </div>
      </div>
    )}
    <Routes>
      <Route path="/login" element={
        <Login onLogin={(u, idAcceso) => {
          setUsuario(u)
          if (idAcceso) setIdAcceso(idAcceso)
          marcarActividad()
          navigate(u.rol === 'admin' ? '/admin/dashboard' : '/usuario/dashboard', { replace: true })
        }} />
      } />

      {/* Callback del login con Zoho: el backend redirige con la sesión en el fragmento */}
      <Route path="/login/zoho" element={
        <ZohoCallbackPage onLogin={(u, idAcceso) => {
          setUsuario(u)
          if (idAcceso) setIdAcceso(idAcceso)
          marcarActividad()
          navigate(u.rol === 'admin' ? '/admin/dashboard' : '/usuario/dashboard', { replace: true })
        }} />
      } />

      {/* Monitor en vivo (pantalla de pared/TV): solo administradores. Va antes de /admin/* (sin shell de panel). */}
      <Route path="/admin/monitor" element={getUsuario()?.rol === 'admin' ? <Suspense fallback={null}><MonitorHelpDesk /></Suspense> : <Navigate to="/login" replace />} />
      {/* Enlace anterior del monitor: se redirige a la ruta actual. */}
      <Route path="/monitor" element={<Navigate to="/admin/monitor" replace />} />

      {/* Admin - un solo componente persistente para todas las sub-rutas */}
      <Route path="/admin/*" element={<RutaAdmin onLogout={handleLogout} onUsuarioActualizado={handleUsuarioActualizado} usuarioActual={usuarioActual} />} />

      {/* Usuario - un solo componente persistente para todas las sub-rutas */}
      <Route path="/usuario/*" element={<RutaUsuario onLogout={handleLogout} onUsuarioActualizado={handleUsuarioActualizado} usuarioActual={usuarioActual} />} />

      {/* Rutas standalone para impresión — requieren sesión activa */}
      <Route path="/print/ticket/:folio"    element={getUsuario() ? <Suspense fallback={null}><PrintTicketPage /></Suspense>    : <Navigate to="/login" replace />} />
      <Route path="/print/solicitud/:folio" element={getUsuario() ? <Suspense fallback={null}><PrintSolicitudPage /></Suspense> : <Navigate to="/login" replace />} />
      <Route path="/print/reporte"           element={getUsuario() ? <Suspense fallback={null}><PrintReportePage /></Suspense>   : <Navigate to="/login" replace />} />
      <Route path="/print/inventario"         element={getUsuario() ? <Suspense fallback={null}><PrintInventarioPage /></Suspense> : <Navigate to="/login" replace />} />
      <Route path="/print/historial/:id"       element={getUsuario() ? <Suspense fallback={null}><PrintHistorialPage /></Suspense>  : <Navigate to="/login" replace />} />
      <Route path="/print/entradas"            element={getUsuario() ? <Suspense fallback={null}><PrintEntradasPage /></Suspense> : <Navigate to="/login" replace />} />
      <Route path="/print/salida"              element={getUsuario() ? <Suspense fallback={null}><PrintSalidaPage /></Suspense>   : <Navigate to="/login" replace />} />
      <Route path="/print/indicadores"         element={getUsuario()?.rol === 'admin' ? <Suspense fallback={null}><PrintIndicadoresPage /></Suspense> : <Navigate to="/login" replace />} />

      {/* Raíz → redirige según sesión */}
      <Route path="/" element={<Navigate to={(() => {
        const u = getUsuario()
        return u?.rol === 'admin' ? '/admin/dashboard' : u?.rol === 'usuario' ? '/usuario/dashboard' : '/login'
      })()} replace />} />

      {/* Ruta desconocida → login */}
      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
    </>
  )
}

function Root() {
  return (
    <ThemeProvider>
      <RootInner />
    </ThemeProvider>
  )
}

function RootInner() {
  const { T } = useThemeCtx()
  return (
    <ToastProvider T={T}>
      <App />
    </ToastProvider>
  )
}

createRoot(document.getElementById('root')).render(
  <BrowserRouter>
    <ErrorBoundary>
      <Root />
    </ErrorBoundary>
  </BrowserRouter>
)
