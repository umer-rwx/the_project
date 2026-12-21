import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

import { useUiStore } from './ui/store'
import { applyAppearance } from './ui/lib/appearance'

const darkMode = window.matchMedia('(prefers-color-scheme: dark)')
const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
function syncAppearance() {
  applyAppearance(document.documentElement, useUiStore.getState().appearance, darkMode.matches, motion.matches)
  window.dispatchEvent(new Event('appearancechange'))
}
syncAppearance()
useUiStore.subscribe((state, previous) => {
  if (state.appearance !== previous.appearance) syncAppearance()
})
darkMode.addEventListener('change', syncAppearance)
motion.addEventListener('change', syncAppearance)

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
