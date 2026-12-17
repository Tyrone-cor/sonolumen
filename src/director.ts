import {
    type Analysis,
    type Features,
    type Cue,
    type Effect,
    type Settings,
    clamp,
    random,
    cue,
    travelTime,
    maxFlight,
} from './model'
import { accents, flightFor } from './score'
import { timbre } from './audio/features'

function choose(f: Features, r: () => number, phase: string): Effect {
    const { tonal, bright, percussive, sustained } = timbre.classify(f)
    const picks: Effect[] = ['Starburst', 'Gravity Spiral', 'Nebula Burst']
    if (phase === 'Breakdown' || phase === 'Quiet' || f.level < 0.28)
        return r() < 0.52 ? 'Stardust Rain' : 'Aurora Symphony'
    if (phase === 'Build-up') return r() < 0.5 ? 'Singularity' : 'Gravity Spiral'
    if (percussive > 0.5) picks.push('Thunder Veins', 'Quantum Fracture', 'Starburst')
    if (tonal > 0.22) picks.push('Crystal Bloom', 'Harmonic Constellation', 'Infinite Resonance')
    if (sustained > 0.36) picks.push('Aurora Symphony', 'Celestial Phoenix', 'Crystal Bloom')
    if (bright > 0.4) picks.push('Stardust Rain', 'Thunder Veins')
    if (f.sub + f.bass > 0.7) picks.push('Singularity', 'Starburst')
    return picks[Math.floor(r() * picks.length)]
}

const major = (phase: string) => ['Climax', 'Drop', 'Final climax'].includes(phase)
const delicate = (phase: string) => ['Introduction', 'Ending', 'Quiet', 'Breakdown'].includes(phase)

export function direct(score: Analysis, s: Settings): Cue[] {
    const { dna, duration } = score
    const r = random(s.seed ^ dna.seed),
        palette = s.customPalette ? s.palette : dna.palette
    const beats = accents(score)
    const cues: Cue[] = []
    let last = -Infinity,
        lastMajor = -Infinity,
        side = 1,
        phrase = 0
    let restingUntil = 0
    // A pass over actual musical attacks. Each figure is planned as a unit, before playback.
    for (let i = 0; i < beats.length; i++) {
        const { time, phase, section, progress, strength, downbeat, f } = beats[i]
        const peak = major(phase) && section && time - lastMajor > 5
        const build = phase === 'Build-up'
        const soft = delicate(phase) || f.level < 0.22
        const energy = clamp(
            (soft ? 0.24 : build ? 0.3 + 0.68 * progress : major(phase) ? 0.91 : 0.42 + 0.45 * strength) *
                s.response,
        )
        const beat = dna.bpm ? 60 / dna.bpm : 0.56
        const gap = Math.max(
            s.safe ? 1.12 : 0.57,
            (4.6 - energy * 3.3) * beat * (downbeat || section ? 0.8 : 1),
        )
        if (!peak && (time < restingUntil || time - last < gap - 0.035)) continue
        if (!peak && beats[i + 1]?.section && major(beats[i + 1].phase) && beats[i + 1].time - time < 0.9)
            continue
        const effect =
            s.preferred !== 'Automatic' && s.preferred !== 'Supernova' && r() < 0.74
                ? s.preferred
                : choose(f, r, phase)
        const key = (phrase + Number(f.bass > f.mid) + Number(f.high > 0.35)) % 3
        const size = clamp(0.079 + 0.12 * energy + 0.025 * strength, 0.08, 0.227)
        const height = clamp(0.478 - 0.184 * energy - 0.039 * f.sub, 0.253, 0.48)
        const shells: Cue[] = []
        function fire(
            at: number,
            x: number,
            y: number,
            radius: number,
            origin: number,
            shape: Effect,
            color: number,
            power = 1,
        ) {
            const a = beats[at]
            const burn = 1.9 + radius * 6.4 + (shape === 'Stardust Rain' ? 0.65 : 0)
            const c = cue(
                shape,
                a.time,
                x,
                y,
                radius,
                palette[color % 3],
                Math.floor(r() * 9999999),
                burn,
                origin,
                flightFor(beats, at, x, y, radius, origin),
            )
            c.power = power * (0.74 + 0.26 * a.strength)
            c.complexity = 5 + Math.round(Math.max(...a.f.chroma) * 5 + dna.tonality * 3)
            shells.push(c)
        }
        if (peak) {
            // A high shell, a simultaneous mirrored pair and a lower fan.
            lastMajor = time
            fire(i, 0.5, 0.312, 0.21, 0.5, 'Supernova', key, 1.16)
            for (const sign of [-1, 1]) {
                fire(i, 0.5 + sign * 0.285, 0.351, 0.155, 0.5 + sign * 0.205, 'Starburst', key + 1)
                fire(
                    i,
                    0.5 + sign * 0.143,
                    0.509,
                    0.084,
                    0.5 + sign * 0.032,
                    phase === 'Final climax' ? 'Crystal Bloom' : 'Starburst',
                    key + 2,
                    0.84,
                )
            }
            restingUntil = time + (s.safe ? 1.9 : 1.2)
        } else if ((build || (!soft && phrase % 4 === 2)) && i + 2 < beats.length) {
            // Fire a three-station chase along successive measured accents, avoiding a section change.
            const steps = [i]
            for (let j = i + 1; j < beats.length && steps.length < 3; j++) {
                if (beats[j].phase !== phase || beats[j].time - time > 2.45) break
                if (beats[j].time - beats[steps.at(-1)!].time >= (s.safe ? 0.48 : 0.23)) steps.push(j)
            }
            steps.forEach((at, k) => {
                const offset = (k - 1) * side
                fire(
                    at,
                    0.5 + offset * 0.244,
                    height + 0.084 - 0.046 * k,
                    size * (0.58 + 0.16 * k),
                    0.5 + offset * 0.105,
                    k === 2 ? effect : 'Starburst',
                    key + k,
                    0.83,
                )
            })
            i = steps.at(-1)!
        } else if (!soft && (downbeat || phrase % 3 === 1)) {
            const reach = 0.155 + energy * 0.102
            for (const sign of [-1, 1])
                fire(i, 0.5 + sign * reach, height + 0.03, size * 0.86, 0.5 + sign * 0.135, effect, key)
        } else {
            const station = 0.5 + side * (0.12 + 0.12 * r())
            fire(i, station, height, size, station - side * 0.04, effect, key, soft ? 0.76 : 1)
        }
        // Protect entire volleys. Leave space before a priority accent rather than culling in-flight sparks.
        const nextPeak = beats
            .slice(i + 1, i + 32)
            .find((b) => b.section && major(b.phase) && b.time - lastMajor > 5)
        const end = shells.at(-1)!.time
        const overlaps = shells.concat(cues.slice(-32)).filter((c) => c.time + c.duration / s.speed > time)
        if (!peak && overlaps.length > 8) continue
        if (
            nextPeak &&
            !peak &&
            overlaps.filter((c) => c.time + c.duration / s.speed > nextPeak.time).length > 3
        )
            continue
        cues.push(...shells)
        last = end
        phrase++
        side *= -1
    }
    return cues.filter((c) => c.time < duration)
}

