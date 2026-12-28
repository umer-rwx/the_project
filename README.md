# Semantic notes

A notes app that finds a half-remembered note by meaning. It runs entirely in the browser: no server, no account, and notes never leave the device. This part covers using the repository; the [build specification](#semantic-note-retrieval-system-build-specification) follows.

## Getting started

Needs Node 22.12 or newer and Chrome, Edge or Firefox. The embedding model is already in `public/models/`, so nothing else is downloaded.

```bash
npm install
npm run dev
```

Open the address it prints and choose **Load sample workspace**. Indexing the sample notes takes a few seconds.

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm test` | All tests. Add a path to run one file: `npm test src/eval/core.test.ts` |
| `npm run lint` | ESLint |
| `npm run build` | Type check, then the static site in `dist/` |
| `npm run preview` | Serves `dist/`; use it to check offline mode |
| `npm run seed:build` | Rebuilds `public/seed/*.json` from `seed/raw/*.md` |
| `npm run seed:validate` | Checks the corpus and queries against section 9.1 |
| `npm run report` | Rebuilds the tables and figures of the evaluation report |

**Configuration.** Every threshold and the model name are in [src/config.ts](src/config.ts). Nothing else holds a tuning constant.

**Sample data.** Edit the files in `seed/raw/`, then run `seed:build` and `seed:validate`. Do not edit the JSON by hand.

### Evaluation

1. Open `/eval` and press **Run**. It takes about a minute and only reads your notes.
2. Press **JSON** and save the file as `docs/results/eval.json`.
3. Run `npm run report`. It updates [docs/evaluation.md](docs/evaluation.md) and its figures.

After changing a threshold, repeat all three steps, then check that the text around the tables still holds.

**Real notes (section 9.5).** Copy [seed/real-notes.example.json](seed/real-notes.example.json) to `real-notes.json`, put in at least 60 of the team's notes and 15 vague queries per person, and load it with **Real notes** on `/eval`. Each query's `title` must match one note title exactly. Git ignores `real-notes*.json`, because these are private notes.

### Deploy and offline use

`dist/` is a static site for the root of a domain. [netlify.toml](netlify.toml) and [vercel.json](vercel.json) hold the settings, so importing the repository on either host is enough. On another host, serve `index.html` for unknown paths.

After the first visit the whole app works with the network off, including the model. That visit stores about 50 MB. A new version downloads in the background and takes over after every tab of the app is closed; the app may need reopening twice. Offline mode is not active under `npm run dev`.

If offline mode does not start, check the free disk space: with little left, the browser refuses to store the large model files.

# Semantic note retrieval system: build specification

Dec 19, 2026 · @Muhammad Umer Tariq

## 1. Goal, metrics and key decisions

Build a browser-only notes app that finds a half-remembered note faster than keyword search, using embeddings for search, tag prediction and a similarity map. Three people build it in three days, so everything below is cut to that budget; LLMs are used to write the code, the seed corpus and the eval queries, never at runtime.

**Success criteria** (each is measured by the eval page, section 9)

- Fuzzy-query retrieval: hybrid search beats the keyword baseline on MRR (known-item queries) and on P@3 / P@5 (topical queries). Target: at least +20% relative MRR.
- Auto-tagging, leave-one-out on the corpus: P@3 of at least 0.60 for suggestions; precision of at least 0.90 above the auto-apply threshold.
- Latency on 5,000 chunks: search returns in 150 ms or less including query embedding; tag suggestions in 100 ms or less after a note is indexed.
- The demo script in section 11 runs end to end without manual fixes.

**Decisions made**

| Decision | Choice | Why |
| --- | --- | --- |
| Runtime | Browser only, no backend | Nothing to deploy or pay for; data stays on the device |
| Embeddings | all-MiniLM-L6-v2, 8-bit quantised, via transformers.js in a Web Worker | About 23 MB, tens of ms per chunk; model name is one config constant, so swapping is a one-line ablation |
| Storage | IndexedDB through Dexie | Typed tables, reactive hooks, no server |
| Retrieval | Hybrid: reciprocal-rank fusion of semantic and BM25, plus a tag boost | Keyword and semantic-only stay as selectable modes; they are the eval baselines |
| Tags | Stored flat; hierarchy is an optional parent link set by accepting a suggestion (priority 1) | Gives the hierarchical behaviour without a hierarchical data model |
| Tag prediction | Tag centroid similarity plus nearest-neighbour vote, with Rocchio feedback from rejections | Fast, explainable, learns from the user’s own tagging, no LLM |
| Clustering | Average-link agglomerative, labelled with c-TF-IDF (replaces HDBSCAN) | No dependency, deterministic, 50 lines; the dendrogram also feeds hierarchy |
| Map | Force-directed graph on a weighted similarity graph | Fuses semantic, tag and link signals; adds nodes without a full re-layout |
| Runtime LLM | None | Removes latency, cost and a failure mode; optional tag-naming stays a stretch |
| Cut | Trend forecasting, accounts and sync, rich-text editor, UMAP, mobile layout | They do not serve retrieval speed |

## 2. Scope

Priority 0 is the demo: without every item in it there is nothing to show. Priority 1 is built only after priority 0 passes its gate. Priority 2 is explicitly not built.

| Priority | Feature | Done when |
| --- | --- | --- |
| P0 | Note CRUD with autosave, tag chips, `[[wikilinks]]` | Reload keeps everything |
| P0 | Paragraph chunking and in-browser embeddings | A saved note is searchable within 2 s |
| P0 | Search palette (Cmd/Ctrl+K) with Keyword, Semantic and Hybrid modes, tag results row, `#tag` filter | A vague query finds the note in the top 3 on the seed corpus |
| P0 | Tag suggestions: confidence bands, Manual and Auto modes, accept, reject, undo | Section 8 behaviour table passes |
| P0 | Add-tag box that matches the nearest existing tag before creating a new one | Typing `ml` offers `machine-learning` |
| P0 | Suggestion inbox: new-tag proposals from note clusters | Three related untagged notes produce one proposal |
| P0 | Related-notes panel in the editor | Shows 5 neighbours with similarity and shared tags |
| P0 | Map view, combined edge weights, cluster colours and labels | Renders 300 nodes at 30 fps or better |
| P0 | Eval page: four systems, retrieval and tagging metrics, CSV export | One click reproduces the report tables |
| P1 | Rocchio feedback from rejected tags | Rejecting a tag changes its next score |
| P1 | Merge proposals for near-duplicate tags | `ml` and `machine-learning` offered for merge |
| P1 | Map views: Semantic, Tags, Links; edge hover explains the weight | Four views switch without re-layout jumps |
| P1 | Parent-tag proposals (subsumption) and a tag tree | Accepting a proposal nests the tag; searching a parent includes children |
| P1 | Five-person find-the-note study | 8 tasks per person logged by the event log |
| P2, not built | Runtime LLM calls, trend forecasting, UMAP, WebGPU, accounts and sync, rich-text editor, attachments, mobile layout, link rewriting on title rename |  |

**Assumptions.** English notes, one user, at most 500 notes, desktop Chrome, Edge or Firefox, no login, no network after the first model load.

**Cut order when behind schedule.** Drop in this sequence: five-person study, parent-tag proposals, map views other than Combined, merge proposals, Rocchio (keep a plain per-note blacklist). Never drop the eval page; it is the proof.

## 3. Architecture and stack

The app is a single-page React client. The UI calls one typed engine module; the engine reads and writes IndexedDB and sends text to an embedding worker. No other process exists.

| Layer | Choice | Notes |
| --- | --- | --- |
| Build | Vite, React, TypeScript (strict) | Static output; host on Vercel, Netlify or GitHub Pages |
| UI | shadcn/ui on Tailwind, lucide icons, sonner toasts, react-router | Components listed in section 7 |
| UI state | zustand for settings and palette state | Data comes from Dexie hooks, not stores |
| Storage | Dexie and dexie-react-hooks | Schema in section 4 |
| Embeddings | `@huggingface/transformers` v3, `feature-extraction`, model `Xenova/all-MiniLM-L6-v2`, `dtype: 'q8'`, mean pooling, normalised | One module worker; set `env.backends.onnx.wasm.numThreads = 1` so no cross-origin-isolation headers are needed. Check the API against the current docs before coding |
| Keyword search | MiniSearch | Title boost 2, prefix on, fuzzy 0.2, OR combination |
| Vectors | One `Float32Array` matrix in memory, brute-force dot product | 5,000 chunks x 384 dims is about 2 M multiply-adds per query, under 5 ms |
| Clustering | Hand-written average-link agglomerative | In `engine/cluster.ts`, run in a worker above 200 notes |
| Map | react-force-graph-2d | Canvas, zoom, drag and hover included |
| Tests | Vitest | Engine is pure TypeScript so it tests without a browser |
| Offline demo | Model files copied into `public/models/` following the Hugging Face repo layout; `env.allowRemoteModels = false` | Removes the demo-day network risk |

*Diagram: Only the engine touches the worker and the database (architecture · 3 layers)*

The UI never reaches the worker or the database directly; the engine owns both, so the signatures in section 6 are the only coupling between the three owners.

**Repository layout**

```
src/
  types.ts            # data types; frozen after hour 1 of day 1
  config.ts           # every threshold and weight, one object
  db/                 # Dexie schema, repositories, hooks            (owner C)
  engine/             # owner A
    chunk.ts  embed.worker.ts  embed.ts  vectors.ts
    keyword.ts  search.ts  tagger.ts  cluster.ts  ctfidf.ts
    hierarchy.ts  graph.ts  related.ts  api.ts   # api.ts = the only file the UI imports
  eval/               # metrics.ts, run.ts                            (owner C)
  ui/                 # shell, routes, components                    (owner B)
public/seed/          # corpus.json, queries.json
public/models/        # offline model files
```

**Configuration.** Every tunable lives in `config.ts` so calibration on day 3 touches one file.

```ts
export const CFG = {
  model: 'Xenova/all-MiniLM-L6-v2', dim: 384,
  chunk:   { minChars: 120, maxChars: 900, splitTo: 700, maxPerNote: 40 },
  search:  { minSim: 0.20, rrfK: 60, pool: 50, limit: 20,
             tagLambda: 0.5, tagFloor: 0.30, tagQuerySim: 0.40 },
  tag:     { k: 8, nbrMinSim: 0.35, wCentroid: 0.5, wVote: 0.5,
             suggest: 0.45, auto: 0.65, rocchioNeg: 0.3,
             minTaggedNotes: 5, nameMatch: 0.75, mergeSim: 0.85 },
  cluster: { cutDist: 0.55, minSize: 3, minCoherence: 0.45, coverTag: 0.6 },
  hierarchy: { minNotes: 3, pChild: 0.8, pParent: 0.8 },
  graph:   { semFloor: 0.30, semSpan: 0.50, wSem: 0.6, wTag: 0.25, wLink: 0.15,
             minW: 0.25, maxEdgesPerNode: 6 },
} as const;
```

The thresholds are starting values. Day 3 calibrates `tag.suggest`, `tag.auto` and `cluster.cutDist` against the corpus (section 9).

## 4. Data model

Nine IndexedDB tables hold all state; vectors are stored as `Float32Array` (structured clone handles them natively) and mirrored in memory for search.

```ts
// src/types.ts
export type ID = string;                       // crypto.randomUUID()
export interface Note {
  id: ID; title: string; body: string; createdAt: number; updatedAt: number;
  embedding?: Float32Array;                    // L2-normalised mean of its chunk vectors
  textHash?: string;                           // hash of title+body at last index
}
export interface Chunk {
  id: ID; noteId: ID; idx: number; text: string;
  hash: string;                                // hash of the embedded text; skip re-embedding if unchanged
  embedding: Float32Array;                     // 384, L2-normalised
}
export interface Tag {
  id: ID; name: string;                        // lowercase slug, unique
  parentId: ID | null;                         // null = top level; set only by accepting a proposal or by hand
  centroid?: Float32Array;                     // Rocchio centroid, see 5.6
  nameEmbedding?: Float32Array;                // embedding of the name string, for nearest-tag matching
  origin: 'user' | 'auto'; createdAt: number;
}
export interface NoteTag {
  noteId: ID; tagId: ID; createdAt: number; score?: number;
  source: 'manual' | 'accepted' | 'auto';      // auto = applied without a click
}
export interface NoteLink { fromId: ID; toId: ID }          // parsed from [[Title]], resolved case-insensitively
export interface Rejection { noteId: ID; tagId: ID; createdAt: number }
export interface Dismissal { key: string }                   // dismissed proposal, see 5.7
export type EventType =
  | 'search_start' | 'search_open' | 'tag_shown' | 'tag_accept' | 'tag_reject' | 'tag_undo'
  | 'proposal_accept' | 'proposal_dismiss' | 'related_open' | 'map_open';
export interface AppEvent { id?: number; ts: number; type: EventType; payload: Record<string, unknown> }
```

```ts
// src/db/schema.ts
db.version(1).stores({
  notes:      'id, updatedAt',
  chunks:     'id, noteId, [noteId+idx], hash',
  tags:       'id, &name, parentId',
  noteTags:   '[noteId+tagId], noteId, tagId',
  noteLinks:  '[fromId+toId], fromId, toId',
  rejections: '[noteId+tagId]',
  dismissals: 'key',
  events:     '++id, type, ts',
  settings:   'key',
});
```

**In-memory structures** (rebuilt at app start, updated incrementally by `indexNote`)

- `VectorIndex`: one `Float32Array` of N x 384, plus parallel arrays `chunkIds[]` and `noteIds[]`. Delete by swapping the last row into the hole.
- `KeywordIndex`: a MiniSearch instance over `{id, title, body}`.
- `TagStats`: for each tag, the set of note ids and its centroid, recomputed when `noteTags` or `rejections` change.

**Invariants**

- A note is searchable by keyword immediately on save; by meaning once its chunks are embedded (target under 2 s).
- Editing a note re-embeds only chunks whose `hash` changed.
- Deleting a note removes its chunks, links, noteTags and rejections in one transaction.
- Tag names are unique lowercase slugs (`[a-z0-9-]`, spaces become hyphens). Hierarchy is `parentId` only, depth at most 3, no cycles.
- Wikilinks are resolved when a note is indexed. Renaming a note does not rewrite `[[...]]` text in other notes (priority 2).

## 5. ML pipeline

All vectors are unit length, so cosine similarity is a dot product. Notation: `q` is the query vector, `v_c` a chunk vector, `e_n` a note vector, `c_t` a tag centroid, `T(n)` the tags of note `n`. Every constant named below lives in `CFG`.

### 5.1 Chunking

1. Normalise line endings and trim.
2. Split on blank lines (`/\n{2,}/`) and drop empty pieces.
3. Merge forward: while a piece is under 120 characters and a next piece exists, append the next with a newline.
4. Split: a piece over 900 characters is cut at sentence ends (`/(?<=[.!?])\s+/`), packing sentences up to 700 characters. A single sentence over 900 characters is hard-cut at 700.
5. Keep at most 40 chunks per note; the rest stays keyword-searchable only.
6. The text that gets embedded is `title + "\n" + chunk`, so every chunk carries its note’s context. Its hash is 32-bit FNV-1a in hex.

A note under 120 characters in total yields one chunk; an empty body yields a title-only chunk. Unit tests: short note, three paragraphs, one 3,000-character paragraph, no blank lines, only whitespace.

### 5.2 Embedding

- Worker protocol: request `{id, kind: 'passage' | 'query', texts: string[]}`, reply `{id, vectors: Float32Array[]}`; progress messages `{type: 'progress', loaded, total}` while the model downloads. Requests run one at a time, in batches of 16.
- MiniLM needs no query prefix. If the model is swapped to bge-small, set `queryPrefix` in `CFG` to `"Represent this sentence for searching relevant passages: "`.
- Note vector: `e_n = normalise(sum of its chunk vectors)`.
- Autosave calls `indexNote(id)` after 800 ms of idle. Keyword indexing is synchronous; embedding is asynchronous. The editor shows “Indexing...” then “Indexed”.
- The model loads at app start. Until it is ready, search runs keyword-only and the palette shows a progress banner.

### 5.3 Search

```latex
s_{sem}(n) = \max_{c \in n}\; q \cdot v_c
\qquad
b(n) = \lambda \,\max\!\Big(0,\; \max_{t \in T(n)} q \cdot c_t \;-\; \tau_b\Big)
\qquad
s(n) = s_{sem}(n) + b(n)
```

```latex
\mathrm{RRF}(n) = \sum_{L \in \{sem,\; kw\}} \frac{1}{k + \mathrm{rank}_L(n)}, \qquad k = 60,\; \lambda = 0.5,\; \tau_b = 0.30
```

1. Parse the query. Leading `#name` tokens are a tag filter (AND, including descendant tags); the rest is free text. With no free text, return the filtered notes by `updatedAt`.
2. Keyword list: MiniSearch, top 50 notes.
3. Semantic list (modes Semantic and Hybrid, model ready): embed the query as `kind: 'query'`, take the dot product with every chunk, keep each note’s best chunk, drop notes under `minSim = 0.20`, add the tag boost `b(n)`, keep the top 50.
4. Combine. Keyword mode returns the keyword list. Semantic mode returns notes sorted by `s(n)`. Hybrid fuses both lists with `RRF`.
5. Tag results: every tag with `q \cdot c_t >= 0.40`, or whose name contains a query word of 3 or more letters; show the top 3.
6. Snippet: the best chunk, first 200 characters; in keyword mode a window around the first match with `<mark>`.
7. Progressive results: show the keyword list within about 10 ms, then replace it with the hybrid list when the vectors arrive. Each request has a sequence number; late replies for an older sequence are discarded.
8. Each hit carries `parts: {sem, kw, tag}` for the debug view.

### 5.4 Tag suggestion for existing tags

```latex
\mathrm{score}(t \mid n) = w_c\,(e_n \cdot c_t) \;+\; w_v\,\frac{\sum_{m \in N_k(n),\; t \in T(m)} e_n \cdot e_m}{\sum_{m \in N_k(n)} e_n \cdot e_m},\qquad w_c = w_v = 0.5
```

`N_k(n)` is the `k = 8` most similar other notes with similarity at least 0.35. If it is empty the vote term is 0.

- Candidates: every tag not on `n` and not in `rejections` for `n`.
- Bands: `score >= 0.65` is confident (auto-applied in Auto mode, highlighted in Manual mode); `0.45 <= score < 0.65` is a plain suggestion; below 0.45 nothing is shown. Show at most 3.
- Cold start: if fewer than 5 notes carry any tag, skip existing-tag suggestions and use only 5.5 and 5.7.
- Each suggestion returns its reasons: centroid similarity, vote share and up to 3 neighbour titles, for the “why” popover.
- Triggers: when `indexNote` finishes, and when a tag is added or removed on a neighbour.

### 5.5 New-tag names and nearest-tag matching

- Proposed name: top 2 terms by TF-IDF of the note against the corpus (lowercase, stopwords removed, at least 3 letters, title terms counted 3 times), joined with a hyphen. Offered only when no existing tag reaches 0.45 and the note has at least 40 words. A new tag is never created without a click, in any mode.
- Add-tag box, as the user types `x` (debounced 100 ms), shows in order: tags whose name starts with or contains `x`, or is within edit distance 2; tags whose name embedding has cosine at least 0.75 with the embedding of `x`, labelled “similar”; finally the row “Create `x`”. Enter picks the first row.
- Creating a tag whose name embedding is within 0.75 of an existing tag shows an inline note, “Similar to #machine-learning”, and still lets the user confirm.
- Name embeddings are computed once when a tag is created.

### 5.6 Feedback from rejections (Rocchio)

```latex
c_t = \frac{\operatorname{mean}_{m \in P_t}\, e_m \;-\; \beta\,\operatorname{mean}_{m \in R_t}\, e_m}{\lVert \cdot \rVert}, \qquad \beta = 0.3
```

`P_t` is the set of notes carrying tag `t` (any source); `R_t` the notes where the user rejected `t`. With `R_t` empty the centroid is the plain mean.

- Recompute `c_t` when `noteTags` or `rejections` change, or a member note’s vector changes (debounced 1 s).
- A rejected pair is never suggested again for that note.
- Removing an auto-applied tag, or pressing Undo on its toast, counts as a rejection. Removing a manual tag does not.
- Accepting a suggestion changes its `source` to `accepted`; confirming an auto tag does the same.

### 5.7 Cluster proposals for new tags

1. Take every note with a vector; skip the step if there are fewer than 6.
2. Distance `d = 1 - cos`. Run average-link agglomerative clustering: start with singletons, repeatedly merge the pair of clusters with the smallest average distance (Lance-Williams update), stop when that distance exceeds `cutDist = 0.55`. Break ties by the lower sorted note id so results are deterministic. A naive O(n^3) loop is fine up to 300 notes; run it in a worker above 200.
3. Keep clusters with at least 3 notes and mean pairwise cosine of at least 0.45 (the coherence).
4. Drop a cluster if one tag already covers at least 60% of its members.
5. Name it with 5.8. The proposal key is a hash of its sorted note ids; proposals whose key is in `dismissals` are not shown.
6. Run 5 s after the last `indexNote` completes, off the typing path. The Inbox badge shows the count.

The same flat cut colours the map (section 5.12). In the proposal card every member can be unchecked and the name edited before accepting.

### 5.8 Cluster labels (c-TF-IDF)

Treat each cluster as one document: the concatenated titles and bodies of its notes, tokenised as in 5.5.

```latex
W(t, c) = \mathrm{tf}(t, c)\cdot \log\!\Big(1 + \frac{A}{f(t)}\Big)
```

`tf(t, c)` counts term `t` in cluster `c`, `f(t)` counts it across all clusters, `A` is the average token count per cluster. The label is the top 2 terms: `term1 term2` for display, `term1-term2` as a tag slug.

### 5.9 Merge proposals

Propose merging tags `a` and `b` when both have at least 2 notes and `c_a . c_b >= 0.85`, or when their name embeddings have cosine at least 0.85 (any note count). On accept the smaller tag’s notes move to the larger tag and the smaller tag is deleted. Key = sorted tag ids.

### 5.10 Parent-tag proposals (priority 1)

Subsumption on co-occurrence. For tags `a` and `b` with at least 3 notes each, let `P(b|a) = |A and B| / |A|`. Propose `b` as parent of `a` when `P(b|a) >= 0.8`, `P(a|b) < 0.8` and `a` has no parent. If several `b` qualify, take the one with the fewest notes. Accepting sets `parentId`; refuse if it creates a cycle or depth over 3. Searching or filtering by a parent tag includes every descendant.

### 5.11 Related notes

For the open note, the 5 most similar other notes by `e_n . e_m`, similarity at least 0.30, each with its shared tags and whether a wikilink joins the two. One matrix pass, under 5 ms at 500 notes. It refreshes when indexing finishes.

### 5.12 Map graph

```latex
w(a,b) = 0.6\,\mathrm{clamp}_{[0,1]}\!\Big(\frac{\cos(e_a,e_b) - 0.30}{0.50}\Big) \;+\; 0.25\,J(T_a, T_b) \;+\; 0.15\,\mathbb{1}[a \leftrightarrow b]
```

`J` is the Jaccard overlap of the two tag sets; the last term is 1 when either note links to the other.

| View | Edge weight | Edge is drawn when |
| --- | --- | --- |
| Combined (default) | `w` above | `w >= 0.25` or the notes are linked |
| Semantic | the first term alone, scaled to 0 to 1 | weight `>= 0.25` |
| Tags | `J` | `J >= 0.20` |
| Links | 1 for linked pairs | linked |

- Each node keeps at most its 6 strongest edges; links are never dropped.
- Style: linked pairs solid, 2 px; semantic-only pairs dotted, 1 px, opacity equal to `w`.
- Force layout: link distance `30 + (1 - w) * 170`, link strength `0.2 + 0.6 * w`, charge -60.
- Stability: save node coordinates to `settings` when the engine stops. A new note starts at the mean position of its 3 most similar notes. With fewer than 15 notes allow a full re-layout (alpha 1); with more, reheat at alpha 0.2 from the saved positions.
- Node radius `4 + min(10, sqrt(chars / 200))`; colour = cluster from 5.7 (8 categorical colours, remaining clusters grey); a cluster label is drawn at its centre when it has 3 or more notes.
- Edge hover shows the cosine, shared tags and link status.

## 6. Module contracts

The three owners work in parallel against these signatures. In the first hour, write `types.ts` and `engine/api.ts` with stub bodies that return canned data, commit, and do not change a signature afterwards without telling the other two. `api.ts` is the only engine file the UI imports.

```ts
// src/engine/api.ts
import type { ID, Tag } from '../types';

export type SearchMode = 'keyword' | 'semantic' | 'hybrid';
export interface SearchOpts { mode: SearchMode; limit?: number; useTags?: boolean }
export interface SearchHit {
  noteId: ID; score: number; snippet: string;          // snippet may contain <mark>
  matchedTagIds: ID[];
  parts: { sem?: number; kw?: number; tag?: number };  // for the debug view
}
export interface TagHit { tagId: ID; sim: number; noteCount: number }
export interface SearchResult { hits: SearchHit[]; tagHits: TagHit[]; ms: number; seq: number }
export function search(query: string, opts: SearchOpts, seq: number): Promise<SearchResult>;

export function engineStatus(): { modelReady: boolean; progress: number; queued: number };
export function onEngineStatus(cb: (s: ReturnType<typeof engineStatus>) => void): () => void;

/** Chunk, embed changed chunks, update note vector, keyword index, links. Idempotent. */
export function indexNote(noteId: ID): Promise<void>;
export function removeNote(noteId: ID): Promise<void>;
export function rebuildAll(onProgress?: (done: number, total: number) => void): Promise<void>;

export interface TagSuggestion {
  kind: 'existing' | 'new';
  tagId?: ID; name: string; score: number; band: 'confident' | 'plain';
  reasons: { centroid: number; vote: number; neighbourIds: ID[] };
}
export function suggestTags(noteId: ID): Promise<TagSuggestion[]>;
export function matchTagName(typed: string): Promise<{ lexical: Tag[]; similar: { tag: Tag; sim: number }[] }>;
export function createTag(name: string): Promise<Tag>;            // computes nameEmbedding
export function applyTag(noteId: ID, tagId: ID, source: 'manual' | 'accepted' | 'auto', score?: number): Promise<void>;
export function removeTag(noteId: ID, tagId: ID, opts?: { reject?: boolean }): Promise<void>;
export function rejectSuggestion(noteId: ID, tagId: ID): Promise<void>;   // writes Rejection, recomputes centroid

export interface Related { noteId: ID; sim: number; sharedTagIds: ID[]; linked: boolean }
export function relatedNotes(noteId: ID, k?: number): Promise<Related[]>;

export type Proposal =
  | { kind: 'new-tag'; key: string; name: string; noteIds: ID[]; coherence: number }
  | { kind: 'merge';   key: string; keepTagId: ID; dropTagId: ID; sim: number }
  | { kind: 'parent';  key: string; childTagId: ID; parentTagId: ID; confidence: number };
export function computeProposals(): Promise<Proposal[]>;
export function acceptProposal(p: Proposal, edits?: { name?: string; noteIds?: ID[] }): Promise<void>;
export function dismissProposal(key: string): Promise<void>;

export interface GraphNode { id: ID; title: string; cluster: number; radius: number; tagIds: ID[]; x?: number; y?: number }
export interface GraphEdge { a: ID; b: ID; w: number; cos: number; jaccard: number; linked: boolean }
export interface Graph { nodes: GraphNode[]; edges: GraphEdge[]; clusters: { id: number; label: string; noteIds: ID[] }[] }
export function buildGraph(view: 'combined' | 'semantic' | 'tags' | 'links'): Promise<Graph>;
```

```ts
// src/eval/metrics.ts  (pure functions, unit-tested)
export const precisionAtK = (ranked: ID[], relevant: Set<ID>, k: number): number;
export const reciprocalRank = (ranked: ID[], relevant: Set<ID>): number;
export const hitAtK = (ranked: ID[], relevant: Set<ID>, k: number): 0 | 1;
export const charsToHit = (search: (q: string) => ID[], query: string, target: ID, k: number): number; // prefix length at which target enters top k
export const adjustedRand = (a: number[], b: number[]): number;
```

**Repository hooks** (owner C, used by the UI)

| Hook or function | Returns |
| --- | --- |
| `useNotes()` | notes sorted by `updatedAt`, reactive |
| `useNote(id)` | one note or undefined |
| `useTags()` | tags with note counts, as a tree-ready list |
| `useNoteTags(noteId)` | the note’s `NoteTag` rows joined to tags |
| `saveNote(partial)` | writes the note; the UI then calls `indexNote` after the idle delay |
| `logEvent(type, payload)` | appends to `events` |
| `exportAll()`, `importAll(json)` | JSON round trip; import also loads the seed workspace |

**Errors.** Engine functions never throw to the UI for an unready model: `search` falls back to keyword results and sets `parts.sem` undefined; `suggestTags` returns an empty list. Database failures surface as a sonner toast with a Retry action.

## 7. UI specification

Five routes and one global search palette inside one shell. Install these shadcn components up front: button, input, textarea, badge, card, command, dialog, popover, sheet, sidebar, tabs, toggle-group, radio-group, switch, slider, checkbox, tooltip, hover-card, collapsible, scroll-area, separator, skeleton, progress, dropdown-menu, sonner.

| Route | Layout | Key components | States to build |
| --- | --- | --- | --- |
| Shell (all routes) | Sidebar left, content right. Sidebar: search button showing `Ctrl/Cmd K`, All notes, Inbox with count badge, Map, then the tag tree with counts, Settings at the foot | `Sidebar`, `Badge`, `Collapsible` for tag children | Model loading bar at the top of the sidebar |
| `/` Notes | Note list (title, first line, tag badges, relative time) beside the editor | `ScrollArea`, `Card` rows | Empty workspace: onboarding card with two buttons, Load sample workspace and New note, plus the line “Add 5 notes, or start from a Zettelkasten template” |
| `/n/:id` Editor | Title input, tag row, body textarea (auto-grow, 600 ms autosave), right rail with Related notes | `Input`, `Textarea`, `Popover` + `Command` for add-tag, `Badge` chips | Saving, Indexing, Indexed; unresolved `[[link]]` shown muted |
| Search palette (global) | `CommandDialog`; top: query input and a `ToggleGroup` Keyword / Semantic / Hybrid (default Hybrid); a row of matching tags; result rows | `Command`, `Badge`, `ToggleGroup` | Model not ready (keyword only, banner with progress), no results, debug scores toggle |
| `/inbox` | Vertical list of proposal cards | `Card`, `Checkbox`, `Input`, `Button` | Empty: “Nothing to review” |
| `/map` | Toolbar above a full-bleed canvas; legend at the right | `ToggleGroup` for the four views, `Switch` for labels, `Sheet` to open a note without leaving the map | Fewer than 5 notes: explain what the map needs |
| `/eval` (dev route, linked from Settings) | Run button, progress, result tables, CSV button | `Card`, `Tabs`, `Progress` | Running, done, error |

**Editor details**

- Tag row: chips left to right. Manual and accepted tags are solid; auto-applied tags have a dashed outline and the word `auto` until confirmed. A `+` button opens the add-tag popover (5.5).
- Suggestion row below the chips, only when suggestions exist: each is a chip with a check and a cross button, plus a small `why` link opening a `HoverCard` with the centroid similarity, the vote share and up to 3 neighbour titles. A confident suggestion has a filled accent border; a plain one an outline.
- Right rail “Related”: 5 rows with title, a similarity bar, shared-tag badges and a `Link` button that appends `[[Title]]` to the body at the cursor.
- Typing `[[` opens a `Command` list of note titles; choosing one inserts `[[Title]]`.

**Search palette details**

- Opens on Ctrl/Cmd+K from anywhere; focus is in the input; Esc closes.
- Results update 120 ms after the last keystroke. The footer reads `12 results, 84 ms, hybrid`.
- A result row: title, two-line snippet, tag badges. Up and Down move, Enter opens, Tab on a tag chip applies it as a `#tag` filter.
- The debug toggle (`?`) adds `sem`, `kw` and `tag` score bars to each row; it is on in the eval and demo builds only.

**Inbox card.** Header with the proposed name as an editable `Input`; a checkbox list of member note titles (all checked); coherence shown as a small bar; buttons `Create tag and apply` and `Dismiss`. Merge and parent proposals use the same card with a one-line sentence and `Accept` and `Dismiss`.

**Keyboard map**

| Keys | Action |
| --- | --- |
| Ctrl/Cmd+K | Search palette |
| Ctrl/Cmd+N | New note |
| Ctrl/Cmd+Enter in the add-tag box | Confirm creating a new tag |
| Alt+Up, Alt+Down in the suggestion row | Move between suggestions; Enter accepts, Backspace rejects |
| G then M, G then I | Go to Map, Go to Inbox |

**Visual rules.** Use shadcn defaults with one accent colour. Cluster colours come from one fixed 8-colour palette, also used in the legend. Colour is never the only carrier of meaning: the legend and the map labels name each cluster. Respect `prefers-reduced-motion` by turning off the map’s animated settling.

## 8. HCI design: mixed initiative

The system acts alone only above a confidence threshold, always shows why, and every action can be undone. This is the intelligent-interface half of the project and it is testable through the behaviours below.

| Principle | Behaviour in the app |
| --- | --- |
| Act only when confident (Horvitz, mixed-initiative interfaces) | Auto-apply needs Auto mode and a score of at least 0.65. A new tag is never created without a click |
| Show the reasoning | Every suggestion has a `why` popover (similarity, vote share, neighbour titles); map edges explain their weight on hover |
| User control and freedom (Nielsen) | A 6 s Undo toast after each auto-apply; Backspace rejects a focused suggestion; every proposal can be dismissed and stays dismissed |
| Make errors cheap | Rejecting takes one key and teaches the system (5.6); dismissal is remembered by proposal key |
| Recognition over recall | Search by meaning; the Related rail resurfaces forgotten notes while writing; the add-tag box offers similar existing tags |
| Flexibility and efficiency | Cmd/Ctrl+K from anywhere, `#tag` filters, keyboard-only suggestion handling |
| Visibility of system status | Model download bar, `Indexing / Indexed` on each note, result count and milliseconds in the palette, a banner when only keyword results are available |
| Response time limits | Keyword results within 10 ms of a keystroke pause, hybrid within 150 ms |
| Do not interrupt | Nothing modal. Suggestions appear only after indexing finishes. Cluster proposals wait in the Inbox badge |

**Confidence bands**

| Score of an existing tag | Manual mode | Auto mode |
| --- | --- | --- |
| 0.65 or higher | Highlighted chip, one click to accept | Applied as a dashed `auto` chip, Undo toast for 6 s |
| 0.45 to 0.65 | Plain chip | Plain chip; never auto-applied |
| Below 0.45, note has 40 or more words | Chip `Create "term1-term2"?` | Same; never auto-created |
| Cluster of 3 or more notes | Inbox card only | Inbox card only |

Only one toast is visible at a time; plain suggestions never toast.

**Event log.** `logEvent` writes every row below. The eval page turns them into live metrics.

| Event | Payload | Used for |
| --- | --- | --- |
| `search_start` | mode, timestamp of first keystroke | Time to find |
| `search_open` | noteId, rank, ms since `search_start`, mode, query length | Time to find, rank of the opened note |
| `tag_shown`, `tag_accept`, `tag_reject`, `tag_undo` | noteId, tagId, band, score | Acceptance rate per band; the confident band should be accepted at least 90% of the time |
| `proposal_accept`, `proposal_dismiss` | kind, key | Proposal usefulness |
| `related_open` | from noteId, to noteId, rank | Whether resurfacing works |

## 9. Evaluation plan

Four retrieval systems are compared on an LLM-generated corpus with known answers; one button on `/eval` reproduces every number. The team’s own notes serve as a sanity check, not as the headline result.

### 9.1 Corpus and queries

- **Corpus:** The checked-in sample has 1 persona x 36 notes = 36 notes (`cs-undergrad`) over 6 topics (OS lab, ML course, group web project, algorithms, climbing, student flat); the original target was 3 personas x 40 notes. Notes are 60 to 250 words in a casual note-taking voice with abbreviations and a few typos.
- Each note has 1 primary topic label (some a second), 70% carry 1 to 3 user tags drawn from a 12 to 15 tag vocabulary per persona that includes two deliberately inconsistent pairs (`ml` and `machine-learning`, `budgeting` and `personal-finance`), and about 25% contain 1 or 2 `[[wikilinks]]` to notes of the same topic.
- **Q1, known-item (36 queries):** one per note; at most 8 words, at most one word shared with the title, paraphrased. Relevant set = that note.
- **Q2, topical (12 queries):** two per topic, such as “stuff about my trip”. Relevant set = every note with that topic label.

```json
// public/seed/corpus.json
{ "persona": "cs-undergrad", "topics": ["os-lab", "ml-course"],
  "notes": [{ "id": "n001", "title": "...", "body": "...", "topics": ["os-lab"],
              "tags": ["os", "deadlock"], "createdAt": 1766000000000 }] }
// public/seed/queries.json
[{ "id": "q001", "type": "known",   "text": "that thing where threads wait on each other", "relevant": ["n014"] },
 { "id": "q101", "type": "topical", "text": "my japan trip", "relevant": ["n071", "n072", "n075"] }]
```

**Generation prompts** (run once per persona; keep the raw outputs in the repo)

```
Notes: You are simulating a <persona>. Write 40 notes as JSON matching the schema. Use these 8 topics: <list>.
Vary length (60-250 words) and style: bullet fragments, half sentences, a few typos, occasional [[Title]] links to
other notes of the same topic. Give each note a short title, 1 topic label, and 0-3 tags from this vocabulary: <list>.
Queries: For each note below, write ONE query the author would type a month later when they only vaguely remember it.
Maximum 8 words, at most one word from the title, paraphrase rare terms. For each topic write 2 queries asking for
the whole theme. Output JSON [{noteId|topic, query}].
```

A validation script (`npm run seed:validate`) checks unique ids, resolvable wikilinks, tag vocabulary, query word limits and word overlap with titles.

### 9.2 Systems compared

| ID | System | Configuration |
| --- | --- | --- |
| S1 | Keyword (baseline) | MiniSearch over title and body, OR, prefix, fuzzy 0.2 |
| S2 | Semantic | Best-chunk cosine, no tag boost |
| S3 | Hybrid | RRF of S1 and S2 lists |
| S4 | Hybrid with tags | S3 with the tag boost on, using the corpus tags |
| S5 (optional) | S3 with `bge-small-en-v1.5` | Embedding-model ablation: change `CFG.model` and `queryPrefix` |

### 9.3 Metrics

| Task | Metric | Definition |
| --- | --- | --- |
| Q1 known-item | MRR, Hit@1, Hit@5 | Reciprocal rank and presence of the target in the top 1 and 5 |
| Q1 known-item | Characters to hit@3 | The query is typed word by word; count characters until the target is in the top 3; if never, length + 1. A free proxy for time to find |
| Q2 topical | P@1, P@3, P@5 | Share of the top k that belongs to the topic |
| Auto-tagging | P@3, R@3, coverage, confident-band precision | Leave-one-out over tagged notes: remove the note’s tags, rebuild centroids without it, compare suggestions with its true tags. Coverage = share of notes with at least one suggestion. Confident band = score at least `tag.auto` |
| Clustering | ARI, purity, proposal precision | Flat clusters from 5.7 against topic labels; proposal precision = share of proposals where at least 80% of the members have the same topic |
| Latency | Median and p95 ms | Search over the corpus and over a 5,000-chunk replica (corpus copied 40 times with word-level noise) |
| Live use | Median time to open, acceptance rate per band | From the event log (section 8) |

### 9.4 Procedure

1. Run `seed:validate`.
2. On `/eval`, press Run. It loads the corpus into a separate in-memory index (the user’s database is untouched), runs S1 to S4 on Q1 and Q2, then tagging, clustering and latency, and shows the tables with a CSV and JSON download.
3. Calibrate on day 3 using personas 1 and 2 only. Sweep `tag.suggest` over 0.35 to 0.60 and pick the smallest value with P@3 of at least 0.60; sweep `tag.auto` over 0.55 to 0.80 and pick the smallest value with confident-band precision of at least 0.90; sweep `cluster.cutDist` over 0.45 to 0.65 and pick the best ARI.
4. Report final numbers on persona 3, which was held out from calibration. With the current single-persona sample, `/eval` treats that persona as both the sample scope and the sweep input.
5. Report tables: retrieval (S1 to S4), tagging, clustering, one bar chart of P@5 and MRR by system, and the threshold sweep curve.

### 9.5 Real-notes check

Pool at least 60 of the team’s own notes in one JSON file. Each person writes 15 vague queries for notes they know. Record the rank of the intended note for S1 and S4 and list the failures with a reason. This is qualitative and sits beside the synthetic results.

### 9.6 Time-to-find study (priority 1)

Five participants, 30 minutes each, 8 tasks: they read a one-line description of a note (“the note comparing two scheduling algorithms”) and must open it. Four tasks use Keyword mode and four use Hybrid, order alternated across participants. Time is `search_start` to `search_open` on the right note. With five people report medians and per-person paired differences only, no significance claim.

### 9.7 Threats to state in the report

- Synthetic notes are tidier than real ones, and the LLM that wrote the queries shares the biases of the LLM that wrote the notes.
- The sample is small (36 notes); one embedding model; thresholds were tuned on the earlier three-persona corpus.
- Tag boost results depend on tag quality, which here is generated, not human.

## 10. Three-day schedule and team split

Three owners work in parallel on separate folders, and each day ends with a gate that is a yes or no check. Assume 8 working hours a day.

**Owners.** A: engine and ML (`src/engine`). B: app and UI (`src/ui`). C: data, map and evaluation (`src/db`, `src/eval`, the map route, seed corpus).

**Hour 0 to 1, all three together.** Scaffold the repository with Vite, shadcn and Tailwind. Write `types.ts`, `config.ts`, `engine/api.ts` with stub bodies, and the Dexie schema. Push, then split.

*Diagram: Each day ends in a gate; day 2 freezes the features (schedule · 3 owners, 3 days, 3 gates)*

Each column is one working day; the dashed line marks the feature freeze at the end of day 2, after which only fixes, priority 1 items and polish are allowed.

### Day 1: core loop

| Owner | Tasks | Done when |
| --- | --- | --- |
| A | `chunk.ts` and tests; `embed.worker.ts` and `embed.ts`; `vectors.ts` (matrix, add, remove, top-k); `keyword.ts`; `search.ts` with all three modes, tag boost and RRF; `indexNote`, `removeNote`, `rebuildAll` | `search('threads waiting on each other')` returns the deadlock note in the top 3 on the seed corpus in a Vitest run |
| B | App shell, sidebar, routes; notes list; editor with autosave; tag chips and a manual add-tag popover; search palette wired to `api.search`; settings sheet with the mode switch | Create, edit, reload: nothing lost; palette shows stub then real results |
| C | Dexie schema, repositories and hooks; `logEvent`; export and import; generate the seed corpus and queries with the prompts in 9.1; `seed:validate`; Load sample workspace button; `metrics.ts` with tests | Sample notes load in one click; metric functions pass tests |

**Gate 1.** Typing a vague query in the palette lists notes from the sample workspace with keyword and semantic scores, data survives a reload, and no signature in `api.ts` has changed since hour 1.

### Day 2: intelligence

| Owner | Tasks | Done when |
| --- | --- | --- |
| A | `tagger.ts` (suggest, centroids, vote), rejections and Rocchio, `matchTagName`, `createTag`; `cluster.ts`, `ctfidf.ts`, `computeProposals` (new-tag and merge); `relatedNotes`; `buildGraph` | Leave-one-out tagging runs; a cluster of three related notes yields one proposal with a sensible name |
| B | Suggestion row (chips, why popover, accept, reject, undo, Auto and Manual); add-tag box with similar-tag rows; Inbox page and cards; Related rail; palette polish (tag row, `#tag`, debug bars, progressive results, status banner); `[[` autocomplete | Every row of the confidence-band table in section 8 behaves as written |
| C | Map route on `react-force-graph-2d` with four views, styling, hover, position persistence and a note preview `Sheet`; eval runner for S1 to S4, tagging, clustering; `/eval` page v1 | `/eval` prints Table 1 for S1 to S4; the map renders all sample notes |

**Gate 2, feature freeze.** All priority 0 items work together on the sample workspace. Anything unfinished moves down the cut order in section 2. From here on, only fixes, priority 1 items and polish.

### Day 3: calibrate, polish, ship

| Owner | Tasks | Done when |
| --- | --- | --- |
| A | Calibration sweeps (9.4 step 3); parent proposals and descendant search (priority 1); worker for clustering; 5,000-chunk timing; bug fixing; write the ML methods section of the report | Thresholds committed to `config.ts`; latency targets from section 1 met |
| B | Tag tree in the sidebar and parent-proposal cards (priority 1); empty, loading and error states; onboarding; keyboard map; accessibility pass (focus order, `aria-live` for toasts, contrast); write the HCI section of the report | A new user can reach their first search result without help |
| C | Final run on persona 3, tables and figures; study or real-notes check; bundle the model offline and deploy; README; rehearse the demo twice; write the evaluation section of the report | Public URL works with the network off after first load; demo script passes |

**Gate 3.** Code freeze at hour 6 of day 3. The last 2 hours are rehearsal and the report.

### Working agreements

- **Contracts.** `types.ts` and `api.ts` are frozen after hour 1. A change is announced to everyone and lands with its stub in the same commit.
- **Git.** Trunk-based, small pull requests merged within the hour, `main` always builds and runs.
- **Using the LLM.** Give it `types.ts`, `config.ts` and the one spec subsection for the module. Ask for one module plus Vitest tests per prompt, and run the tests before merging. Review every generated file for three recurring faults: vectors that are not unit length, off-by-one ranks, and stale async replies (use the sequence number).
- **Daily rhythm.** 15-minute sync at the start; at the end run the gate checklist. A red gate means cutting by the order in section 2, never extending the day.
- **Do not start priority 1** until the day’s priority 0 items pass.

## 11. Risks, demo script and definition of done

The biggest schedule risk is the embedding worker failing to load under the bundler, so on day 1 the first 30 minutes after hour 1 are a spike: embed the string “hello” in a worker and print 384 numbers. Nothing else in the engine starts before that works.

| Risk | Mitigation or fallback |
| --- | --- |
| Model download or load fails on the demo network | Model files bundled in `public/models/`, remote loading disabled; search falls back to keyword with a banner |
| WASM embedding too slow on a weak laptop | Batch of 8, re-embed only changed chunks, keep the quantised model; target 60 ms per chunk |
| Suggestions noisy on small collections | Cold-start gate (5 tagged notes), confidence bands, sample workspace for the demo, sliders in Settings |
| Thresholds mis-calibrated | Day 3 sweep on two personas, held-out persona for reporting; sliders as an escape hatch |
| Clusters unstable or meaningless below about 10 notes | No proposals under 6 notes; deterministic tie-breaking; dismissals persist |
| Map becomes a hairball | Edge cap per node, weight floor, cap of 300 nodes (most recent first) |
| Generated code drifts from the contracts | Frozen `types.ts` and `api.ts`, Vitest on every engine module, small pull requests |
| Library API differs from this spec (transformers.js, react-force-graph) | Pin versions in hour 0; check the current docs during the spike |
| Browser storage cleared or unavailable | Chrome, Edge and Firefox only; Export button in Settings; seed workspace reloads in one click |
| Synthetic evaluation looks too easy | Stated in 9.7; real-notes check in 9.5 |

**Demo script (6 minutes).** Start from the sample workspace in Manual mode with the debug toggle on.

1. Press Cmd/Ctrl+K and type “that thing about threads waiting on each other”. The deadlock-lab note ranks first in Hybrid; switch to Keyword and it is missing or low. Say the metric: P@k and rank against keyword.
2. Type “japan trip”. The tag row shows the matching tag first; the note list below it is the trip notes.
3. Create a note “OS assignment 3: banker’s algorithm”. After indexing, a confident suggestion `os-lab` appears; open `why`, then accept. The Related rail lists the deadlock lab; click `Link`.
4. Create two more notes on a topic with no tag (for example a Tableau COVID story). The Inbox badge becomes 1; open it, rename the proposed tag, accept; all three notes are tagged.
5. Switch to Auto mode and add another note on the same topic. The tag is applied with a dashed `auto` chip and an Undo toast; press Undo and show that the tag does not return for that note.
6. Open Map, Combined view: clusters coloured and named; hover an edge to see why two notes are related; switch to Tags and Links views.
7. Open `/eval` and press Run: show the retrieval table (S1 to S4), the tagging table and the P@5 bars.

**Definition of done**

- [ ] Section 1 success criteria measured and written down, whether or not they were met
- [ ] All priority 0 items pass their `Done when` in section 2
- [ ] `npm run build` output served from a static host and works offline after first load
- [ ] `/eval` reproduces the report tables from a clean browser profile
- [ ] Demo script rehearsed twice end to end by someone who did not write the feature
- [ ] README covers install, run, test, seed, eval and the config file
- [ ] Report sections written by their owners: ML methods (A), HCI design (B), evaluation (C)
