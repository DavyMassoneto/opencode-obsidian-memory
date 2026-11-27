import { describe, expect, it } from "vitest"

import { checkDecision } from "#src/usecases"

const typesafe = { provider: "typesafe", model: "jev-1.14.0" } as const

describe("checkDecision", () => {
  it("names OpenCode when the classifier is missing from the catalog", async () => {
    const report = await checkDecision(
      typesafe,
      { hasClassifier: () => false, hasCredentials: async () => true },
      new AbortController().signal,
    )

    expect(report.status).toBe("model-missing")
    expect("problem" in report && report.problem).toBe("OpenCode has no typesafe jev-1.14.0 classifier model")
  })

  it("reports a classifier whose provider has no credentials", async () => {
    const report = await checkDecision(
      typesafe,
      { hasClassifier: () => true, hasCredentials: async () => false },
      new AbortController().signal,
    )

    expect(report.status).toBe("no-credentials")
    expect("problem" in report && report.problem).toBe("No API key for typesafe")
  })

  it("is ready when the catalog has the classifier and its key", async () => {
    const report = await checkDecision(
      typesafe,
      { hasClassifier: () => true, hasCredentials: async () => true },
      new AbortController().signal,
    )

    expect(report).toStrictEqual({
      provider: "typesafe",
      model: "jev-1.14.0",
      status: "ready",
      detail: "model and API key found",
    })
  })
})
