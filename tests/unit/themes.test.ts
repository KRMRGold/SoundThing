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
  it("tile colors and canvas background are part of the theme", () => {
    const theme = normalizeTheme({ tileDark: "#112233", tileLight: "#ddeeff", background: "tiles" });
    expect(theme.tileDark).toBe("#112233");
    expect(theme.tileLight).toBe("#ddeeff");
    expect(theme.background).toBe("tiles");
    // Themes saved before tile colors existed get the default checker.
    const old = normalizeTheme({ canvas: "#010203" });
    expect(old.tileDark).toMatch(/^#[0-9a-f]{6}$/);
    expect(old.tileLight).toMatch(/^#[0-9a-f]{6}$/);
    expect(normalizeTheme({ background: "bogus" }).background).not.toBe("bogus");
  });
  it("emits a paste-ready registry entry with only overrides", () => {
    const code = appThemeCode("My Cool Theme!", { ...normalizeTheme(undefined), canvas: "#010203" });
    expect(code).toBe('appTheme("my-cool-theme","My Cool Theme!",{canvas:"#010203"}),');
  });
});
