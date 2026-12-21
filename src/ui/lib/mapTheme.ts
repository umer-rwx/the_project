import { useSyncExternalStore } from 'react'

export interface MapTheme {
  /** The fixed 8-colour cluster palette, also used in the legend. */
  clusters: string[]
  other: string
  ink: string
  surface: string
  /** "r,g,b", so edges can carry their own opacity. */
  edge: string
}

const LIGHT: MapTheme = {
  clusters: ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'],
  other: '#9a9a9a', ink: '#191919', surface: '#ffffff', edge: '90,90,100',
}
const DARK: MapTheme = {
  clusters: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'],
  other: '#7a7a7a', ink: '#efefef', surface: '#191919', edge: '190,190,200',
}

const query = window.matchMedia('(prefers-color-scheme: dark)')
const subscribe = (notify: () => void) => {
  query.addEventListener('change', notify)
  return () => query.removeEventListener('change', notify)
}

/** Canvas cannot read Tailwind classes, so the map takes its colours from here. */
export function useMapTheme(): MapTheme {
  return useSyncExternalStore(subscribe, () => query.matches) ? DARK : LIGHT
}
