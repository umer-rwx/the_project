# Evaluation

We tested whether searching by meaning finds a half-remembered note better than keyword search, and whether the automatic tags can be trusted. Both hybrid search and semantic search beat the keyword baseline by a wide margin. Two results went against the plan: semantic search alone did better than the hybrid that the app uses by default, and tag suggestions marked "confident" were right far less often than intended.

<!-- run -->
Run of 2026-12-21 on the earlier 3-persona, 120-note corpus. The checked-in sample corpus is now 1 persona x 36 notes, so rerun `/eval` and `npm run report` before quoting these numbers for the current seed. Held-out scope below: 40 notes, 56 queries.
<!-- /run -->

The thresholds are the initial values from the specification. They have not been tuned yet (see [Threshold sweeps](#threshold-sweeps)).

## Results against the success criteria

<!-- targets -->
| Criterion | Target | Measured | Met |
| --- | ---: | ---: | ---: |
| MRR, S4 over S1 | at least +20% | +116% | yes |
| P@3 topical, S4 over S1 | higher | 0.71 vs 0.46 | yes |
| P@5 topical, S4 over S1 | higher | 0.55 vs 0.36 | yes |
| Tag suggestions P@3 | at least 0.60 | 0.60 | yes |
| Confident-band precision | at least 0.90 | 0.60 | **no** |
| Search, 5,000 chunks | 150 ms or less | 63 ms (p95 96) | yes |
| Tag suggestions, 5,000 chunks | 100 ms or less | 23 ms (p95 28) | yes |
<!-- /targets -->

## Method

**Data.** The corpus holds 120 notes written by a language model: 40 each for a computer science undergraduate, a graduate researcher and a humanities student. Each person has 8 topics. The model also wrote the queries. There are 120 known-item queries, each a vague description of one note, such as "that thing about threads waiting on each other". The other 48 are topical, such as "my japan trip", where every note on the topic counts as correct.

**Split.** Thresholds may only be tuned on the first two people. All headline numbers come from the third, the humanities student, whose notes are searched as a separate collection.

**Systems.** S1 is keyword search and serves as the baseline. S2 ranks notes by the similarity of their best-matching passage to the query, using all-MiniLM-L6-v2. S3 merges the S1 and S2 rankings with reciprocal rank fusion. S4 is S3 with a boost for notes whose tags match the query, and is the app's default.

**Measures.** MRR (mean reciprocal rank) averages 1/rank of the intended note, so 1.0 means it always came first. Hit@k is the share of queries with the intended note in the top k. P@k is the share of the top k results that belong to the topic. "Chars to hit@3" counts the characters typed before the intended note reaches the top three, and stands in for time to find. Tagging is scored by removing one note's tags at a time and predicting them from the rest.

The evaluation uses its own copy of the ranking and tagging rules, held in memory so that it never touches the user's notes. An automated test checks that this copy returns the same rankings and tags as the app's engine for every query and note.

## Retrieval

<!-- retrieval -->
| System | MRR | Hit@1 | Hit@5 | Chars to hit@3 | P@1 | P@3 | P@5 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| S1 Keyword | 0.228 | 0.10 | 0.40 | 32.9 | 0.63 | 0.46 | 0.36 |
| S2 Semantic | 0.733 | 0.60 | 0.93 | 19.8 | 0.94 | 0.81 | 0.65 |
| S3 Hybrid | 0.495 | 0.33 | 0.65 | 20.9 | 0.75 | 0.75 | 0.54 |
| S4 Hybrid + tags | 0.494 | 0.33 | 0.65 | 20.9 | 0.88 | 0.71 | 0.55 |
<!-- /retrieval -->

![MRR and P@5 for the four systems on the held-out person](figures/systems.svg)

- **The main target was met.** S4 more than doubled the MRR of keyword search, against a target of +20%. Vague queries share few words with the note, which is the case keyword search handles worst.
- **Semantic search alone was best on every measure.** Fusion gives both rankings equal weight, so when the keyword ranking is poor it pulls a correct semantic result down. The queries were written to avoid the title's words, which favours S2. Queries that quote a name or a code would favour keywords, and this set has none.
- **The tag boost made little difference.** S4 improved P@1 and P@5 slightly over S3 and lowered P@3. With 16 topical queries, these gaps are too small to interpret.

The gap between S2 and the hybrids grows when all 120 notes are searched together:

<!-- retrieval-all -->
| System | MRR | Hit@1 | Hit@5 | Chars to hit@3 | P@1 | P@3 | P@5 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| S1 Keyword | 0.158 | 0.08 | 0.25 | 34.6 | 0.40 | 0.29 | 0.22 |
| S2 Semantic | 0.746 | 0.66 | 0.83 | 20.7 | 0.77 | 0.65 | 0.52 |
| S3 Hybrid | 0.390 | 0.27 | 0.55 | 26.7 | 0.60 | 0.52 | 0.41 |
| S4 Hybrid + tags | 0.391 | 0.27 | 0.55 | 26.6 | 0.63 | 0.51 | 0.41 |
<!-- /retrieval-all -->

**Recommendation.** Weight the semantic ranking above the keyword ranking in the fusion, choose the weight on the calibration people only, and rerun this evaluation. Until then, Semantic is the better mode for vague queries.

## Tagging

<!-- tagging -->
| Scope | Tagged notes | P@3 | R@3 | Coverage | Confident-band precision | Confident suggestions |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Held-out (humanities-student) | 32 | 0.60 | 0.44 | 0.63 | 0.60 | 10 |
| Calibration personas | 62 | 0.54 | 0.23 | 0.45 | 0.33 | 15 |
| All notes | 94 | 0.63 | 0.28 | 0.44 | 0.38 | 16 |
<!-- /tagging -->

Suggestions met the 0.60 target on the held-out person, but only just, and they missed it on the calibration people. More than a third of the held-out person's tagged notes received no suggestion.

The confident band missed its 0.90 target clearly. This matters because Auto mode applies confident tags without asking. The count is small (10 suggestions on the held-out person), so the exact figure is uncertain, but the calibration people score lower still. Part of the error comes from the corpus itself, which contains pairs of tags with the same meaning, such as `ml` and `machine-learning`; suggesting the other one of a pair counts as wrong.

**Recommendation.** Keep Manual mode as the default. Auto mode is safe to show because every automatic tag can be undone, but it should not be relied on.

## Clustering

<!-- clustering -->
| Scope | Clusters | ARI | Purity | Proposals | Proposal precision |
| --- | ---: | ---: | ---: | ---: | ---: |
| Held-out (humanities-student) | 29 | 0.25 | 0.97 | 0 | none shown |
| Calibration personas | 63 | 0.15 | 0.93 | 0 | none shown |
| All notes | 91 | 0.19 | 0.93 | 1 | 0.00 |
<!-- /clustering -->

Clusters are pure but too small: a cluster rarely mixes topics, but most topics are split across several clusters. That is why agreement with the true topics (ARI) is low while purity is high. It also explains why the Inbox proposes few new tags for the sample notes and why most notes on the map are grey. A group of notes that closely share a subject does form a cluster: in the demo, three new notes about a Tableau dashboard produced one proposal containing exactly those three.

## Threshold sweeps

![Quality at each threshold on the two calibration people](figures/sweeps.svg)

- **`tag.suggest`:** no value from 0.35 to 0.60 reaches the target P@3 of 0.60 on the calibration people. The best is 0.57, at 0.50.
- **`tag.auto`:** no value from 0.55 to 0.80 reaches 0.90. The curve does not rise with the threshold, so a stricter threshold alone will not fix the confident band. At 0.80 nothing is confident enough to be shown, or nothing shown is right; the sweep records both as 0.
- **`cluster.cutDist`:** agreement is best at 0.65, the end of the range, so the best value may lie above it. The app uses 0.55.

## Speed

<!-- latency -->
| Operation | Median (ms) | p95 (ms) | Target (ms) |
| --- | ---: | ---: | ---: |
| Search, corpus (297 chunks) | 29 | 47 | 150 |
| Search, replica (5049 chunks) | 63 | 96 | 150 |
| Tag suggestions, replica (5049 chunks) | 23 | 28 | 100 |
| Search, this workspace (120 notes, with database reads) | 45 | 52 | 150 |
<!-- /latency -->

Both speed targets were met on a Windows laptop in Edge. The 5,000-passage collection is the corpus repeated with small random changes. Timings depend on what else the machine is doing: an earlier run on the same laptop took about a third as long.

## Real notes and the user study

The check on the team's own notes (section 9.5 of the specification) **has not been done yet**. The tool for it is ready on the evaluation page; it needs at least 60 notes and 15 vague queries from each team member. The five-person timing study (section 9.6) was optional and was not run, so this report makes no claim about how much time the app saves people.

## Limits

- **Synthetic notes are tidier than real ones.** The same model wrote the notes and the queries, so it may phrase both alike. That would favour semantic search.
- **The sample is small.** The headline retrieval numbers rest on 40 known-item and 16 topical queries, with one embedding model. We report no significance tests.
- **Tags were generated too.** Results for the tag boost and the suggestions depend on tag quality, and real people tag less consistently.
- **The held-out person's results are now known.** If thresholds change after this, choose them from the sweeps above and not from the held-out tables.

## Reproduce

Open `/eval`, press **Run**, save the JSON as `docs/results/eval.json`, then run `npm run report`. That rebuilds every table and figure here. The text is written by hand, so check it against the new numbers.
