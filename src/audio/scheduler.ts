import type { Cue } from '../model'
import { emissions, inWindow, type Emission } from './fireworks'
import type { Mixer } from './mixer'

const lookahead = 0.16

// Drive both the score and direct user/live cues from the output device's clock.
// Rendering a frame never causes a scored transient to play a second time.
export class SoundScheduler {
    private duration = 0
    private score: Emission[] = []
    private pending: { event: Emission; at: number }[] = []
    private paused?: ReturnType<Mixer['interrupt']>
    private clock?: { anchor: number; loop: number; cursor: number }
    private timer?: number

    constructor(
        private context: AudioContext,
        private mixer: Mixer,
    ) {}

    setScore(cues: Cue[], speed: number, duration = 0) {
        this.duration = duration
        this.score = emissions(cues, speed)
        this.paused = undefined
        if (this.clock) {
            const { anchor, loop } = this.clock
            this.stop()
            this.start(anchor, loop, this.context.currentTime - anchor)
        }
    }

    start(anchor: number, loop: number, offset: number) {
        this.clock = { anchor, loop, cursor: offset }
        if (this.paused) {
            for (const { event, age, delay } of this.paused)
                this.mixer.schedule(event, anchor + offset - age, false, delay)
            this.paused = undefined
        } else {
            // A seek into a shell restores sustained textures at their current
            // sample offsets, without resurrecting an earlier bang or its echo.
            inWindow(this.score, offset - 4, offset, loop, (event, t) => {
                if (event.channel === 'ascent' || event.sound === 'crackle' || event.sound === 'fizz') {
                    this.mixer.schedule(event, anchor + t)
                }
            })
        }
        this.wake()
    }

    submit(cues: Cue[], speed: number, anchor: number) {
        for (const event of emissions(cues, speed)) this.pending.push({ event, at: event.time + anchor })
        this.wake()
    }

    private wake() {
        if (this.timer === undefined) this.timer = window.setInterval(this.tick, 32)
        this.tick()
    }

    private tick = () => {
        const until = this.context.currentTime + lookahead
        const clock = this.clock
        if (clock) {
            const end = until - clock.anchor
            inWindow(this.score, clock.cursor, end, clock.loop, (event, t) =>
                this.mixer.schedule(event, clock.anchor + t),
            )
            clock.cursor = end
            if (!clock.loop && end > Math.max(this.duration + lookahead, this.score.at(-1)?.time ?? 0))
                this.clock = undefined
        }
        this.pending = this.pending.filter(({ event, at }) => {
            if (at >= until) return true
            this.mixer.schedule(event, at, true)
            return false
        })
        this.mixer.update()
        if (!this.clock && !this.pending.length && !this.mixer.active) this.sleep()
    }

    private sleep() {
        window.clearInterval(this.timer)
        this.timer = undefined
    }

    stop(resumable = false) {
        this.sleep()
        this.pending = []
        this.clock = undefined
        const snapshot = this.mixer.interrupt()
        this.paused = resumable ? snapshot : undefined
    }
}
