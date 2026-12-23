class UtilityFx extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return ["mode","attack","sustain","threshold","range","hold","release"].map(name=>({name,defaultValue:name==="threshold"?.016:name==="release"?.12:0,automationRate:"k-rate"}));
  }
  constructor(){super();this.fast=0;this.slow=0;this.env=0;this.gain=0;this.holdLeft=0;}
  process(inputs,outputs,params){
    const input=inputs[0]||[], key=inputs[1]||[], output=outputs[0];
    const mode=params.mode[0], attack=params.attack[0], sustain=params.sustain[0];
    const threshold=params.threshold[0], range=params.range[0], hold=params.hold[0], release=params.release[0];
    const frames=output[0]?.length||128;
    for(let i=0;i<frames;i++){
      let peak=0,keyPeak=0;
      for(const ch of input) peak=Math.max(peak,Math.abs(ch[i]||0));
      for(const ch of key) keyPeak=Math.max(keyPeak,Math.abs(ch[i]||0));
      const detector=key.length&&keyPeak>0?keyPeak:peak;
      let gain;
      if(mode<.5){
        this.fast += (peak-this.fast)*(peak>this.fast?.35:.002);
        this.slow += (peak-this.slow)*(peak>this.slow?.01:.0007);
        const transient=Math.max(-1,Math.min(1,(this.fast-this.slow)*4));
        const body=Math.min(1,this.slow*3);
        gain=Math.max(.05,Math.min(3,1+attack*transient+sustain*body*.7));
        this.gain += (gain-this.gain)*.08; gain=this.gain;
      } else {
        this.env += (detector-this.env)*(detector>this.env?.4:1-Math.exp(-1/(sampleRate*Math.max(.005,release))));
        if(this.env>=threshold) this.holdLeft=hold*sampleRate;
        else if(this.holdLeft>0) this.holdLeft--;
        const open=this.env>=threshold||this.holdLeft>0;
        const floor=Math.pow(10,-range/20);
        const target=open?1:floor;
        const coeff=target>this.gain?.25:1-Math.exp(-1/(sampleRate*Math.max(.005,release)));
        this.gain += (target-this.gain)*coeff; gain=this.gain;
      }
      for(let c=0;c<output.length;c++) output[c][i]=(input[Math.min(c,input.length-1)]?.[i]||0)*gain;
    }
    return true;
  }
}
registerProcessor("soundthing-utility-fx",UtilityFx);
