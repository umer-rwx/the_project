import {
  applyTag, createTag, rejectSuggestion, removeNote, removeTag, suggestTags,
  type TagSuggestion,
} from '@/engine/api'
import { getNote, getNoteTags, getTagByName, logEvent } from '@/db/repositories'
import { slugify } from '@/lib/text'
import type { ID, NoteTag } from '@/types'

// Serialize tag changes with deletion, including Undo after leaving the editor.
const writes = new Map<ID, Promise<void>>()

function ordered<T>(id: ID, work: () => Promise<T>) {
  const result = (writes.get(id) ?? Promise.resolve()).then(work)
  const done = result.then(() => {}, () => {})
  writes.set(id, done)
  void done.then(() => {
    if (writes.get(id) === done) writes.delete(id)
  })
  return result
}

export function deleteAfterTags(id: ID) {
  return ordered(id, () => removeNote(id))
}

export function addManualTag(id: ID, tagId: ID) {
  return ordered(id, async () => {
    if (!await getNote(id)) return false
    if ((await getNoteTags(id)).some(row => row.tagId === tagId)) return false
    await applyTag(id, tagId, 'manual')
    return true
  })
}

type Evidence = Pick<TagSuggestion, 'tagId' | 'score' | 'band'> & { name?: string }
type TagEvent = 'tag_shown' | 'tag_accept' | 'tag_reject' | 'tag_undo'

function record(type: TagEvent, noteId: ID, item: Evidence) {
  const { tagId, score, band, name } = item
  // A proposed name has no persistent id until the user accepts it.
  void logEvent(type, { noteId, tagId: tagId ?? null, score, band, name })
    .catch(error => console.warn('Tag event could not be recorded', error))
}

export function suggestionKey(item: TagSuggestion) {
  return item.tagId ?? 'new:' + slugify(item.name)
}

export function canAutoApply(item: TagSuggestion) {
  return item.kind === 'existing' && !!item.tagId && item.band === 'confident'
}

export async function loadSuggestions(
  id: ID, current: () => boolean, dismissed: Set<string>, shown: Set<string>,
) {
  const items = await suggestTags(id)
  if (!current()) return
  const visible: TagSuggestion[] = []
  for (const item of items) {
    const key = suggestionKey(item)
    if (dismissed.has(key)) continue
    if (item.kind === 'new') {
      const name = slugify(item.name)
      if (!name || await getTagByName(name)) continue
    } else if (!item.tagId) continue
    visible.push(item)
  }
  if (!current()) return
  for (const item of visible) {
    const key = suggestionKey(item)
    if (shown.has(key)) continue
    shown.add(key)
    record('tag_shown', id, item)
  }
  return visible
}

export function decideSuggestion(
  id: ID, item: TagSuggestion, decision: 'reject' | 'accepted' | 'auto',
  current: () => boolean,
) {
  return ordered(id, async () => {
    if (!current() || !await getNote(id)) return
    if (decision === 'auto' && !canAutoApply(item)) return
    let tagId = item.tagId
    if (item.kind === 'new') {
      if (!current()) return
      if (decision === 'reject') {
        record('tag_reject', id, item)
        return
      }
      tagId = (await createTag(item.name)).id
    }
    if (!tagId || (await getNoteTags(id)).some(row => row.tagId === tagId) || !current()) return
    if (decision === 'reject') {
      await rejectSuggestion(id, tagId)
      record('tag_reject', id, item)
      return
    }
    await applyTag(id, tagId, decision, item.score)
    if (decision === 'accepted') {
      record('tag_accept', id, { ...item, tagId })
      return
    }
    return (await getNoteTags(id)).find(row => row.tagId === tagId && row.source === 'auto')
  })
}

// An old toast must never undo a later confirmation or a replacement tag.
export function changeAssignedTag(row: NoteTag, action: 'confirm' | 'remove' | 'undo') {
  const { noteId, tagId, score } = row
  return ordered(noteId, async () => {
    const live = (await getNoteTags(noteId)).find(tag => tag.tagId === tagId)
    if (!live || live.createdAt !== row.createdAt || live.source !== row.source) return false
    const automatic = live.source === 'auto'
    if (!automatic && action !== 'remove') return false
    const evidence = { tagId, score: score ?? 0, band: 'confident' as const }
    if (action === 'confirm') {
      await applyTag(noteId, tagId, 'accepted', score)
      record('tag_accept', noteId, evidence)
    } else {
      await removeTag(noteId, tagId, automatic ? { reject: true } : undefined)
      if (automatic) record(action === 'undo' ? 'tag_undo' : 'tag_reject', noteId, evidence)
    }
    return true
  })
}
