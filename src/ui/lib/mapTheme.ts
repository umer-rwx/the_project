import { useSyncExternalStore } from 'react'

export interface MapTheme {
  high?: boolean
  /** The fixed 8-colour cluster palette, also used in the legend. */
  clusters: string[]
  small: string
  other: string
  ink: string
  surface: string
  /** "r,g,b", so edges can carry their own opacity. */
  edge: string
}

const clusters = ['#218676', '#c76b43', '#547cc8', '#a268b0', '#cb9534', '#418fa8', '#c65774', '#779343']
const LIGHT: MapTheme = {
  clusters, small: '#648c94', other: '#828c82', ink: '#272923', surface: '#f7f6f2', edge: '67,78,68',
}
const DARK: MapTheme = {
  clusters: ['#52c0ab','#eb986b','#80a1ec','#c696dc','#e2bc60','#66bcd8','#ea86a2','#a6c16c'], small: '#80a8af', other: '#9aa7a1', ink: '#f2f0e9', surface: '#282c29', edge: '201,210,198',
}

function subscribe(notify: () => void) {
  window.addEventListener('appearancechange', notify)
  return () => window.removeEventListener('appearancechange', notify)
}

const root = () => document.documentElement
export function useReducedMotion() {
  return useSyncExternalStore(subscribe, () => root().classList.contains('reduce-motion'))
}

export function useMapTheme(): MapTheme {
  const dark = useSyncExternalStore(subscribe, () => root().classList.contains('dark'))
  const high = useSyncExternalStore(subscribe, () => root().dataset.contrast === 'High')
  return dark ? (high ? DARK_HIGH : DARK) : (high ? LIGHT_HIGH : LIGHT)
}

const DARK_HIGH = { ...DARK, ink: '#fffef6', edge: '248,248,236', high: true }
const LIGHT_HIGH = { ...LIGHT, ink: '#111810', edge: '17,24,16', high: true }
