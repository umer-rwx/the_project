import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import type { TagSuggestion } from '@/engine/api'
import { SuggestionWhy } from './SuggestionWhy'

vi.mock('@/db/hooks', () => ({
  useNotes: () => [{ id: 'a', title: 'Lab notes' }, { id: 'b', title: 'Unrelated' }],
}))

// Render the portal contents inline for server-side markup assertions.
vi.mock('radix-ui', () => {
  const inline = ({ children }: { children: React.ReactNode }) => children
  return { Popover: { Root: inline, Trigger: inline, Portal: inline, Content: inline } }
})

function render(kind: TagSuggestion['kind'], neighbourIds: string[]) {
  const reasons = kind === 'new' ? { centroid: 0, vote: 0, neighbourIds }
    : { centroid: 0.816, vote: 0.35, neighbourIds }
  return renderToStaticMarkup(
    <SuggestionWhy item={{ kind, name: 'lab', score: 0.58, band: 'plain', reasons }} />,
  )
}

it('shows only resolved supporting titles for an existing tag', () => {
  const html = render('existing', ['missing', 'a'])
  expect(html).toContain('Why #lab?')
  expect(html).toContain('<li>Lab notes</li>')
  expect(html).not.toContain('Unrelated')
})

it('describes learned similarity cautiously when evidence is absent or unavailable', () => {
  for (const ids of [[], ['missing']]) {
    const html = render('existing', ids)
    expect(html).toContain('may be similar to the pattern learned')
    expect(html).not.toContain('<ul')
  }
})

it('keeps both original metrics and their interpretation inside a closed disclosure', () => {
  const html = render('existing', ['a'])
  const details = html.match(/<details[^>]*>.*?<\/details>/)?.[0]
  expect(details).toBeDefined()
  expect(details).not.toMatch(/<details[^>]* open/)
  expect(details).toContain('Technical details</summary>')
  expect(details).toContain('Centroid similarity</dt><dd>82%')
  expect(details).toContain('Neighbour vote share</dt><dd>35%')
  expect(details).toContain('Neither gives the probability')
})

it('explains new terms and discloses title weighting without placeholder scores', () => {
  const html = render('new', [])
  expect(html).toContain('stand out in this note')
  expect(html).toMatch(/<details[^>]*>.*Technical details.*TF-IDF.*title get extra weight/)
  expect(html).not.toMatch(/Centroid|Neighbour|0%/)
})
