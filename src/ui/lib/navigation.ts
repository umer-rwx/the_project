type Stroke = Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey' |
  'repeat' | 'isComposing' | 'defaultPrevented'>

export function createShortcuts() {
  let deadline = 0
  return (event: Stroke, editable: boolean, dialog: boolean, now: number) => {
    const armed = deadline > now
    deadline = 0
    if (event.defaultPrevented || event.isComposing || event.repeat || dialog ||
        event.altKey || event.shiftKey) return
    const key = event.key.toLowerCase()
    if (event.metaKey || event.ctrlKey) {
      if (key === 'k') return 'search'
      if (key === 'n') return 'create'
      return
    }
    if (editable) return
    if (key === 'g') deadline = now + 1000
    if (armed && key === 'm') return '/map'
    if (armed && key === 'i') return '/inbox'
  }
}
