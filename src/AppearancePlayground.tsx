import { useCallback, useEffect, useMemo, useState, type CSSProperties } from "react";
import { Background, BackgroundVariant, Controls, ReactFlow, ReactFlowProvider, useNodesState, useReactFlow, type Connection, type Edge, type NodeTypes } from "@xyflow/react";
import { CanvasCard, availableTargetParameters, canvasRouting, cardViewContext, routingControls, type SoundThingData, type SoundThingNode } from "./App";
import { defaultFilter, defaultDelay, defaultDucker, canConnectSignal, routingEffects, signalOutputs } from "./audio/routing";
import { defaultReverb } from "./audio/reverb";
import { defaultDistortion, defaultCompressor, defaultLimiter } from "./audio/dynamics";
import { defaultEq } from "./audio/eq";
import { defaultLfo, defaultPattern, modulationTargetKey, type ModulationTarget } from "./audio/modulation";
import { appendCard, canvasDotSize } from "./cardLayout";
import RangeSlider from "./components/RangeSlider";
import { patternSourcesContext } from "./components/PatternCard";
import { defaultAppearance } from "./appearanceDefaults";
import { themeColors, readThemes, normalizeTheme, saveTheme, themeEvent, themeStorageKey } from "./themes";
import { defaultInstrument } from "./audio/instrumentSettings";
import { makePad, normalizeDrumRack } from "./audio/drumRack";

