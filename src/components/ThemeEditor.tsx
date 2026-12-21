import { useEffect, useRef, useState } from "react";
import { activeThemeName, appThemeCode, appThemes, importPortableTheme, includeThemeInProject, isAppThemeId, normalizeTheme, parseThemeFile, readThemes, saveTheme, serializePortableTheme, setIncludeThemeInProject, themeColors, themeEvent, themeFileName, themeStorageKey, writeThemes, type Theme, type ThemeState } from "../themes";
import { downloadFile } from "../storage/fileAccess";

export default function ThemeEditor() {
  const [state,setState]=useState(readThemes);
  const [name,setName]=useState("");
  const [notice,setNotice]=useState("");
  const [includeTheme,setIncludeTheme]=useState(includeThemeInProject);
  const themeInput=useRef<HTMLInputElement>(null);
  useEffect(()=>{
    const sync=()=>setState(readThemes());
    const storage=(event:StorageEvent)=>{if(event.key===themeStorageKey)sync();};
    window.addEventListener(themeEvent,sync);window.addEventListener("storage",storage);
    return ()=>{window.removeEventListener(themeEvent,sync);window.removeEventListener("storage",storage);};
  },[]);
  function change(next:ThemeState) {
    try {writeThemes(next);setState(next);setNotice("");} catch {setNotice("Could not store theme settings.");}
  }
  function edit<K extends keyof Theme>(key:K,value:Theme[K]) {
    change({...state,activeId:"custom",colors:{...state.colors,[key]:value}});
  }
  function select(id:string) {
    const app=appThemes.find(item=>item.id===id);
    if(app) change({...state,activeId:id,colors:{...app.colors}});
    else {const theme=state.saved.find(item=>item.id===id);if(theme)change({...state,activeId:id,colors:{...theme.colors}});}
  }
  async function copyAppThemeCode() {
    const active=state.saved.find(item=>item.id===state.activeId);
    const code=appThemeCode(name||active?.name||"My theme",state.colors);
    try {await navigator.clipboard.writeText(code);setNotice("App theme code copied — paste it into appThemes in src/themes.ts.");}
    catch {setNotice(code);}
  }
  function renameTheme() {
    const clean=name.trim().slice(0,80);if(!clean)return;
    change({...state,saved:state.saved.map(item=>item.id===state.activeId?{...item,name:clean}:item)});
    setName("");setNotice("Theme renamed.");
  }
  function makeTheme() {
    try {
      const item=saveTheme(readThemes(),name,state.colors);
      change({...readThemes(),activeId:item.id,colors:item.colors});setName("");setNotice("Theme saved.");
    } catch(error){setNotice(error instanceof Error?error.message:"Could not save theme.");}
  }
  function exportTheme() {
    const themeName=name.trim()||activeThemeName(state);
    downloadFile(new Blob([serializePortableTheme(themeName,state.colors)],{type:"application/json"}),themeFileName(themeName));
    setNotice(`Exported “${themeName}” as a theme JSON file.`);
  }
  async function importTheme(file:File|undefined) {
    if(!file)return;
    try {
      const {state:next,item,renamed}=importPortableTheme(readThemes(),parseThemeFile(await file.text()));
      change(next);
      setNotice(renamed?`Imported as “${item.name}” — that name was already taken.`:`Imported “${item.name}” into My themes.`);
    } catch(error){setNotice(error instanceof Error?error.message:"Could not import that theme.");}
  }
  const original=normalizeTheme(undefined);
  return <section className="theme-editor" aria-label="Theme">
    <h2>Theme</h2>
    <label>Theme <select aria-label="Active theme" value={state.activeId} onChange={event=>select(event.currentTarget.value)}>
      <optgroup label="App themes">{appThemes.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</optgroup>
      <option value="custom" disabled>Custom (unsaved)</option>
      {state.saved.length>0&&<optgroup label="My themes">{state.saved.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</optgroup>}
    </select></label>
    <label>Canvas style <select aria-label="Canvas style" value={state.colors.tiledCanvas?"tiled":"canvas"}
      onChange={event=>edit("tiledCanvas",event.currentTarget.value==="tiled")}>
      <option value="canvas">Canvas</option>
      <option value="tiled">Canvas tiled</option>
    </select></label>
    <div className="theme-actions">
      <button className="toolbar-button" onClick={exportTheme}>Export theme JSON</button>
      <button className="toolbar-button" onClick={()=>themeInput.current?.click()}>Import theme JSON</button>
      <input ref={themeInput} type="file" accept=".json,application/json" aria-label="Import theme file" hidden
        onChange={event=>{void importTheme(event.currentTarget.files?.[0]);event.currentTarget.value="";}}/>
    </div>
    <label>Include theme in saved projects <input type="checkbox" aria-label="Include theme in saved projects" checked={includeTheme}
      onChange={event=>{setIncludeTheme(event.currentTarget.checked);setIncludeThemeInProject(event.currentTarget.checked);}}/></label>
    <p>Saved projects carry a snapshot of the current theme, so sharing a project shares its look. Opening one offers its theme — your own theme is never replaced without asking. Export/import moves a single theme as JSON for backup or sharing.</p>
    {notice&&<p role="status">{notice}</p>}
    <p>Canvas tiled puts a checker floor (Tile dark / Tile light in the editor below) behind the grid, dots or poles overlay — with None, just the tiles.</p>
    <details><summary>Theme editor</summary>
      <p>App themes ship with SoundThing and can't be deleted; editing one makes an unsaved custom copy. My themes are saved in this browser only.</p>
      {themeColors.map(([key,label])=><div className="theme-color-row" key={key}>
        <label htmlFor={`theme-color-${key}`}>{label}</label><input id={`theme-color-${key}`} type="color" aria-label={label} value={state.colors[key]} onChange={event=>edit(key,event.currentTarget.value)}/>
        <button type="button" aria-label={`Reset ${label}`} title="Reset to Original" disabled={state.colors[key]===original[key]} onClick={()=>edit(key,original[key])}>↶</button>
      </div>)}
      {([["gradient","Card gradient"],["knobGradient","Knob gradient"]] as const).map(([key,label])=><div className="theme-color-row" key={key}>
        <label htmlFor={`theme-color-${key}`}>{label}</label><input id={`theme-color-${key}`} type="checkbox" checked={state.colors[key]} onChange={event=>edit(key,event.currentTarget.checked)}/>
        <button type="button" aria-label={`Reset ${label}`} disabled={state.colors[key]===original[key]} onClick={()=>edit(key,original[key])}>↶</button>
      </div>)}
      <label>Theme name <input aria-label="Theme name" value={name} maxLength={80} onChange={event=>setName(event.currentTarget.value)}/></label>
      <div className="theme-actions"><button className="toolbar-button" disabled={!name.trim()} onClick={makeTheme}>Save as my theme</button>
        {state.saved.some(item=>item.id===state.activeId)&&<button className="toolbar-button" disabled={!name.trim()} onClick={renameTheme}>Rename my theme</button>}
        <button className="toolbar-button" onClick={copyAppThemeCode}>Copy as app theme code</button>
        <button className="toolbar-button" onClick={()=>select("original")}>Reset appearance</button></div>
      {state.saved.some(item=>item.id===state.activeId)&&<button className="toolbar-button" onClick={()=>change({...state,activeId:"custom",saved:state.saved.filter(item=>item.id!==state.activeId)})}>Delete my theme</button>}
      {isAppThemeId(state.activeId)&&<p>“{appThemes.find(item=>item.id===state.activeId)?.name}” is an app theme — it can't be deleted or overwritten here.</p>}
    </details>
  </section>;
}
