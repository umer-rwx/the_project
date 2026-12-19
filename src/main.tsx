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
