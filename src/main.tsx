import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

const darkMode = window.matchMedia('(prefers-color-scheme: dark)')
const syncDarkMode = () => document.documentElement.classList.toggle('dark', darkMode.matches)
syncDarkMode()
darkMode.addEventListener('change', syncDarkMode)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  // Wait for load so caching does not compete with the first render.
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`)
      .catch((error: unknown) => console.warn('Offline mode is unavailable', error))
  })
}
