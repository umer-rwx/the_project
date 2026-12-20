import type { Note } from '../types';
import { tokenize, slugify } from '../lib/text';

export interface ClusterLabel {
  /** Index of the flat cluster the engine produced. */
  id: number;
  label: string;
  slug: string;
  noteIds: string[];
}

/**
 * c-TF-IDF labels (README 5.8): each cluster is one document, terms are scored
 * by tf(t,c) * log(1 + A/f(t)), and the top two become the display/slug name.
 */
export function labelClusters(
  clusters: { ids: string[] }[],
  notes: Note[],
): ClusterLabel[] {
  const byId = new Map(notes.map((note) => [note.id, note]));
  const docs = clusters.map((cluster) => {
    const counts = new Map<string, number>();
    for (const id of cluster.ids) {
      const note = byId.get(id);
      if (!note) continue;
      for (const word of tokenize(`${note.title} ${note.body}`)) {
        counts.set(word, (counts.get(word) ?? 0) + 1);
      }
    }
    return counts;
  });

  const docFreq = new Map<string, number>();
  for (const doc of docs) {
    for (const word of doc.keys()) docFreq.set(word, (docFreq.get(word) ?? 0) + 1);
  }
  const lengths = docs.map((doc) => [...doc.values()].reduce((sum, value) => sum + value, 0));
  const average = lengths.length ? lengths.reduce((a, b) => a + b, 0) / lengths.length : 0;

  return clusters.map((cluster, index) => {
    const terms = [...docs[index].entries()]
      .map(([word, tf]) => ({
        word,
        weight: tf * Math.log(1 + average / (1 + (docFreq.get(word) ?? 0))),
      }))
      .sort((a, b) => b.weight - a.weight || a.word.localeCompare(b.word))
      .slice(0, 2)
      .map((entry) => entry.word);
    const label = terms.join(' ');
    return { id: index, label, slug: slugify(terms.join('-') || 'cluster'), noteIds: cluster.ids };
  });
}
