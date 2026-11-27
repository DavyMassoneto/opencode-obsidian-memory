import { expect, test } from "vitest"

import { answeredByRequestedModel } from "#src/services"

test.each([
  ["a fixed request answered by the same fixed version", "jev-1.14.0", "jev-1.14.0", true],
  ["a fixed request answered by another fixed version", "jev-1.14.0", "jev-1.13.0", false],
  ["a fixed request answered without a version", "jev-1.14.0", "jev-latest", false],
  ["a fixed request answered by another family", "jev-1.14.0", "other-1.14.0", false],
  ["a symbolic request answered by a fixed version", "jev-latest", "jev-1.14.0", true],
  ["a symbolic request answered by another fixed version", "jev-latest", "jev-1.13.0", true],
  ["a symbolic request answered by another family", "jev-latest", "other-1.14.0", false],
  ["a name without a separator", "jev", "jev1", false],
])("%s", (_case, requested, reported, accepted) => {
  expect(answeredByRequestedModel(requested, reported)).toBe(accepted)
})
