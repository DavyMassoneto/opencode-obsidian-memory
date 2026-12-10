import { describe, expect, it } from "vitest";
import { containingProject, parseConfig, setupConfig } from "../../src/domain/config.ts";

describe("configuration boundaries", () => {
  it("matches complete path components and selects the most specific project", () => {
    const config = setupConfig("/vault/global", { provider: "p", id: "m" }, { provider: "p", id: "m" });
    config.projects = [
      { name: "store", folder: "/projects/store", vault: "/vault/store" },
      { name: "admin", folder: "/projects/store/admin", vault: "/vault/admin" },
    ];
    expect(containingProject(config, "/projects/stores", "linux")).toBeUndefined();
    expect(containingProject(config, "/projects/store/admin/src", "linux")?.name).toBe("admin");
    expect(containingProject(config, "/PROJECTS/STORE/", "darwin")?.name).toBe("store");
    expect(containingProject(config, "/PROJECTS/STORE/", "linux")).toBeUndefined();
  });

  it("matches Windows separators and case without confusing adjacent names", () => {
    const config = setupConfig("C:/vault/global", { provider: "p", id: "m" }, { provider: "p", id: "m" });
    config.projects = [{ name: "store", folder: "D:/Projects/Store", vault: "C:/vault/store" }];
    expect(containingProject(config, "d:\\projects\\STORE\\src", "win32")?.name).toBe("store");
    expect(containingProject(config, "D:/Projects/Stores", "win32")).toBeUndefined();
  });

  it("rejects overlapping vaults and private configuration inside a vault", () => {
    const config = setupConfig("/vault/global", { provider: "p", id: "m" }, { provider: "p", id: "m" });
    config.projects = [{ name: "store", folder: "/projects/store", vault: "/vault/global/nested" }];
    expect(() => parseConfig(config, "linux", "/private/memory")).toThrow("overlap");
    config.projects = [];
    expect(() => parseConfig(config, "linux", "/vault/global/private")).toThrow("outside");
  });

  it("rejects duplicate names and folders using platform comparison", () => {
    const config = setupConfig("/vault/global", { provider: "p", id: "m" }, { provider: "p", id: "m" });
    config.projects = [
      { name: "Store", folder: "/projects/store", vault: "/vault/store" },
      { name: "store", folder: "/projects/other", vault: "/vault/other" },
    ];
    expect(() => parseConfig(config, "linux", "/private/memory")).toThrow("name");
    config.projects[1] = { name: "Other", folder: "/PROJECTS/STORE/", vault: "/vault/other" };
    expect(() => parseConfig(config, "darwin", "/private/memory")).toThrow("folder");
  });

  it.each([
    "http://localhost:8000/v1/systemone",
    "https://example.com/v1/systemone",
    "http://127.0.0.1:8000/wrong",
    "http://user:pass@127.0.0.1/v1/systemone",
    "http://127.0.0.1/v1/systemone?secret=x",
  ])("rejects a nonlocal or ambiguous Laya endpoint %s", (endpoint) => {
    const config = setupConfig("/vault/global", { provider: "p", id: "m" }, { provider: "p", id: "m" });
    config.decisionModel = { provider: "laya", endpoint, model: "multilingual", maxTokens: 8192, headMaxTokens: 192 };
    expect(() => parseConfig(config, "linux", "/private/memory")).toThrow();
  });

  it("rejects Laya head sizes that leave no room for the source", () => {
    const config = setupConfig("/vault/global", { provider: "p", id: "m" }, { provider: "p", id: "m" });
    config.decisionModel = {
      provider: "laya", endpoint: "http://127.0.0.1/v1/systemone",
      model: "multilingual", maxTokens: 192, headMaxTokens: 192,
    };
    expect(() => parseConfig(config, "linux", "/private/memory")).toThrow();
  });

  it("migrates capture and missing consolidator without mutating the supplied document", () => {
    const current = setupConfig("/vault/global", { provider: "p", id: "m" }, { provider: "p", id: "m" });
    const { observer, consolidator, compaction, ...rest } = current;
    const old = { ...rest, capture: { model: observer.model } };
    const migrated = parseConfig(old, "linux", "/private/memory");
    expect(migrated.observer).toEqual(observer);
    expect(migrated.consolidator).toEqual(consolidator);
    expect(migrated.compaction).toEqual(compaction);
    expect(old).not.toHaveProperty("observer");
    expect(parseConfig({ ...rest, observer, compaction }, "linux", "/private/memory").consolidator).toEqual(consolidator);
  });

  it("ignores only the two documented retired settings", () => {
    const current = setupConfig("/vault/global", { provider: "p", id: "m" }, { provider: "p", id: "m" });
    const legacy = {
      ...current, limits: { ...current.limits, maxNotesPerFolder: 20 },
      compaction: { ...current.compaction, atContextTokens: 30000 },
    };
    expect(parseConfig(legacy, "linux", "/private/memory")).toEqual(current);
    expect(() => parseConfig({ ...current, apiKey: "not-a-real-key" }, "linux", "/private/memory")).toThrow();
    expect(() => parseConfig({ ...current, observer: { ...current.observer, unknown: true } }, "linux", "/private/memory")).toThrow();
  });
});
