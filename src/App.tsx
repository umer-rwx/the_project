import { useProposals } from './ui/lib/useProposals'
import { useEffect } from 'react'
import { BrowserRouter, Route, Routes, useNavigate } from 'react-router-dom'
import { Toaster } from 'sonner'
import { SearchPalette } from './ui/components/SearchPalette'
import { Sidebar } from './ui/components/Sidebar'
import { createNote, errorMessage, showError } from './ui/lib/actions'
import { EditorRoute } from './ui/routes/EditorRoute'
import { EvalRoute } from './ui/routes/EvalRoute'
import { InboxRoute } from './ui/routes/InboxRoute'
import { MapRoute } from './ui/routes/MapRoute'
import { NotesRoute } from './ui/routes/NotesRoute'
import { useUiStore } from './ui/store'

function Shell() {
  const inbox = useProposals()
  const navigate = useNavigate()
  const openPalette = useUiStore((state) => state.openPalette)

  useEffect(() => {
    async function createAndNavigate() {
      try {
        const note = await createNote()
        navigate(`/n/${note.id}`)
      } catch (error) {
        showError(errorMessage(error, 'Could not create note'), () => void createAndNavigate())
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || event.altKey) return
      const key = event.key.toLowerCase()
      if (key === 'k') {
        event.preventDefault()
        openPalette()
      } else if (key === 'n') {
        event.preventDefault()
        void createAndNavigate()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [navigate, openPalette])

  return (
    <div className="flex h-svh w-full overflow-hidden bg-background text-foreground">
      <Sidebar pendingCount={inbox.state.items.length} />
      <main className="min-w-0 flex-1 overflow-hidden">
        <Routes>
          <Route path="/" element={<NotesRoute />} />
          <Route path="/n/:id" element={<EditorRoute />} />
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
