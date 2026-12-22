// Accepted appearance baseline, promoted from the user's playground export.
// The playground can override these values locally without modifying the workspace.
export const defaultAppearance = {
  canvas:"#141210",surface:"#28231f",panel:"#1b1917",text:"#eee8df",muted:"#a39a90",border:"#51453a",
  accent:"#c99a75",grid:"#6b5847",tileDark:"#121112",tileLight:"#b1b3b8",effect:"#aac9ac",modulation:"#a6ccd8",
  waveformColor:"#dfa982",waveformBackground:"#171513",knobLight:"#51483d",knobDark:"#27221e",faderColor:"#a6e0c7",sliderFill:"#9fc8d3",sliderTrack:"#3c5156",sliderHandle:"#d1ecf3",
  audioWire:"#aac9ac",modulationWire:"#a6ccd8",syncWire:"#bdaccf",sidechainWire:"#d2a572",selectedCard:"#c99a75",
  width:560,height:100,padding:13,radius:0,knob:34,control:28,waveform:120,
  filterGraphWidth:100,filterGraphHeight:112,filterGraphPadding:0,filterGraphOffset:0,
  font:13,gap:20,columns:5,knobColumns:6,padHeight:75,padWidth:75,padGap:0,shadow:35,
  gradient:true,knobGradient:true,stacked:true,background:"dots",tiledCanvas:false,gridPitch:120,wires:true
};

export function installAppearanceDefaults(root: HTMLElement) {
  const a = defaultAppearance;
  const properties = {
    canvas:a.canvas,surface:a.surface,panel:a.panel,text:a.text,muted:a.muted,border:a.border,
    accent:a.accent,grid:a.grid,effect:a.effect,modulation:a.modulation,
    width:a.width+"px",height:a.height+"px",padding:a.padding+"px",radius:a.radius+"px",
    knob:a.knob+"px",control:a.control+"px",waveform:a.waveform+"px",font:a.font+"px",
    knobColumns:String(a.knobColumns),padHeight:a.padHeight+"px",padWidth:a.padWidth+"px",padGap:a.padGap+"px",gridPitch:a.gridPitch+"px",filterGraphPadding:a.filterGraphPadding+"px",filterGraphOffset:a.filterGraphOffset+"px",
    shadowAlpha:String(a.shadow/100),waveformBackground:a.waveformBackground,knobLight:a.knobLight,knobDark:a.knobDark,sliderFill:a.sliderFill,sliderTrack:a.sliderTrack,sliderHandle:a.sliderHandle
  };
  for (const [key,value] of Object.entries(properties)) root.style.setProperty("--design-"+key,value);
}
