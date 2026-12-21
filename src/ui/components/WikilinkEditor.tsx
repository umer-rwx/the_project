import { useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from 'react'
import { Popover } from 'radix-ui'
import { cn } from '@/lib/utils'
import { activeLink, insertLink, linkKey, linkMatches, linksIn, type linkTargets } from '../lib/wikilinks'
import { Textarea } from './primitives'

export type LinkEditor = { link: (title: string) => void }
type Props = {
  ref: Ref<LinkEditor>
  body: string
  targets: ReturnType<typeof linkTargets>
  onEdit: (body: string) => void
}

function fit(field: HTMLTextAreaElement) {
  field.style.height = 'auto'
  field.style.height = field.scrollHeight + 'px'
}

export function WikilinkEditor({ ref, body, targets, onEdit }: Props) {
  const input = useRef<HTMLTextAreaElement>(null)
  const lastSelection = useRef(-1)
  const restore = useRef<number | null>(null)
  const [cursor, setCursor] = useState<number | null>(null)
  const [active, setActive] = useState(0)
  const range = cursor === null ? undefined : activeLink(body, cursor)
  const matches = range ? linkMatches(targets, range.query) : []
  const selected = active < matches.length ? active : 0
  const unresolved = linksIn(body).filter(link => !targets.has(link.name))

  useLayoutEffect(() => {
    const field = input.current!
    fit(field)
    if (restore.current !== null) {
      const pos = restore.current
      restore.current = null
      field.focus()
      field.setSelectionRange(pos, pos)
    }
  }, [body])

  // The mirror, caret anchor and textarea share the same type metrics.
  useLayoutEffect(() => {
    const field = input.current!
    let width = field.clientWidth
    const refit = () => { if (field.isConnected) fit(field) }
    const observer = new ResizeObserver(() => {
      if (width === field.clientWidth) return
      width = field.clientWidth
      refit()
    })
    observer.observe(field)
    window.addEventListener('appearancechange', refit)
    document.fonts.ready.then(refit)
    document.fonts.addEventListener('loadingdone', refit)
    return () => {
      window.removeEventListener('appearancechange', refit)
      observer.disconnect()
      document.fonts.removeEventListener('loadingdone', refit)
    }
  }, [])

  useLayoutEffect(() => {
    if (cursor !== null) document.getElementById('wiki-option-' + selected)?.scrollIntoView({ block: 'nearest' })
  }, [selected, cursor])

  function insert(title: string, complete = false) {
    const field = input.current!
    const next = insertLink(body, title, field.selectionStart, complete ? range : undefined)
    setCursor(null)
    if (next.body === body) {
      field.focus()
      field.setSelectionRange(next.caret, next.caret)
    } else {
      restore.current = next.caret
      onEdit(next.body)
    }
  }

  useImperativeHandle(ref, () => ({ link: title => insert(title) }))

  function track(field: HTMLTextAreaElement, edited = false) {
    if (field !== document.activeElement) return
    const caret = field.selectionStart
    // React can emit select on keyup even when a menu key kept the caret still.
    if (!edited && caret === lastSelection.current && caret === field.selectionEnd) return
    lastSelection.current = caret === field.selectionEnd ? caret : -1
    setCursor(caret === field.selectionEnd && activeLink(field.value, caret) ? caret : null)
    setActive(0)
  }

  // Mirror only the paint layer. Selection, input, spellcheck and the caret
  // remain native textarea behaviour, and no markup enters the saved text.
  const layout = 'w-full border-0 px-0 py-2 writing whitespace-pre-wrap [overflow-wrap:break-word]'
  const mirror = []
  let offset = 0
  for (const link of unresolved) {
    mirror.push(body.slice(offset, link.start))
    mirror.push(<span key={link.start} className="text-muted-foreground underline decoration-dotted">
      {body.slice(link.start, link.end)}
    </span>)
    offset = link.end
  }

  return (
    <Popover.Root open={!!range} onOpenChange={open => { if (!open) setCursor(null) }}>
      <div className="relative mt-5">
        {unresolved.length > 0 && (
          <div aria-hidden="true" className={cn(layout, 'pointer-events-none absolute inset-0 overflow-hidden forced-colors:hidden')}>
            {mirror}{body.slice(offset)}
          </div>
        )}
        {range && (
          <div aria-hidden="true" className={cn(layout, 'pointer-events-none invisible absolute inset-0')}>
            {body.slice(0, cursor ?? 0)}<Popover.Anchor asChild><span>{'\u200b'}</span></Popover.Anchor>
          </div>
        )}
        <Textarea
          ref={input}
          value={body}
          aria-label="Note body"
          aria-autocomplete="list"
          aria-controls={range ? 'wiki-options' : undefined}
          aria-activedescendant={matches.length ? 'wiki-option-' + selected : undefined}
          aria-describedby={unresolved.length ? 'unresolved-summary' : undefined}
          placeholder="Write something. Use [[ to link another note."
          className={cn(layout, 'relative block min-h-60 resize-none overflow-hidden bg-transparent shadow-none focus-visible:ring-0',
            unresolved.length && 'text-transparent caret-foreground selection:text-foreground forced-colors:text-foreground')}
          onChange={event => {
            onEdit(event.currentTarget.value)
            track(event.currentTarget, true)
          }}
          onSelect={event => track(event.currentTarget)}
          onBlur={() => {
            lastSelection.current = -1
            setCursor(null)
          }}
          onKeyDown={event => {
            if (!range || event.nativeEvent.isComposing || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
            const next = linkKey(event.key, selected, matches.length)
            if (next === undefined) return
            event.preventDefault()
            event.stopPropagation()
            if (next === 'dismiss') setCursor(null)
            else if (next === 'choose') insert(matches[selected].title, true)
            else setActive(next)
          }}
        />
      </div>
      {unresolved.length > 0 && (
        <p id="unresolved-summary" className="mt-1 text-xs text-muted-foreground">
          {unresolved.length} unresolved {unresolved.length === 1 ? 'link' : 'links'} · Check for missing or duplicate titles.
        </p>
      )}
      <Popover.Portal>
        <Popover.Content align="start" sideOffset={5} collisionPadding={12}
          onOpenAutoFocus={event => event.preventDefault()}
          onCloseAutoFocus={event => event.preventDefault()}
          onInteractOutside={event => { if (event.target === input.current) event.preventDefault() }}
          onMouseDown={event => event.preventDefault()}
          className="z-50 w-64 max-w-[94vw] rounded-lg border bg-popover p-1 text-popover-foreground shadow-md">
          <div role="listbox" id="wiki-options" aria-label="Link to note"
            className="max-h-[min(12rem,var(--radix-popover-content-available-height))] overflow-y-auto">
            {matches.map((note, index) => (
              <div role="option" id={'wiki-option-' + index} key={note.id}
                aria-selected={index === selected}
                className={cn('cursor-pointer truncate rounded px-2 py-1.5 text-xs',
                  index === selected && 'bg-accent text-accent-foreground')}
                onMouseMove={() => setActive(index)} onClick={() => insert(note.title, true)}>
                {note.title}
              </div>
            ))}
          </div>
          {!matches.length && <p role="status" className="p-2 text-xs text-muted-foreground">No matching unique titles</p>}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}
