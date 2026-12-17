import { Spectrum } from './features'
import { clamp, type Analysis, type EventMark, type Phase } from '../model'

export function tempo(times: number[]) {
    const votes = new Float32Array(181)
    for (let i = 1; i < times.length; i++)
        for (let j = Math.max(0, i - 4); j < i; j++) {
            let bpm = 60 / (times[i] - times[j])
            while (bpm < 76) bpm *= 2
            while (bpm > 160) bpm /= 2
            for (let k = -5; k <= 5; k++) votes[Math.round(bpm) + k] += (1 - Math.abs(k) / 6) / (i - j)
        }
    const max = Math.max(...votes),
        confidence = clamp(max / (times.length * 1.48))
    if (times.length < 4 || confidence < 0.14) return { bpm: 0, confidence }
    // Refine coarse hop-quantized intervals against several bars of onset phase.
    const coarse = votes.indexOf(max)
    let bpm = coarse,
        best = 0
    for (let b = coarse - 8; b <= coarse + 8; b++) {
        let score = 0
        for (let i = 0; i < times.length; i += 32) {
            let x = 0,
                y = 0,
                p = 0,
                q = 0
            for (const time of times.slice(i, i + 32)) {
                const angle = (time * b * Math.PI) / 30
                x += Math.cos(angle)
                y += Math.sin(angle)
                p += Math.cos(angle * 2)
                q += Math.sin(angle * 2)
            }
            score += Math.hypot(x, y) + 0.7 * Math.hypot(p, q)
        }
        if (score > best) {
            bpm = b
            best = score
        }
    }
    return { bpm, confidence }
}
// Find the sharpest rise in short-window energy around an FFT candidate.
// Use sample indices for cue times instead of rounding back to the 40 ms hop.
function attack(samples: Float32Array, rate: number, center: number) {
    const width = Math.max(1, Math.round(rate * 0.003))
    const end = Math.min(samples.length, center + Math.round(rate * 0.043))
    let best = center,
        peak = 0,
        previous = 0
    for (let start = Math.max(0, center - Math.round(rate * 0.045)); start < end; start += width) {
        let energy = 0
        for (let j = start; j < Math.min(samples.length, start + width); j++)
            energy += samples[j] * samples[j]
        const rise = energy - previous
        if (rise > peak && start > center - rate * 0.042) {
            best = start
            peak = rise
        }
        previous = energy
    }
    return best / rate
}