const nodeTypes: NodeTypes = { soundThing: CanvasCard };
const storageKey = "soundthing-appearance-playground-v1";
const colors = themeColors;
const ranges = [
  ["width","Card width",280,640,10,defaultAppearance.width,"px"],
  ["height","Minimum card height",100,560,10,defaultAppearance.height,"px"],
  ["padding","Card padding",4,28,1,defaultAppearance.padding,"px"],
  ["radius","Corner radius",0,30,1,defaultAppearance.radius,"px"],
  ["knob","Knob diameter",20,60,1,defaultAppearance.knob,"px"],
  ["control","Button height",20,44,1,defaultAppearance.control,"px"],
  ["waveform","Waveform height",48,220,4,defaultAppearance.waveform,"px"],
  ["filterGraphWidth","Filter graph width",40,100,5,100,"%"],
  ["filterGraphHeight","Filter graph height",48,240,4,112,"px"],
  ["filterGraphPadding","Filter graph padding",0,24,1,6,"px"],
  ["filterGraphOffset","Filter graph top spacing",0,32,1,4,"px"],
  ["font","Label size",9,16,1,defaultAppearance.font,"px"],
  ["gap","Card spacing",12,100,4,defaultAppearance.gap,"px"],
  ["columns","Arrange columns",1,5,1,defaultAppearance.columns,""],
  ["knobColumns","Effect knob columns",1,4,1,defaultAppearance.knobColumns,""],
  ["padHeight","Drum pad height",28,96,2,defaultAppearance.padHeight,"px"],
  ["padGap","Drum pad gap",0,14,1,defaultAppearance.padGap,"px"],
  ["shadow","Shadow strength",0,70,5,defaultAppearance.shadow,"%"],
  ["gridPitch","Grid spacing",28,112,4,defaultAppearance.gridPitch,"px"]
] as const;
type ColorKey = typeof colors[number][0];
type RangeKey = typeof ranges[number][0];
type Appearance = Record<ColorKey,string> & Record<RangeKey,number> & { gradient: boolean; knobGradient: boolean; stacked: boolean; background: "dots" | "grid" | "none"; wires: boolean };
const defaults: Appearance = { ...defaultAppearance, background: "dots" };
const palettes: Record<string,Partial<Appearance>> = {
  Midnight: {canvas:"#10131b",surface:"#212631",panel:"#171d27",text:"#e9eff9",muted:"#9aa9bd",border:"#424d61",grid:"#3d4f78",accent:"#94b9f2",effect:"#91d5b8",modulation:"#c4acf0"},
  Plum: {canvas:"#17121b",surface:"#34273a",panel:"#241c2b",text:"#f3e8f3",muted:"#bea9c1",border:"#66516e",grid:"#7a5f82",accent:"#e1a1bf",effect:"#a9c9a6",modulation:"#bba9e4"},
  Paper: {canvas:"#e3dfd5",surface:"#f5f1e8",panel:"#eae3d7",text:"#302c27",muted:"#62594e",border:"#aaa090",grid:"#97876c",accent:"#89542d",effect:"#477c62",modulation:"#527a9d"},
  Graphite: {canvas:"#141414",surface:"#292929",panel:"#1d1d1d",text:"#ededed",muted:"#b3b3b3",border:"#535353",grid:"#6e6e6e",accent:"#d0d0d0",effect:"#b3d0b7",modulation:"#a4bfd5"}
};
function loadAppearance(): Appearance {
  const next = {...defaults,...readThemes().colors};
  try {
    const value = JSON.parse(localStorage.getItem(storageKey) ?? "null");
    if (!value || typeof value !== "object") return next;
    for (const [key] of colors) if (typeof value[key] === "string" && /^#[0-9a-f]{6}$/i.test(value[key])) next[key] = value[key];
    for (const [key,,min,max] of ranges) if (typeof value[key] === "number" && Number.isFinite(value[key])) next[key] = Math.min(max,Math.max(min,value[key]));
    for (const key of ["gradient","knobGradient","stacked","wires"] as const) if (typeof value[key] === "boolean") next[key] = value[key];
    if (value.background === "dots" || value.background === "grid" || value.background === "none") next.background = value.background;
    else if (value.grid === false) next.background = "none";
  } catch { /* use defaults if storage is unavailable */ }
  return next;
}
type PlaygroundTab = "theme" | "ui";
function loadTab(): PlaygroundTab {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey) ?? "null");
    if (value && typeof value === "object" && value.tab === "ui") return "ui";
  } catch { /* default to Theme */ }
  return "theme";
}
const waveform = Array.from({length:512},(_,i) => (0.23+0.6*Math.abs(Math.sin(i*0.071)))*Math.exp(-((i%64)/90))*(0.75+0.25*Math.cos(i*1.8)));
const rack = () => normalizeDrumRack({...normalizeDrumRack(undefined,0,4),mode:"manual",pads:Array.from({length:8},(_,i)=>makePad(i*0.5))},0,4);
const examples: { id:string; name:string; data?:Partial<SoundThingData> }[] = [
  {id:"preview-sample",name:"Sample",data:{loop:true,fadeIn:0.12,fadeOut:0.3,outputEffectIds:["preview-filter"],tempo:{originalBpm:120,sync:"off",quantize:"none"}}},
  {id:"preview-filter",name:"Filter",data:{effect:defaultFilter,outputEffectIds:["preview-delay"]}},
  {id:"preview-delay",name:"Delay",data:{effect:defaultDelay}},
  {id:"preview-instrument",name:"Instrument",data:{instrument:defaultInstrument}},
  {id:"preview-rack",name:"Drum rack",data:{rack:rack()}},
  {id:"preview-lfo",name:"LFO",data:{modulator:{...defaultLfo,bypass:true},modulationTargets:[{targetId:"preview-filter",parameter:"cutoff"}]}},
  {id:"preview-automation",name:"Automation",data:{modulator:{...defaultPattern,bypass:true}}},
  {id:"preview-reverb",name:"Reverb",data:{effect:defaultReverb}},
  {id:"preview-comb",name:"Comb",data:{effect:{...defaultFilter,type:"comb"}}},
  {id:"preview-formant",name:"Formant",data:{effect:{...defaultFilter,type:"formant"}}},
  {id:"preview-distortion",name:"Distortion",data:{effect:defaultDistortion}},
  {id:"preview-compressor",name:"Compressor",data:{effect:defaultCompressor}},
  {id:"preview-limiter",name:"Limiter",data:{effect:defaultLimiter}},
  {id:"preview-eq",name:"EQ",data:{effect:{...defaultEq,bands:[{frequency:100,gainDb:5,q:0.7},{frequency:400,gainDb:-4,q:1.2},{frequency:1600,gainDb:6,q:1},{frequency:6400,gainDb:3,q:0.7}]}}},
  {id:"preview-ducker",name:"Ducker",data:{effect:defaultDucker,controlSourceId:"preview-rack"}},
  {id:"preview-sync",name:"Synced sample",data:{loop:true,tempo:{originalBpm:120,sync:"off",quantize:"none",linkReferenceId:"preview-sample"}}},
  {id:"preview-blank",name:"Blank sound",data:{sourceId:"",duration:0,sampleEnd:0,loopEnd:0,waveform:[]}},
  {id:"preview-pattern",name:"Pattern 1",data:{sourceId:"",duration:0,sampleEnd:0,loopEnd:0,waveform:[],pattern:{columns:[{cells:[{cardId:"preview-sample",beats:4},{cardId:"preview-rack",beats:2}],lengthBeats:6},{cells:[{cardId:"preview-instrument",beats:3},{cardId:null,beats:1}],lengthBeats:4}]}}}
];
const noop = () => {};
// Preserve existing preview node coordinates and place only the incoming card.
function placePreviewCard(current:SoundThingNode[], card:SoundThingNode, width:number, height:number):SoundThingNode[] {
  const measured = card.measured ?? {width,height};
  const occupied = current.map(node=>({...node,measured:node.measured??{width,height}}));
  const placed = appendCard(occupied,{...card,measured}).at(-1)!;
  return [...current,{...card,position:placed.position}];
}
function Playground() {
  const [appearance,setAppearance] = useState(loadAppearance);
  const [workspaceTheme,setWorkspaceTheme] = useState(()=>readThemes().colors);
  const [themeName,setThemeName] = useState("");
  const [themeNotice,setThemeNotice] = useState("");
  const [tab,setTab] = useState<PlaygroundTab>(loadTab);
  const baseline = {...defaults,...workspaceTheme};
  useEffect(()=>{
    const sync=()=>setWorkspaceTheme(readThemes().colors);
    const storage=(event:StorageEvent)=>{if(event.key===themeStorageKey)sync();};
    window.addEventListener(themeEvent,sync);window.addEventListener("storage",storage);
    return ()=>{window.removeEventListener(themeEvent,sync);window.removeEventListener("storage",storage);};
  },[]);
  function makeTheme() {
    try {saveTheme(readThemes(),themeName,normalizeTheme(appearance));setThemeName("");setThemeNotice("Theme saved. Choose it in workspace Settings.");}
    catch(error){setThemeNotice(error instanceof Error?error.message:"Could not save theme.");}
  }
  const [nodes,setNodes,onNodesChange] = useNodesState<SoundThingNode>([]);
  const [locked,setLocked] = useState<ReadonlySet<string>>(new Set());
  const [example,setExample] = useState(examples[0].id);
  const [storageNotice,setStorageNotice] = useState("");
  const { fitView, getViewport } = useReactFlow<SoundThingNode>();
  const patch = useCallback((id:string,change:Partial<SoundThingData> | ((data:SoundThingData)=>Partial<SoundThingData>)) => {
    setNodes(current=>current.map(node=>node.id===id?{...node,data:{...node.data,...(typeof change==="function"?change(node.data):change)}}:node));
  },[setNodes]);
  const makeNode = useCallback((id:string,name:string,extra:Partial<SoundThingData>={},position={x:0,y:0}):SoundThingNode => ({
    id,type:"soundThing",position,data:{
      previewOnly:true,sourceId:extra.effect||extra.modulator||extra.pattern||extra.sequencer?"":"appearance-fixture",sourceName:name,duration:4,waveform,playing:false,paused:false,
      sampleStart:0,sampleEnd:4,loopStart:0,loopEnd:4,playbackRate:1,volumeDb:-6,loop:false,
      onCardChange:(id,changes)=>patch(id,changes),onSettingsChange:(id,changes)=>patch(id,changes),
      onEffectChange:(id,update)=>patch(id,d=>d.effect?{effect:update(d.effect)}:{}),
      onPlay:id=>patch(id,{playing:true,paused:false}),onPause:id=>patch(id,{playing:false,paused:true}),onStop:id=>patch(id,{playing:false,paused:false}),
      onCreateInstrument:id=>patch(id,{instrument:defaultInstrument,rack:undefined}),
      onCreateRack:id=>patch(id,{rack:rack(),instrument:undefined}),
      onRackChange:(id,rack)=>patch(id,{rack}),onPadPage:(id,padPage)=>patch(id,{padPage}),
      onPadPlay:async()=>undefined,onArm:noop,onAudioDrop:noop,onStageFile:noop,onMakeStaged:noop,onCreationChange:(id,changes)=>patch(id,d=>({creation:{tool:"draw",toneShape:"Sine",noiseShape:"White noise",seconds:1,frequency:261.63,drawing:[],...d.creation,...changes}})),onLoadImpulse:noop,
      onPatternChange:(id,pattern)=>patch(id,{pattern}),onPatternPlay:id=>patch(id,{playing:true,patternCells:[0,0]}),onPatternStop:id=>patch(id,{playing:false,patternCells:undefined}),
      onSequencerChange:(id,sequencer)=>patch(id,{sequencer}),onSequencerPlay:id=>patch(id,{sequencePlaying:true,sequenceStep:0}),onSequencerStop:id=>patch(id,{sequencePlaying:undefined,sequenceStep:undefined}),
      onRackSequencePlay:id=>patch(id,{sequencePlaying:true,sequenceStep:0}),onRackSequenceStop:id=>patch(id,{sequencePlaying:undefined,sequenceStep:undefined}),
      onGenerate:id=>patch(id,{sourceId:"appearance-fixture",duration:4,sampleStart:0,sampleEnd:4,loopStart:0,loopEnd:4,waveform}),
      onAudioEdit:(id,edit)=>{if(edit==="reverse")patch(id,d=>({waveform:[...d.waveform].reverse()}));},
      onPartsChange:(id,parts)=>patch(id,{parts}),onPianoError:noop,
      onInstrumentChange:(id,changes)=>patch(id,d=>({instrument:{...defaultInstrument,...d.instrument,...changes}})),
      onTempoChange:(id,tempo)=>patch(id,{tempo}),onLoopRecordingChange:(id,loopRecording)=>patch(id,{loopRecording}),
      onUndoOverdub:noop,onOverdub:noop,onOverdubSource:(id,overdubSource)=>patch(id,{overdubSource}),
      onDuplicate:id=>setNodes(current=>{const original=current.find(n=>n.id===id);return original?placePreviewCard(current,{...original,id:crypto.randomUUID(),selected:false,position:{x:original.position.x+70,y:original.position.y+70},data:{...original.data,sourceName:original.data.sourceName+" copy"}},original.measured?.width??defaults.width,original.measured?.height??400):current;}),
      ...extra
    }
  }),[patch,setNodes]);
  const resetCards = useCallback(()=>{
    setLocked(new Set());
    setNodes(examples.map((e,i)=>makeNode(e.id,e.name,e.data,{x:(i%defaults.columns)*(defaults.width+defaults.gap),y:Math.floor(i/defaults.columns)*760})));
  },[makeNode,setNodes]);
  useEffect(()=>{resetCards();},[resetCards]);
  useEffect(()=>{try{localStorage.setItem(storageKey,JSON.stringify({...appearance,tab}));}catch{setStorageNotice("Appearance storage unavailable; export to keep changes.");}},[appearance,tab]);
  const update = <K extends keyof Appearance,>(key:K,value:Appearance[K])=>setAppearance(current=>({...current,[key]:value}));
  const resetSetting = <K extends keyof Appearance,>(key:K) => update(key,baseline[key]);
  const resetButton = (key:keyof Appearance,label:string) => <button type="button" className="playground-reset" aria-label={`Reset ${label}`} title={`Reset ${label} to workspace default`} disabled={appearance[key]===baseline[key]} onClick={()=>resetSetting(key)}>↶</button>;
  const checks = [["gradient","Card gradient"],["knobGradient","Knob gradient"],["stacked","Labels above knobs"],["wires","Show wires"]] as const;
  const checkRow = ([key,label]:typeof checks[number]) => <div className="playground-check" key={key}><label><input type="checkbox" checked={appearance[key]} onChange={e=>update(key,e.target.checked)}/> {label}</label>{resetButton(key,label)}</div>;
  const arrange = () => {
    setNodes(current=>{
      let rowY=0,rowHeight=0;
      return current.map((node,i)=>{
        const col=i%appearance.columns;
        if(i && !col){rowY+=rowHeight+appearance.gap;rowHeight=0;}
        rowHeight=Math.max(rowHeight,node.measured?.height??appearance.height,appearance.height);
        return {...node,position:{x:col*(appearance.width+appearance.gap),y:rowY}};
      });
    });
    requestAnimationFrame(()=>requestAnimationFrame(()=>void fitView({padding:0.12,duration:180})));
  };
  const routing = useMemo(()=>canvasRouting(nodes),[nodes]);
  const effects = useMemo(()=>routingEffects(routing),[routing]);
  const outputs = useMemo(()=>signalOutputs(routing),[routing]);
  const setOutputs = (id:string,outputEffectIds:string[],masterOutput:boolean|undefined)=>patch(id,{outputEffectIds:outputEffectIds.length?outputEffectIds:undefined,masterOutput});
  const addOutput = (id:string,effectId:string)=>{const node=nodes.find(n=>n.id===id);if(node&&!(node.data.outputEffectIds??[]).includes(effectId))setOutputs(id,[...(node.data.outputEffectIds??[]),effectId],canConnectSignal(outputs,id,effectId)?node.data.masterOutput:true);};
  const removeOutput = (id:string,effectId:string)=>{const node=nodes.find(n=>n.id===id);if(node)setOutputs(id,(node.data.outputEffectIds??[]).filter(x=>x!==effectId),node.data.masterOutput);};
  const mapParameter = (id:string,target:ModulationTarget)=>patch(id,d=>({modulationTargets:[...(d.modulationTargets??[]).filter(t=>modulationTargetKey(t)!==modulationTargetKey(target)),target]}));
  const unmapParameter = (id:string,target:ModulationTarget)=>patch(id,d=>({modulationTargets:d.modulationTargets?.filter(t=>modulationTargetKey(t)!==modulationTargetKey(target))}));
  const edges:Edge[] = appearance.wires ? [
    ...nodes.flatMap(n=>n.data.tempo?.linkReferenceId && nodes.some(source=>source.id===n.data.tempo?.linkReferenceId) ? [{id:"s-"+n.id,source:n.data.tempo.linkReferenceId,target:n.id,sourceHandle:"sync-out",targetHandle:"sync-in",className:"sync-wire"}] : []),
    ...(routing?.routes??[]).map(({soundId,filterId})=>({id:"a-"+soundId+"->"+filterId,source:soundId,target:filterId,sourceHandle:"audio-out",targetHandle:"audio-in",className:"audio-wire"})),
    ...(routing?.modulations??[]).map(({sourceId,targetId,parameter})=>({id:"m-"+sourceId+"-"+targetId+"-"+parameter,source:sourceId,target:targetId,sourceHandle:"modulation-out",targetHandle:"modulation-in",className:"modulation-wire"})),
    ...(routing?.controls??[]).map(({sourceId,targetId})=>({id:"c-"+targetId,source:sourceId,target:targetId,sourceHandle:"control-out",targetHandle:"control-in",className:"control-wire"}))
  ]: [];
  function connect(wire:Connection) {
    if(wire.sourceHandle==="audio-out"&&wire.targetHandle==="audio-in")addOutput(wire.source,wire.target);
    else if(wire.sourceHandle==="control-out"&&wire.targetHandle==="control-in")patch(wire.target,{controlSourceId:wire.source});
    else if(wire.sourceHandle==="sync-out"&&wire.targetHandle==="sync-in"&&wire.source!==wire.target)patch(wire.target,d=>d.tempo?{tempo:{...d.tempo,linkReferenceId:wire.source}}:{});
  }
  const context = {
    effects,outputs,bpm:120,signalSources:nodes.filter(n=>n.data.sourceId||n.data.effect).map(n=>({id:n.id,name:n.data.sourceName})),
    hasModulators:nodes.some(n=>n.data.modulator),
    destinations:nodes.map(n=>({id:n.id,name:n.data.sourceName,parameters:availableTargetParameters(n.data)})),
    mapped:new Set((routing?.modulations??[]).map(modulationTargetKey)),cancelMapping:noop,mapParameter,unmapParameter,
    updateMapping:mapParameter,updateModulator:(id:string,modulator:NonNullable<SoundThingData["modulator"]>)=>patch(id,{modulator:{...modulator,bypass:true}}),
    setOutputs,addOutput,removeOutput,setControlSource:(id:string,controlSourceId?:string)=>patch(id,{controlSourceId}),
    noteDestinations:nodes.filter(n=>n.data.instrument||n.data.rack).map(n=>({id:n.id,name:n.data.sourceName})),
    setNoteOutputs:(id:string,noteOutputIds:string[])=>patch(id,{noteOutputIds:noteOutputIds.length?noteOutputIds:undefined})
  };
  const style = Object.fromEntries([...colors.map(([key])=>["--pg-"+key,appearance[key]]),...ranges.map(([key,,,,,,unit])=>["--pg-"+key,appearance[key]+unit]),["--pg-shadow-alpha",appearance.shadow/100],["--pg-card-background",appearance.gradient?"linear-gradient(145deg,var(--pg-surface),var(--pg-panel))":"var(--pg-surface)"]]) as CSSProperties;
  function exportAppearance() {
    const blob=new Blob([JSON.stringify({appearance,cardLayout:nodes.map(n=>({name:n.data.sourceName,position:n.position}))},null,2)],{type:"application/json"});
    const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="soundthing-appearance.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  return <main className="appearance-playground" style={style} data-stacked={appearance.stacked} data-knob-gradient={appearance.knobGradient}>
    <header className="playground-top"><div><strong>SoundThing · Playground</strong><small>Appearance only · no audio or project changes</small></div>
      <div><a className="toolbar-button" href={window.location.pathname}>Main workspace</a></div>
    </header>
    <div className="playground-body">
      <aside className="playground-sidebar" aria-label="Appearance controls">
        <div className="playground-tabs" role="tablist" aria-label="Playground sections">
          <button type="button" role="tab" aria-selected={tab==="theme"} className={tab==="theme"?"playground-tab active":"playground-tab"} onClick={()=>setTab("theme")}>Theme</button>
          <button type="button" role="tab" aria-selected={tab==="ui"} className={tab==="ui"?"playground-tab active":"playground-tab"} onClick={()=>setTab("ui")}>UI</button>
        </div>
        {storageNotice&&<small role="status">{storageNotice}</small>}
        {tab==="theme" ? <div role="tabpanel" aria-label="Theme controls">
        <p className="playground-tab-note">Colors and gradients — these save into a theme.</p>
        <section><h2>Palettes &amp; colors</h2><div className="playground-presets">{Object.entries(palettes).map(([name,palette])=><button key={name} className="toolbar-button" onClick={()=>setAppearance(current=>({...current,...palette}))}>{name}</button>)}</div>
          {colors.map(([key,label])=><div className="playground-color" key={key}><label htmlFor={`playground-color-${key}`}>{label}</label><input id={`playground-color-${key}`} type="color" aria-label={label} value={appearance[key]} onChange={e=>update(key,e.target.value)}/><span>{appearance[key]}</span>{resetButton(key,label)}</div>)}
          {checks.slice(0,2).map(checkRow)}
        </section>
        <section><h2>Save theme</h2>
          <div className="playground-make-theme"><input aria-label="Theme name" placeholder="Theme name" value={themeName} maxLength={80} onChange={event=>setThemeName(event.currentTarget.value)}/><button className="toolbar-button" disabled={!themeName.trim()} onClick={makeTheme}>Make theme</button></div>
          {themeNotice&&<small role="status">{themeNotice}</small>}
        </section>
        </div> : <div role="tabpanel" aria-label="UI controls">
        <p className="playground-tab-note">Sizes, spacing and layout — UI only, not saved into a theme. Use Export design to keep them.</p>
        <section><h2>Canvas</h2>
          <div className="playground-check"><label>Background <select aria-label="Canvas background" value={appearance.background}
            onChange={e=>update("background",e.target.value as Appearance["background"])}>
            <option value="dots">Dots</option><option value="grid">Grid</option><option value="none">None</option>
          </select></label>{resetButton("background","Canvas background")}</div>
          <small>Grid / dots color is in the Theme tab. Spacing previews here; the workspace snap pitch stays 56px.</small>
        </section>
        <section><h2>Components</h2>
          <div className="playground-components">
            <div className="component-row"><span>Header</span>
              <span className="card-heading-row">
                <button type="button" className="card-color-dot" aria-label="Card color example"><span style={{background:"#c69b56",borderColor:"#c69b56"}} /></button>
                <strong style={{flex:"0 1 auto"}}>low-loop.wav</strong>
                <button type="button" className="header-glyph header-mode" aria-pressed="true">Arm</button>
                <span className="card-header-divider" aria-hidden="true" />
                <button type="button" className="header-glyph" aria-label="Collapse card example">−</button>
                <button type="button" className="header-glyph" aria-label="Duplicate example">⧉</button>
                <button type="button" className="header-glyph delete-card" aria-label="Delete example">×</button>
              </span>
            </div>
            <div className="component-row"><span>Slider</span><RangeSlider aria-label="Example slider" min={0} max={100} value={40} onChange={()=>{}}/></div>
            <div className="component-row"><span>Field</span>
              <select aria-label="Example selector"><option>Selector</option></select>
              <input type="number" aria-label="Example number" defaultValue={4} style={{width:52}}/>
            </div>
            <div className="component-row"><span>Actions</span>
              <button type="button" className="card-action">Plain</button>
              <button type="button" className="card-action" aria-pressed="true">On</button>
              <button type="button" className="transport-button">Play</button>
            </div>
            <small>One shared style each: header buttons, knobs, sliders, fields, actions. Fix it here, it fixes everywhere.</small>
          </div>
        </section>
        <section><h2>Cards &amp; layout</h2>
          {ranges.map(([key,label,min,max,step,,unit])=><div className="playground-range" key={key}><span>{label}</span><output>{appearance[key]}{unit}</output>{resetButton(key,label)}<RangeSlider aria-label={label} min={min} max={max} step={step} value={appearance[key]} onChange={e=>update(key,e.currentTarget.valueAsNumber)}/></div>)}
          {checks.slice(2).map(checkRow)}
        </section>
        <section><h2>Design file</h2>
          <button className="toolbar-button" onClick={exportAppearance}>Export design</button>
          <small>Exports the full appearance (theme colors + UI sizes) as JSON.</small>
        </section>
        </div>}
      </aside>
      <div className="playground-main">
        <div className="playground-actions"><button className="toolbar-button" title="Use current main workspace appearance" onClick={()=>setAppearance({...baseline})}>Original</button><button className="toolbar-button" onClick={()=>setAppearance({...baseline})}>Reset appearance</button><select aria-label="Example card" value={example} onChange={e=>setExample(e.target.value)}>{examples.map(e=><option key={e.id} value={e.id}>{e.name}</option>)}</select>
          <button className="toolbar-button" onClick={()=>{const e=examples.find(x=>x.id===example)!;const view=getViewport();setNodes(current=>placePreviewCard(current,makeNode(crypto.randomUUID(),e.name,e.data,{x:(80-view.x)/view.zoom,y:(80-view.y)/view.zoom}),appearance.width,appearance.height));}}>Add card</button>
          <button className="toolbar-button" onClick={arrange}>Arrange</button>
          <button className="toolbar-button" onClick={()=>void fitView({padding:0.12,duration:180})}>Fit view</button>
          <button className="toolbar-button" onClick={resetCards}>Reset cards</button>
        </div>
        <div className="playground-canvas" aria-label="Preview canvas">
          <routingControls.Provider value={context}>
          <patternSourcesContext.Provider value={[{id:"preview-sample",name:"Sample",kind:"Sound",color:"red"},{id:"preview-rack",name:"Drum rack",kind:"Drum rack",color:"blue"}]}>
            <cardViewContext.Provider value={{locked,toggleLock:id=>setLocked(current=>{const next=new Set(current);if(next.has(id))next.delete(id);else next.add(id);return next;})}}>
              <ReactFlow<SoundThingNode> nodes={nodes.map(n=>({...n,draggable:!locked.has(n.id)}))} edges={edges} nodeTypes={nodeTypes} onNodesChange={onNodesChange} onConnect={connect} fitView minZoom={0.1} maxZoom={2} panOnDrag={[1,2]} selectionOnDrag>
                {appearance.background!=="none"&&<Background gap={appearance.gridPitch} color={appearance.grid} size={canvasDotSize} lineWidth={1.5}
                  offset={appearance.background==="dots"?-(appearance.gridPitch-canvasDotSize)/2:0}
                  variant={appearance.background==="grid"?BackgroundVariant.Lines:BackgroundVariant.Dots}/>}<Controls showInteractive={false}/>
              </ReactFlow>
            </cardViewContext.Provider>
          </patternSourcesContext.Provider>
          </routingControls.Provider>
        </div>
      </div>
    </div>
  </main>;
}
export default function AppearancePlayground(){return <ReactFlowProvider><Playground/></ReactFlowProvider>;}
