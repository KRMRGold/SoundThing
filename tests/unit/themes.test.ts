import { describe, expect, it } from "vitest";
import { appThemeCode, appThemes, isAppThemeId, normalizeTheme } from "../../src/themes";

describe("app theme registry", () => {
  it("has unique ids including original", () => {
    expect(new Set(appThemes.map(t => t.id)).size).toBe(appThemes.length);
    expect(isAppThemeId("original")).toBe(true);
    expect(isAppThemeId("some-user-theme")).toBe(false);
  });
  it("every app theme has a complete palette", () => {
    for (const theme of appThemes) expect(theme.colors).toEqual(normalizeTheme(theme.colors));
  });
  it("emits a paste-ready registry entry with only overrides", () => {
    const code = appThemeCode("My Cool Theme!", { ...normalizeTheme(undefined), canvas: "#010203" });
    expect(code).toBe('appTheme("my-cool-theme","My Cool Theme!",{canvas:"#010203"}),');
  });
});
