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
  source: 'model' | 'hash';                    // which embedder produced `embedding` (stale ones get re-embedded)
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
