export const audioDefaults = {
    master: 0.78,
    music: 0.92,
    effects: 0.8,
    launch: 0.83,
    ascent: 0.68,
    explosion: 0.88,
    detail: 0.74,
    reverb: 0.38,
    enabled: true,
    spatial: true,
    propagation: true,
    attenuation: true,
    range: 'Balanced' as 'Wide' | 'Balanced' | 'Night',
}
export type AudioPreferences = typeof audioDefaults
export type Channel = 'launch' | 'ascent' | 'explosion' | 'detail'

export function audioPreferences(saved?: Partial<AudioPreferences>): AudioPreferences {
    const settings = { ...audioDefaults }
    for (const key of Object.keys(settings) as (keyof AudioPreferences)[]) {
        const value = saved?.[key]
        if (key === 'range') {
            if (value === 'Wide' || value === 'Balanced' || value === 'Night') settings.range = value
        } else if (key === 'enabled' || key === 'spatial' || key === 'propagation' || key === 'attenuation') {
            if (typeof value === 'boolean') settings[key] = value
        } else if (typeof value === 'number' && Number.isFinite(value)) {
            settings[key] = Math.min(1, Math.max(0, value))
        }
    }
    return settings
}
