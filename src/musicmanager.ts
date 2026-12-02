import { clone } from "./basics";
import { audiovoices } from "./sfxmanager";


export class songLayer{
    loopstart:number
    loopend:number
    buffer:AudioBuffer;
    get loopduration(){
        return this.loopend - this.loopstart
    }

    constructor(buffer:AudioBuffer,loopstart:number,loopend:number){
        this.loopstart = loopstart
        this.loopend = loopend
        this.buffer = buffer
    }

    static async fromsrc(src:string,loopstart?:number,loopend?:number){
        const r = await fetch(src)
        const ab = await r.arrayBuffer()
        let buffer = await audiovoices.ctx.decodeAudioData(ab)
        return this.frombuffer(buffer,loopstart,loopend)
    }

    static frombuffer(buffer:AudioBuffer,loopstart?:number,loopend?:number){
        let _loopstart = loopstart===undefined?0:loopstart;
        let _loopend = buffer.duration;
        if(loopend!==undefined)
            _loopend = loopend;

        return new songLayer(buffer,_loopstart,_loopend)
    }
}

/**small enough interval in time to be close enough when playing sounds */
const tepsilon=0.03;
const expconst = -Math.log(0.05)

export class BPAmaker{
    base:songLayer;
    pulse:songLayer;
    alert:songLayer;
    
    constructor(base:songLayer,pulse:songLayer,_alert:songLayer){
        this.base = base
        this.pulse = pulse
        this.alert = _alert
    }
}

export class BPA{
    maker:BPAmaker

    basenode:AudioBufferSourceNode;
    pulsenode:AudioBufferSourceNode;
    pulsegain:GainNode;
    alertnode:AudioBufferSourceNode;
    alertgain:GainNode;

    allgain:GainNode;

    volume=0.5;

    constructor(maker:BPAmaker){
        this.maker = maker

        const base = maker.base
        const pulse = maker.pulse
        const _alert = maker.alert

        const loopduration = Math.min(base.loopduration,pulse.loopduration,_alert.loopduration)
        base.loopend = base.loopstart + loopduration
        pulse.loopend = pulse.loopstart + loopduration
        _alert.loopend = _alert.loopstart + loopduration

        this.allgain = audiovoices.ctx.createGain()
        this.allgain.gain.value = this.volume
        this.allgain.connect(audiovoices.ctx.destination)

        this.pulsegain = audiovoices.ctx.createGain()
        this.pulsegain.gain.value = 1
        this.pulsegain.connect(this.allgain)
        this.alertgain = audiovoices.ctx.createGain()
        this.alertgain.gain.value = 0
        this.alertgain.connect(this.pulsegain)

        this.basenode = audiovoices.ctx.createBufferSource()
        this.basenode.connect(this.allgain)
        this.pulsenode = audiovoices.ctx.createBufferSource()
        this.pulsenode.connect(this.pulsegain)
        this.alertnode = audiovoices.ctx.createBufferSource()
        this.alertnode.connect(this.alertgain)

        this.basenode.buffer = base.buffer;
        this.basenode.loopStart = base.loopstart;
        this.basenode.loopEnd = base.loopend;
        this.basenode.loop=true;
        this.pulsenode.buffer = pulse.buffer;
        this.pulsenode.loopStart = pulse.loopstart;
        this.pulsenode.loopEnd = pulse.loopend;
        this.pulsenode.loop=true;
        this.alertnode.buffer = _alert.buffer;
        this.alertnode.loopStart = _alert.loopstart;
        this.alertnode.loopEnd = _alert.loopend;
        this.alertnode.loop=true;
    }

    /**undefined is initial, null is playing, number is time that the thing should start being inactive */
    private inactivestart:number|null|undefined;
    get playing():boolean{
        if(this.inactivestart===null)
            return true
        if(this.inactivestart===undefined)
            return false
        return audiovoices.ctx.currentTime < this.inactivestart
    }
    get clearable():boolean{
        if(this.inactivestart===null)
            return false
        if(this.inactivestart===undefined)
            return false
        return audiovoices.ctx.currentTime >= this.inactivestart
    }
    get active():boolean{
        return this.inactivestart===null
    }

