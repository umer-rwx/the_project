import { useRef, useState, type ReactNode } from 'react'
import { Tabs } from 'radix-ui'
import { CircleCheck, CircleX, Download, FlaskConical, Loader2, Minus, Upload } from 'lucide-react'
import { CFG } from '@/config'
import { SWEEP_RANGES } from '@/engine/calibration'
import { SYSTEMS } from '@/eval/core'
import { parseRealNotes, type RealRow } from '@/eval/real'
import { csv, reportCsv, runEval, runRealNotes, type EvalReport, type ScopeReport } from '@/eval/run'
import { Button } from '@/components/ui/button'
import { MetricBars, SweepChart } from '../components/EvalCharts'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  PageHeader,
  ProgressBar,
} from '../components/primitives'
import { errorMessage } from '../lib/actions'

const num = (value: number | null, digits = 2) => (value === null ? '–' : value.toFixed(digits))
const percent = (value: number) => `${Math.round(value * 100)}%`

function Table({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs tabular-nums">
        <thead>
          <tr className="border-b text-left text-muted-foreground">
            {head.map((label, i) => (
              <th key={label} scope="col" className={`px-2 py-1.5 font-medium ${i ? 'text-right' : ''}`}>{label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((cells, r) => (
            <tr key={r} className="border-b last:border-0">
              {cells.map((cell, i) => <td key={i} className={`px-2 py-1.5 ${i ? 'text-right' : ''}`}>{cell}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Section({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  )
}

function Met({ met }: { met: boolean | null }) {
  const Icon = met === null ? Minus : met ? CircleCheck : CircleX
  return (
    <span className="inline-flex items-center gap-1">
      <Icon className="size-3.5" />
      {met === null ? 'n/a' : met ? 'Met' : 'Not met'}
    </span>
  )
}

function ScopeResults({ scope }: { scope: ScopeReport }) {
  const { retrieval, tagging, clustering } = scope
  const bars = (key: 'mrr' | 'p5') => retrieval.map((row) => ({ label: `${row.system} ${row.name}`, value: row[key] }))
  return (
    <div className="space-y-4">
      <Section
        title="Retrieval"
        description={`${scope.notes} notes, ${scope.queries} queries. MRR, Hit and characters use known-item queries; P@k uses topical ones.`}
      >
        <Table
          head={['System', 'MRR', 'Hit@1', 'Hit@5', 'Chars to hit@3', 'P@1', 'P@3', 'P@5']}
          rows={retrieval.map((row) => [
            `${row.system} ${row.name}`, num(row.mrr, 3), num(row.hit1), num(row.hit5), num(row.chars, 1),
            num(row.p1), num(row.p3), num(row.p5),
          ])}
        />
        <div className="mt-5 grid gap-6 md:grid-cols-2">
          <MetricBars title="MRR, known-item queries" rows={bars('mrr')} />
          <MetricBars title="P@5, topical queries" rows={bars('p5')} />
        </div>
      </Section>
      <Section
        title="Auto-tagging, leave-one-out"
        description="P@3 is the correct share of the suggestions shown, at most three per note."
      >
        <Table
          head={['Tagged notes', 'P@3', 'R@3', 'Coverage', 'Suggestions', 'Confident', 'Confident precision']}
          rows={[[
            tagging.notes, num(tagging.p3), num(tagging.r3), percent(tagging.coverage),
            tagging.suggestions, tagging.confident, num(tagging.confidentPrecision),
          ]]}
        />
      </Section>
      <Section title="Clustering" description="Flat clusters against the primary topic labels.">
        <Table
          head={['Clusters', 'ARI', 'Purity', 'Proposals', 'On one topic', 'Proposal precision']}
          rows={[[
            clustering.clusters, num(clustering.ari), num(clustering.purity),
            clustering.proposals, clustering.goodProposals, num(clustering.proposalPrecision),
          ]]}
        />
      </Section>
    </div>
  )
}

function Results({ report }: { report: EvalReport }) {
  const { sweeps } = report.calibration
  const sweepRows = [
    { name: 'tag.suggest', metric: 'P@3', sweep: sweeps.suggest, target: SWEEP_RANGES.suggest.target, current: CFG.tag.suggest },
    { name: 'tag.auto', metric: 'confident precision', sweep: sweeps.auto, target: SWEEP_RANGES.auto.target, current: CFG.tag.auto },
    { name: 'cluster.cutDist', metric: 'ARI', sweep: sweeps.cutDist, target: undefined, current: CFG.cluster.cutDist },
  ]
  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <Section title="Success criteria" description="Measured on the held-out persona; latency uses all notes.">
        <Table
          head={['Criterion', 'Target', 'Measured', 'Result']}
          rows={report.targets.map((row) => [row.name, row.target, row.value, <Met key="met" met={row.met} />])}
        />
      </Section>

      <Tabs.Root defaultValue={report.scopes[0].key}>
        <Tabs.List className="mb-3 inline-flex gap-1 rounded-lg bg-muted p-1">
          {report.scopes.map((scope) => (
            <Tabs.Trigger
              key={scope.key}
              value={scope.key}
              className="rounded-md px-3 py-1.5 text-xs text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/40 data-[state=active]:bg-background data-[state=active]:font-medium data-[state=active]:text-foreground data-[state=active]:shadow-sm"
            >
              {scope.label}
            </Tabs.Trigger>
          ))}
        </Tabs.List>
        {report.scopes.map((scope) => (
          <Tabs.Content key={scope.key} value={scope.key}><ScopeResults scope={scope} /></Tabs.Content>
        ))}
      </Tabs.Root>

      <Section title="Threshold sweeps" description="Calibration personas only. Nothing here changes config.ts.">
        <div className="grid gap-6 md:grid-cols-3">
          {sweepRows.map((row) => (
            <SweepChart
              key={row.name} title={`${row.name}: ${row.metric}`}
              sweep={row.sweep} target={row.target} current={row.current}
            />
          ))}
        </div>
        <details className="mt-3 text-xs">
          <summary className="cursor-pointer text-muted-foreground">Sweep values</summary>
          <Table
            head={['Parameter', 'Threshold', 'Value']}
            rows={sweepRows.flatMap((row) => row.sweep.points.map((point) =>
              [row.name, point.threshold.toFixed(3), num(point.value)]))}
          />
        </details>
      </Section>

      <Section title="Latency" description="Search times include embedding the query. The replica is the corpus copied with noise.">
        <Table
          head={['Operation', 'Median ms', 'p95 ms', 'Target ms', 'Runs']}
          rows={report.latency.map((row) => [row.name, num(row.median, 1), num(row.p95, 1), row.target, row.runs])}
        />
      </Section>

      <Section title="Live use" description="From this browser's event log.">
        <Table
          head={['Metric', 'Value', 'Count']}
          rows={[
            [
              'Median time to open a result',
              report.live.medianOpenMs === null ? '–' : `${(report.live.medianOpenMs / 1000).toFixed(1)} s`,
              report.live.searchesOpened,
            ],
            ...report.live.bands.map((band) =>
              [`Accepted, ${band.band} suggestions`, percent(band.accepted / band.total), band.total]),
          ]}
        />
      </Section>
    </div>
  )
}

function RealNotes({ rows }: { rows: RealRow[] }) {
  const found = (system: number) => rows.filter((row) => (row.ranks[system] ?? Infinity) <= 3).length
  return (
    <Section
      title="Real notes"
      description={`Rank of the intended note. In the top 3 of ${rows.length}: ${SYSTEMS.map((s, i) => `${s.id} ${found(i)}`).join(', ')}.`}
    >
      <Table
        head={['Query', 'Intended note', ...SYSTEMS.map((system) => system.id)]}
        rows={rows.map((row) => [row.query, row.title, ...row.ranks.map((rank) => rank ?? 'not found')])}
      />
    </Section>
  )
}

/** One row per query, with an empty column for the reason a person gives. */
function realCsv(rows: RealRow[]): string {
  return csv([
    ['author', 'query', 'intended note', ...SYSTEMS.map((system) => `${system.id} rank`), 'reason for failure'],
    ...rows.map((row) => [row.author, row.query, row.title, ...row.ranks, '']),
  ])
}

function download(name: string, type: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 0)
}

export function EvalRoute() {
  const [report, setReport] = useState<EvalReport | null>(null)
  const [progress, setProgress] = useState<{ label: string; fraction: number } | null>(null)
  const [realRows, setRealRows] = useState<RealRow[] | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<string | null>(null)

  const onProgress = (label: string, fraction: number) => setProgress({ label, fraction })

  async function start(task: () => Promise<void>) {
    setError(null)
    onProgress('Starting', 0)
    try {
      await task()
    } catch (cause) {
      setError(errorMessage(cause, 'The evaluation failed'))
    } finally {
      setProgress(null)
    }
  }

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Evaluation"
        subtitle="Four search systems, tagging and clustering on the seed corpus. Your notes are not changed."
        action={
          <div className="flex shrink-0 gap-2">
            {report ? (
              <>
                <Button variant="outline" onClick={() => download('eval.csv', 'text/csv', reportCsv(report))}>
                  <Download />CSV
                </Button>
                <Button variant="outline" onClick={() => download('eval.json', 'application/json', JSON.stringify(report, null, 2))}>
                  <Download />JSON
                </Button>
              </>
            ) : null}
            {realRows ? (
              <Button variant="outline" onClick={() => download('real-notes.csv', 'text/csv', realCsv(realRows))}>
                <Download />Real notes CSV
              </Button>
            ) : null}
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              aria-label="Real notes file"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0]
                event.target.value = ''
                if (file) void start(async () => setRealRows(await runRealNotes(parseRealNotes(await file.text()), onProgress)))
              }}
            />
            <Button
              variant="outline"
              onClick={() => fileRef.current?.click()}
              disabled={progress !== null}
              title="Rank your own notes for your own queries. The file stays in this browser."
            >
              <Upload />
              Real notes
            </Button>
            <Button onClick={() => void start(async () => setReport(await runEval(onProgress)))} disabled={progress !== null}>
              {progress ? <Loader2 className="animate-spin motion-reduce:animate-none" /> : null}
              Run
            </Button>
          </div>
        }
      />
      {progress ? (
        <div className="shrink-0 border-b px-5 py-3">
          <ProgressBar value={progress.fraction * 100} />
          <p className="mt-1.5 text-xs text-muted-foreground" aria-live="polite">{progress.label}…</p>
        </div>
      ) : null}
      {error ? <p role="alert" className="shrink-0 border-b px-5 py-3 text-sm text-destructive">{error}</p> : null}
      <div className="min-h-0 flex-1 overflow-y-auto p-5">
        {realRows ? <div className="mx-auto mb-4 max-w-4xl"><RealNotes rows={realRows} /></div> : null}
        {report ? <Results report={report} /> : realRows ? null : (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
            <FlaskConical className="size-7 text-muted-foreground" />
            <p className="text-sm font-medium">{progress ? 'Running' : 'No results yet'}</p>
            <p className="max-w-sm text-xs text-muted-foreground">
              Run embeds 120 notes and 168 queries in this browser, which can take a few minutes.
            </p>
          </div>
        )}
      </div>
    </div>
  )
}
