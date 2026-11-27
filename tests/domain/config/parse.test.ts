import { expect, test } from "vitest"

import { aConfig, configTextWithLimits, parseConfig } from "#test-helpers"

test("reads a complete config", () => {
  expect(parseConfig(JSON.stringify(aConfig()))).toEqual({ succeeded: true, output: aConfig() })
})

test.each([20, 0, "obsolete", null])(
  "drops the retired folder setting with value %j while preserving every other value",
  (value) => {
    const config = { ...aConfig(), limits: { maxBodyChars: 777, maxStatementChars: 77 } }
    const text = JSON.stringify({ ...config, limits: { ...config.limits, maxNotesPerFolder: value } })

    expect(parseConfig(text)).toEqual({ succeeded: true, output: config })
  },
)

test("accepts a config with no retired folder setting", () => {
  const config = { ...aConfig(), limits: { maxBodyChars: 777, maxStatementChars: 77 } }

  expect(parseConfig(JSON.stringify(config))).toEqual({ succeeded: true, output: config })
})

test("accepts a config with no projects yet", () => {
  const config = { ...aConfig(), projects: [] }

  expect(parseConfig(JSON.stringify(config))).toEqual({ succeeded: true, output: config })
})

test("refuses text that is not JSON", () => {
  expect(parseConfig("{ global: ")).toEqual({
    succeeded: false,
    problems: [expect.stringMatching(/^config: not valid JSON/)],
  })
})

test("refuses a config without limits, since every value must be written in the file", () => {
  const { limits: _limits, ...withoutLimits } = aConfig()

  expect(parseConfig(JSON.stringify(withoutLimits))).toEqual({
    succeeded: false,
    problems: [expect.stringMatching(/^config: .*limits/)],
  })
})

test("names a nested field with its full path", () => {
  expect(parseConfig(configTextWithLimits({ maxBodyChars: "mil", maxStatementChars: 100 }))).toEqual({
    succeeded: false,
    problems: [expect.stringMatching(/^limits\.maxBodyChars: /)],
  })
})

test.each([
  ["zero", 0],
  ["negative", -5],
  ["fractional", 10.5],
])("refuses a %s limit", (_case, value) => {
  expect(parseConfig(configTextWithLimits({ maxBodyChars: value, maxStatementChars: 100 }))).toEqual({
    succeeded: false,
    problems: [expect.stringMatching(/^limits\.maxBodyChars: /)],
  })
})

test("refuses an empty vault path", () => {
  expect(parseConfig(JSON.stringify({ ...aConfig(), global: { vault: "" } }))).toEqual({
    succeeded: false,
    problems: [expect.stringMatching(/^global\.vault: /)],
  })
})

test("refuses a field that is not in the format", () => {
  expect(parseConfig(JSON.stringify({ ...aConfig(), theme: "dark" }))).toEqual({
    succeeded: false,
    problems: ["theme: not a known field"],
  })
})

test("names an unknown nested field with its full path", () => {
  expect(parseConfig(configTextWithLimits({ maxBodyChars: 1000, maxStatementChars: 100, maxTags: 3 }))).toEqual({
    succeeded: false,
    problems: ["limits.maxTags: not a known field"],
  })
})

test("lists every problem at once", () => {
  const config = { ...aConfig(), global: { vault: "" }, limits: { maxBodyChars: 0, maxStatementChars: 100 } }
  const result = parseConfig(JSON.stringify(config))

  expect(result).toEqual({
    succeeded: false,
    problems: expect.arrayContaining([expect.stringMatching(/^global\.vault: /), expect.stringMatching(/^limits\./)]),
  })
})

test("strict settings report every independent missing, wrong and unknown nested field", () => {
  const result = parseConfig(
    JSON.stringify({
      ...aConfig(),
      observer: { model: { provider: "", apiKey: "secret" }, thinking: "extreme", extra: 1 },
      memoryAgent: { model: { id: false }, extra: 1 },
      context: { budgetChars: 0, extra: 1 },
      limits: { maxBodyChars: 0, maxStatementChars: -1 },
    }),
  )
  expect(result.succeeded).toBe(false)
  if (result.succeeded) throw new Error("invalid config accepted")
  for (const field of [
    "observer.model.provider",
    "observer.model: must have required properties id",
    "observer.model.apiKey",
    "observer.thinking",
    "observer.extra",
    "memoryAgent.model: must have required properties provider",
    "memoryAgent.model.id",
    "memoryAgent.extra",
    "context.budgetChars",
    "context.extra",
    "limits.maxBodyChars",
    "limits.maxStatementChars",
  ]) {
    expect(result.problems.join(" ")).toContain(field)
  }
  expect(result).not.toHaveProperty("output")
})

