import { defaultAppearance } from "./appearanceDefaults";

export const themeColors = [
  ["canvas","Canvas"], ["surface","Card surface"], ["panel","Control surface"], ["text","Text"], ["muted","Muted text"],
  ["border","Border"], ["grid","Grid / dots"], ["tileDark","Tile dark"], ["tileLight","Tile light"], ["accent","Sound accent"], ["effect","Effect accent"], ["modulation","Modulation accent"],
  ["waveformColor","Waveform color"], ["waveformBackground","Waveform background"], ["knobLight","Knob gradient light"], ["knobDark","Knob gradient dark"],
  ["faderColor","Fader color"], ["sliderFill","Slider active fill"], ["sliderTrack","Slider track"], ["sliderHandle","Slider handle"],
  ["audioWire","Audio wire"], ["modulationWire","Modulation wire"], ["syncWire","Sync wire"], ["sidechainWire","Sidechain wire"], ["selectedCard","Selected card color"]
] as const;
export type ThemeColor = typeof themeColors[number][0];
// The overlay drawn over the canvas: grid lines, dots, poles, or nothing.
// Tiles are NOT an overlay mode — they are a theme layer underneath it
// (tiledCanvas below): Canvas vs Canvas tiled, with grid/dots/poles drawn
// over the checker, or None for just the tiles.
export type CanvasBackground = "dots" | "grid" | "poles" | "none";
export const canvasBackgrounds: CanvasBackground[] = ["dots","grid","poles","none"];
export type Theme = Record<ThemeColor,string> & { gradient:boolean; knobGradient:boolean; background:CanvasBackground; tiledCanvas:boolean };
// Themes saved before the background became part of the theme inherit the
// workspace's legacy background choice instead of snapping back to dots.
// A legacy "tiles" choice migrates to Canvas tiled + None overlay (just
// the tiles, as it looked before).
function legacyCanvasChoice(): { background:CanvasBackground; tiledCanvas:boolean } {
  try { const saved = localStorage.getItem("soundthing-canvas-background");
    if (saved === "tiles") return { background:"none", tiledCanvas:true };
    return { background: canvasBackgrounds.includes(saved as CanvasBackground) ? saved as CanvasBackground : "dots", tiledCanvas:false };
  } catch { return { background:"dots", tiledCanvas:false }; }
}
export function legacyCanvasBackground(): CanvasBackground { return legacyCanvasChoice().background; }
export type SavedTheme = { id:string; name:string; colors:Theme };
export type ThemeState = { activeId:string; colors:Theme; saved:SavedTheme[] };
export const themeStorageKey = "soundthing-themes-v1";
export const themeEvent = "soundthing-theme-change";
export function normalizeTheme(value:unknown):Theme {
  const colors = Object.fromEntries(themeColors.map(([key])=>[key,defaultAppearance[key]])) as Record<ThemeColor,string>;
  const legacy = legacyCanvasChoice();
  const result:Theme = {...colors,gradient:defaultAppearance.gradient,knobGradient:defaultAppearance.knobGradient,background:legacy.background,tiledCanvas:legacy.tiledCanvas};
  if(value && typeof value==="object") {
    const source=value as Record<string,unknown>;
    for(const [key] of themeColors) if(typeof source[key]==="string" && /^#[0-9a-f]{6}$/i.test(source[key] as string)) result[key]=source[key] as string;
    for(const key of ["gradient","knobGradient"] as const) if(typeof source[key]==="boolean") result[key]=source[key] as boolean;
    // An explicit overlay means the theme predates tiledCanvas (or carries
    // it below): start untiled instead of inheriting the legacy choice.
    // The old "tiles" overlay migrates to Canvas tiled + None.
    if(source.background==="tiles") { result.background="none"; result.tiledCanvas=true; }
    else if(canvasBackgrounds.includes(source.background as CanvasBackground)) { result.background=source.background as CanvasBackground; result.tiledCanvas=false; }
    if(typeof source.tiledCanvas==="boolean") result.tiledCanvas=source.tiledCanvas;
  }
  return result;
}

// App themes ship with SoundThing. To add one: append an entry here with a
// unique id, a name, and any color overrides (omitted colors inherit the
// Original palette). User themes saved in Settings are separate: they live
// in localStorage under themeStorageKey and never modify this registry.
// The Settings editor's "Copy as app theme code" emits an entry in this shape.
export type AppTheme = { id:string; name:string; colors:Theme };
function appTheme(id:string,name:string,overrides:Partial<Theme>):AppTheme {
  return {id,name,colors:normalizeTheme({...defaultAppearance,...overrides})};
}
export const appThemes:AppTheme[] = [
  appTheme("original","Original",{}),
  appTheme("midnight","Midnight",{canvas:"#0b0e17",surface:"#161c2c",panel:"#101524",text:"#e6ecf7",muted:"#93a3bd",border:"#2c3a58",grid:"#3d4f78",accent:"#8fb7ff",effect:"#8fe3c0",modulation:"#c3a6ff",waveformColor:"#9cc4ff",waveformBackground:"#0d1220",knobLight:"#33415e",knobDark:"#1a2236",faderColor:"#8fe3c0",sliderFill:"#8fb7ff",sliderTrack:"#2c3a58",sliderHandle:"#dbe8ff",audioWire:"#8fe3c0",modulationWire:"#c3a6ff",syncWire:"#ffd28f",sidechainWire:"#ff9d8f",selectedCard:"#8fb7ff",tileDark:"#0d1220",tileLight:"#aebbd2"}),
  appTheme("forest","Forest",{canvas:"#101410",surface:"#1d2620",panel:"#151c17",text:"#e8f0e4",muted:"#9db09a",border:"#3a4a3c",grid:"#4a5f4c",accent:"#d8b36a",effect:"#9fd8a8",modulation:"#8fc7c0",waveformColor:"#cfe3a0",waveformBackground:"#121a13",knobLight:"#3d4f3a",knobDark:"#222e24",faderColor:"#b7e3a8",sliderFill:"#9fd8a8",sliderTrack:"#33473a",sliderHandle:"#e2f5d8",audioWire:"#9fd8a8",modulationWire:"#8fc7c0",syncWire:"#d8b36a",sidechainWire:"#e08f6a",selectedCard:"#d8b36a",tileDark:"#10160f",tileLight:"#b7c4ae"}),
  appTheme("paper","Paper",{canvas:"#e8e2d4",surface:"#f7f2e7",panel:"#efe8d8",text:"#2b2620",muted:"#6f6455",border:"#c9bda6",grid:"#b3a284",accent:"#b05c2a",effect:"#3f7d4e",modulation:"#3a6ea5",waveformColor:"#b05c2a",waveformBackground:"#efe8d8",knobLight:"#d8cdb6",knobDark:"#a89a7e",faderColor:"#3f7d4e",sliderFill:"#3a6ea5",sliderTrack:"#c9bda6",sliderHandle:"#2b2620",audioWire:"#3f7d4e",modulationWire:"#3a6ea5",syncWire:"#8a5aa0",sidechainWire:"#c0392b",selectedCard:"#b05c2a",tileDark:"#cbbfa5",tileLight:"#fffaf0",gradient:false}),
  appTheme("redpurple","redpurple",{canvas:"#353154",surface:"#ff0505",panel:"#171d27",text:"#edeff2",muted:"#eceff4",border:"#424d61",grid:"#eeff00",tileDark:"#10131b",tileLight:"#aebbd2",accent:"#94b9f2",effect:"#91d5b8",modulation:"#c4acf0",waveformColor:"#f7f1ed",faderColor:"#6bb896",knobGradient:false}),
];
export const isAppThemeId = (id:string) => appThemes.some(theme=>theme.id===id);
export function appThemeCode(name:string,colors:Theme):string {
  const clean=name.trim().slice(0,80)||"My theme";
  const id=clean.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"")||"my-theme";
  const original=normalizeTheme(undefined);
  const overrides=Object.entries(colors).filter(([key,value])=>original[key as keyof Theme]!==value);
  const body=overrides.map(([key,value])=>`${key}:${JSON.stringify(value)}`).join(",");
  return `appTheme(${JSON.stringify(id)},${JSON.stringify(clean)},{${body}}),`;
}
export function readThemes():ThemeState {
  const fallback:ThemeState={activeId:"original",colors:normalizeTheme(undefined),saved:[]};
  try {
    const raw=JSON.parse(localStorage.getItem(themeStorageKey)??"null");
    if(!raw || typeof raw!=="object") return fallback;
    const saved:SavedTheme[]=Array.isArray(raw.saved)?raw.saved.filter((s:SavedTheme)=>s && typeof s.id==="string" && !isAppThemeId(s.id) && typeof s.name==="string").slice(0,100).map((s:SavedTheme)=>({id:s.id,name:s.name.slice(0,80),colors:normalizeTheme(s.colors)})):[];
    return {activeId:isAppThemeId(raw.activeId)||saved.some(s=>s.id===raw.activeId)?raw.activeId:"custom",colors:normalizeTheme(raw.colors),saved};
  } catch {return fallback;}
}
export function applyTheme(root:HTMLElement,theme:Theme) {
  for(const [key] of themeColors) root.style.setProperty("--design-"+key,theme[key]);
  root.style.setProperty("--design-cardBackground",theme.gradient?"linear-gradient(145deg,var(--design-surface),var(--design-panel))":"var(--design-surface)");
  root.style.setProperty("--design-knobBackground",theme.knobGradient?"radial-gradient(circle at 38% 33%,var(--design-knobLight),var(--design-knobDark) 72%)":"var(--design-knobDark)");
}
export function writeThemes(state:ThemeState) {
  localStorage.setItem(themeStorageKey,JSON.stringify(state));
  window.dispatchEvent(new Event(themeEvent));
}
export function saveTheme(state:ThemeState,name:string,colors:Theme):SavedTheme {
  const clean=name.trim().slice(0,80);
  if(!clean) throw new Error("Enter a theme name.");
  if(state.saved.length>=100) throw new Error("Theme limit reached.");
  const item={id:crypto.randomUUID(),name:clean,colors:normalizeTheme(colors)};
  writeThemes({...state,saved:[...state.saved,item]});
  return item;
}
// Portable themes: a standalone JSON file for backup/sharing, and the same
// snapshot embedded in a saved project. The snapshot is independent of any
// local theme id, so it survives the local theme being renamed or deleted.
// Validation is strict and bounded — unknown fields, bad colors and
// unsupported versions are rejected rather than silently half-applied.
export type PortableTheme = { format:"soundthing-theme"; version:1; name:string; colors:Theme };
export const maxThemeFileBytes = 65536;
export const includeThemeStorageKey = "soundthing-include-theme-in-project";
export function includeThemeInProject():boolean {
  try { return localStorage.getItem(includeThemeStorageKey) !== "0"; } catch { return true; }
}
export function setIncludeThemeInProject(include:boolean) {
  try { localStorage.setItem(includeThemeStorageKey, include ? "1" : "0"); } catch { /* private mode */ }
}
export function activeThemeName(state:ThemeState):string {
  return appThemes.find(item=>item.id===state.activeId)?.name
    ?? state.saved.find(item=>item.id===state.activeId)?.name ?? "My theme";
}
export function portableTheme(name:string,colors:Theme):PortableTheme {
  return {format:"soundthing-theme",version:1,name:name.trim().slice(0,80)||"My theme",colors:normalizeTheme(colors)};
}
export function serializePortableTheme(name:string,colors:Theme):string {
  return JSON.stringify(portableTheme(name,colors),null,2)+"\n";
}
export function themeFileName(name:string):string {
  const slug=name.trim().toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"")||"my-theme";
  return `${slug}.soundthing-theme.json`;
}
const themeColorKeys = new Set<string>(themeColors.map(([key])=>key));
export function parsePortableTheme(value:unknown):PortableTheme {
  if(!value || typeof value!=="object" || Array.isArray(value)) throw new Error("This is not a SoundThing theme file.");
  const source=value as Record<string,unknown>;
  for(const key of Object.keys(source)) if(!["format","version","name","colors"].includes(key))
    throw new Error(`This theme file has an unsupported field (${key}).`);
  if(source.format!=="soundthing-theme") throw new Error("This is not a SoundThing theme file.");
  if(source.version!==1) throw new Error(`This theme uses an unsupported version (${String(source.version)}).`);
  if(typeof source.name!=="string" || !source.name.trim() || source.name.length>80)
    throw new Error("This theme file has an invalid name.");
  if(!source.colors || typeof source.colors!=="object" || Array.isArray(source.colors))
    throw new Error("This theme file has no colors.");
  const colors=source.colors as Record<string,unknown>;
  for(const [key,entry] of Object.entries(colors)) {
    if(themeColorKeys.has(key)) {
      if(typeof entry!=="string" || !/^#[0-9a-f]{6}$/i.test(entry)) throw new Error(`This theme has an invalid ${key} color.`);
    } else if(key==="gradient" || key==="knobGradient" || key==="tiledCanvas") {
      if(typeof entry!=="boolean") throw new Error(`This theme has an invalid ${key} setting.`);
    } else if(key==="background") {
      if(entry!=="tiles" && !canvasBackgrounds.includes(entry as CanvasBackground))
        throw new Error("This theme has an invalid canvas background.");
    } else throw new Error(`This theme file has an unsupported field (${key}).`);
  }
  const normalized=normalizeTheme(colors);
  // A portable theme means the same thing in every browser: a missing
  // overlay is dots, not whatever legacy choice the recipient once made.
  if(colors.background===undefined) { normalized.background="dots"; if(colors.tiledCanvas===undefined) normalized.tiledCanvas=false; }
  return {format:"soundthing-theme",version:1,name:source.name.trim(),colors:normalized};
}
export function parseThemeFile(text:string):PortableTheme {
  if(new TextEncoder().encode(text).length>maxThemeFileBytes) throw new Error("This theme file is too large.");
  let parsed:unknown;
  try { parsed=JSON.parse(text); } catch { throw new Error("This theme file could not be read as JSON."); }
  return parsePortableTheme(parsed);
}
// Duplicate names never overwrite: the import lands as "Name 2", "Name 3", …
export function importPortableTheme(state:ThemeState,theme:PortableTheme):{state:ThemeState;item:SavedTheme;renamed:boolean} {
  if(state.saved.length>=100) throw new Error("Theme limit reached.");
  const taken=new Set([...appThemes.map(item=>item.name.toLowerCase()),...state.saved.map(item=>item.name.toLowerCase())]);
  let name=theme.name;
  for(let suffix=2;taken.has(name.toLowerCase());suffix++) name=`${theme.name.slice(0,76)} ${suffix}`;
  const item:SavedTheme={id:crypto.randomUUID(),name,colors:normalizeTheme(theme.colors)};
  return {state:{...state,activeId:item.id,colors:item.colors,saved:[...state.saved,item]},item,renamed:name!==theme.name};
}
export function installWorkspaceTheme() {
  const refresh=()=>applyTheme(document.documentElement,readThemes().colors);
  refresh();
  window.addEventListener(themeEvent,refresh);
  window.addEventListener("storage",event=>{if(event.key===themeStorageKey)refresh();});
}
