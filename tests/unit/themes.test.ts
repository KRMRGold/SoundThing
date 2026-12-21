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
    const theme = normalizeTheme({ tileDark: "#112233", tileLight: "#ddeeff", background: "grid", tiledCanvas: true });
    expect(theme.tileDark).toBe("#112233");
    expect(theme.tileLight).toBe("#ddeeff");
    // Tiles are a theme layer under the overlay, not an overlay mode:
    // Canvas tiled + Grid keeps both.
    expect(theme.background).toBe("grid");
    expect(theme.tiledCanvas).toBe(true);
    expect(normalizeTheme({ background: "dots", tiledCanvas: true }).tiledCanvas).toBe(true);
    expect(normalizeTheme({ background: "poles" }).tiledCanvas).toBe(false);
    // The old "tiles" overlay choice migrates to Canvas tiled + None
    // (just the tiles, as it looked before).
    const migrated = normalizeTheme({ background: "tiles" });
    expect(migrated.background).toBe("none");
    expect(migrated.tiledCanvas).toBe(true);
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

import { importPortableTheme, parsePortableTheme, parseThemeFile, portableTheme, serializePortableTheme, themeFileName, type ThemeState } from "../../src/themes";

describe("portable themes", () => {
  const colors = { ...normalizeTheme(undefined), canvas: "#123456", background: "poles" as const, tiledCanvas: true };
  it("round-trips through standalone JSON", () => {
    const text = serializePortableTheme("  Sunset  ", colors);
    const parsed = parseThemeFile(text);
    expect(parsed.name).toBe("Sunset");
    expect(parsed.colors).toEqual(colors);
    expect(themeFileName("Sunset Drive!")).toBe("sunset-drive.soundthing-theme.json");
  });
  it("fills missing colors with defaults and a deterministic background", () => {
    const parsed = parsePortableTheme({ format: "soundthing-theme", version: 1, name: "Sparse", colors: { canvas: "#010203" } });
    expect(parsed.colors.canvas).toBe("#010203");
    expect(parsed.colors.surface).toBe(normalizeTheme(undefined).surface);
    expect(parsed.colors.background).toBe("dots");
    expect(parsed.colors.tiledCanvas).toBe(false);
  });
  it("rejects malformed, unsupported and oversized theme files", () => {
    expect(() => parseThemeFile("not json")).toThrow("could not be read");
    expect(() => parseThemeFile("{}")).toThrow("not a SoundThing theme");
    expect(() => parsePortableTheme({ format: "soundthing-theme", version: 2, name: "X", colors: {} })).toThrow("unsupported version");
    expect(() => parsePortableTheme({ format: "soundthing-theme", version: 1, name: "X", colors: { canvas: "red" } })).toThrow("invalid canvas color");
    expect(() => parsePortableTheme({ format: "soundthing-theme", version: 1, name: "X", colors: { evil: "#000000" } })).toThrow("unsupported field");
    expect(() => parsePortableTheme({ format: "soundthing-theme", version: 1, name: "X", colors: {}, library: [] })).toThrow("unsupported field");
    expect(() => parseThemeFile(" ".repeat(70000))).toThrow("too large");
  });
  it("imports without overwriting duplicate names and activates the copy", () => {
    const state: ThemeState = { activeId: "original", colors: normalizeTheme(undefined),
      saved: [{ id: "a", name: "Sunset", colors: normalizeTheme(undefined) }] };
    const { state: next, item, renamed } = importPortableTheme(state, portableTheme("Sunset", colors));
    expect(renamed).toBe(true);
    expect(item.name).toBe("Sunset 2");
    expect(next.saved.map((entry) => entry.name)).toEqual(["Sunset", "Sunset 2"]);
    expect(next.activeId).toBe(item.id);
    expect(next.colors.canvas).toBe("#123456");
    // App theme names collide too.
    expect(importPortableTheme(state, portableTheme("Midnight", colors)).item.name).toBe("Midnight 2");
  });
});
