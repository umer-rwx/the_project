// Only keyword snippets contain engine-generated highlight delimiters.
// React escapes every text segment, including decoded literal note markup.
export function SearchSnippet({ text, keyword }: { text: string; keyword: boolean }) {
  if (!keyword) return <>{text}</>
  let depth = 0
  const nodes = []
  for (const part of text.split(/(<\/?mark>)/)) {
    if (part === '<mark>') depth++
    else if (part === '</mark>') depth = Math.max(0, depth - 1)
    else if (part) {
      const value = part.replaceAll('&lt;', '<').replaceAll('&gt;', '>')
        .replaceAll('&quot;', '"').replaceAll('&amp;', '&')
      nodes.push(depth ? <mark key={nodes.length}>{value}</mark> : value)
    }
  }
  return <>{nodes}</>
}
