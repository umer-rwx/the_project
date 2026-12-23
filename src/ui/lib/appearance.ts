export const choices = {
  theme: ['Light', 'Dark', 'System'],
  palette: ['Classic', 'Modus'],
  scale: [87.5, 100, 112.5, 125, 150],
  density: ['Compact', 'Comfortable', 'Spacious'],
  font: ['Serif', 'Sans', 'Mono'],
  width: ['Narrow', 'Medium', 'Wide'],
  spacing: [1.4, 1.6, 1.8],
  contrast: ['Standard', 'High'],
  motion: ['System', 'On'],
  largeTargets: [true, false],
  labels: [true, false],
} as const

export type Appearance = {
  [K in keyof typeof choices]: typeof choices[K][number]
} & { labelSize: number }

export const defaults: Appearance = {
  theme: 'System', palette: 'Classic', scale: 100, density: 'Comfortable',
  font: 'Sans', width: 'Medium', spacing: 1.6,
  contrast: 'Standard', motion: 'System', largeTargets: false,
  labelSize: 100, labels: true,
}

export function validateAppearance(raw: unknown): Appearance {
  const result = { ...defaults }
  if (!raw || typeof raw !== 'object') return result
  const values = raw as Record<string, unknown>
  for (const [key, options] of Object.entries(choices)) {
    if ((options as readonly unknown[]).includes(values[key])) {
      Object.assign(result, { [key]: values[key] })
    }
  }
  const size = values.labelSize
  if (typeof size === 'number' && Number.isInteger(size) && size >= 80 && size <= 150) result.labelSize = size
  return result
}

export function resolveAppearance(a: Appearance, dark: boolean, reduced: boolean) {
  return {
    dark: a.theme === 'System' ? dark : a.theme === 'Dark',
    reduced: a.motion === 'On' || reduced,
    target: a.largeTargets ? '44px' : '0px',
  }
}

export function applyAppearance(root: HTMLElement, a: Appearance, dark: boolean, reduced: boolean) {
  const resolved = resolveAppearance(a, dark, reduced)
  root.classList.toggle('dark', resolved.dark)
  root.classList.toggle('reduce-motion', resolved.reduced)
  root.dataset.contrast = a.contrast
  root.dataset.density = a.density
  root.dataset.editor = a.font
  root.dataset.palette = a.palette
  root.dataset.targets = a.largeTargets ? 'large' : 'normal'
  const style = root.style
  style.setProperty('--text-scale', a.scale + '%')
  style.setProperty('--target', resolved.target)
  style.setProperty('--editor-width', { Narrow: '55ch', Medium: '72ch', Wide: '90ch' }[a.width])
  style.setProperty('--editor-leading', String(a.spacing))
  style.setProperty('--map-label-scale', String(a.labelSize / 100))
}