export class LiveDirector {
    private last = -Infinity
    private observed = -Infinity
    private cues: Cue[] = []
    private side = 1
    reset() {
        if (this.observed === -Infinity) return
        this.last = this.observed = -Infinity
        this.cues = []
        this.side = 1
    }
    update(t: number, f: Features, s: Settings, bpm = 0) {
        if (t < this.observed) this.reset()
        this.observed = t
        if (f.silence || t - this.last < (s.safe ? 1.28 : 0.76) || (!f.onset && t - this.last < 3))
            return this.cues
        this.last = t
        const seed = Math.floor(t * 1000) + s.seed,
            r = random(seed)
        const size = 0.085 + f.level * 0.102 + f.bass * 0.025
        const y = 0.45 - f.level * 0.135
        const pair = f.onset && f.bass + f.sub > 0.94
        this.cues = this.cues.filter((c) => c.time + c.duration / s.speed + 2 > t)
        for (const sign of pair ? [-1, 1] : [this.side]) {
            const x = 0.5 + sign * 0.21,
                mortar = 0.5 + sign * 0.115
            const nominal = travelTime(x, y, size, mortar)
            const period = bpm > 0 ? 60 / bpm : 0
            // Predict forward from an observed attack. Never alter the fuse after launch.
            const predicted = period && f.onset ? Math.max(1, Math.round(nominal / period)) * period : nominal
            const flight = predicted <= maxFlight ? predicted : nominal
            const shape =
                s.preferred === 'Automatic' ? (pair ? 'Starburst' : choose(f, r, 'Flow')) : s.preferred
            this.cues.push(
                cue(shape, t + flight, x, y, size, s.palette[seed % 3], seed + sign, 2.9, mortar, flight),
            )
        }
        this.side *= -1
        return this.cues.sort((a, b) => a.time - b.time)
    }
}
