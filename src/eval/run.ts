import { CFG } from '../config';
import { getAllNotes, getEvents } from '../db/repositories';
import { fetchCorpus, fetchQueries, type SeedNote, type SeedQuery } from '../db/seed';
import { engineStatus, search } from '../engine/api';
import { LATENCY_TARGETS, measureLatency, type Latency } from '../engine/bench';
import { calibrate, type CalibrationResult } from '../engine/calibration';
import { chunkNote } from '../engine/chunk';
import { embed, initEmbeddings } from '../engine/embed';
import {
  evalClustering, EvalIndex, evalRetrieval, evalTagging, leaveOneOut, queryTexts, replicate, SYSTEMS,
  type ClusteringRow, type EvalNote, type RetrievalRow, type TaggingRow,
} from './core';
import type { RealNotes, RealRow } from './real';

export interface ScopeReport {
  key: 'heldout' | 'calibration' | 'all'; label: string; notes: number; queries: number;
  retrieval: RetrievalRow[]; tagging: TaggingRow; clustering: ClusteringRow;
}
export interface LatencyRow extends Latency { name: string; target: number }
export interface LiveMetrics {
  searchesOpened: number; medianOpenMs: number | null;
  bands: { band: string; accepted: number; total: number }[];
}
export interface TargetRow { name: string; target: string; value: string; met: boolean | null }
export interface EvalReport {
  createdAt: string; config: typeof CFG;
  scopes: ScopeReport[]; calibration: CalibrationResult; latency: LatencyRow[];
  live: LiveMetrics; targets: TargetRow[];
}
export type Progress = (label: string, fraction: number) => void;

const REPLICA_CHUNKS = 5000;
const BATCH = 8;
const MODEL_WAIT_MS = 90_000;

const sleep = (ms: number) => new Promise<void>((resolve) => { setTimeout(resolve, ms); });

async function waitFor(ready: () => Promise<boolean> | boolean, message: string): Promise<void> {
  const deadline = Date.now() + MODEL_WAIT_MS;
  while (!await ready()) {
    if (Date.now() > deadline) throw new Error(message);
    await sleep(250);
  }
}

async function waitForModel(): Promise<void> {
  try {
    await initEmbeddings();
  } catch (error) {
    throw new Error('The embedding model did not load, so there is nothing to evaluate.', { cause: error });
  }
}

/** Embeds in small batches so the progress bar keeps moving. */
async function embedAll(
  texts: string[], kind: 'passage' | 'query', onDone: (done: number) => void,
): Promise<Float32Array[]> {
  const vectors: Float32Array[] = [];
  for (let at = 0; at < texts.length; at += BATCH) {
    vectors.push(...await embed(texts.slice(at, at + BATCH), kind));
    onDone(vectors.length);
  }
  return vectors;
}

async function embedCorpus(notes: SeedNote[], onProgress: (f: number) => void): Promise<EvalNote[]> {
  const prepared = notes.map((note) => chunkNote(note.title, note.body));
  const texts = prepared.flatMap((chunks) => chunks.map((chunk) => chunk.embedded));
  const vectors = await embedAll(texts, 'passage', (done) => onProgress(done / texts.length));
  let next = 0;
  return notes.map((note, i) => ({
    ...note,
    chunks: prepared[i].map((chunk) => ({ id: `${note.id}:${chunk.idx}`, embedding: vectors[next++] })),
  }));
}

async function time(operations: (() => unknown)[]): Promise<Latency> {
  await operations[0]();                       // warm-up, not counted
  const samples: number[] = [];
  for (const operation of operations) {
    const start = performance.now();
    await operation();
    samples.push(performance.now() - start);
  }
  return measureLatency(samples);
}

