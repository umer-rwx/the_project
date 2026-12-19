import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { SearchMode } from '@/engine/api'

/** The small slice of UI state that is shared by the shell, palette and settings. */
type Preferences = {
  mode: SearchMode
  autoTag: boolean
  debug: boolean
}

interface UiState extends Preferences {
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
      partialize: (state): Preferences => ({
        mode: state.mode,
        autoTag: state.autoTag,
        debug: state.debug,
      }),
    },
  ),
)
