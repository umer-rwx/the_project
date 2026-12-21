import { useProposals } from './ui/lib/useProposals'
import { useEffect } from 'react'
import { BrowserRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { Toaster } from 'sonner'
import { SearchPalette } from './ui/components/SearchPalette'
import { Sidebar } from './ui/components/Sidebar'
import { createNote, errorMessage, showError } from './ui/lib/actions'
import { flushEditors } from './ui/lib/editorSession'
import { createShortcuts } from './ui/lib/navigation'
import { EvalRoute } from './ui/routes/EvalRoute'
import { InboxRoute } from './ui/routes/InboxRoute'
import { MapRoute } from './ui/routes/MapRoute'
import { NotesRoute } from './ui/routes/NotesRoute'
import { useUiStore } from './ui/store'

function Shell() {
  const { pathname } = useLocation()
  const inbox = useProposals()
  const navigate = useNavigate()
  const openPalette = useUiStore((state) => state.openPalette)

  useEffect(() => {
    function beforeUnload(event: BeforeUnloadEvent) {
      if (flushEditors()) {
        event.preventDefault()
        event.returnValue = true
      }
    }
    function onVisibilityChange() {
      if (document.hidden) flushEditors()
    }
    window.addEventListener('beforeunload', beforeUnload)
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      window.removeEventListener('beforeunload', beforeUnload)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [])

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (!document.querySelector('[role="dialog"], [role="alertdialog"]')) {
        const target = document.querySelector<HTMLElement>('main [aria-label="Note title"], main [data-route-focus]')
        const main = document.querySelector('main')
        if (target?.offsetWidth) target.focus()
        else main?.focus()
      }
    })
    return () => cancelAnimationFrame(frame)
  }, [pathname])

  useEffect(() => {
    async function createAndNavigate() {
      try {
        const note = await createNote()
        navigate(`/n/${note.id}`)
      } catch (error) {
        showError(errorMessage(error, 'Could not create note'), () => void createAndNavigate())
      }
    }

    const shortcut = createShortcuts()
    function handleKeyDown(event: KeyboardEvent) {
      const target = event.target
      const editable = target instanceof HTMLElement && (target.isContentEditable ||
        !!target.closest('input, textarea, select, [role="textbox"], [role="combobox"]'))
      const dialog = !!document.querySelector('[role="dialog"], [role="alertdialog"]')
      const action = shortcut(event, editable, dialog, performance.now())
      if (!action) return
      event.preventDefault()
      if (action === 'search') openPalette()
      else if (action === 'create') void createAndNavigate()
      else navigate(action)
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [navigate, openPalette])

  return (
    // DevFrames also binds Ctrl+K in capture. Opt this app surface out in dev only.
    <div className={`workspace flex h-svh w-full flex-col overflow-hidden @min-[48rem]:flex-row bg-background text-foreground ${import.meta.env.DEV ? 'shortcut-key-input' : ''}`}>
      <Sidebar tree={inbox.tree} pendingCount={inbox.state.items.length} />
      <main aria-label={pathname.startsWith('/n/') ? 'Note editor' : pathname.slice(1) || 'All notes'} tabIndex={-1} className="min-h-0 min-w-0 flex-1 overflow-hidden">
        <Routes>
          <Route path="/" element={<NotesRoute />} />
          <Route path="/n/:id" element={<NotesRoute />} />
          <Route path="/inbox" element={<InboxRoute inbox={inbox} />} />
          <Route path="/map" element={<MapRoute />} />
          <Route path="/eval" element={<EvalRoute />} />
          <Route path="*" element={<NotesRoute />} />
        </Routes>
      </main>
      <SearchPalette />
      <Toaster visibleToasts={1} richColors position="bottom-right" closeButton />
    </div>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <Shell />
    </BrowserRouter>
  )
}
