import type { SoundThingData, SoundThingNode } from "./cardTypes";
import { availableTargetParameters } from "./cardParameters";
import { canvasRouting } from "./storage/canvasSnapshot";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Background, BackgroundVariant, Controls, ReactFlow, ReactFlowProvider, useNodesState, useReactFlow, type Connection, type Edge, type NodeChange, type NodeTypes } from "@xyflow/react";
import { CanvasCard, cardViewContext, instrumentRouting, routingControls } from "./App";
import { defaultFilter, defaultDelay, defaultDucker, canConnectSignal, routingEffects, signalOutputs } from "./audio/routing";
import { defaultReverb } from "./audio/reverb";
import { defaultDistortion, defaultCompressor, defaultLimiter, defaultMasterLimiter } from "./audio/dynamics";
import MasterMeter from "./components/MasterMeter";
import { cardColorHex } from "./audio/cardPresentation";
import { defaultEq, type EqSettings } from "./audio/eq";
import { defaultResonator } from "./audio/resonator";
import { defaultTape } from "./audio/tape";
import { defaultSynth } from "./audio/synth";
import { defaultShuffler } from "./audio/shuffler";
import { defaultGranulator } from "./audio/granulator";
import { defaultBitcrush, defaultMultitap, defaultNoisify } from "./audio/bespokeEffects";
import { defaultNoteEcho } from "./audio/noteEcho";
import { defaultNoteFx } from "./audio/noteFx";
import { defaultVocoder } from "./audio/vocoder";
import { defaultCrossSynth, defaultPhysical } from "./audio/crossPhysical";
import { defaultBus } from "./audio/bus";
import { defaultLiveInput } from "./audio/liveInput";
import { defaultGate, defaultModulationFx, defaultPitchShift, defaultTransient } from "./audio/utilityFx";
import { defaultFreqShift, defaultGranularDelay, defaultRepeater, defaultSpectral, defaultWavefolder } from "./audio/experimentalEffects";
import { defaultMorph } from "./audio/morph";
import { defaultMacroXy, normalizeMacroXy } from "./audio/macroXy";
import { defaultEnvelope, defaultLfo, defaultPattern, modulationTargetKey, type ModulationTarget } from "./audio/modulation";
import { appendCard, canvasDotSize, separateMeasuredCards } from "./cardLayout";
import CanvasPoles from "./components/CanvasPoles";
import CanvasTiles from "./components/CanvasTiles";
import RangeSlider from "./components/RangeSlider";
import CardKnob from "./components/CardKnob";
import { patternSourcesContext } from "./components/PatternCard";
import { defaultAppearance } from "./appearanceDefaults";
import { themeColors, readThemes, normalizeTheme, saveTheme, themeEvent, themeStorageKey } from "./themes";
import { defaultInstrument } from "./audio/instrumentSettings";
import { makePad, normalizeDrumRack } from "./audio/drumRack";
import { randomizedCard } from "./audio/randomize";
import { ScenePanel } from "./components/ScenePanel";
import type { Scene } from "./audio/scenes";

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
  ["filterGraphPadding","Filter graph padding",0,24,1,defaultAppearance.filterGraphPadding,"px"],
  ["filterGraphOffset","Filter graph top spacing",0,32,1,defaultAppearance.filterGraphOffset,"px"],
  ["font","Label size",9,16,1,defaultAppearance.font,"px"],
  ["gap","Card spacing",12,100,4,defaultAppearance.gap,"px"],
  ["columns","Arrange columns",1,5,1,defaultAppearance.columns,""],
  ["knobColumns","Max effect knobs per row",1,10,1,defaultAppearance.knobColumns,""],
  ["padHeight","Drum pad height",28,96,1,defaultAppearance.padHeight,"px"],
  ["padWidth","Drum pad width",36,140,1,defaultAppearance.padWidth,"px"],
  ["padGap","Drum pad gap",0,14,1,defaultAppearance.padGap,"px"],
  ["shadow","Shadow strength",0,70,5,defaultAppearance.shadow,"%"],
  ["gridPitch","Grid spacing",42,168,6,defaultAppearance.gridPitch,"px"],
  ["barPadding","Bar padding",2,16,1,6,"px"]
] as const;
type ColorKey = typeof colors[number][0];
type RangeKey = typeof ranges[number][0];
type Appearance = Record<ColorKey,string> & Record<RangeKey,number> & { gradient: boolean; knobGradient: boolean; stacked: boolean; background: "dots" | "grid" | "poles" | "none"; tiledCanvas: boolean; wires: boolean };
const defaults: Appearance = { ...defaultAppearance, background: "dots", barPadding: 6 };
const palettes: Record<string,Partial<Appearance>> = {
  Midnight: {canvas:"#10131b",surface:"#212631",panel:"#171d27",text:"#e9eff9",muted:"#9aa9bd",border:"#424d61",grid:"#3d4f78",tileDark:"#10131b",tileLight:"#aebbd2",accent:"#94b9f2",effect:"#91d5b8",modulation:"#c4acf0"},
  Plum: {canvas:"#17121b",surface:"#34273a",panel:"#241c2b",text:"#f3e8f3",muted:"#bea9c1",border:"#66516e",grid:"#7a5f82",tileDark:"#17121b",tileLight:"#cdb4d4",accent:"#e1a1bf",effect:"#a9c9a6",modulation:"#bba9e4"},
  Paper: {canvas:"#e3dfd5",surface:"#f5f1e8",panel:"#eae3d7",text:"#302c27",muted:"#62594e",border:"#aaa090",grid:"#97876c",tileDark:"#c9bda6",tileLight:"#fbf7ec",accent:"#89542d",effect:"#477c62",modulation:"#527a9d"},
  Graphite: {canvas:"#141414",surface:"#292929",panel:"#1d1d1d",text:"#ededed",muted:"#b3b3b3",border:"#535353",grid:"#6e6e6e",tileDark:"#141414",tileLight:"#c9c9c9",accent:"#d0d0d0",effect:"#b3d0b7",modulation:"#a4bfd5"}
};
function loadAppearance(): Appearance {
  const next = {...defaults,...readThemes().colors};
  try {
    const value = JSON.parse(localStorage.getItem(storageKey) ?? "null");
    if (!value || typeof value !== "object") return next;
    for (const [key] of colors) if (typeof value[key] === "string" && /^#[0-9a-f]{6}$/i.test(value[key])) next[key] = value[key];
    for (const [key,,min,max] of ranges) if (typeof value[key] === "number" && Number.isFinite(value[key])) next[key] = Math.min(max,Math.max(min,value[key]));
    for (const key of ["gradient","knobGradient","stacked","wires","tiledCanvas"] as const) if (typeof value[key] === "boolean") next[key] = value[key];
    if (value.background === "dots" || value.background === "grid" || value.background === "poles" || value.background === "none") next.background = value.background;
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
const rack = () => normalizeDrumRack({...normalizeDrumRack(undefined,0,4),mode:"manual",sensitivity:60,
  sequence:{length:16,steps:Array.from({length:16},(_,step)=>step%4===0?[0]:step%4===2?[1]:step===14?[2]:[])},
  pads:Array.from({length:8},(_,i)=>makePad(i*0.5))},0,4);
const examples: { id:string; name:string; data?:Partial<SoundThingData> }[] = [
  {id:"preview-sample",name:"Sound",data:{color:"green",loop:true,playheads:[{start:0.5,end:1,speed:0.5,direction:-1,pan:70},{start:0,end:0.25,speed:2,direction:1,pan:-70}],instrument:defaultInstrument,fadeIn:0.12,fadeOut:0.3,outputEffectIds:["preview-filter"],tempo:{originalBpm:120,sync:"repitch",quantize:"bar"},playheadStart:1,sectionAutomation:{start:1,end:2,level:[{x:0,value:0},{x:0.5,value:-9},{x:1,value:0}],pitch:[{x:0,value:0},{x:1,value:0}]}}},
  {id:"preview-filter",name:"Filter",data:{effect:defaultFilter,outputEffectIds:["preview-delay"]}},
  {id:"preview-delay",name:"Delay",data:{effect:defaultDelay}},
  {id:"preview-instrument",name:"Sound 2 (Reverse)",data:{color:"purple",loop:true,reversePlayback:true,instrument:defaultInstrument,tempo:{originalBpm:120,sync:"off",quantize:"none"}}},
  {id:"preview-rack",name:"Drum rack",data:{color:"blue",rack:rack()}},
  {id:"preview-lfo",name:"LFO",data:{modulator:{...defaultLfo,bypass:true},modulationTargets:[{targetId:"preview-filter",parameter:"cutoff"}]}},
  {id:"preview-automation",name:"Automation",data:{modulator:{...defaultPattern,bypass:true}}},
  {id:"preview-envelope",name:"Envelope follower",data:{modulator:{...defaultEnvelope,bypass:true},controlSourceId:"preview-rack",modulationTargets:[{targetId:"preview-filter",parameter:"cutoff"}]}},
  {id:"preview-reverb",name:"Reverb",data:{effect:defaultReverb}},
  {id:"preview-comb",name:"Comb",data:{effect:{...defaultFilter,type:"comb"}}},
  {id:"preview-formant",name:"Formant",data:{effect:{...defaultFilter,type:"formant"}}},
  {id:"preview-distortion",name:"Drive",data:{effect:defaultDistortion}},
  {id:"preview-compressor",name:"Compressor",data:{effect:defaultCompressor}},
  {id:"preview-limiter",name:"Limiter",data:{effect:defaultLimiter}},
  {id:"preview-eq",name:"EQ",data:{effect:{...defaultEq,bands:[{frequency:100,gainDb:5,q:0.7},{frequency:400,gainDb:-4,q:1.2},{frequency:1600,gainDb:6,q:1},{frequency:6400,gainDb:3,q:0.7}]}}},
  {id:"preview-ducker",name:"Ducker",data:{effect:{...defaultDucker,mode:"rhythm",rhythmBeats:1,rhythmShape:"pump"},controlSourceId:"preview-rack"}},
  {id:"preview-resonator",name:"Resonator",data:{effect:defaultResonator}},
  {id:"preview-tape",name:"Tape",data:{effect:defaultTape}},
  {id:"preview-synth",name:"Synth",data:{effect:defaultSynth}},
  {id:"preview-shuffler",name:"Slicer",data:{effect:defaultShuffler}},
  {id:"preview-granulator",name:"Granulator (Looper)",data:{effect:{...defaultGranulator,looper:true,feedback:70}}},
  {id:"preview-multitap",name:"Delay (multi-tap)",data:{effect:defaultMultitap}},
  {id:"preview-bitcrush",name:"Degrade",data:{effect:defaultBitcrush}},
  {id:"preview-noisify",name:"Degrade (Noise)",data:{effect:defaultNoisify}},
  {id:"preview-noteEcho",name:"Note Echo",data:{effect:defaultNoteEcho,noteOutputIds:["preview-instrument"]}},
  {id:"preview-noteFx",name:"Note Player",data:{effect:{...defaultNoteFx,note:57},noteOutputIds:["preview-instrument"]}},
  {id:"preview-vocoder",name:"Vocoder",data:{effect:defaultVocoder}},
  {id:"preview-spectral",name:"Delay (Spectral)",data:{effect:defaultSpectral}},
  {id:"preview-wavefolder",name:"Drive (Fold)",data:{effect:defaultWavefolder}},
  {id:"preview-repeater",name:"Slicer (Stutter)",data:{effect:defaultRepeater}},
  {id:"preview-freqShift",name:"Frequency shifter",data:{effect:{...defaultFreqShift,hold:true}}},
  {id:"preview-granularDelay",name:"Delay (Granular)",data:{effect:defaultGranularDelay}},
  {id:"preview-crossSynth",name:"Cross-synthesis",data:{effect:defaultCrossSynth}},
  {id:"preview-physical",name:"Physical modeling",data:{effect:defaultPhysical}},
  {id:"preview-bus",name:"Bus",data:{effect:defaultBus}},
  {id:"preview-liveInput",name:"Live Input",data:{effect:defaultLiveInput}},
  {id:"preview-modulationFx",name:"Modulation FX",data:{effect:defaultModulationFx}},
  {id:"preview-pitchShift",name:"Pitch shifter",data:{effect:defaultPitchShift}},
  {id:"preview-transient",name:"Transient shaper",data:{effect:defaultTransient}},
  {id:"preview-gate",name:"Gate",data:{effect:defaultGate,controlSourceId:"preview-rack"}},
  {id:"preview-sync",name:"Synced sound",data:{loop:true,instrument:defaultInstrument,tempo:{originalBpm:97,sync:"off",quantize:"bar",linkReferenceId:"preview-sample"}}},
  {id:"preview-blank",name:"Blank sound",data:{sourceId:"",duration:0,sampleEnd:0,loopEnd:0,waveform:[]}},
  {id:"preview-sequencer",name:"Sequencer",data:{color:"amber",sourceId:"",duration:0,sampleEnd:0,loopEnd:0,waveform:[],sequencer:{length:16,timing:{tightness:80,swing:20},rows:[
    {cardId:"preview-rack",steps:Array.from({length:16},(_,i)=>[0,4,7,10,13].includes(i)),euclid:{hits:5,rotation:0,probability:100,seed:1}},
    {cardId:"preview-instrument",steps:Array.from({length:16},(_,i)=>i%8===4)},
    {cardId:"preview-delay",steps:Array.from({length:16},(_,i)=>i%4===2),effect:{mode:"send",sendSourceId:"preview-instrument"}}]}}},
  {id:"preview-crossfader",name:"Crossfader",data:{sourceId:"",duration:0,sampleEnd:0,loopEnd:0,waveform:[],crossfader:{a:["preview-sample"],b:["preview-rack"],position:35,decks:{a:{gainDb:0,lowDb:-60,midDb:0,highDb:0,filter:-40,cue:true},b:{gainDb:0,lowDb:0,midDb:0,highDb:0,filter:0}}}}},
  {id:"preview-morph",name:"Morph",data:{sourceId:"",duration:0,sampleEnd:0,loopEnd:0,waveform:[],morph:{...defaultMorph,x:35,y:60,autoMutate:true,autoMutateBars:4,states:[{"preview-filter":{params:{cutoff:20}}},{"preview-filter":{params:{cutoff:85}}},null,null],original:{"preview-filter":{params:{cutoff:20}}}}}},
  {id:"preview-macroXy",name:"Macro XY",data:{sourceId:"",duration:0,sampleEnd:0,loopEnd:0,waveform:[],macroXy:{...defaultMacroXy,x:65,y:35,xTargets:[{cardId:"preview-filter",parameter:"cutoff",min:10,max:90}],yTargets:[{cardId:"preview-delay",parameter:"mix",min:0,max:80}],knobs:defaultMacroXy.knobs!.map((k,i)=>i===0?{...k,name:"Sweep",value:65,targets:[{cardId:"preview-filter",parameter:"cutoff" as const,min:5,max:95},{cardId:"preview-delay",parameter:"mix" as const,min:0,max:80}]}:k)}}},
  {id:"preview-pattern",name:"Chain 1",data:{sourceId:"",duration:0,sampleEnd:0,loopEnd:0,waveform:[],pattern:{swing:15,gate:90,seed:7,columns:[{cells:[{cardId:"preview-sample",beats:4,regionStart:50,regionEnd:100,chance:90,every:2},{cardId:"preview-rack",beats:2}],lengthBeats:6},{cells:[{cardId:"preview-instrument",beats:3},{cardId:null,beats:1}],lengthBeats:4}]}}}
];
const noop = () => {};
// Card sizes in the playground follow the appearance sliders, and not every
// card is the base width: merged sound cards render 1.5 grid pitches wider,
// blank cards 1.2x, and the rack grows with pad width. Layout math that
// assumes one uniform width parks neighbours inside the wide cards (the
// rack especially, whenever it is not in the last column), so estimate each
// card's real size from the current appearance. Heights are generous
// pre-measure estimates; measured sizes win once React Flow reports them,
// and separateMeasuredCards (below) repairs any remaining overlap live.
function estimatedSize(data:Partial<SoundThingData>, appearance:Appearance): {width:number;height:number} {
  const grow = Math.max(0,appearance.font-13)*10 + Math.max(0,appearance.knob-34)*2
    + Math.max(0,appearance.control-28)*2 + Math.max(0,appearance.padding-13)*2;
  let width = appearance.width, height = 500;
  if (data.rack) {
    width = appearance.width + 270 + 4*(appearance.padWidth-86) + 3*appearance.padGap + 2*(appearance.padding-9);
    height = 470 + 8*appearance.padHeight + appearance.waveform/2;
  } else if (data.pattern) height = 680;
  else if (data.sequencer) height = 480;
  else if (data.morph) { width = 340; height = 560; }
  else if (data.macroXy) { width = 460; height = 640; }
  else if (data.modulator) height = 580;
  else if (data.effect) height = "cutoff" in data.effect
    ? 280 + appearance.filterGraphHeight + appearance.filterGraphPadding + appearance.filterGraphOffset
    : 500;
  else if (!data.sourceId) { width = appearance.width*1.2; height = 320 + appearance.waveform; }
  else { width = appearance.width + appearance.gridPitch * 1.5; height = 700 + appearance.waveform + appearance.knob; }
  return {width:Math.round(width),height:Math.max(appearance.height,Math.round(height+grow))};
}
function nodeSize(node:SoundThingNode, appearance:Appearance): {width:number;height:number} {
  const estimate = estimatedSize(node.data,appearance);
  return {width:node.measured?.width??estimate.width,height:node.measured?.height??estimate.height};
}
// Grid layout with per-column widths and per-row heights, so a wide rack
// or tall sound card widens its whole column/row instead of overlapping
// the next card. Used by Reset cards and Arrange.
function layoutCards(nodes:SoundThingNode[], appearance:Appearance):SoundThingNode[] {
  const columns = Math.max(1,appearance.columns);
  const sizes = nodes.map(node=>nodeSize(node,appearance));
  const columnWidths = Array.from({length:columns},(_,col)=>
    Math.max(0,...sizes.filter((_,i)=>i%columns===col).map(size=>size.width)));
  const columnX = columnWidths.map((_,col)=>
    columnWidths.slice(0,col).reduce((sum,width)=>sum+width+appearance.gap,0));
  let rowY = 0, rowHeight = 0;
  return nodes.map((node,i)=>{
    const col = i%columns;
    if (i && !col) { rowY += rowHeight + appearance.gap; rowHeight = 0; }
    rowHeight = Math.max(rowHeight,sizes[i].height);
    return {...node,position:{x:columnX[col],y:rowY}};
  });
}
// Preserve existing preview node coordinates and place only the incoming card.
function placePreviewCard(current:SoundThingNode[], card:SoundThingNode, appearance:Appearance):SoundThingNode[] {
  const measured = card.measured?.width && card.measured?.height ? card.measured : estimatedSize(card.data,appearance);
  const occupied = current.map(node=>({...node,measured:nodeSize(node,appearance)}));
  const placed = appendCard(occupied,{...card,measured}).at(-1)!;
  return [...current,{...card,position:placed.position}];
}
function Playground() {
  const [appearance,setAppearance] = useState(loadAppearance);
  const appearanceRef = useRef(appearance);
  appearanceRef.current = appearance;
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
  const [nodes,setNodes,applyNodesChange] = useNodesState<SoundThingNode>([]);
  const separateFrame = useRef<number|null>(null);
  const resizedCards = useRef(new Set<string>());
  // Things shouldn't overlap in the playground: when a slider grows cards
  // (or a drag ends on another card), separate them like the workspace
  // does, instead of leaving the overlap until Arrange is pressed.
  const onNodesChange = useCallback((changes:NodeChange<SoundThingNode>[])=>{
    applyNodesChange(changes);
    let separate = false;
    for (const change of changes) {
      if (change.type==="dimensions" && change.dimensions) { resizedCards.current.add(change.id); separate = true; }
      if (change.type==="position" && change.dragging===false) { resizedCards.current.add(change.id); separate = true; }
    }
    if (!separate || separateFrame.current!==null) return;
    separateFrame.current = requestAnimationFrame(()=>{
      separateFrame.current = null;
      const resized = resizedCards.current;
      resizedCards.current = new Set();
      setNodes(current=>separateMeasuredCards(current,resized));
    });
  },[applyNodesChange,setNodes]);
  const [locked,setLocked] = useState<ReadonlySet<string>>(new Set());
  const [example,setExample] = useState(examples[0].id);
  const [storageNotice,setStorageNotice] = useState("");
  // Recent-chrome preview state: appearance only, mirrors the workspace
  // top/bottom bars, toast, Files/Settings panels and master section.
  const [armedId,setArmedId] = useState<string|null>("preview-rack");
  const [resonatorHeld,setResonatorHeld] = useState<ReadonlyMap<string,readonly number[]>>(new Map());
  const [synthHeld,setSynthHeld] = useState<ReadonlyMap<string,readonly number[]>>(new Map());
  const [toast,setToast] = useState("");
  const toastTimer = useRef<number|undefined>(undefined);
  const showToast = useCallback((message:string)=>{
    setToast(message);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(()=>setToast(""),4500);
  },[]);
  const [filesOpen,setFilesOpen] = useState(false);
  const [settingsOpen,setSettingsOpen] = useState(false);
  const [shortcutsOpen,setShortcutsOpen] = useState(false);
  const [transportPlaying,setTransportPlaying] = useState(false);
  const [metronome,setMetronome] = useState(false);
  const [countIn,setCountIn] = useState(false);
  const [masterBpm,setMasterBpm] = useState(120);
  const [tapCount,setTapCount] = useState(0);
  const [limiter,setLimiter] = useState(defaultMasterLimiter);
  const [masterEq,setMasterEq] = useState<EqSettings>({...defaultEq,bands:[{frequency:100,gainDb:5,q:0.7},{frequency:400,gainDb:-4,q:1.2},{frequency:1600,gainDb:6,q:1},{frequency:6400,gainDb:3,q:0.7}]});
  const [enabledInputs,setEnabledInputs] = useState<ReadonlySet<string>>(new Set(["usb-1","usb-2"]));
  const [exampleSensitivity,setExampleSensitivity] = useState(60);
  const [scenes,setScenes] = useState<Scene[]>([{name:"Scene 1",cards:["preview-sample","preview-rack"]},{name:"Scene 2",cards:["preview-instrument","preview-sequencer"]}]);
  const [queuedScene,setQueuedScene] = useState<Scene|null>(null);
  const [perform,setPerform] = useState(false);
  const [recordSource,setRecordSource] = useState("master");
  const [exampleSteps,setExampleSteps] = useState<boolean[]>(Array.from({length:16},(_,i)=>i%4===0||i===14));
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
      onPadPlay:async()=>undefined,onArm:id=>setArmedId(current=>current===id?null:id),onAudioDrop:noop,onStageFile:noop,onMakeStaged:noop,onCreationChange:(id,changes)=>patch(id,d=>({creation:{tool:"draw",toneShape:"Sine",noiseShape:"White noise",seconds:1,frequency:261.63,drawing:[],...d.creation,...changes}})),onLoadImpulse:noop,onImageModeChange:noop,onRandomize:(id,mode)=>patch(id,d=>randomizedCard(d,Math.random,mode)),
      onMorph:(id,action)=>patch(id,d=>{const morph=d.morph??defaultMorph;
        if(action.kind==="xy")return{morph:{...morph,x:action.x,y:action.y}};
        if(action.kind==="settings")return{morph:{...morph,...(action.mutationAmount!==undefined&&{mutationAmount:action.mutationAmount}),...(action.mutationSeed!==undefined&&{mutationSeed:action.mutationSeed})}};
        if(action.kind==="capture"){const states=[...morph.states] as typeof morph.states;states[action.corner]={"preview-filter":{params:{cutoff:50}}};return{morph:{...morph,states,original:morph.original??states[action.corner]??undefined}};}
        if(action.kind==="mutate")return{morph:{...morph,mutationGeneration:morph.mutationGeneration+1}};
        return{morph:{...morph,mutationGeneration:0}};}),
      onMacroXy:(id,action)=>patch(id,d=>{const macro=normalizeMacroXy(d.macroXy??defaultMacroXy);
        if(action.kind==="xy")return{macroXy:{...macro,x:action.x,y:action.y}};
        if(action.kind==="targets")return{macroXy:{...macro,[action.axis==="x"?"xTargets":"yTargets"]:action.targets.map(({fresh,...target})=>target)}};
        if(action.kind==="knob")return{macroXy:{...macro,knobs:macro.knobs.map((k,i)=>i===action.index?{...k,value:action.value}:k)}};
        if(action.kind==="knobTargets")return{macroXy:{...macro,knobs:macro.knobs.map((k,i)=>i===action.index?{...k,targets:action.targets.map(({fresh,...target})=>target)}:k)}};
        return{macroXy:{...macro,knobs:macro.knobs.map((k,i)=>i===action.index?{...k,name:action.name}:k)}};}),
      onPatternChange:(id,pattern)=>patch(id,{pattern}),onPatternPlay:id=>patch(id,{playing:true,patternCells:[0,0]}),onPatternStop:id=>patch(id,{playing:false,patternCells:undefined}),
      onSequencerChange:(id,sequencer)=>patch(id,{sequencer}),onSequencerPlay:id=>patch(id,{sequencePlaying:true,sequenceStep:0}),onSequencerStop:id=>patch(id,{sequencePlaying:undefined,sequenceStep:undefined}),
      onRackSequencePlay:id=>patch(id,{sequencePlaying:true,sequenceStep:0}),onRackSequenceStop:id=>patch(id,{sequencePlaying:undefined,sequenceStep:undefined}),
      onGenerate:id=>patch(id,{sourceId:"appearance-fixture",duration:4,sampleStart:0,sampleEnd:4,loopStart:0,loopEnd:4,waveform}),
      onAudioEdit:(id,edit)=>{if(edit==="reverse")patch(id,d=>({waveform:[...d.waveform].reverse()}));},
      onPartsChange:(id,parts)=>patch(id,{parts}),onPianoError:noop,
      onInstrumentChange:(id,changes)=>patch(id,d=>({instrument:{...defaultInstrument,...d.instrument,...changes}})),
      onTempoChange:(id,tempo)=>patch(id,{tempo}),onLoopRecordingChange:(id,loopRecording)=>patch(id,{loopRecording}),
      onUndoOverdub:noop,onOverdub:noop,onOverdubSource:(id,overdubSource)=>patch(id,{overdubSource}),
      onDuplicate:id=>setNodes(current=>{const original=current.find(n=>n.id===id);return original?placePreviewCard(current,{...original,id:crypto.randomUUID(),selected:false,position:{x:original.position.x+70,y:original.position.y+70},data:{...original.data,sourceName:original.data.sourceName+" copy"}},appearanceRef.current):current;}),
      ...extra
    }
  }),[patch,setNodes]);
  const resetCards = useCallback(()=>{
    setLocked(new Set());
    // Layout at the current appearance (stored slider values included),
    // not the defaults: reset spacing must fit the cards as they render.
    setNodes(layoutCards(examples.map(e=>makeNode(e.id,e.name,e.data)),appearanceRef.current));
  },[makeNode,setNodes]);
  useEffect(()=>{resetCards();},[resetCards]);
  useEffect(()=>{try{localStorage.setItem(storageKey,JSON.stringify({...appearance,tab}));}catch{setStorageNotice("Appearance storage unavailable; export to keep changes.");}},[appearance,tab]);
  const update = <K extends keyof Appearance,>(key:K,value:Appearance[K])=>setAppearance(current=>({...current,[key]:value}));
  const resetSetting = <K extends keyof Appearance,>(key:K) => update(key,baseline[key]);
  const resetButton = (key:keyof Appearance,label:string) => <button type="button" className="playground-reset" aria-label={`Reset ${label}`} title={`Reset ${label} to workspace default`} disabled={appearance[key]===baseline[key]} onClick={()=>resetSetting(key)}>↶</button>;
  const checks = [["gradient","Card gradient"],["knobGradient","Knob gradient"],["stacked","Labels above knobs"],["wires","Show wires"]] as const;
  const checkRow = ([key,label]:typeof checks[number]) => <div className="playground-check" key={key}><label><input type="checkbox" checked={appearance[key]} onChange={e=>update(key,e.target.checked)}/> {label}</label>{resetButton(key,label)}</div>;
  const arrange = () => {
    setNodes(current=>layoutCards(current,appearance));
    requestAnimationFrame(()=>requestAnimationFrame(()=>void fitView({padding:0.12,duration:180})));
  };
  const addExample = (id:string) => {
    const e=examples.find(x=>x.id===id)!;const view=getViewport();
    setNodes(current=>placePreviewCard(current,makeNode(crypto.randomUUID(),e.name,e.data,{x:(80-view.x)/view.zoom,y:(80-view.y)/view.zoom}),appearance));
    showToast(`${e.name} card added`);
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
    effects,outputs,bpm:120,signalSources:nodes.filter(n=>n.data.sourceId||n.data.effect).map(n=>({id:n.id,name:n.data.sourceName,kind:n.data.rack?"Drum rack":n.data.effect?"Effect":"Sound card"})),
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
    <header className="topbar playground-topbar">
      <div className="toolbar">
        <div className="toolbar-group toolbar-project" role="group" aria-label="Project">
          <button type="button" className="toolbar-button" title="New project" onClick={()=>showToast("New project (preview)")}>New</button>
          <button type="button" className="toolbar-button" onClick={()=>showToast("Saved (preview)")}>Save</button>
          <button type="button" className="toolbar-button" onClick={()=>showToast("Open project (preview)")}>Open</button>
          <button type="button" className="toolbar-button" aria-expanded={filesOpen} aria-controls="playground-files-panel"
            onClick={()=>setFilesOpen(open=>!open)}>Files</button>
          <div className="history-controls" role="group" aria-label="Edit history">
            <button type="button" className="toolbar-button" aria-label="Undo" onClick={()=>showToast("Undo (preview)")}>↶</button>
            <button type="button" className="toolbar-button" aria-label="Redo" onClick={()=>showToast("Redo (preview)")}>↷</button>
          </div>
        </div>
        <div className="toolbar-group toolbar-add" role="group" aria-label="Add">
          <button type="button" className="toolbar-button" onClick={()=>addExample("preview-blank")}>Sound</button>
          <select className="toolbar-button" aria-label="Add effects or modulation" value=""
            onChange={event=>{const type=event.currentTarget.value;
              const id={Filter:"preview-filter",EQ:"preview-eq",Delay:"preview-delay",Reverb:"preview-reverb",Ducker:"preview-ducker",Drive:"preview-distortion",Compressor:"preview-compressor",Limiter:"preview-limiter",Resonator:"preview-resonator",Tape:"preview-tape",Synth:"preview-synth",Slicer:"preview-shuffler",Granulator:"preview-granulator",Degrade:"preview-bitcrush","Note Echo":"preview-noteEcho","Note Player":"preview-noteFx",Vocoder:"preview-vocoder","Cross-synthesis":"preview-crossSynth","Physical modeling":"preview-physical",Bus:"preview-bus","Live Input":"preview-liveInput","Modulation FX":"preview-modulationFx","Pitch shifter":"preview-pitchShift","Transient shaper":"preview-transient",Gate:"preview-gate","Frequency shifter":"preview-freqShift",Crossfader:"preview-crossfader",Morph:"preview-morph","Macro XY":"preview-macroXy"}[type];
              if(id)addExample(id);}}>
            <option value="" disabled hidden>Effect</option>
            {["Filter","EQ","Delay","Reverb","Ducker","Drive","Compressor","Limiter","Resonator","Tape","Synth","Slicer","Granulator","Degrade","Note Echo","Note Player","Vocoder","Cross-synthesis","Physical modeling","Bus","Live Input","Frequency shifter","Crossfader","Morph","Macro XY"].map(type=><option key={type} value={type}>{type}</option>)}
          </select>
          <button type="button" className="toolbar-button" onClick={()=>addExample("preview-pattern")}>Chain</button>
          <button type="button" className="toolbar-button" onClick={()=>addExample("preview-sequencer")}>Sequencer</button>
          <button type="button" className="toolbar-button" onClick={()=>addExample("preview-lfo")}>LFO</button>
          <button type="button" className="toolbar-button" onClick={()=>addExample("preview-automation")}>Automation</button>
        </div>
        <div className="toolbar-group toolbar-view" role="group" aria-label="View">
          <button type="button" className="toolbar-button" onClick={arrange}>Arrange</button>
          <button type="button" className="toolbar-button" title="Select all cards (Ctrl or Command + A)"
            disabled={!nodes.length || nodes.every(n=>n.selected)}
            onClick={()=>setNodes(current=>current.map(n=>n.selected?n:{...n,selected:true}))}>Select all</button>
          <button type="button" className="toolbar-button" disabled={!nodes.some(n=>n.selected)}
            onClick={()=>void fitView({nodes:nodes.filter(n=>n.selected).map(n=>({id:n.id})),padding:0.15,duration:180})}>Zoom selection</button>
          <details className="wire-visibility">
            <summary className="toolbar-button">Wires</summary>
            <div className="wire-visibility-menu">
              <label><input type="checkbox" checked={appearance.wires}
                onChange={e=>update("wires",e.target.checked)} />Show wires</label>
            </div>
          </details>
          <button type="button" className="toolbar-button" aria-label="Settings" title="Settings" aria-expanded={settingsOpen}
            aria-controls="playground-settings-panel" onClick={()=>setSettingsOpen(open=>!open)}>⚙</button>
          <button type="button" className="toolbar-button" aria-label="Keyboard shortcuts" title="Keyboard shortcuts (?)"
            aria-expanded={shortcutsOpen} onClick={()=>setShortcutsOpen(open=>!open)}>?</button>
          <a className="toolbar-button" href={window.location.pathname}>Main workspace</a>
        </div>
      </div>
      <div className="playground-top-note"><strong>SoundThing · Playground</strong><small>Appearance only · no audio or project changes · zoom out for overview tiles</small></div>
    </header>
    <div className="playground-body">
      <aside className="playground-sidebar" aria-label="Appearance controls">
        <div className="playground-tabs" role="tablist" aria-label="Playground sections">
          <button type="button" role="tab" aria-selected={tab==="theme"} className={tab==="theme"?"playground-tab active":"playground-tab"} onClick={()=>setTab("theme")}>Theme</button>
          <button type="button" role="tab" aria-selected={tab==="ui"} className={tab==="ui"?"playground-tab active":"playground-tab"} onClick={()=>setTab("ui")}>UI</button>
        </div>
        {storageNotice&&<small role="status">{storageNotice}</small>}
        {tab==="theme" ? <div role="tabpanel" aria-label="Theme controls">
        <p className="playground-tab-note">Colors, gradients and canvas background — these save into a theme.</p>
        <section><h2>Canvas</h2>
          <div className="playground-check"><label>Canvas style <select aria-label="Canvas style" value={appearance.tiledCanvas?"tiled":"canvas"}
            onChange={e=>update("tiledCanvas",e.target.value==="tiled")}>
            <option value="canvas">Canvas</option><option value="tiled">Canvas tiled</option>
          </select></label>{resetButton("tiledCanvas","Canvas style")}</div>
          <div className="playground-check"><label>Background <select aria-label="Canvas background" value={appearance.background}
            onChange={e=>update("background",e.target.value as Appearance["background"])}>
            <option value="dots">Dots</option><option value="grid">Grid</option><option value="poles">Poles</option><option value="none">None</option>
          </select></label>{resetButton("background","Canvas background")}</div>
          <small>Part of the theme: choosing a theme in the workspace switches the canvas style and overlay. Canvas tiled is a checker floor in the Tile dark / Tile light colors below, behind the grid, dots or poles — None leaves just the tiles. Grid spacing is in the UI tab.</small>
        </section>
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
            <div className="component-row component-stack"><span>Transport strip</span>
              <div className="transport-strip" role="group" aria-label="Transport strip example">
                <button type="button" className="transport-button">Play</button>
                <button type="button" className="stop-button">Stop</button>
                <label className="mode-control"><select aria-label="Mode example" defaultValue="loop"><option value="one-shot">One-Shot</option><option value="loop">Loop</option></select></label>
                <button type="button" className="transport-button transport-rec">● Rec</button>
                <label className="overdub-source"><select aria-label="Record from example" defaultValue="other"><option value="other">From Other cards</option><option value="mic">From Mic</option></select></label>
                <span className="dj-sync"><button type="button" className="card-action" aria-pressed="true">SYNC</button>
                  <select aria-label="Quantize example" defaultValue="bar"><option value="beat">Beat</option><option value="bar">Bar</option></select>
                  <button type="button" className="card-action" aria-label="Bend down example">−</button>
                  <button type="button" className="card-action" aria-label="Bend up example">+</button></span>
              </div>
            </div>
            <div className="component-row component-stack"><span>Overview tile</span>
              <div className="playground-overview-tile" role="group" aria-label="Overview tile example" style={{color:cardColorHex.blue}}>
                <span>Drum rack</span><strong>Drum rack</strong>
                <div className="overview-actions">
                  <button type="button" className="overview-toggle overview-arm" aria-pressed={armedId==="preview-rack"}
                    onClick={()=>setArmedId(current=>current==="preview-rack"?null:"preview-rack")}>Arm</button>
                  <button type="button" className="overview-toggle" onClick={()=>showToast("Play groove (preview)")}>Play groove</button>
                </div>
              </div>
              <small>Zoom the preview canvas out — real tiles take over below 0.38 zoom.</small>
            </div>
            <div className="component-row component-stack"><span>Sensitivity</span>
              <CardKnob label="Sensitivity example" min={0} max={100} step={1} value={exampleSensitivity} resetValue={60}
                display={value=>`${Math.round(value)}`} onChange={setExampleSensitivity}/>
            </div>
            <div className="component-row component-stack"><span>Sequencer steps</span>
              <div className="step-grid playground-step-grid" role="group" aria-label="Sequencer steps example">
                {exampleSteps.map((on,step)=><button key={step} type="button" aria-label={`Example step ${step+1}`} aria-pressed={on}
                  className={`step-button${step%4===0?" step-beat":""}${step===4?" step-current":""}`}
                  onClick={()=>setExampleSteps(current=>current.map((v,i)=>i===step?!v:v))}/>)}
              </div>
            </div>
            <div className="component-row component-stack"><span>Rack randomize + waveform</span>
              <div>
                <button type="button" className="card-action rack-randomize" aria-label="Randomize knobs example" onClick={()=>showToast("Randomize knobs (preview)")}><span aria-hidden="true">⚄</span><span>Knobs</span></button>{" "}
                <button type="button" className="card-action rack-randomize" aria-label="Randomize pads example" onClick={()=>showToast("Randomize pads (preview)")}><span aria-hidden="true">⚄</span><span>Pads</span></button>{" "}
                <button type="button" className="card-action" onClick={()=>showToast("Waveform Select all (preview)")}>Select all</button>{" "}
                <button type="button" className="card-action" onClick={()=>showToast("Zoom to selection (preview)")}>Zoom to selection</button>
              </div>
              <small>Dice with Knobs/Pads below on the rack; waveform Select all sits left of Zoom to selection.</small>
            </div>
            <div className="component-row component-stack"><span>Demo banner</span>
              <div className="demo-banner" style={{position:"static",transform:"none"}} role="status">
                <span>Demo project — press ▶ Play or launch Intro in Scenes. SYNC bass, Chain swing/seed, Morph XY, Note Player Play. Edit anything to make it yours.</span>
                <button type="button" className="toolbar-button" onClick={()=>showToast("Demo dismissed (preview)")}>Clear demo</button>
              </div>
            </div>
            <div className="component-row component-stack"><span>Toast + scrollbar</span>
              <div className="status-toast playground-toast-example" role="status">Panic — all sound stopped</div>
              <div className="playground-scroll-example" aria-label="Scrollbar example" tabIndex={0}>
                {["Recent projects","In canvas","kick.wav","snare.wav","break-loop.wav","sub.wav","pad.wav","arp.wav"].map(row=><div key={row}>{row}</div>)}
              </div>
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
          <button className="toolbar-button" onClick={()=>addExample(example)}>Add card</button>
          <button className="toolbar-button" onClick={()=>void fitView({padding:0.12,duration:180})}>Fit view</button>
          <button className="toolbar-button" onClick={resetCards}>Reset cards</button>
        </div>
        <div className="playground-canvas" aria-label="Preview canvas" data-performance-mode={perform||undefined}>
          <instrumentRouting.Provider value={{armedId,receiverId:armedId??undefined,midiInput:false,resonatorHeld,setResonatorHeld:(id,notes)=>setResonatorHeld(current=>new Map(current).set(id,notes)),synthHeld,setSynthHeld:(id,notes)=>setSynthHeld(current=>new Map(current).set(id,notes)),effectHeld:new Map(),setEffectHeldNote:()=>{},playNoteWire:()=>{},captureEvent:()=>{},notePlayers:new Set(),toggleNotePlayer:()=>{}}}>
          <routingControls.Provider value={context}>
          <patternSourcesContext.Provider value={[{id:"preview-sample",name:"Sound",kind:"Sound",color:"green"},{id:"preview-rack",name:"Drum rack",kind:"Drum rack",color:"blue"},{id:"preview-instrument",name:"Sound 2",kind:"Sound",color:"purple"},{id:"preview-delay",name:"Delay",kind:"Effect",color:"amber",effect:defaultDelay,parameters:["feedback","mix","outputGain"]}]}>
            <cardViewContext.Provider value={{locked,toggleLock:id=>setLocked(current=>{const next=new Set(current);if(next.has(id))next.delete(id);else next.add(id);return next;})}}>
              <ReactFlow<SoundThingNode> nodes={nodes.map(n=>({...n,draggable:!locked.has(n.id)}))} edges={edges} nodeTypes={nodeTypes} onNodesChange={onNodesChange} onConnect={connect} defaultViewport={{x:24,y:24,zoom:0.62}} minZoom={0.1} maxZoom={2} panOnDrag={[1,2]} selectionOnDrag>
                {appearance.tiledCanvas&&<CanvasTiles pitch={appearance.gridPitch} dark={appearance.tileDark} light={appearance.tileLight}/>}
                {appearance.background==="poles"
                  ? <CanvasPoles color={appearance.grid} pitch={appearance.gridPitch*4}/>
                  : appearance.background!=="none"&&<Background gap={appearance.gridPitch} color={appearance.grid} size={canvasDotSize} lineWidth={appearance.background==="grid"?1:1.5}
                  offset={appearance.background==="dots"?-(appearance.gridPitch-canvasDotSize)/2:0}
                  variant={appearance.background==="grid"?BackgroundVariant.Lines:BackgroundVariant.Dots}/>}<Controls showInteractive={false}/>
              </ReactFlow>
            </cardViewContext.Provider>
          </patternSourcesContext.Provider>
          </routingControls.Provider>
          </instrumentRouting.Provider>
          {filesOpen && <aside className="files-panel playground-files-panel" id="playground-files-panel" aria-label="Files preview">
            <header><strong>Files</strong><button type="button" className="toolbar-button" aria-label="Close Files preview" onClick={()=>setFilesOpen(false)}>×</button></header>
            <div className="files-section"><div className="files-section-head"><strong>Recent projects</strong><button type="button" className="files-clear" onClick={()=>showToast("Recent projects cleared (preview)")}>Clear</button></div>
              <ul className="files-list files-recent-list" aria-label="Recent projects">
                {["jungle-track.soundthing","demo.soundthing"].map(name=><li key={name}><button type="button" className="files-entry" onClick={()=>showToast(`Open ${name} (preview)`)}>
                  <span className="files-entry-icon" aria-hidden="true">▣</span><span>{name}</span></button></li>)}
              </ul></div>
            <div className="files-section"><div className="files-section-head"><strong>In canvas</strong></div>
              <ul className="files-list files-canvas-list" aria-label="In canvas sounds">
                {nodes.filter(n=>!n.data.effect&&!n.data.modulator&&!n.data.pattern&&!n.data.sequencer).map(n=><li key={n.id}>
                  <button type="button" className="files-entry" aria-current={n.selected||undefined}
                    onClick={()=>{setNodes(current=>current.map(node=>({...node,selected:node.id===n.id})));
                      void fitView({nodes:[{id:n.id}],padding:0.2,maxZoom:1,duration:180});}}>
                    <span className="files-sound-dot" aria-hidden="true" style={{color:n.data.color?cardColorHex[n.data.color]:"var(--pg-muted)"}}>●</span>
                    <span>{n.data.sourceName}</span></button></li>)}
              </ul></div>
            <div className="files-separator" aria-hidden="true" />
            <div className="files-actions"><button type="button" className="toolbar-button" onClick={()=>showToast("Choose folder (preview)")}>Choose folder</button>
              <button type="button" className="toolbar-button" onClick={()=>showToast("Add files (preview)")}>Add files…</button></div>
            <ul className="files-list playground-folder-list" aria-label="Folder sounds">
              {["kick.wav","snare.wav","break-loop.wav","sub.wav","pad.wav","arp.wav","hats.wav","vox.wav"].map(name=><li key={name} className="files-audio-row">
                <button type="button" className="files-entry" onClick={()=>showToast(`Add ${name} (preview)`)}>
                  <span className="files-entry-icon" aria-hidden="true">♪</span><span>{name}</span></button>
                <button type="button" className="files-audition" aria-label={`Preview ${name}`} onClick={()=>showToast(`Preview ${name} (preview)`)}>▶</button></li>)}
            </ul>
          </aside>}
          {settingsOpen && <aside className="settings-panel playground-settings-panel" id="playground-settings-panel" aria-label="Settings preview">
            <header><strong>Settings</strong><button type="button" className="toolbar-button" aria-label="Close Settings preview" onClick={()=>setSettingsOpen(false)}>×</button></header>
            <section aria-label="Audio inputs"><h2>Audio inputs</h2>
              <div className="audio-inputs" role="group" aria-label="Recording inputs">
                {[{id:"usb-1",name:"USB Interface Ch 1",level:72},{id:"usb-2",name:"USB Interface Ch 2",level:38},
                  {id:"mic",name:"Built-in Mic",level:55},{id:"line",name:"Line In",level:0}].map(device=>{
                  const enabled=enabledInputs.has(device.id);
                  return <label key={device.id} className={`audio-input${enabled?" selected":""}`}>
                    <span className="audio-input-head">
                      <input type="checkbox" name="audio-input" value={device.id} checked={enabled}
                        onChange={e=>{const checked=e.currentTarget.checked;
                          setEnabledInputs(current=>{const next=new Set(current);
                          if(checked)next.add(device.id);else next.delete(device.id);return next;});}}/>
                      <span className="audio-input-name">{device.name}</span>
                      {enabled&&<span className="audio-input-badge">Recording</span>}
                    </span>
                    <span className="audio-input-meter" role="meter" aria-label={`${device.name} level`}
                      aria-valuemin={0} aria-valuemax={100} aria-valuenow={enabled?device.level:0}>
                      <span className="audio-input-fill" style={{width:`${enabled?device.level:0}%`}}/></span>
                  </label>;})}
              </div>
              <p>Several inputs can record at once; meters stay live while Settings is open.</p>
            </section>
            <section aria-label="Performance"><h2>Performance</h2>
              <p>Adaptive visuals throttle meters and playheads under load; audio is untouched.</p>
              {Array.from({length:8},(_,i)=><p key={i}>Settings row {i+1} — scrollbar matches Files.</p>)}
            </section>
          </aside>}
          {shortcutsOpen && <div className="shortcuts-backdrop playground-shortcuts" onClick={()=>setShortcutsOpen(false)}>
            <div className="shortcuts-panel" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts" onClick={e=>e.stopPropagation()}>
              <div className="shortcuts-head"><h2>Keyboard shortcuts</h2>
                <button type="button" className="toolbar-button" aria-label="Close keyboard shortcuts" onClick={()=>setShortcutsOpen(false)}>×</button></div>
              <dl className="shortcuts-list">
                {[["W A S D","Pan canvas (Shift: fast)"],["Ctrl/⌘ + A","Select all cards"],["Shift + F","Zoom to selected card(s)"],
                  ["Right-click wire","Wire menu with Delete"],["?","This shortcuts list"],
                  ["Ctrl/⌘ + S","Save (Shift: Save As)"],["Ctrl/⌘ + Z","Undo"],["Esc","Close menus and dialogs"]]
                  .map(([keys,what])=><div key={keys}><dt>{keys}</dt><dd>{what}</dd></div>)}
              </dl>
            </div>
          </div>}
          {toast && <div className="status-toast playground-toast" role="status">{toast}</div>}
        </div>
        <div id="scene-strip-host" />
        <footer className="statusbar playground-statusbar">
          <div className="transport-group" role="group" aria-label="Transport">
            <button type="button" className="toolbar-button transport-play" aria-label="Play all" aria-pressed={transportPlaying}
              onClick={()=>{setTransportPlaying(true);showToast("Playing all (preview)");}}>▶ Play</button>
            <button type="button" className="toolbar-button" aria-label="Stop all"
              onClick={()=>{setTransportPlaying(false);showToast("Stopped (preview)");}}>■ Stop</button>
            <ScenePanel learning={null} learn={() => showToast("MIDI learning is available on the main canvas")}
              update={(scene, patch) => setScenes(list => list.map(s => s === scene ? { ...s, ...patch } : s))}
              scenes={scenes} queued={queuedScene} disabled={false}
              capture={name=>{const scene={name:name.trim()||`Scene ${scenes.length+1}`,cards:nodes.filter(n=>n.selected).map(n=>n.id)};
                if(!scene.cards.length){showToast("Select cards to capture a scene (preview)");return false;}
                if(scenes.some(x=>x.name===scene.name)){showToast("Choose a different scene name.");return false;}
                setScenes(current=>[...current,scene]);showToast(`${scene.name} captured (preview)`);return true;}}
              launch={scene=>{setQueuedScene(current=>current===scene?null:scene);showToast(queuedScene===scene?"Scene launch cancelled":`${scene.name} queued for next bar (preview)`);}}
              remove={scene=>{if(queuedScene===scene)setQueuedScene(null);setScenes(current=>current.filter(x=>x!==scene));}} />
            <button type="button" className="toolbar-button click-toggle" aria-label="Metronome" aria-pressed={metronome}
              onClick={()=>setMetronome(v=>!v)}>Metronome</button>
            <button type="button" className="toolbar-button click-toggle" aria-label="Recording count-in" aria-pressed={countIn}
              onClick={()=>setCountIn(v=>!v)}>Count-in</button>
            <details className="record-menu">
              <summary className="toolbar-button record-button"><span className="record-dot" aria-hidden="true" />Record</summary>
              <div className="record-options">
                <label>Source <select aria-label="Recording source" value={recordSource} onChange={e=>setRecordSource(e.target.value)}>
                  <option value="master">SoundThing</option><option value="mic">Microphone / audio input</option><option value="share">Shared audio</option>
                </select></label>
                {recordSource!=="master"&&<label><input type="checkbox" defaultChecked /> Include SoundThing</label>}
                <button type="button" className="toolbar-button primary" onClick={()=>showToast("Record (preview)")}>Start recording</button>
              </div>
            </details>
            <button type="button" className="toolbar-button" title="Moments: recent audio and recent actions (preview)"
              onClick={()=>showToast("Moments (preview)")}>↺ Moments</button>
            <button type="button" className="toolbar-button panic-button"
              onClick={()=>{setTransportPlaying(false);showToast("Panic — all sound stopped");}}>Panic</button>
            <button type="button" className="toolbar-button" aria-pressed={perform}
              title="Hide detailed editing controls while performing" onClick={()=>setPerform(v=>!v)}>Perform</button>
          </div>
          <span className="master-tempo"><label>BPM <input aria-label="Master BPM" type="number" min={20} max={400} value={masterBpm}
            onChange={e=>setMasterBpm(Math.max(20,Math.min(400,e.currentTarget.valueAsNumber||120)))}/></label>
            <button type="button" className="tap-tempo" aria-label="Tap tempo" data-taps={tapCount}
              onClick={()=>{setTapCount(c=>c+1);showToast("Tap tempo (preview)");}}>Tap{tapCount>1?` · ${tapCount}`:""}</button></span>
          <MasterMeter limiter={limiter} onLimiterChange={setLimiter} eq={masterEq} onEqChange={setMasterEq}/>
        </footer>
      </div>
    </div>
  </main>;
}
export default function AppearancePlayground(){return <ReactFlowProvider><Playground/></ReactFlowProvider>;}
