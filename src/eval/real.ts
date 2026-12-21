/** README 9.5: the team's own notes, with the queries they would really type. */
export interface RealNotes {
  notes: { title: string; body: string; tags?: string[] }[];
  /** `title` names the note the author had in mind. */
  queries: { text: string; title: string; author?: string }[];
}
export interface RealRow {
  author: string; query: string; title: string;
  /** One rank per entry of SYSTEMS; null when the note is not in the results. */
  ranks: (number | null)[];
}

const isText = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '';

/** Throws with every problem listed, so a file can be fixed in one pass. */
export function parseRealNotes(json: string): RealNotes {
  let data: Partial<RealNotes> | null;
  try {
    data = JSON.parse(json) as Partial<RealNotes> | null;
  } catch {
    throw new Error('The file is not valid JSON.');
  }
  if (!Array.isArray(data?.notes) || !Array.isArray(data.queries)) {
    throw new Error('The file needs a "notes" list and a "queries" list.');
  }
  const problems: string[] = [];
  const titles = new Set<string>();
  data.notes.forEach((note, i) => {
    if (!isText(note?.title) || typeof note.body !== 'string') problems.push(`note ${i + 1} needs a title and a body`);
    else if (titles.has(note.title)) problems.push(`two notes are called "${note.title}"`);
    else titles.add(note.title);
    if (note?.tags !== undefined && !(Array.isArray(note.tags) && note.tags.every(isText))) {
      problems.push(`note ${i + 1} has tags that are not a list of names`);
    }
  });
  data.queries.forEach((query, i) => {
    if (!isText(query?.text)) problems.push(`query ${i + 1} has no text`);
    else if (!titles.has(query.title)) problems.push(`query ${i + 1} names no note: "${query.title}"`);
  });
  if (!data.queries.length) problems.push('there are no queries');
  if (problems.length) throw new Error(`${problems.slice(0, 5).join('; ')}${problems.length > 5 ? '; …' : ''}.`);
  return data as RealNotes;
}
