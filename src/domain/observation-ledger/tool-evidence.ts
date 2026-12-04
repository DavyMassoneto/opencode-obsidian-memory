import { EXCERPT_CHARS, EXCERPT_FIELDS, FIELD_SEPARATOR } from "./constants.ts"
import { containsUserQuote, spacedEvenly } from "./user-messages.ts"

function fieldBody(line: string): string {
  return line.replace(/^\s*\d+\s*:\s*/, "")
}

function isInventoryLine(line: string): boolean {
  if (line.length === 0 || line.length > 120) return false
  const body = fieldBody(line)
  const separator = body.indexOf(": ")
  if (separator <= 0) return false
  const key = body.slice(0, separator).trim()
  const value = body.slice(separator + 2).trim()
  if (key.length === 0 || key.length > 60 || value.length === 0) return false
  return /\p{L}/u.test(key)
}

function differsOnlyByDigits(left: string, right: string): boolean {
  return left.replace(/\d+/g, "#") === right.replace(/\d+/g, "#")
}

function repeatsAt(lines: string[], index: number, step: number): boolean {
  const line = lines[index]
  const neighbor = lines[index + step]
  if (typeof line !== "string" || typeof neighbor !== "string") return false
  if (!isInventoryLine(line) || !isInventoryLine(neighbor)) return false
  return differsOnlyByDigits(line, neighbor)
}

function* neighboringFields(lines: string[], citedIndex: number, citedLine: string, step: number): Generator<string> {
  for (let distance = 1; distance < EXCERPT_FIELDS; distance++) {
    const index = citedIndex + distance * step
    const line = lines[index]
    if (typeof line !== "string" || !isInventoryLine(line)) return
    if (differsOnlyByDigits(line, citedLine) || repeatsAt(lines, index, step)) return
    yield line
  }
}

function includeNeighbors(
  neighbors: Iterable<string>,
  chosen: string[],
  seen: Set<string>,
  placement: "before" | "after",
): void {
  for (const line of neighbors) {
    if (chosen.length >= EXCERPT_FIELDS) return
    if (seen.has(line)) continue
    if (chosen.join(FIELD_SEPARATOR).length + FIELD_SEPARATOR.length + line.length > EXCERPT_CHARS) return
    seen.add(line)
    if (placement === "before") chosen.unshift(line)
    else chosen.push(line)
  }
}

export function inventoryExcerpt(text: string, quote: string): string {
  const citedQuote = spacedEvenly(quote)
  if (!citedQuote || citedQuote.length > EXCERPT_CHARS || !containsUserQuote(text, citedQuote)) return ""
  const lines = text.split("\n").map((line) => spacedEvenly(line))
  const cited = lines.findIndex((line) => line.includes(citedQuote))
  if (cited < 0) return citedQuote
  const citedLine = lines[cited]
  if (typeof citedLine !== "string" || citedLine.length > EXCERPT_CHARS) return ""
  if (!isInventoryLine(citedLine)) return citedLine
  const chosen = [citedLine]
  const seen = new Set<string>([citedLine])
  includeNeighbors(neighboringFields(lines, cited, citedLine, 1), chosen, seen, "after")
  includeNeighbors(neighboringFields(lines, cited, citedLine, -1), chosen, seen, "before")
  return chosen.join(FIELD_SEPARATOR)
}
