import { Inbox as InboxIcon } from 'lucide-react'
import { Card, PageHeader } from '../components/primitives'

export function InboxRoute() {
  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Inbox" subtitle="Tag proposals collect here." />
      <div className="flex min-h-0 flex-1 items-center justify-center p-8">
        <Card className="flex w-full max-w-sm flex-col items-center gap-2 p-10 text-center">
          <InboxIcon className="size-6 text-muted-foreground" />
          <p className="text-sm font-medium">Nothing to review</p>
          <p className="text-xs text-muted-foreground">
            New tag proposals will appear after notes are indexed.
          </p>
        </Card>
      </div>
    </div>
  )
}