async function evalLatency(notes: EvalNote[], queries: SeedQuery[]): Promise<LatencyRow[]> {
  // Background indexing shares the worker and would inflate the timings.
  await waitFor(() => engineStatus().queued === 0, 'Background indexing did not finish in time.');
  const texts = queries.filter((query) => query.type === 'topical').slice(0, 30).map((query) => query.text);
  const hybrid = SYSTEMS[3];
  const searchOn = (index: EvalIndex) => texts.map((text) => async () => {
    const [vector] = await embed([text], 'query');
    index.search(text, vector, hybrid);
  });
  const corpus = new EvalIndex(notes);
  const replica = new EvalIndex(replicate(notes, REPLICA_CHUNKS));
  const { searchMs, suggestionsMs } = LATENCY_TARGETS;
  const stored = (await getAllNotes()).length;
  return [
    { name: `Search, corpus (${corpus.vectors.size} chunks)`, target: searchMs, ...await time(searchOn(corpus)) },
    { name: `Search, replica (${replica.vectors.size} chunks)`, target: searchMs, ...await time(searchOn(replica)) },
    {
      name: `Tag suggestions, replica (${replica.vectors.size} chunks)`, target: suggestionsMs,
      ...await time(replica.notes.slice(0, 30).map((note) => () => replica.scoreTags(note.id))),
    },
    {
      name: `Search, this workspace (${stored} notes, with database reads)`, target: searchMs,
      ...await time(texts.map((text) => () => search(text, { mode: 'hybrid' }, 0))),
    },
  ];
}

async function liveMetrics(): Promise<LiveMetrics> {
  const events = await getEvents();
  const times = events
    .filter((event) => event.type === 'search_open')
    .map((event) => Number(event.payload.ms))
    .filter((ms) => ms > 0);
  const bands = ['confident', 'plain'].map((band) => {
    const count = (type: string) =>
      events.filter((event) => event.type === type && event.payload.band === band).length;
    const accepted = count('tag_accept');
    return { band, accepted, total: accepted + count('tag_reject') + count('tag_undo') };
  });
  return {
    searchesOpened: times.length,
    medianOpenMs: times.length ? measureLatency(times).median : null,
    bands: bands.filter((band) => band.total > 0),
  };
}

/** Success criteria of README section 1, on the held-out persona. */
function checkTargets(heldout: ScopeReport, latency: LatencyRow[]): TargetRow[] {
  const [s1, , , s4] = heldout.retrieval;
  const gain = s1.mrr ? s4.mrr / s1.mrr - 1 : null;
  const { p3, confidentPrecision } = heldout.tagging;
  const ms = (row: LatencyRow) => `${row.median.toFixed(0)} ms (p95 ${row.p95.toFixed(0)})`;
  const num = (value: number | null) => (value === null ? 'none shown' : value.toFixed(2));
  return [
    {
      name: 'MRR, S4 over S1', target: 'at least +20%',
      value: gain === null ? 'S1 is 0' : `${gain >= 0 ? '+' : ''}${(gain * 100).toFixed(0)}%`,
      met: gain === null ? null : gain >= 0.2,
    },
    { name: 'P@3 topical, S4 over S1', target: 'higher', value: `${num(s4.p3)} vs ${num(s1.p3)}`, met: s4.p3 > s1.p3 },
    { name: 'P@5 topical, S4 over S1', target: 'higher', value: `${num(s4.p5)} vs ${num(s1.p5)}`, met: s4.p5 > s1.p5 },
    { name: 'Tag suggestions P@3', target: 'at least 0.60', value: num(p3), met: p3 === null ? null : p3 >= 0.6 },
    {
      name: 'Confident-band precision', target: 'at least 0.90',
      value: num(confidentPrecision), met: confidentPrecision === null ? null : confidentPrecision >= 0.9,
    },
    { name: 'Search, 5,000 chunks', target: '150 ms or less', value: ms(latency[1]), met: latency[1].median <= 150 },
    { name: 'Tag suggestions, 5,000 chunks', target: '100 ms or less', value: ms(latency[2]), met: latency[2].median <= 100 },
  ];
}

