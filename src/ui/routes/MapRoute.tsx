import { useState } from 'react'
import { Loader2, Network } from 'lucide-react'
import { toast } from 'sonner'
import { useNotes } from '@/db/hooks'
import { Button } from '@/components/ui/button'
import { errorMessage, loadSample, showError } from '../lib/actions'
import type { LoadProgress } from '../lib/actions'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  PageHeader,
  ProgressBar,
} from '../components/primitives'

export function MapRoute() {
  const notes = useNotes()
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<LoadProgress | null>(null)
  const count = notes?.length ?? 0

  async function load() {
    setBusy(true)
    setProgress(null)
    try {
      await loadSample((value) => setProgress(value))
      toast.success('Sample workspace loaded')
    } catch (error) {
      showError(errorMessage(error, 'Could not load sample workspace'), () => void load())
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Map" subtitle="A view of how your notes connect." />
      <div className="flex min-h-0 flex-1 items-center justify-center p-8">
        {notes === undefined ? (
          <p className="text-sm text-muted-foreground">Loading notes…</p>
        ) : count < 5 ? (
          <Card className="w-full max-w-md">
            <CardHeader>
              <span className="mb-1 flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Network className="size-4" />
              </span>
              <CardTitle className="text-base">Not enough notes</CardTitle>
              <CardDescription>The map needs at least 5 notes.</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex flex-wrap items-center gap-2">
                <Button onClick={() => void load()} disabled={busy}>
                  {busy ? <Loader2 className="animate-spin motion-reduce:animate-none" /> : null}
                  Load sample workspace
                </Button>
                <span className="text-xs text-muted-foreground">{count} / 5 notes</span>
              </div>
              {progress && progress.total > 0 ? (
                <div className="mt-4">
                  <ProgressBar value={(progress.done / progress.total) * 100} />
                  <p className="mt-1.5 text-[11px] text-muted-foreground">
                    Indexing {progress.done} of {progress.total} notes…
                  </p>
                </div>
              ) : null}
            </CardContent>
          </Card>
        ) : (
          <Card className="flex w-full max-w-md flex-col items-center gap-3 p-10 text-center">
            <Network className="size-7 text-muted-foreground" />
            <p className="text-sm font-medium">The interactive map is coming</p>
            <p className="text-xs leading-relaxed text-muted-foreground">
              The map view arrives with the next day's work. Your {count} notes are ready for it.
            </p>
          </Card>
        )}
      </div>
    </div>
  )
}
