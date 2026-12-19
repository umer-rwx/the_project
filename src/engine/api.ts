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
