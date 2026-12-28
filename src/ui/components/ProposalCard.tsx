import { Tag } from 'lucide-react'
import { useId, useState } from 'react'
import { Button } from '@/components/ui/button'
import { slugify } from '@/lib/text'
import { toggleMember, validateEdits, type ClusterProposal, type Submit } from '../lib/proposals'
import { Card, CardContent, CardFooter, CardHeader, Input, ProgressBar } from './primitives'

type Props = {
  proposal: ClusterProposal
  titles: Map<string, string>
  names: Set<string>
  disabled: boolean
  submit: Submit
}

export function ProposalCard({ proposal, titles, names, disabled, submit }: Props) {
  const id = useId()
  const [name, setName] = useState(proposal.name)
  const [noteIds, setNoteIds] = useState(proposal.noteIds)
  const edits = { name, noteIds }
  const error = validateEdits(edits, names)
  const percent = Math.round(proposal.coherence * 100)

  return (
    <Card>
      <form className="proposal-review" aria-label={`Review proposed tag ${proposal.name}`} onSubmit={event => {
        event.preventDefault()
        if (!disabled && !error) submit(proposal, edits)
      }}>
        <CardHeader>
          <label className="flex items-center gap-2 text-base font-semibold" htmlFor={id}><Tag className="size-4 text-primary" /> New tag</label>
          <Input id={id} value={name} disabled={disabled} aria-describedby={id + '-hint'}
            onChange={event => setName(event.target.value)} />
          <p id={id + '-hint'} aria-live="polite" className={error ? 'text-xs text-destructive' : 'text-xs text-muted-foreground'}>
            {error || (slugify(name) !== name ? 'Will create #' + slugify(name) : '')}
          </p>
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            Cluster coherence {percent}%
            <span aria-hidden="true"><ProgressBar value={percent} className="w-24" /></span>
          </div>
        </CardHeader>
        <CardContent>
          <fieldset disabled={disabled} className="divide-y text-sm">
            <legend className="text-xs text-muted-foreground">Member notes ({noteIds.length} of {proposal.noteIds.length} selected)</legend>
            {proposal.noteIds.map(noteId => (
              <label key={noteId} className="flex items-center gap-3 py-2 wrap-anywhere">
                <input type="checkbox" className="size-4 shrink-0 accent-primary" checked={noteIds.includes(noteId)}
                  onChange={() => setNoteIds(old => toggleMember(old, noteId))} />
                <span className="min-w-0">{titles.get(noteId) ?? 'Unavailable note'}</span>
              </label>
            ))}
          </fieldset>
        </CardContent>
        <CardFooter>
          <span className="mr-auto text-xs text-muted-foreground">Apply to {noteIds.length} {noteIds.length === 1 ? 'note' : 'notes'}</span>
          <Button size="sm" type="submit" disabled={disabled || !!error}>Create tag and apply</Button>
          <Button size="sm" variant="ghost" type="button" disabled={disabled}
            onClick={() => submit(proposal)}>Dismiss</Button>
        </CardFooter>
      </form>
    </Card>
  )
}
