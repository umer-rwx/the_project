import { AlertDialog } from 'radix-ui'
import { Button } from '@/components/ui/button'
import { mergeBlocker, reviewIds, reviewProblem, type TagReview, type TagTreeData } from '../lib/tagTree'
import type { Submit } from '../lib/proposals'
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from './primitives'

type Props = {
  item: TagReview
  tree: TagTreeData
  disabled: boolean
  sharedKey: boolean
  submit: Submit
}

export function TagReviewCard({ item, tree, disabled, sharedKey, submit }: Props) {
  const [from, to] = reviewIds(item)
  const source = tree.nodes.get(from)
  const target = tree.nodes.get(to)
  if (!source || !target) return null
  const issue = reviewProblem(item, tree) || (item.kind === 'merge' ? mergeBlocker : '')
  const first = '#' + source.tag.name
  const second = '#' + target.tag.name
  const merge = item.kind === 'merge'
  const title = merge ? `Merge ${first} into ${second}` : `Make ${second} the parent of ${first}`
  const total = new Set([...source.direct, ...target.direct]).size
  const effect = merge
    ? `Move the notes from ${first} to ${second} and delete ${first}. ${second} will have ${total} directly tagged ${total === 1 ? 'note' : 'notes'}. Shared notes count once.`
    : `Filtering by ${second} will also find notes under ${first}. Direct note tags stay unchanged.`
  const accept = () => submit(item, 'accept')
  return (
    <Card role="group" aria-label={title} className="wrap-anywhere">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <p className="text-xs text-muted-foreground">
          {merge ? 'Similarity' : 'Confidence'} {Math.round(100 * (merge ? item.sim : item.confidence))}%
        </p>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        <p>{effect}</p>
        {issue && <p className="text-destructive">{issue}</p>}
        {sharedKey && <p className="text-xs text-muted-foreground">Dismissing hides both proposals for this pair.</p>}
      </CardContent>
      <CardFooter>
        {merge ? (
          <AlertDialog.Root>
            <AlertDialog.Trigger asChild>
              <Button size="sm" disabled={disabled}>{issue ? 'Review merge' : 'Accept merge'}</Button>
            </AlertDialog.Trigger>
            <AlertDialog.Portal>
              <AlertDialog.Overlay className="fixed inset-0 z-40 bg-black/40" />
              <AlertDialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[90dvh] w-[min(400px,92vw)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-xl border bg-popover p-5 wrap-anywhere shadow-xl">
                <AlertDialog.Title className="font-semibold">{title}?</AlertDialog.Title>
                <AlertDialog.Description className="mt-2 text-sm text-muted-foreground">
                  {effect} {issue || 'This cannot be undone.'}
                </AlertDialog.Description>
                <div className="mt-5 flex flex-wrap justify-end gap-2">
                  <AlertDialog.Cancel asChild><Button size="sm" variant="outline">Cancel</Button></AlertDialog.Cancel>
                  <AlertDialog.Action asChild>
                    <Button size="sm" variant="destructive" onClick={accept} disabled={disabled || !!issue}>Merge tags</Button>
                  </AlertDialog.Action>
                </div>
              </AlertDialog.Content>
            </AlertDialog.Portal>
          </AlertDialog.Root>
        ) : <Button size="sm" onClick={accept} disabled={disabled || !!issue}>Accept parent</Button>}
        <Button size="sm" variant="ghost" disabled={disabled} onClick={() => submit(item)}>Dismiss</Button>
      </CardFooter>
    </Card>
  )
}
