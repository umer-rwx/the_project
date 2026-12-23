import { create } from 'zustand'
import { defaults, validateAppearance, type Appearance } from './lib/appearance'
import { createJSONStorage, persist } from 'zustand/middleware'
import type { SearchMode } from '@/engine/api'

/** The small slice of UI state that is shared by the shell, palette and settings. */
type Preferences = {
  notesView: 'Compact' | 'Detailed'
  appearance: Appearance
  mode: SearchMode
  autoTag: boolean
  debug: boolean
}

interface UiState extends Preferences {
  setNotesView: (view: Preferences['notesView']) => void
  setAppearance: (patch: Partial<Appearance>) => void
  resetAppearance: () => void
  paletteOpen: boolean
  paletteQuery: string
  setMode: (mode: SearchMode) => void
  setAutoTag: (value: boolean) => void
  setDebug: (value: boolean) => void
  setPaletteOpen: (open: boolean) => void
  setPaletteQuery: (query: string) => void
  openPalette: (query?: string) => void
}

export const useUiStore = create<UiState>()(
  persist(
    (set) => ({
      notesView: 'Compact',
      setNotesView: notesView => set({ notesView }),
      appearance: defaults,
      setAppearance: patch => set(state => ({ appearance: { ...state.appearance, ...patch } })),
      resetAppearance: () => set({ appearance: defaults }),
      mode: 'hybrid',
      autoTag: false,
      debug: false,
      paletteOpen: false,
      paletteQuery: '',
      setMode: (mode) => set({ mode }),
      setAutoTag: (autoTag) => set({ autoTag }),
      setDebug: (debug) => set({ debug }),
      setPaletteOpen: (paletteOpen) => set({ paletteOpen }),
      setPaletteQuery: (paletteQuery) => set({ paletteQuery }),
      openPalette: (query) =>
        set((state) => ({
          paletteOpen: true,
          paletteQuery: query ?? state.paletteQuery,
        })),
    }),
    {
      name: 'semantic-notes-ui',
      storage: createJSONStorage<Preferences>(() => ({
        getItem(key) {
          try { return localStorage.getItem(key) } catch { return null }
        },
        setItem(key, value) {
          try { localStorage.setItem(key, value) } catch { /* Session-only preferences. */ }
        },
        removeItem(key) {
          try { localStorage.removeItem(key) } catch { /* Storage unavailable. */ }
        },
      })),
      merge(saved, current) {
        const prefs = saved as Partial<Preferences> | undefined
        return {
          ...current,
          mode: prefs?.mode === 'keyword' || prefs?.mode === 'semantic' || prefs?.mode === 'hybrid' ? prefs.mode : current.mode,
          autoTag: prefs?.autoTag === true,
          debug: prefs?.debug === true,
          notesView: prefs?.notesView === 'Detailed' ? 'Detailed' : 'Compact',
          appearance: validateAppearance(prefs?.appearance),
        }
      },
      partialize: (state): Preferences => ({
        notesView: state.notesView,
        appearance: state.appearance,
        mode: state.mode,
        autoTag: state.autoTag,
        debug: state.debug,
      }),
    },
  ),
)
