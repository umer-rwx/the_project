import { afterEach, expect, it, vi } from 'vitest'
import { applyAppearance, defaults, resolveAppearance, validateAppearance } from './appearance'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
})

it('retains the defaults for old installations', () => {
  expect(validateAppearance(undefined)).toEqual({
    scale: 100, theme: 'System', palette: 'Classic', density: 'Comfortable', contrast: 'Standard',
    font: 'Sans', width: 'Medium', spacing: 1.6, motion: 'System',
    largeTargets: false, labelSize: 100, labels: true,
  })
})

it('drops malformed values independently, including out-of-range Map sizes', () => {
  expect(validateAppearance({ scale: '150', contrast: 'High', labels: 0, labelSize: 151, font: 'invalid', spacing: 2 }))
    .toEqual({ ...defaults, contrast: 'High' })
})

it('honours explicit themes and follows both OS changes in System mode', () => {
  for (const os of [true, false]) {
    expect(resolveAppearance(defaults, os, os)).toMatchObject({ dark: os, reduced: os })
    expect(resolveAppearance({ ...defaults, theme: 'Light' }, os, os).dark).toBe(false)
    expect(resolveAppearance({ ...defaults, theme: 'Dark' }, os, os).dark).toBe(true)
    expect(resolveAppearance({ ...defaults, motion: 'On' }, os, os).reduced).toBe(true)
  }
})

function rootFixture() {
  const properties = new Map<string, string>()
  const root = { style: { setProperty: properties.set.bind(properties) }, classList: { toggle: vi.fn() }, dataset: {} }
  return { root: root as unknown as HTMLElement, properties }
}

it('applies saved theme, scale and shared editor metrics before mount', () => {
  const { root, properties } = rootFixture()
  applyAppearance(root, { ...defaults, theme: 'Dark', scale: 150, font: 'Mono', width: 'Wide', spacing: 1.8 }, false, false)
  expect(root.classList.toggle).toHaveBeenCalledWith('dark', true)
  expect(root.dataset.editor).toBe('Mono')
  expect(properties.get('--text-scale')).toBe('150%')
  expect(properties.get('--editor-leading')).toBe('1.8')
  expect(properties.get('--editor-width')).toBe('90ch')
})

it('keeps the target floor independent of compact density', () => {
  const { root, properties } = rootFixture()
  applyAppearance(root, { ...defaults, density: 'Compact', largeTargets: true }, false, false)
  expect(root.dataset.density).toBe('Compact')
  expect(properties.get('--target')).toBe('44px')
})

it('persists shared Map visibility and resets only appearance', async () => {
  const storage = new Map<string, string>()
  storage.set('semantic-notes-ui', JSON.stringify({ state: { mode: 'semantic', debug: true, autoTag: true }, version: 0 }))
  vi.stubGlobal('localStorage', { getItem: storage.get.bind(storage), setItem: storage.set.bind(storage) })
  const { useUiStore } = await import('../store')
  const store = useUiStore.getState()
  expect(store.appearance).toEqual(defaults)
  store.setAppearance({ labels: false })
  store.setAppearance({ labelSize: 140 })
  vi.resetModules()
  const reopened = (await import('../store')).useUiStore
  expect(reopened.getState().appearance).toMatchObject({ labels: false, labelSize: 140 })
  reopened.getState().resetAppearance()
  expect(reopened.getState()).toMatchObject({ mode: 'semantic', debug: true, autoTag: true, appearance: defaults })
})

it('keeps in-memory changes working when storage is unavailable', async () => {
  const denied = () => { throw Error('Storage disabled') }
  vi.stubGlobal('localStorage', { getItem: denied, setItem: denied })
  const { useUiStore } = await import('../store')
  useUiStore.getState().setAppearance({ theme: 'Light' })
  expect(useUiStore.getState().appearance.theme).toBe('Light')
})

// Execute the actual pre-module bootstrap against the same persisted envelope as Zustand.
it('restores theme and scale before React even when system mode differs', async () => {
  const { default: html } = await import('../../../index.html?raw')
  const script = html.match(/<script>([\s\S]*?)<\/script>/)![1]
  const bootstrap = new Function('document', 'localStorage', 'matchMedia', script)
  for (const appearance of [defaults, { ...defaults, theme: 'Dark', scale: 125 }, { theme: 'bad', scale: 42 }]) {
    const { root, properties } = rootFixture()
    bootstrap({ documentElement: root }, { getItem: () => JSON.stringify({ state: { appearance }, version: 0 }) }, () => ({ matches: false }))
    const a = validateAppearance(appearance)
    expect(root.classList.toggle).toHaveBeenCalledWith('dark', a.theme === 'Dark')
    expect(properties.get('--text-scale') ?? '100%').toEqual(a.scale + '%')
  }
})
