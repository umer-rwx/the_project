import { useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import { Link } from 'react-router-dom'
import { Switch, ToggleGroup } from 'radix-ui'
import { Download, FlaskConical, Settings as SettingsIcon, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { exportAll, importAll } from '@/db/repositories'
import { rebuildAll } from '@/engine/api'
import type { SearchMode } from '@/engine/api'
import { Button } from '@/components/ui/button'
import { errorMessage, showError } from '../lib/actions'
import { useUiStore } from '../store'
import { Sheet } from './primitives'

const MODES: SearchMode[] = ['keyword', 'semantic', 'hybrid']

function SwitchRow({
  label,
  description,
  checked,
  onCheckedChange,
}: {
  label: string
  description: string
  checked: boolean
  onCheckedChange: (checked: boolean) => void
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 py-2.5">
      <span className="min-w-0">
        <span className="block text-sm font-medium">{label}</span>
        <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">
          {description}
        </span>
      </span>
      <Switch.Root
        checked={checked}
        onCheckedChange={onCheckedChange}
        className="relative h-5 w-9 shrink-0 rounded-full bg-input outline-none focus-visible:ring-2 focus-visible:ring-ring/40 data-[state=checked]:bg-primary"
      >
        <Switch.Thumb className="block size-4 translate-x-0.5 rounded-full bg-background shadow transition-transform duration-150 data-[state=checked]:translate-x-[18px] motion-reduce:transition-none" />
      </Switch.Root>
    </label>
  )
}

export function SettingsSheet() {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const mode = useUiStore((state) => state.mode)
  const autoTag = useUiStore((state) => state.autoTag)
  const debug = useUiStore((state) => state.debug)
  const setMode = useUiStore((state) => state.setMode)
  const setAutoTag = useUiStore((state) => state.setAutoTag)
  const setDebug = useUiStore((state) => state.setDebug)

  async function handleExport() {
    setBusy(true)
    try {
      const json = await exportAll()
      const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
      const link = document.createElement('a')
      link.href = url
      link.download = `notes-backup-${new Date().toISOString().slice(0, 10)}.json`
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 0)
      toast.success('Backup downloaded')
    } catch (error) {
      showError(errorMessage(error, 'Export failed'), () => void handleExport())
    } finally {
      setBusy(false)
    }
  }

  async function handleFile(file: File) {
    setBusy(true)
    try {
      await importAll(await file.text())
      await rebuildAll()
      toast.success('Backup imported')
      setOpen(false)
    } catch (error) {
      showError(errorMessage(error, 'Import failed'), () => void handleFile(file))
    } finally {
      setBusy(false)
    }
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (file) void handleFile(file)
  }

  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      title="Settings"
      description="Retrieval defaults and workspace data."
      trigger={
        <Button variant="ghost" size="sm" className="w-full justify-start gap-2">
          <SettingsIcon className="size-4" />
          Settings
        </Button>
      }
    >
      <div className="space-y-6">
        <section>
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Default search mode
          </h2>
          <ToggleGroup.Root
            type="single"
            value={mode}
            onValueChange={(value) => {
              if (value) setMode(value as SearchMode)
            }}
            className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1"
          >
            {MODES.map((value) => (
              <ToggleGroup.Item
                key={value}
                value={value}
                className="rounded-md px-2 py-1.5 text-xs capitalize text-muted-foreground outline-none hover:bg-background/60 data-[state=on]:bg-background data-[state=on]:font-medium data-[state=on]:text-foreground data-[state=on]:shadow-sm"
              >
                {value}
              </ToggleGroup.Item>
            ))}
          </ToggleGroup.Root>
        </section>

        <section className="divide-y">
          <SwitchRow
            label="Auto mode"
            description="Apply confident tag suggestions without a click."
            checked={autoTag}
            onCheckedChange={setAutoTag}
          />
          <SwitchRow
            label="Debug scores"
            description="Show score bars in the search palette."
            checked={debug}
            onCheckedChange={setDebug}
          />
        </section>

        <section>
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Workspace data
          </h2>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => void handleExport()} disabled={busy}>
              <Download className="size-3.5" />
              Export
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => fileRef.current?.click()}
              disabled={busy}
            >
              <Upload className="size-3.5" />
              Import
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={handleFileChange}
            />
          </div>
          <p className="mt-2 text-[11px] text-muted-foreground">
            Export writes a JSON backup. Import replaces the current workspace and rebuilds the index.
          </p>
        </section>

        <section className="border-t pt-4">
          <Link
            to="/eval"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2 text-sm text-primary hover:underline"
          >
            <FlaskConical className="size-4" />
            Evaluation (dev)
          </Link>
        </section>
      </div>
    </Sheet>
  )
}
