import { Inbox as InboxIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ProposalCard } from '../components/ProposalCard'
import { Card, PageHeader } from '../components/primitives'
import type { useProposals } from '../lib/useProposals'

export function InboxRoute({ inbox }: { inbox: ReturnType<typeof useProposals> }) {
  const { state, modelReady, failed, names, titles, submit, retry } = inbox
  const message = failed ? 'Semantic indexing unavailable. Use Retry MiniLM in the sidebar.'
    : !modelReady ? 'Preparing MiniLM…'
    : state.pending ? 'Saving review…'
    : state.phase === 'waiting' ? 'Waiting for indexing and five seconds of idle time…'
    : state.phase === 'loading' ? 'Checking for proposals…'
    : !state.items.length && !state.error ? 'Nothing to review' : ''

  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Inbox" subtitle="Review new tags suggested for related notes." />
      <div className="min-h-0 flex-1 overflow-y-auto p-6">
        <div className="mx-auto max-w-2xl space-y-4">
          {state.error && (
            <Card role="alert" className="flex items-center justify-between gap-2 p-4 text-sm">
              {state.error}
              <Button size="sm" variant="outline" onClick={retry}>Retry</Button>
            </Card>
          )}
          <div role="status">
            {message && (
              <Card className="flex flex-col items-center gap-2 p-6 text-center text-sm">
                <InboxIcon className="size-5 text-muted-foreground" />
                {message}
              </Card>
            )}
          </div>
          {state.items.map(proposal => (
            <ProposalCard key={proposal.key} proposal={proposal} names={names} titles={titles}
              disabled={!!state.pending || state.phase !== 'ready'} submit={submit} />
          ))}
        </div>
      </div>
    </div>
  )
}
