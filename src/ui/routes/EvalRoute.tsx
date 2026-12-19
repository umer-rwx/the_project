import { FlaskConical } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle, PageHeader } from '../components/primitives'

export function EvalRoute() {
  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Evaluation"
        subtitle="Retrieval and tagging metrics."
        action={<Button disabled>Run</Button>}
      />
      <div className="flex min-h-0 flex-1 items-center justify-center p-8">
        <Card className="w-full max-w-md">
          <CardHeader>
            <span className="mb-1 flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <FlaskConical className="size-4" />
            </span>
            <CardTitle className="text-base">Runner unavailable</CardTitle>
            <CardDescription>
              The evaluation runner and its result tables arrive with the next day's work.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-muted-foreground">
              Use Settings → Evaluation (dev) to come back here once it is available.
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
