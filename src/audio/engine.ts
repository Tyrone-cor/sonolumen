import { type Settings, type Cue, type Analysis, clamp, quiet, type Features } from '../model'
import { Spectrum } from './features'
import { tempo } from './analyze'
import { cache } from './cache'
import { Mixer } from './mixer'
import { SoundScheduler } from './scheduler'
import { audioDefaults, type AudioPreferences } from './preferences'
import { synthesize, type Bank } from './synthesis'
import type { PerspectiveCamera } from 'three'

export class AudioEngine {
    context?: AudioContext
    private mixer?: Mixer
    private scheduler?: SoundScheduler
    private envelope?: GainNode
    private prefs = audioDefaults
    private bank?: Promise<Bank>
    private liveCues = new WeakSet<Cue>()
    private view?: PerspectiveCamera
    private source?: AudioBufferSourceNode
    private input?: MediaStreamAudioSourceNode
    private monitor?: AnalyserNode
    private samples = new Float32Array(4096)
    private spectrum?: Spectrum
    private worker?: Worker
    private anchor = 0
    private offset = 0
    private tailStart?: number
    leadIn = 0
    private generation = 0
    private lastLive = -1
    private current = quiet
    private onsets: number[] = []
    liveBpm = 0
    buffer?: AudioBuffer
    analysis?: Analysis
    live = false
    playing = false
    loop = false
    get volume() {
        return this.prefs.master
    }
    muted = false
    ended = () => {}
    get duration() {
        return this.buffer?.duration || 0
    }
    get time() {
        return this.live ? this.showTime : clamp(this.showTime, 0, this.duration)
    }
    // Visual preroll and the final decay use the same clock as the scheduled audio.
    get showTime() {
        if (this.tailStart !== undefined) return this.duration + this.context!.currentTime - this.tailStart
        if (!this.playing) return this.offset
        const t = this.context!.currentTime - this.anchor
        return this.live || !this.loop || t < 0 ? t : t % this.duration
    }
    prepare() {
        if (this.mixer || this.bank) return
        this.bank = new Promise<Bank>((resolve, reject) => {
            const worker = new Worker(new URL('./synthesis.worker.ts', import.meta.url), { type: 'module' })
            worker.onmessage = ({ data }) => {
                worker.terminate()
                resolve(data)
            }
            worker.onerror = () => {
                worker.terminate()
                reject()
            }
        }).catch(() => synthesize())
    }
    async unlock() {
        const ctx = (this.context ??= new AudioContext())
        const resumed = ctx.resume()
        this.prepare()
        const [, pcm] = await Promise.all([resumed, this.bank])
        if (!this.mixer && pcm) {
            this.mixer = new Mixer(ctx, pcm, this.prefs)
            this.bank = undefined
            if (this.view) this.mixer.camera(this.view)
            this.mixer.configure(this.prefs, this.muted, true)
            this.scheduler = new SoundScheduler(ctx, this.mixer)
        }
        return ctx
    }
    configure(settings: AudioPreferences) {
        if (settings.master !== this.volume || settings === audioDefaults) this.muted = false
        this.prefs = settings
        this.mixer?.configure(settings, this.muted)
    }
    mute(value: boolean) {
        this.muted = value
        this.mixer?.configure(this.prefs, value)
    }
    camera(camera: PerspectiveCamera, settings: Settings) {
        this.view = camera
        this.mixer?.camera(camera, settings)
    }
    score(cues: Cue[], speed: number) {
        this.scheduler?.setScore(cues, speed, this.duration)
    }
    liveShells(cues: Cue[], speed: number) {
        const fresh = cues.filter((c) => !this.liveCues.has(c))
        if (!fresh.length) return
        for (const c of fresh) this.liveCues.add(c)
        this.scheduler?.submit(fresh, speed, this.anchor)
    }
    async manual(c: Cue, speed: number) {
        const token = this.generation
        const ctx = await this.unlock()
        if (token === this.generation)
            this.scheduler?.submit([c], speed, ctx.currentTime - performance.now() / 1000)
    }
    tap() {
        if (!this.context || !this.mixer) return
        const dest = this.context.createMediaStreamDestination()
        this.mixer.master.connect(dest)
        return { track: dest.stream.getAudioTracks()[0], close: () => this.mixer?.master.disconnect(dest) }
    }
    async load(file: File | undefined, progress: (stage: string) => void) {
        this.clear()
        const token = this.generation
        const ctx = await this.unlock()
        let key = 'v3-demo',
            buffer: AudioBuffer | undefined
        if (file) {
            progress('Decoding audio')
            const bytes = await file.arrayBuffer()
            key = crypto.subtle
                ? 'v3-' +
                  ctx.sampleRate +
                  '-' +
                  new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)).join('-')
                : ''
            try {
                buffer = await ctx.decodeAudioData(bytes)
            } catch {
                throw Error(
                    'This file could not be decoded. Try a valid MP3, WAV, AAC, FLAC or Ogg file supported by your browser.',
                )
            }
        }
        const cached = await cache(key)
        if (token !== this.generation) return
        let analysis = cached
        if (!cached || !buffer) {
            let samples: Float32Array | undefined
            if (buffer) {
                progress('Preparing audio')
                const factor = Math.max(1, Math.floor(buffer.sampleRate / 22050))
                samples = new Float32Array(Math.ceil(buffer.length / factor))
                for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
                    const raw = buffer.getChannelData(ch)
                    for (let begin = 0; begin < raw.length; begin += 2 ** 21) {
                        if (begin > 0) await new Promise<void>((resolve) => setTimeout(resolve, 0))
                        if (token !== this.generation) return
                        const end = Math.min(raw.length, begin + 2 ** 21)
                        for (let j = begin; j < end; j++)
                            samples[Math.floor(j / factor)] += raw[j] / (factor * buffer.numberOfChannels)
                    }
                }
            }
            const result = await new Promise<{
                analysis: Analysis
                samples: Float32Array<ArrayBuffer>
                rate: number
            }>((resolve, reject) => {
                const w = (this.worker = new Worker(new URL('./worker.ts', import.meta.url), {
                    type: 'module',
                }))
                w.onmessage = ({ data }) => {
                    if (data.stage) progress(data.stage)
                    else {
                        w.terminate()
                        this.worker = undefined
                        if (data.error) reject(Error(data.error))
                        else resolve(data)
                    }
                }
                w.onerror = () => {
                    w.terminate()
                    this.worker = undefined
                    reject(Error('Audio analysis stopped. Please try another track.'))
                }
                w.postMessage(
                    {
                        samples,
                        rate: buffer
                            ? buffer.sampleRate / Math.max(1, Math.floor(buffer.sampleRate / 22050))
                            : 0,
                        analysis: cached,
                    },
                    samples ? [samples.buffer] : [],
                )
            })
            if (token !== this.generation) return
            analysis = result.analysis
            if (!buffer) {
                buffer = ctx.createBuffer(1, result.samples.length, result.rate)
                buffer.copyToChannel(result.samples, 0)
            }
            if (!cached) void cache(key, analysis)
        }
        this.analysis = analysis
        this.buffer = buffer
        progress('Composing the show')
    }
    async listen() {
        this.clear()
        const token = this.generation
        const ctx = await this.unlock()
        if (!navigator.mediaDevices?.getUserMedia)
            throw Error('Microphone input requires HTTPS or localhost and a supported browser.')
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true }).catch(() => {
            throw Error(
                'Microphone unavailable. Check your input device and site permission, then try again.',
            )
        })
        if (token !== this.generation) {
            stream.getTracks().forEach((t) => t.stop())
            return
        }
        this.input = ctx.createMediaStreamSource(stream)
        this.monitor = ctx.createAnalyser()
        this.monitor.fftSize = this.samples.length
        this.input.connect(this.monitor)
        this.spectrum = new Spectrum(this.samples.length, ctx.sampleRate)
        this.live = this.playing = true
        this.anchor = ctx.currentTime
        stream.getAudioTracks()[0].onended = () => {
            this.clear()
            this.ended()
        }
    }
    features(): Features {
        const t = this.time
        if (this.live && this.monitor && this.spectrum) {
            if (t - this.lastLive < 0.03) return this.current
            this.monitor.getFloatTimeDomainData(this.samples)
            this.current = this.spectrum.read(this.samples, 0, t)
            if (this.current.onset) {
                this.onsets.push(t)
                this.onsets = this.onsets.filter((a) => a >= t - 12)
                this.liveBpm = tempo(this.onsets).bpm
            } else if (t - (this.onsets.at(-1) ?? 0) > 3) this.liveBpm = 0
            this.lastLive = t
            return this.current
        }
        const score = this.analysis
        if (!score || t >= this.duration) return quiet
        return score.frames[Math.min(score.frames.length - 1, Math.floor(t / score.step))]
    }
    restart() {
        this.pause(false)
        this.offset = -this.leadIn
        this.play()
    }
    play() {
        if (!this.buffer || this.playing) return
        if (this.tailStart !== undefined) this.scheduler?.stop()
        this.tailStart = undefined
        if (this.offset >= this.duration) this.offset = -this.leadIn
        const ctx = this.context!
        void ctx.resume()
        const node = (this.source = ctx.createBufferSource())
        node.buffer = this.buffer
        node.loop = this.loop
        const now = ctx.currentTime
        if (this.mixer) {
            const gain = (this.envelope = ctx.createGain())
            gain.gain.setValueAtTime(0, now)
            gain.gain.linearRampToValueAtTime(1, now + 0.009)
            node.connect(gain).connect(this.mixer.music)
        }
        this.anchor = now - this.offset
        node.onended = () => {
            if (this.source === node) {
                node.disconnect()
                this.envelope?.disconnect()
                this.envelope = undefined
                this.source = undefined
                this.playing = false
                this.tailStart = this.anchor + this.duration
                this.offset = this.duration
                this.ended()
            }
        }
        node.start(now + Math.max(0, -this.offset), Math.max(0, this.offset))
        this.scheduler?.start(this.anchor, this.loop ? this.duration : 0, this.offset)
        this.playing = true
    }
    pause(resumable = true) {
        this.scheduler?.stop(resumable && this.playing)
        this.offset = Math.min(this.showTime, this.duration)
        this.tailStart = undefined
        this.playing = false
        if (this.source) {
            this.source.onended = null
            const gain = this.envelope,
                node = this.source
            if (gain) {
                const now = this.context!.currentTime
                gain.gain.cancelAndHoldAtTime(now)
                gain.gain.linearRampToValueAtTime(0, now + 0.01)
                node.onended = () => {
                    node.disconnect()
                    gain.disconnect()
                }
                node.stop(now + 0.012)
                this.envelope = undefined
            } else {
                node.stop()
                node.disconnect()
            }
            this.source = undefined
        }
    }
    seek(t: number) {
        const was = this.playing
        this.pause(false)
        this.offset = clamp(t, 0, this.duration)
        if (was && this.offset < this.duration) this.play()
    }
    toggleLoop() {
        if (this.showTime < 0) {
            this.loop = !this.loop
            if (this.source) {
                this.source.loop = this.loop
                this.scheduler?.stop(true)
                this.scheduler?.start(this.anchor, this.loop ? this.duration : 0, this.showTime)
            }
            return
        }
        const t = this.time
        this.loop = !this.loop
        this.seek(t)
    }
    clear() {
        this.generation++
        this.worker?.terminate()
        this.worker = undefined
        this.pause(false)
        this.scheduler?.setScore([], 1)
        this.input?.mediaStream.getTracks().forEach((t) => t.stop())
        this.input?.disconnect()
        this.monitor?.disconnect()
        this.input = undefined
        this.monitor = undefined
        this.buffer = undefined
        this.analysis = undefined
        this.live = false
        this.offset = 0
        this.leadIn = 0
        this.lastLive = -1
        this.current = quiet
        this.liveBpm = 0
        this.onsets = []
    }
    dispose() {
        this.clear()
        void this.context?.close()
    }
}
