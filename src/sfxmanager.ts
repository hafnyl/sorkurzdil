import { clone } from "./basics";

export enum sfx{
    die,
    gunshot0,
    gunshot1,
    tone,
    none,
    kick0,
    kick1,
    kick2,
    ting,
    noise0,
    noise1,
    noise2,
    whistle0,
    whistle1,
    crunch0,
    crunch1,
    crunch2,
    crunch3,
    riff0,
    riff1,
    riff2,
    riff3,
}

export class playback {
    src:string

    starttime=0
    playduration:number|undefined

    speed=1
    volume=1

    constructor(src:string,starttime=0,playduration?:number,volume=0.5,playbackrate=1){
        this.src = src;
        this.starttime = starttime;
        this.playduration = playduration;
        this.volume = volume
        this.speed = playbackrate;
    }

    withspeed(speed:number){
        const robot = clone(this);
        robot.speed = speed;
        return robot;
    }

    withduration(duration:number){
        const robot = clone(this);
        robot.playduration = duration;
        return robot;
    }

    withvolume(volume:number){
        const robot = clone(this);
        robot.volume = volume;
        return robot;
    }
}

export class audiovoices{
    static ctx:AudioContext = new window.AudioContext();
    buffer:AudioBuffer;

    constructor(buffer:AudioBuffer){
        this.buffer = buffer
    }

    static async fromsrc(src:string){
        const r = await fetch(src)
        const ab = await r.arrayBuffer()
        const buffer = await audiovoices.ctx.decodeAudioData(ab)
        return new audiovoices(buffer)
    }

    play(pb:playback,volume:number){
        const source = audiovoices.ctx.createBufferSource()
        source.buffer = this.buffer
        source.playbackRate.value = pb.speed

        const gain = audiovoices.ctx.createGain()
        gain.gain.value = pb.volume * volume
        gain.connect(audiovoices.ctx.destination)
        source.connect(gain)

        source.start(audiovoices.ctx.currentTime,pb.starttime,pb.playduration)
        
        return source
    }
}

export default class sfxManager{
    static sfxvolume = 2;

    static audiocache:{[key:string]:audiovoices}={};

    static PlayFile(src:string){
        return this.PlayPBobject(new playback(src))
    }
    
    static PlayPBobject(pb:playback){
        if(!this.audiocache[pb.src]){
            this.Preloadsrc(pb.src)

            var audio = new Audio(pb.src)
            audio.currentTime = pb.starttime
            audio.preservesPitch = false
            audio.playbackRate = pb.speed
            audio.volume = Math.min(pb.volume * this.sfxvolume,1)
            
            audio.play().catch((e)=>{
                console.error(e)
            })
            if(pb.playduration)
                setTimeout(()=>{
                    audio.pause()
                    audio.remove()
                }, pb.playduration / pb.speed * 1000)
            return audio
        }
        return this.audiocache[pb.src].play(pb,this.sfxvolume)
    }

    private static GetPitchAny(inst:number,pitch:number){
        return new playback("sounds.wav",2.60870748299 * (inst * 4 + pitch),2.608)
    }
    
    static GetPitch(inst:0|1|2|3|4|5|6,pitch:0|1|2|3){
        return this.GetPitchAny(inst,pitch)
    }
    
    static PlayPitch(inst:0|1|2|3|4|5|6,pitch:0|1|2|3){
        return this.PlayPBobject(this.GetPitchAny(inst,pitch))
    }

    static GetSFX(_sfx:sfx){
        return this.GetPitchAny(7,_sfx)
    }
    
    static PlaySfx(_sfx:sfx){
        return this.PlayPBobject(this.GetSFX(_sfx))
    }

    static async Preloadsrc(src:string){
        this.audiocache[src] = await audiovoices.fromsrc(src)
    }

    static Createsrc(src:string,buffer:AudioBuffer){
        this.audiocache[src] = new audiovoices(buffer);
    }

    static async init(){
        await sfxManager.Preloadsrc("sounds.wav")
        await sfxManager.Preloadsrc("stopwatch.wav")

        {
            let buffer = audiovoices.ctx.createBuffer(1,audiovoices.ctx.sampleRate,audiovoices.ctx.sampleRate)
            let data = buffer.getChannelData(0)
            for (let i = 0; i < data.length; i++) {
                data[i] = ((i-audiovoices.ctx.sampleRate)/audiovoices.ctx.sampleRate)**4
            }
            sfxManager.Createsrc("click",buffer)
        }
    }
}
