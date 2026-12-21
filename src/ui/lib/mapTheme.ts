import { useSyncExternalStore } from 'react'

export interface MapTheme {
  high?: boolean
  /** The fixed 8-colour cluster palette, also used in the legend. */
  clusters: string[]
  other: string
  ink: string
  surface: string
  /** "r,g,b", so edges can carry their own opacity. */
  edge: string
}

const clusters = ['#668aaf', '#c47d58', '#6a9b80', '#b79a46', '#bb7389', '#4e999b', '#9582b5', '#a48262']
const LIGHT: MapTheme = {
  clusters, other: '#92998f', ink: '#272923', surface: '#f7f6f2', edge: '67,78,68',
}
const DARK: MapTheme = {
  clusters, other: '#848b83', ink: '#f2f0e9', surface: '#282c29', edge: '201,210,198',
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
