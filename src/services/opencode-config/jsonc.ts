export function stripJsonc(text: string): string {
  const parts: string[] = []
  let index = 0
  let quoted = false
  while (index < text.length) {
    const char = text.charAt(index)
    if (quoted) {
      if (char === "\\") {
        parts.push(text.slice(index, index + 2))
        index += 2
        continue
      }
      parts.push(char)
      index += 1
      if (char === '"') quoted = false
      continue
    }
    if (char === '"') {
      quoted = true
      parts.push(char)
      index += 1
      continue
    }
    index = skipComment(text, index, parts)
  }
  return dropTrailingCommas(parts.join(""))
}

function skipComment(text: string, index: number, parts: string[]): number {
  const char = text.charAt(index)
  const next = text.charAt(index + 1)
  if (char === "/" && next === "/") {
    let end = index
    while (end < text.length && text.charAt(end) !== "\n") end += 1
    return end
  }
  if (char === "/" && next === "*") {
    let end = index + 2
    while (end < text.length && !(text.charAt(end) === "*" && text.charAt(end + 1) === "/")) end += 1
    return end + 2
  }
  parts.push(char)
  return index + 1
}

function dropTrailingCommas(text: string): string {
  const parts: string[] = []
  let index = 0
  let quoted = false
  while (index < text.length) {
    const char = text.charAt(index)
    if (char === '"') quoted = !quoted
    if (!quoted && char === "," && closesNext(text, index)) {
      index += 1
      continue
    }
    parts.push(char)
    index += 1
  }
  return parts.join("")
}

function closesNext(text: string, index: number): boolean {
  let end = index + 1
  while (end < text.length && /\s/.test(text.charAt(end))) end += 1
  const next = text.charAt(end)
  return next === "}" || next === "]"
}