export function analyze(
    samples: Float32Array,
    rate: number,
    report = (stage: string) => {
        void stage
    },
): Analysis {
    const duration = samples.length / rate,
        n = rate > 32000 ? 4096 : 2048,
        hop = Math.floor(rate * 0.04),
        step = hop / rate
    const spec = new Spectrum(n, rate),
        frames = [],
        wave = [],
        times: number[] = [],
        events: EventMark[] = []
    let peak = 0,
        seed = 37,
        brightness = 0,
        active = 0
    const chroma = new Array<number>(12).fill(0)
    for (let i = 0; i < samples.length; i += hop) {
        if (i % (hop * 250) === 0)
            report('Extracting features · ' + Math.floor((100 * i) / samples.length) + '%')
        const t = i / rate,
            f = spec.read(samples, i - n / 2, t)
        frames.push(f)
        if (f.onset) times.push(attack(samples, rate, i))
        if (!f.silence) {
            brightness += f.centroid
            active++
            for (let k = 0; k < 12; k++) chroma[k] += f.chroma[k] * f.rms
        }
        peak = Math.max(peak, f.rms)
        seed = (Math.imul(seed, 31) + Math.floor(f.rms * 10000) + Math.floor(f.centroid)) >>> 0
    }
    for (let i = 0; i < 640; i++) {
        let p = 0
        for (let j = Math.floor((i * frames.length) / 640); j < ((i + 1) * frames.length) / 640; j++)
            p = Math.max(p, frames[j].rms)
        wave.push(Math.sqrt(p / (peak || 1)))
    }
    report('Estimating beats')
    const { bpm, confidence } = tempo(times)
    const beat = bpm ? 60 / bpm : 0
    let anchor = times[0] || 0,
        number = 0,
        lastBeat = -1
    for (const t of times) {
        const nearest = beat ? Math.round((t - anchor) / beat) : 0
        if (beat && Math.abs(t - anchor - nearest * beat) < 0.105 && t - lastBeat > beat * 0.65) {
            number += nearest
            anchor = t
            lastBeat = t
            events.push({ time: t, type: number % 4 ? 'Beat' : 'Downbeat', confidence })
        } else
            events.push({
                time: t,
                type: 'Transient',
                confidence: clamp(frames[Math.min(frames.length - 1, Math.round(t / step))].flux),
            })
    }
    report('Detecting musical sections')
    const sorted = frames
        .filter((f) => !f.silence)
        .map((f) => f.rms)
        .sort((a, b) => a - b)
    const quantile = (x: number) => sorted[Math.floor(sorted.length * x)] || 0.001
    const high = quantile(0.9),
        dynamicRange = 20 * Math.log10(high / quantile(0.1))
    const section = clamp(duration / 12, 0.6, 3.2)
    let previous = 0,
        prevPhase = ''
    for (let t = 0; t < duration; t += section) {
        const chunk = frames.slice(Math.floor(t / step), Math.ceil((t + section) / step))
        const energy = chunk.reduce((s, f) => s + f.rms, 0) / (chunk.length * high)
        const change = energy - previous
        const type: Phase =
            energy < 0.035
                ? 'Quiet'
                : t === 0
                  ? 'Introduction'
                  : t + section >= duration
                    ? 'Ending'
                    : energy > 0.72 && change > 0.32
                      ? 'Drop'
                      : energy > 0.8
                        ? t > duration * 0.69
                            ? 'Final climax'
                            : 'Climax'
                        : change > 0.14
                          ? 'Build-up'
                          : change < -0.17 || energy < 0.36
                            ? 'Breakdown'
                            : 'Flow'
        if (type !== prevPhase) {
            let when = t
            if (type === 'Climax' || type === 'Drop' || type === 'Final climax') {
                let best = 0
                for (let j = 0; j < chunk.length; j++) {
                    const f = chunk[j]
                    const strength = f.onset
                        ? (f.flux + 0.8 * f.sub + 0.5 * f.bass) * Math.exp(-j * step * 0.6)
                        : 0
                    if (strength > best) {
                        when = attack(samples, rate, (Math.floor(t / step) + j) * hop)
                        best = strength
                    }
                }
            }
            events.push({ time: when, type, confidence: clamp(0.4 + Math.abs(change) * 0.8) })
        }
        prevPhase = type
        previous = energy
    }
    const tonalSum = chroma.reduce((a, b) => a + b, 0),
        tonic = chroma.indexOf(Math.max(...chroma))
    const tonality = Math.max(...chroma) / (tonalSum || 1)
    brightness /= active || 1
    const rhythm = times.length / (duration || 1)
    const theme =
        rhythm > 4
            ? 1
            : brightness > 4700
              ? 4
              : brightness < 420 && rhythm < 1
                ? 2
                : dynamicRange > 20
                  ? 6
                  : tonality > 0.5
                    ? 5
                    : rhythm < 1.2
                      ? 3
                      : 0
    const hue = Math.round((tonic * 30 + brightness / 47 + dynamicRange * 3 + bpm) % 360)
    const palette = [hue, hue + 52, hue + 181].map((h) => {
        const channel = (i: number) =>
            Math.round(150 + 99 * Math.cos(((h - i * 120) * Math.PI) / 180))
                .toString(16)
                .padStart(2, '0')
        return '#' + channel(0) + channel(1) + channel(2)
    })
    events.sort((a, b) => a.time - b.time)
    return {
        frames,
        step,
        duration,
        wave,
        events,
        dna: { bpm, confidence, tonic, tonality, dynamicRange, brightness, rhythm, theme, seed, palette },
    }
}
