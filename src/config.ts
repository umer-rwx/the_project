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
