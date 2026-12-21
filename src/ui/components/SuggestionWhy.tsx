import { Popover } from 'radix-ui'
import type { TagSuggestion } from '@/engine/api'
import { useNotes } from '@/db/hooks'

function Explanation({ item }: { item: TagSuggestion }) {
  const notes = useNotes()
  const { centroid, vote, neighbourIds } = item.reasons
  if (item.kind === 'new') {
    return <p>These terms stand out in your title and note compared with your other notes.</p>
  }
  return (
    <>
      <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 tabular-nums">
        <dt>Centroid similarity</dt><dd>{(centroid * 100).toFixed(0)}%</dd>
        <dt>Neighbour vote share</dt><dd>{(vote * 100).toFixed(0)}%</dd>
      </dl>
      {neighbourIds.length > 0 && (
        <ul className="mt-2 list-inside list-disc border-t pt-2 text-muted-foreground">
          {neighbourIds.slice(0, 3).map(id => {
            const note = notes?.find(value => value.id === id)
            return note ? <li className="wrap-anywhere" key={id}>{note.title || 'Untitled'}</li> : null
          })}
        </ul>
      )}
    </>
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
        <Popover.Content sideOffset={6} align="start" aria-label={`Why #${item.name}`}
          className="z-50 w-72 max-w-[94vw] max-h-[80dvh] overflow-y-auto rounded-lg border bg-popover p-3 text-xs text-popover-foreground shadow-md">
          <p className="mb-2 break-words font-semibold">#{item.name}</p>
          <Explanation item={item} />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}
