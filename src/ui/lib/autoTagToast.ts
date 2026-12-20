import { toast } from 'sonner'
import type { NoteTag } from '@/types'
import { changeAssignedTag } from './tagSuggestions'
import { showError } from './actions'

// Give each automatic assignment its own full Undo window.
const waiting: { row: NoteTag; name: string; title: string }[] = []

export function offerUndo(row: NoteTag, name: string, title: string) {
  waiting.push({ row, name, title })
  if (waiting.length === 1) showNext()
}

function showNext() {
  const next = waiting[0]
  if (!next) return
  const { row, name, title } = next
  function advance() {
    if (waiting[0] !== next) return
    waiting.shift()
    showNext()
  }
  async function undo() {
    try {
      await changeAssignedTag(row, 'undo')
    } catch {
      showError('Could not undo automatic tag', () => void undo())
    }
  }
  toast(`Applied #${name}`, {
    description: title || 'Untitled',
    duration: 6000,
    action: { label: 'Undo', onClick: () => { void undo(); advance() } },
    onDismiss: advance,
    onAutoClose: advance,
  })
}
