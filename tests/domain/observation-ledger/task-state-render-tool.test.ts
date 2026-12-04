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

  it("does not let the tool provenance override an explicit rectification", () => {
    const corrected: LedgerObservation = { ...read, origin: "material" }

    const summary = renderCompactionSummary({
      journey: "",
      map: "",
      observations: [corrected],
      corrections: [],
    })

    const work = sectionOf(summary, "## Work state")
    expect(work).toContain("[not said by the user] cleanup reduced entries from 213 to 122.")
    expect(summary).not.toContain("[as returned by a tool]")
  })
})