test("every unknown field and damaged project is named beyond the schema library error cap", () => {
  const projects = Array.from({ length: 30 }, () => ({ name: 1, folder: 2, vault: 3, secret: "discard" }))
  const result = parseConfig(JSON.stringify({ ...aConfig(), projects }))
  if (result.succeeded) throw new Error("damaged projects accepted")
  expect(result.problems).toHaveLength(120)
  for (let index = 0; index < projects.length; index++) {
    for (const key of ["name", "folder", "vault", "secret"]) {
      expect(result.problems.join(" ")).toContain(`projects.${index}.${key}`)
    }
  }
  expect(result.problems.join(" ")).not.toContain("discard")
})

test("closed choices name the accepted values rather than an opaque union failure", () => {
  const result = parseConfig(
    JSON.stringify({
      ...aConfig(),
      embeddings: { provider: "other", model: "other" },
    }),
  )
  if (result.succeeded) throw new Error("unsupported choices accepted")
  expect(result.problems).toContain("embeddings.provider: must be one of local, openai, google")
  expect(result.problems).toContain(
    "embeddings.model: must be one of Xenova/multilingual-e5-small, text-embedding-3-small, gemini-embedding-001",
  )
})

test.each([null, false, 42, [], "text"])("refuses a malformed root %j without a partial output", (root) => {
  expect(parseConfig(JSON.stringify(root))).toEqual({ succeeded: false, problems: ["config: must be object"] })
})

test("a config without observer or compaction names each missing key", () => {
  const { observer: _observer, compaction: _compaction, ...without } = aConfig()

  expect(parseConfig(JSON.stringify(without))).toEqual({
    succeeded: false,
    problems: ["config: must have required properties observer", "config: must have required properties compaction"],
  })
  expect(parseConfig(JSON.stringify({ ...without, observer: {}, compaction: {} }))).toEqual({
    succeeded: false,
    problems: [
      "observer: must have required properties model",
      "observer: must have required properties thinking",
      "observer: must have required properties chunkTokens",
      "observer: must have required properties concurrency",
      "compaction: must have required properties atContextTokens",
      "compaction: must have required properties mapTokens",
    ],
  })
})

test.each(["extreme", "", "LOW"])("a thinking level outside pi's list is refused: %j", (thinking) => {
  const config = aConfig()

  expect(parseConfig(JSON.stringify({ ...config, observer: { ...config.observer, thinking } }))).toEqual({
    succeeded: false,
    problems: ["observer.thinking: must be one of off, minimal, low, medium, high, xhigh, max"],
  })
})

test.each(["extreme", "", "LOW"])("a consolidator with a wrong thinking level is refused: %j", (thinking) => {
  const config = aConfig()

  expect(parseConfig(JSON.stringify({ ...config, consolidator: { ...config.consolidator, thinking } }))).toEqual({
    succeeded: false,
    problems: ["consolidator.thinking: must be one of off, minimal, low, medium, high, xhigh, max"],
  })
})

test("a consolidator names each missing field and each unknown one", () => {
  expect(parseConfig(JSON.stringify({ ...aConfig(), consolidator: { extra: 1 } }))).toEqual({
    succeeded: false,
    problems: [
      "consolidator.extra: not a known field",
      "consolidator: must have required properties model",
      "consolidator: must have required properties thinking",
      "consolidator: must have required properties atPoolTokens",
      "consolidator: must have required properties poolTargetTokens",
      "consolidator: must have required properties journeyTokens",
    ],
  })
})

test.each(["off", "minimal", "low", "medium", "high", "xhigh", "max"] as const)(
  "the thinking level %s is accepted",
  (thinking) => {
    const config = { ...aConfig(), observer: { ...aConfig().observer, thinking } }

    expect(parseConfig(JSON.stringify(config))).toEqual({ succeeded: true, output: config })
  },
)
