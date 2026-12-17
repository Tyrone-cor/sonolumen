import {
    clamp,
    type Analysis,
    type EventMark,
    type Features,
    type Phase,
    maxFlight,
    travelTime,
} from './model'

export interface Accent {
    time: number
    phase: Phase
    f: Features
    downbeat: boolean
    section: boolean
    progress: number
    strength: number
}

function isPulse(e: EventMark) {
    return e.type === 'Downbeat' || e.type === 'Beat' || e.type === 'Transient'
}

// Keep the exact event timestamps. Frames supply context, never the firing clock.
export function accents(score: Analysis): Accent[] {
    const { frames, events, step, duration } = score
    const marks = events.filter(isPulse)
    const sections = events.filter((e) => !isPulse(e))
    const result: Accent[] = []
    let section = -1
    const sample = (t: number) => frames[clamp(Math.round(t / step), 0, frames.length - 1)]
    function append(time: number, mark?: EventMark) {
        if (time >= duration) return
        const f = sample(time)
        if (!f || f.silence) return
        const prev = section
        while (section + 1 < sections.length && sections[section + 1].time <= time + 1e-7) section++
        const start = sections[section]?.time ?? 0
        const phase = (sections[section]?.type ?? 'Introduction') as Phase
        const end = sections[section + 1]?.time ?? duration
        const downbeat = mark?.type === 'Downbeat'
        const strength = clamp(
            0.28 * f.level +
                0.28 * (f.bass + f.sub) +
                0.22 * clamp(f.flux) +
                0.12 * (mark?.confidence ?? 0) +
                (downbeat ? 0.24 : 0),
        )
        result.push({
            time,
            phase,
            f,
            downbeat,
            section: prev !== section,
            progress: clamp((time - start) / Math.max(0.001, end - start)),
            strength,
        })
    }
    // Section boundaries with no nearby onset are useful anchors in legato music.
    const anchors = marks.slice()
    let j = 0
    for (const e of sections) {
        while (j < marks.length && marks[j].time < e.time - 1e-7) j++
        if (!marks[j] || marks[j].time > e.time + 0.2) anchors.push(e)
    }
    anchors.sort((a, b) => a.time - b.time)
    let i = 0
    const spacing = score.dna.bpm ? Math.max(1.6, 240 / score.dna.bpm) : 2.35
    for (let frame = 0; frame < frames.length; frame++) {
        const t = frame * step
        while (i < anchors.length && anchors[i].time <= t + step * 0.5) {
            const e = anchors[i++]
            append(e.time, e)
        }
        // Only fill long gaps in sustained passages, never generate a beat in silence.
        if (t - (result.at(-1)?.time ?? -Infinity) >= spacing && (anchors[i]?.time ?? Infinity) > t + 1)
            append(t)
    }
    while (i < anchors.length) {
        const e = anchors[i++]
        append(e.time, e)
    }
    return result
}

// Fit a shell to an earlier musical attack within its viable flight window.
// The arrival time always wins if there is no suitable launch accent.
export function flightFor(
    accents: Accent[],
    index: number,
    x: number,
    y: number,
    size: number,
    mortar: number,
) {
    const nominal = travelTime(x, y, size, mortar)
    let flight = nominal,
        best = Infinity
    for (let i = index - 1; i >= 0; i--) {
        const elapsed = accents[index].time - accents[i].time
        if (elapsed > maxFlight) break
        // A wide snap window can flatten every tier of a fan onto one fuse.
        if (Math.abs(elapsed - nominal) > nominal * 0.13) continue
        const cost = Math.abs(nominal - elapsed) - 0.045 * accents[i].strength
        if (elapsed >= 0.55 && cost < best) {
            flight = elapsed
            best = cost
        }
    }
    return flight
}
