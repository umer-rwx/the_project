import { Inbox as InboxIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { TagReviewCard } from '../components/TagReviewCard'
import { ProposalCard } from '../components/ProposalCard'
import { Card, PageHeader } from '../components/primitives'
import type { useProposals } from '../lib/useProposals'

export function InboxRoute({ inbox }: { inbox: ReturnType<typeof useProposals> }) {
  const { state, modelReady, failed, names, titles, submit, retry } = inbox
  const disabled = !!state.pending || state.phase !== 'ready'
  const keys = new Set<string>()
  const shared = new Set<string>()
  for (const item of state.items) {
    if (keys.has(item.key)) shared.add(item.key)
    keys.add(item.key)
  }
  const message = failed ? 'Semantic indexing unavailable. Use Retry MiniLM in the sidebar.'
    : !modelReady ? 'Preparing MiniLM…'
    : state.pending ? 'Saving review…'
    : state.phase === 'waiting' ? 'Waiting for indexing and five seconds of idle time…'
    : state.phase === 'loading' ? 'Checking for proposals…'
    : !state.items.length && !state.error ? 'Nothing to review' : ''

  return (
    <div className="flex h-full flex-col overflow-y-auto">
      <PageHeader title="Inbox" subtitle="Review new tags, merges and parent relationships." />
      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-5 sm:p-8">
        <div className="mx-auto max-w-2xl space-y-4">
          {state.error && (
            <Card role="alert" className="flex flex-wrap items-center justify-between gap-2 p-4 text-sm">
              {state.error}
              <Button size="sm" variant="outline" onClick={retry}>Retry</Button>
            </Card>
          )}
          <div role="status">
            {message && (
              <Card className="flex flex-col items-center gap-2 border-0 bg-transparent p-6 text-center text-sm">
                <InboxIcon className="size-5 text-muted-foreground" />
                {message}
              </Card>
            )}
          </div>
          {state.items.map(item => {
            const key = item.kind + ':' + item.key
            return item.kind === 'new-tag'
              ? <ProposalCard key={key} proposal={item} names={names} titles={titles}
                  disabled={disabled} submit={submit} />
              : inbox.tree && <TagReviewCard key={key} item={item} tree={inbox.tree} sharedKey={shared.has(item.key)}
                  disabled={disabled} submit={submit} />
          })}
        </div>
      </div>
    </div>
  )
}
