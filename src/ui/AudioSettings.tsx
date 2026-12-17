import { audioDefaults, type AudioPreferences } from '../audio/preferences'
import { Select, Slider, Toggle } from './controls'

export function AudioSettings({
    settings,
    on,
}: {
    settings: AudioPreferences
    on: (v: AudioPreferences) => void
}) {
    const update = (patch: Partial<AudioPreferences>) => on({ ...settings, ...patch })
    const slider = (
        key: 'master' | 'music' | 'effects' | 'launch' | 'ascent' | 'explosion' | 'detail' | 'reverb',
        label: string,
    ) => (
        <Slider
            label={label}
            value={Math.round(settings[key] * 100)}
            max={100}
            step={1}
            suffix="%"
            on={(v) => update({ [key]: v / 100 })}
        />
    )
    const toggle = (key: 'enabled' | 'spatial' | 'propagation' | 'attenuation', label: string) => (
        <Toggle label={label} value={settings[key]} on={(v) => update({ [key]: v })} />
    )
    return (
        <details>
            <summary>Audio Settings</summary>
            {slider('master', 'Master volume')}
            {slider('music', 'Music volume')}
            {toggle('enabled', 'Fireworks sound effects')}
            {slider('effects', 'Fireworks volume')}
            <h3>Firework stages</h3>
            {slider('launch', 'Launch')}
            {slider('ascent', 'Projectile ascent')}
            {slider('explosion', 'Explosion')}
            {slider('detail', 'Crackling & secondary effects')}
            <h3>Environment</h3>
            {slider('reverb', 'Echo & reverb')}
            {toggle('spatial', 'Spatial audio')}
            {toggle('attenuation', 'Distance attenuation')}
            {toggle('propagation', 'Speed-of-sound delay')}
            <p>
                With delay on, distant bursts reach you after the flash. Switch it off to hear the impact on
                the beat.
            </p>
            <Select
                label="Dynamic range"
                value={settings.range}
                options={['Wide', 'Balanced', 'Night']}
                on={(range) => update({ range: range as AudioPreferences['range'] })}
            />
            <p>Wide preserves strong peaks. Night softens loud volleys for quieter listening.</p>
            <button className="wide" onClick={() => on(audioDefaults)}>
                Reset audio settings
            </button>
        </details>
    )
}