    play(){
        this.inactivestart=null
        this.basenode.start(audiovoices.ctx.currentTime + tepsilon)
        this.pulsenode.start(audiovoices.ctx.currentTime + tepsilon)
        this.alertnode.start(audiovoices.ctx.currentTime + tepsilon)
    }

    private latealerting=0;
    private latevolume=0.5;
    update(alertgainmultiplier:number){
        if(alertgainmultiplier!=this.latealerting){
            this.latealerting = alertgainmultiplier
            this.alertgain.gain.setTargetAtTime(alertgainmultiplier,audiovoices.ctx.currentTime,0.5/expconst)
        }
        if(this.volume!=this.latevolume){
            this.latevolume = this.volume
            this.allgain.gain.setTargetAtTime(this.volume,audiovoices.ctx.currentTime,2/expconst)
        }
    }

    pulsing = false

    fadeoutpulse(duration:number){
        if(duration<=0)
            throw new Error("invalid duration??")
        this.pulsegain.gain.setValueAtTime(this.pulsegain.gain.value,audiovoices.ctx.currentTime)
        this.pulsegain.gain.setTargetAtTime(0,audiovoices.ctx.currentTime,duration/expconst)
    }

    fadeinpulse(duration:number){
        if(duration<=0)
            throw new Error("invalid duration??")
        this.pulsegain.gain.setValueAtTime(this.pulsegain.gain.value,audiovoices.ctx.currentTime)
        this.pulsegain.gain.setTargetAtTime(1,audiovoices.ctx.currentTime,duration/expconst)
    }

    fadeoutall(duration:number){
        if(duration<=0)
            throw new Error("invalid duration??")
        this.allgain.gain.setTargetAtTime(0,audiovoices.ctx.currentTime,duration/expconst)
        this.inactivestart = audiovoices.ctx.currentTime + duration
    }

    fadeinall(duration:number){
        if(duration<=0)
            throw new Error("invalid duration??")
        this.allgain.gain.setValueAtTime(0.0001,audiovoices.ctx.currentTime)
        this.allgain.gain.setTargetAtTime(this.volume,audiovoices.ctx.currentTime,duration/expconst)
    }
}

export default class musicManager{
    static playings:BPA[]=[]

    static alerting:number=0;

    static playing=false;
    static pulsing=false;

    static update(){
        for (let i = this.playings.length-1; i >=0; i--)
            if(this.playings[i].clearable)
                this.playings.splice(i,1)
        for (let i = this.playings.length-1; i >=0; i--)
            this.playings[i].update(this.alerting)
    }

    static play(bpa:BPAmaker,startwithoutpulse=false){
        const robot = new BPA(bpa)
        this.playings.push(robot)
        if(startwithoutpulse)
            robot.pulsegain.gain.setValueAtTime(0,audiovoices.ctx.currentTime)
        robot.play()
        this.playing = true
        this.pulsing = true
    }

    static fadeoutpulse(duration:number){
        for (let i = this.playings.length-1; i >=0; i--)
            if(this.playings[i].active)
                this.playings[i].fadeoutpulse(duration)
        this.pulsing = false
    }

    static fadeinpulse(duration:number){
        for (let i = this.playings.length-1; i >=0; i--)
            if(this.playings[i].active)
                this.playings[i].fadeinpulse(duration)
        this.pulsing = true
    }

    static fadeinall(duration:number){
        for (let i = this.playings.length-1; i >=0; i--)
            if(this.playings[i].active)
                this.playings[i].fadeinall(duration)
    }

    static fadeoutall(duration:number){
        for (let i = this.playings.length-1; i >=0; i--)
            if(this.playings[i].active)
                this.playings[i].fadeoutall(duration)
        this.playing = false
        this.pulsing = false
    }
}

export class music{
    static music:{[name:string]:BPAmaker} = {}

    static async loadsrc(name:string,srcb:string,srcp:string,srca:string){
        this.music[name] = new BPAmaker(await songLayer.fromsrc(srcb),await songLayer.fromsrc(srcp),await songLayer.fromsrc(srca))
    }

    static async loadsrcshorthand(src:string){
        this.loadsrc(src,`music/${src}b.wav`,`music/${src}p.wav`,`music/${src}a.wav`)
    }

    static async init(){
        await music.loadsrcshorthand("tonogenesis")
    }
}
