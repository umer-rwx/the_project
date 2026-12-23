import { useEffect, useId, useState } from 'react'
import { Switch } from 'radix-ui'
import { Button } from '@/components/ui/button'
import { choices, type Appearance } from '../lib/appearance'
import { useUiStore } from '../store'

type Key = keyof Appearance
type Option = Exclude<Key, 'labels' | 'largeTargets' | 'labelSize'>

const copy: Record<Key, [string, string]> = {
  theme: ['Theme', 'System follows your device colours.'],
  palette: ['Palette', 'Modus uses the Modus Operandi and Vivendi colours.'],
  scale: ['Interface text size', 'Scale the entire workspace.'],
  density: ['Interface density', 'Adjust space between rows and controls.'],
  font: ['Editor font', 'Use Source Serif 4, IBM Plex Sans or system mono.'],
  width: ['Editor width', 'Limit the length of each line when space allows.'],
  spacing: ['Line spacing', 'Adjust the distance between lines of text.'],
  contrast: ['Contrast', 'High strengthens text, outlines and focus indicators.'],
  motion: ['Reduced motion', 'Follow your device or always reduce movement.'],
  largeTargets: ['Larger click targets', 'Allow at least 44 pixels for each control.'],
  labelSize: ['Map label size', 'Scale note and cluster names.'],
  labels: ['Cluster labels', 'Show group names on the Map.'],
}

function Choice({ field, change }: { field: Option; change: (key: Key, value: Appearance[Key]) => void }) {
  const id = useId()
  const current = useUiStore(state => state.appearance[field])
  const [label, hint] = copy[field]
  return (
    <fieldset className="preference" aria-describedby={id}>
      <legend>{label}</legend>
      <p id={id}>{hint}</p>
      <div className="segments">
        {choices[field].map(value => (
          <label key={value}>
            <input type="radio" name={id} checked={current === value}
              onChange={() => change(field, value)} />
            <span>{value}{field === 'scale' && '%'}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export function AppearancePanel() {
  const a = useUiStore(state => state.appearance)
  const update = useUiStore(state => state.setAppearance)
  const reset = useUiStore(state => state.resetAppearance)
  const [message, setMessage] = useState('')
  const [announcement, announce] = useState('')
  // Coalesce repeated arrow presses and slider movements.
  useEffect(() => {
    const timer = window.setTimeout(() => announce(message), 350)
    return () => window.clearTimeout(timer)
  }, [message])

  function change(key: Key, value: Appearance[Key]) {
    update({ [key]: value })
    const display = typeof value === 'boolean' ? (value ? 'on' : 'off') : value
    setMessage(copy[key][0] + ' ' + display + (key === 'scale' || key === 'labelSize' ? '%' : ''))
  }

  function toggle(field: 'largeTargets' | 'labels') {
    const [label, hint] = copy[field]
    return (
      <label className="preference flex items-center justify-between gap-3">
        <span>{label}<small>{hint}</small></span>
        <Switch.Root aria-label={label} className="setting-switch" checked={a[field]}
          onCheckedChange={value => change(field, value)}>
          <Switch.Thumb />
        </Switch.Root>
      </label>
    )
  }

  return (
    <div className="appearance">
      <div role="status" className="sr-only">{announcement}</div>
      <section>
        <h3>Interface</h3>
        <Choice field="theme" change={change} />
        <Choice field="palette" change={change} />
        <Choice field="scale" change={change} />
        <Choice field="density" change={change} />
      </section>
      <section>
        <h3>Editor</h3>
        <Choice field="font" change={change} />
        <Choice field="width" change={change} />
        <Choice field="spacing" change={change} />
      </section>
      <section>
        <h3>Accessibility</h3>
        <Choice field="contrast" change={change} />
        <Choice field="motion" change={change} />
        {toggle('largeTargets')}
      </section>
      <section>
        <h3>Map appearance</h3>
        <div className="preference">
          <label htmlFor="map-size" className="flex flex-wrap justify-between gap-1">
            {copy.labelSize[0]} <span className="tabular-nums">{a.labelSize}%</span>
          </label>
          <p id="map-size-help">{copy.labelSize[1]}</p>
          <input id="map-size" type="range" min="80" max="150" step="1" value={a.labelSize}
            aria-label={copy.labelSize[0]} aria-describedby="map-size-help" aria-valuetext={a.labelSize + '%'}
            onChange={event => change('labelSize', event.target.valueAsNumber)} />
        </div>
        {toggle('labels')}
      </section>
      <Button variant="outline" className="h-auto py-2" onClick={() => {
        reset()
        setMessage('Appearance reset to defaults')
      }}>Reset appearance to defaults</Button>
    </div>
  )
}
