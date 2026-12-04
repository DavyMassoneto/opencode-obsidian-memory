import { describe, expect, it } from "vitest"

import { type LedgerObservation, renderCompactionSummary } from "#src/domain"
import { observation } from "#test-helpers"

function sectionOf(summary: string, heading: string): string {
  const start = summary.indexOf(`\n${heading}\n`)
  if (start < 0) return ""
  const body = summary.slice(start + heading.length + 2)
  const next = body.indexOf("\n## ")
  if (next < 0) return body
  return body.slice(0, next)
}

describe("tool provenance", () => {
  const read: LedgerObservation = {
    ...observation("2026-10-26T13:41:00", "cleanup reduced entries from 213 to 122."),
    origin: "unverified",
    category: "verification",
    sourceId: "t2",
    sourceIndex: 3,
    quote: "cleanup: 213 -> 122",
    evidence: "cleanup: 213 -> 122",
    provenance: "tool",
  }

  it("credits a grounded tool fact to the tool instead of calling its origin unverified", () => {
    const summary = renderCompactionSummary({
      journey: "",
      map: "",
      observations: [read],
      corrections: [],
    })

    const work = sectionOf(summary, "## Work state")
    expect(work).toContain("[as returned by a tool] cleanup: 213 -> 122")
    expect(work).not.toContain("[origin unverified]")
    expect(work).toContain("observer note, not certified: cleanup reduced entries from 213 to 122.")
  })

  it("keeps the observer's factual description alongside a partial literal excerpt", () => {
    const artifacts: LedgerObservation = {
      ...observation(
        "2026-10-26T13:42:00",
        "api version 1.4.0; web version 2.7.0-rc.1; artifact name bundle-alpha.tgz",
      ),
      origin: "unverified",
      category: "artifact",
      sourceId: "t2",
      sourceIndex: 3,
      quote: "1.4.0",
      evidence: "api version: 1.4.0",
      provenance: "tool",
    }

    const summary = renderCompactionSummary({
      journey: "",
      map: "",
      observations: [artifacts],
      corrections: [],
    })

    const section = sectionOf(summary, "## Artifacts")
    expect(section).toContain("[as returned by a tool] api version: 1.4.0")
    expect(section).toContain("observer note, not certified:")
    expect(section).toContain("web version 2.7.0-rc.1")
    expect(section).toContain("bundle-alpha.tgz")
  })

  it("records what a completed read returned even when the observer filed the result only as an artifact", () => {
    const evidence = 'read "after-check.txt": Before: 315; After: 207'
    const result: LedgerObservation = {
      ...read,
      category: "artifact",
      content: "The observer inferred that an audit was performed.",
      evidence,
    }
    const other = { ...result, id: "2026-10-26T13:41:01", content: "The observer also described a second audit." }
    const summary = renderCompactionSummary({ journey: "", map: "", observations: [result, other], corrections: [] })

    const work = sectionOf(summary, "## Work state")
    expect(work.split(`[as returned by a tool] ${evidence}`)).toHaveLength(2)
    expect(work).not.toContain("audit was performed")
    expect(work).not.toContain("second audit")
    expect(sectionOf(summary, "## Artifacts")).toContain(evidence)
    expect(sectionOf(summary, "## Instructions")).toBe("")
    expect(summary).toContain("- Work state:")
  })

  it("keeps the literal tool output separate from the observer note after its authorship is rectified", () => {
    const corrected: LedgerObservation = {
      ...read,
      origin: "material",
      evidence: 'read "audit.txt": Before: 213 | After: 122',
      content: "The report described a completed cleanup; it was not a request.",
    }

    const summary = renderCompactionSummary({
      journey: "",
      map: "",
      observations: [corrected],
      corrections: [],
    })

    const work = sectionOf(summary, "## Work state")
    expect(work).toContain('[as returned by a tool] read "audit.txt": Before: 213 | After: 122')
    expect(work).toContain("[not said by the user] The report described a completed cleanup; it was not a request.")
    expect(work).not.toContain("[as returned by a tool] The report described")
    expect(sectionOf(summary, "## Instructions")).toBe("")
  })
})