/** README 9.4: one call reproduces every number. The user's notes are only read. */
export async function runEval(onProgress: Progress): Promise<EvalReport> {
  onProgress('Loading corpus', 0);
  const [corpus, queries] = await Promise.all([fetchCorpus(), fetchQueries()]);
  onProgress('Waiting for the embedding model', 0.02);
  await waitForModel();

  const notes = await embedCorpus(
    corpus.flatMap((persona) => persona.notes),
    (done) => onProgress('Embedding notes', 0.05 + 0.4 * done),
  );
  const texts = queryTexts(queries);
  const embedded = await embedAll(texts, 'query', (done) =>
    onProgress('Embedding queries', 0.45 + 0.3 * (done / texts.length)));
  const vectors = new Map(texts.map((text, i) => [text, embedded[i]]));

  // Each scope gets its own index: a persona stands for one person's notes.
  const personaOf = new Map(corpus.flatMap((persona, i) => persona.notes.map((note) => [note.id, i] as const)));
  const last = corpus.length - 1;
  const single = corpus.length === 1;
  const scopes = single
    ? [{ key: 'heldout', label: `Sample (${corpus[0].persona})`, has: () => true }] as const
    : [
      { key: 'heldout', label: `Held-out (${corpus[last].persona})`, has: (p: number) => p === last },
      { key: 'calibration', label: 'Calibration personas', has: (p: number) => p !== last },
      { key: 'all', label: 'All notes', has: () => true },
    ] as const;
  const reports: ScopeReport[] = [];
  let calibration: CalibrationResult | undefined;
  for (const [i, scope] of scopes.entries()) {
    onProgress(`Scoring: ${scope.label}`, 0.75 + 0.05 * i);
    await sleep(0);                            // let the progress bar paint
    const inScope = (id: string) => scope.has(personaOf.get(id)!);
    const index = new EvalIndex(notes.filter((note) => inScope(note.id)));
    const scoped = queries.filter((query) => query.relevant.every(inScope));
    const held = leaveOneOut(index);
    reports.push({
      key: scope.key, label: scope.label, notes: index.notes.length, queries: scoped.length,
      retrieval: evalRetrieval(index, scoped, vectors),
      tagging: evalTagging(held),
      clustering: evalClustering(index),
    });
    if (scope.key === 'calibration' || (single && scope.key === 'heldout')) {
      calibration = calibrate({
        pAt3: (threshold) => evalTagging(held, threshold).p3 ?? 0,
        autoPrecision: (threshold) => evalTagging(held, CFG.tag.suggest, threshold).confidentPrecision ?? 0,
        ari: (threshold) => evalClustering(index, threshold).ari,
      });
    }
  }

  onProgress('Measuring latency', 0.92);
  await sleep(0);
  const latency = await evalLatency(notes, queries);
  const report: EvalReport = {
    createdAt: new Date().toISOString(), config: CFG,
    scopes: reports, calibration: calibration!, latency,
    live: await liveMetrics(), targets: checkTargets(reports[0], latency),
  };
  onProgress('Done', 1);
  return report;
}

/** Ranks the intended note for each query over a set of real notes. */
export async function runRealNotes(data: RealNotes, onProgress: Progress): Promise<RealRow[]> {
  onProgress('Waiting for the embedding model', 0.02);
  await waitForModel();
  const seeds: SeedNote[] = data.notes.map((note, i) => ({
    id: `r${i}`, title: note.title, body: note.body, topics: [], tags: note.tags ?? [], createdAt: 0,
  }));
  const index = new EvalIndex(await embedCorpus(seeds, (done) => onProgress('Embedding notes', 0.05 + 0.75 * done)));
  const vectors = await embedAll(data.queries.map((query) => query.text), 'query', (done) =>
    onProgress('Embedding queries', 0.8 + 0.2 * (done / data.queries.length)));
  const idOf = new Map(seeds.map((note) => [note.title, note.id]));
  return data.queries.map((query, i) => ({
    author: query.author ?? '', query: query.text, title: query.title,
    ranks: SYSTEMS.map((system) => {
      const at = index.search(query.text, vectors[i], system).indexOf(idOf.get(query.title)!);
      return at < 0 ? null : at + 1;
    }),
  }));
}

type Cell = string | number | null;

export function csv(rows: Cell[][]): string {
  const cell = (value: Cell) => {
    const text = value === null ? '' : String(value);
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  return `${rows.map((row) => row.map(cell).join(',')).join('\n')}\n`;
}

/** Long format, one metric per row, so any tool can pivot it. */
export function reportCsv(report: EvalReport): string {
  const rows: Cell[][] = [['scope', 'task', 'system', 'metric', 'value']];
  const add = (scope: string, task: string, system: string, metrics: object) => {
    for (const [metric, value] of Object.entries(metrics)) {
      if (typeof value === 'number' || value === null) rows.push([scope, task, system, metric, value]);
    }
  };
  for (const scope of report.scopes) {
    for (const row of scope.retrieval) add(scope.key, 'retrieval', row.system, row);
    add(scope.key, 'tagging', '', scope.tagging);
    add(scope.key, 'clustering', '', scope.clustering);
  }
  for (const [name, sweep] of Object.entries(report.calibration.sweeps)) {
    for (const point of sweep.points) rows.push(['calibration', 'sweep', name, point.threshold.toFixed(3), point.value]);
  }
  for (const row of report.latency) add('', 'latency', row.name, row);
  return csv(rows);
}
