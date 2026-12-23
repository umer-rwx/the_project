import { Popover } from 'radix-ui'
import type { TagSuggestion } from '@/engine/api'
import { useNotes } from '@/db/hooks'

function ExistingEvidence({ item }: { item: TagSuggestion }) {
  const notes = useNotes()
  const { centroid, vote, neighbourIds } = item.reasons
  const supporting = neighbourIds.flatMap(id => {
    const note = notes?.find(value => value.id === id)
    return note ? [note] : []
  }).slice(0, 3)

  return (
    <>
      {supporting.length ? (
        <>
          <p>These similar notes use this tag.</p>
          <ul className="mt-1 list-disc space-y-1 pl-4">
            {supporting.map(note => <li key={note.id}>{note.title || 'Untitled'}</li>)}
          </ul>
        </>
      ) : (
        <p>This note may be similar to the pattern learned from how you use this tag.</p>
      )}
      <TechnicalDetails>
        <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 tabular-nums">
          <dt>Centroid similarity</dt><dd>{(centroid * 100).toFixed(0)}%</dd>
          <dt>Neighbour vote share</dt><dd>{(vote * 100).toFixed(0)}%</dd>
        </dl>
        <p className="mt-2">These scores measure similarity to the learned pattern and support from nearby notes. Neither gives the probability that the tag is correct.</p>
      </TechnicalDetails>
    </>
  )
}

function TechnicalDetails({ children }: { children: React.ReactNode }) {
  return (
    <details className="mt-3 border-t pt-1">
      <summary className="cursor-pointer py-1 font-medium">Technical details</summary>
      <div className="mt-1 text-muted-foreground">{children}</div>
    </details>
  )
}

export function SuggestionWhy({ item }: { item: TagSuggestion }) {
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button type="button" aria-label={`Why suggest #${item.name}?`}
          className="rounded underline underline-offset-2">Why</button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content sideOffset={6} align="start" aria-label={`Why #${item.name}?`}
          className="z-50 w-72 max-w-[94vw] max-h-[80dvh] overflow-y-auto wrap-anywhere rounded-lg border bg-popover p-3 text-xs leading-relaxed text-popover-foreground shadow-md">
          <h3 className="mb-1 text-sm font-semibold">Why #{item.name}?</h3>
          {item.kind === 'new' ? (
            <>
              <p>These terms stand out in this note and may be useful as a new tag.</p>
              <TechnicalDetails>
                <p>TF-IDF selects two terms that occur often in this note relative to your other notes. Words in the title get extra weight.</p>
              </TechnicalDetails>
            </>
          ) : <ExistingEvidence item={item} />}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}
