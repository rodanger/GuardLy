import { MotionConfig } from 'motion/react'
import { useEffect, useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { isLoggedIn, setLogoutHandler } from './api'
import Layout from './components/Layout'
import ToastProvider from './components/Toaster'
import Activity from './pages/Activity'
import Alerts from './pages/Alerts'
import Devices from './pages/Devices'
import Home from './pages/Home'
import Login from './pages/Login'
import Rules from './pages/Rules'
import Statistics from './pages/Statistics'
import { SessionProvider } from './session'

export default function App() {
  const [authed, setAuthed] = useState(isLoggedIn())
  useEffect(() => setLogoutHandler(() => setAuthed(false)), [])

  // reducedMotion="user": si el sistema pide reducir movimiento, solo quedan los fundidos.
  return <MotionConfig reducedMotion="user">{authed ? <Panel /> : <Login onLogin={() => setAuthed(true)} />}</MotionConfig>
}

function Panel() {
  return (
    <SessionProvider>
      <ToastProvider>
        <BrowserRouter>
          <Routes>
            <Route element={<Layout />}>
              <Route index element={<Home />} />
              <Route path="statistics" element={<Statistics />} />
              <Route path="alerts" element={<Alerts />} />
              <Route path="activity" element={<Activity />} />
              <Route path="rules" element={<Rules />} />
              <Route path="devices" element={<Devices />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </ToastProvider>
    </SessionProvider>
  )
}
