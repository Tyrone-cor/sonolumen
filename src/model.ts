import { audioDefaults, audioPreferences } from './audio/preferences'
export const themes = [
    'Celestial Ocean',
    'Cybernetic Horizon',
    'Cosmic Void',
    'Ethereal Dreamscape',
    'Inferno',
    'Golden Sanctuary',
    'Aurora Realm',
] as const
export const effects = [
    'Starburst',
    'Singularity',
    'Crystal Bloom',
    'Aurora Symphony',
    'Thunder Veins',
    'Supernova',
    'Infinite Resonance',
    'Stardust Rain',
    'Celestial Phoenix',
    'Quantum Fracture',
    'Gravity Spiral',
    'Nebula Burst',
    'Harmonic Constellation',
] as const
export type Effect = (typeof effects)[number]
export type Mode = 'Cinema' | 'Free flight' | 'Conductor' | 'God mode' | 'Studio'
export const defaults = {
    audio: audioDefaults,
    theme: 0,
    autoTheme: true,
    intensity: 1,
    density: 1,
    palette: ['#a88aff', '#ff97bb', '#72caff'],
    customPalette: false,
    preferred: 'Automatic' as Effect | 'Automatic',
    motion: 0.65,
    fov: 53.13,
    flight: 3,
    bloom: 1,
    fog: 1,
    gravity: 1,
    wind: 0,
    drag: 1,
    speed: 1,
    lighting: 1,
    response: 1,
    seed: 42,
    quality: 'Adaptive',
    resolution: 1,
    stats: false,
    reducedMotion: false,
    safe: true,
    autoCamera: true,
}
export type Settings = typeof defaults
export function initial(): Settings {
    try {
        const saved = JSON.parse(localStorage.getItem('sonolumen.v1') || '{}')
        return {
            ...defaults,
            reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
            ...saved,
            audio: audioPreferences(saved?.audio),
        }
    } catch {
        return { ...defaults }
    }
}
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x))
export function random(seed: number) {
    return () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
        return seed / 4294967296
    }
}
export interface Cue {
    /** Burst time on the soundtrack, in seconds. */
    time: number
    launchTime: number
    mortar: number
    duration: number
    x: number
    y: number
    size: number
    color: string
    effect: Effect
    seed: number
    power: number
    complexity: number
}
export const waterline = 0.707
export const maxFlight = 1.85
export function travelTime(x: number, y: number, size: number, mortar: number) {
    const range = Math.hypot(waterline - y, (x - mortar) * 1.6)
    return clamp(Math.sqrt(range * 2.8) + size * 0.88, 0.55, maxFlight)
}
export function retime(c: Cue, time: number): Cue {
    return { ...c, time, launchTime: time - (c.time - c.launchTime) }
}
export function cue(
    effect: Effect,
    time: number,
    x: number,
    y: number,
    size: number,
    color: string,
    seed: number,
    duration = 4,
    mortar = x,
    flight = travelTime(x, y, size, mortar),
): Cue {
    return {
        effect,
        time,
        launchTime: time - flight,
        mortar,
        x,
        y,
        size,
        color,
        seed,
        duration,
        power: 1,
        complexity: 6,
    }
}
export const clock = (t: number) => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0')
export type Phase =
    | 'Introduction'
    | 'Build-up'
    | 'Climax'
    | 'Breakdown'
    | 'Final climax'
    | 'Ending'
    | 'Quiet'
    | 'Flow'
    | 'Drop'
export interface Features {
    sub: number
    bass: number
    low: number
    mid: number
    upper: number
    high: number
    rms: number
    level: number
    flux: number
    centroid: number
    rolloff: number
    pitch: number
    chroma: number[]
    silence: boolean
    onset: boolean
    rhythm: number
}
export const quiet: Features = {
    sub: 0,
    bass: 0,
    low: 0,
    mid: 0,
    upper: 0,
    high: 0,
    rms: 0,
    level: 0,
    flux: 0,
    centroid: 0,
    rolloff: 0,
    pitch: 0,
    chroma: Array(12).fill(0),
    silence: true,
    onset: false,
    rhythm: 0,
}
export interface EventMark {
    time: number
    confidence: number
    type: 'Beat' | 'Downbeat' | 'Transient' | Phase
}
export interface Analysis {
    duration: number
    wave: number[]
    events: EventMark[]
    frames: Features[]
    step: number
    dna: {
        bpm: number
        confidence: number
        dynamicRange: number
        tonic: number
        tonality: number
        brightness: number
        rhythm: number
        seed: number
        theme: number
        palette: string[]
    }
}
export type Stats = {
    backend: string
    fps: number
    ms: number
    count: number
    width: number
    height: number
    batches: number
}
