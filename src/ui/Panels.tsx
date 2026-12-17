import { AudioSettings } from './AudioSettings'
import { useState } from 'react'
import { Camera, Video, Shuffle, Trash2, Plus } from 'lucide-react'
import {
    type Settings,
    type Cue,
    type Analysis,
    type Effect,
    themes,
    effects,
    clock,
    cue,
    retime,
    defaults,
} from '../model'
import { Select, Slider, Toggle, Icon } from './controls'
import { format } from '../record'
type Change = (data: Partial<Settings>) => void
type Props = { s: Settings; change: Change }
export function Preferences({ s, change, physics = false }: { physics?: boolean } & Props) {
    function slider(
        key: { [K in keyof Settings]: Settings[K] extends number ? K : never }[keyof Settings],
        label: string,
        min = 0,
        max = 2,
        step = 0.05,
    ) {
        return (
            <Slider
                label={label}
                value={s[key]}
                min={min}
                max={max}
                step={step}
                on={(v) => change({ [key]: v })}
            />
        )
    }
    if (physics)
        return (
            <>
                {slider('gravity', 'Gravity', 0.25)}
                {slider('wind', 'Wind', -2)}
                {slider('drag', 'Air resistance', 0.45)}
                {slider('speed', 'Visual time scale', 0.5, 2)}
                <p>
                    Time scale changes how fast sparks burn and fall. Shell launches and bursts stay on the
                    score.
                </p>
                {slider('intensity', 'Explosion intensity')}
                {slider('lighting', 'Lighting', 0.2, 1.6)}
                {slider('density', 'Particle density', 0.25, 2)}
            </>
        )
    return (
        <>
            <AudioSettings settings={s.audio} on={(audio) => change({ audio })} />
            <Select
                label="Environment"
                options={themes}
                value={themes[s.theme]}
                on={(v) => change({ theme: themes.indexOf(v as (typeof themes)[number]), autoTheme: false })}
            />
            <Toggle
                label="Match new tracks to a world"
                value={s.autoTheme}
                on={(autoTheme) => change({ autoTheme })}
            />
            {slider('intensity', 'Visual intensity')}
            {slider('lighting', 'Brightness', 0.2, 1.6)}
            {slider('density', 'Particle density', 0.25, 2)}
            {slider('response', 'Musical response')}
            <Select
                label="Quality"
                value={s.quality}
                options={['Adaptive', 'Low', 'Medium', 'High', 'Ultra', 'Custom']}
                on={(quality) => change({ quality })}
            />
            {s.quality === 'Custom' && slider('resolution', 'Pixel ratio', 0.5, 2)}
            <details>
                <summary>Color & formations</summary>
                <Palette s={s} change={change} />
                {slider('bloom', 'Bloom')}
                {slider('fog', 'Atmosphere')}
            </details>
            <details>
                <summary>Camera</summary>
                <Toggle
                    label="Automatic direction"
                    value={s.autoCamera}
                    on={(autoCamera) => change({ autoCamera })}
                />
                {slider('motion', 'Movement', 0, 1.3)}
                {slider('fov', 'Field of view', 35, 90, 1)}
                {slider('flight', 'Flight speed', 1, 12, 0.5)}
                <p>
                    Drag to look around in manual mode. Move with W A S D and use Q or E to descend or rise.
                </p>
            </details>
            <details>
                <summary>Simulation</summary>
                <Preferences s={s} change={change} physics />
            </details>
            <h3>Accessibility</h3>
            <Toggle
                label="Reduced motion"
                value={s.reducedMotion}
                on={(reducedMotion) => change({ reducedMotion })}
            />
            <p>
                Bright bursts and rapid changes can affect photosensitive viewers. Keep reduced flashes on for
                gentler timing and light.
            </p>
            <Toggle label="Reduced flashes" value={s.safe} on={(safe) => change({ safe })} />
            <Toggle label="Performance monitor" value={s.stats} on={(stats) => change({ stats })} />
            <button
                className="wide"
                onClick={() =>
                    change({
                        ...defaults,
                        reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
                    })
                }
            >
                Reset settings
            </button>
        </>
    )
}
export function Palette({ s, change }: Props) {
    return (
        <>
            <Select
                label="Preferred effect"
                value={s.preferred}
                options={['Automatic', ...effects.filter((e) => e !== 'Supernova')]}
                on={(preferred) => change({ preferred: preferred as Settings['preferred'] })}
            />
            <Toggle
                label="Custom palette"
                value={s.customPalette}
                on={(customPalette) => change({ customPalette })}
            />
            <div className="swatches">
                {s.palette.map((color, i) => (
                    <input
                        key={i}
                        aria-label={'Color ' + (i + 1)}
                        type="color"
                        value={color}
                        onChange={(e) => {
                            const palette = [...s.palette]
                            palette[i] = e.target.value
                            change({ palette, customPalette: true })
                        }}
                    />
                ))}
            </div>
            <div className="row">
                <label>
                    Seed{' '}
                    <input
                        type="number"
                        value={s.seed}
                        onChange={(e) => change({ seed: Math.floor(+e.target.value) })}
                    />
                </label>
                <Icon
                    label="Regenerate show"
                    click={() => change({ seed: crypto.getRandomValues(new Uint32Array(1))[0] })}
                >
                    <Shuffle />
                </Icon>
            </div>
        </>
    )
}
export function DNA({ score, s, change }: Props & { score: Analysis }) {
    const d = score.dna
    const rows = [
        ['Estimated tempo', d.bpm ? d.bpm + ' BPM' : 'Unclear'],
        ['Tempo confidence', Math.round(d.confidence * 100) + '%'],
        ['Dynamic range', d.dynamicRange.toFixed(1) + ' dB'],
        ['Spectral center', Math.round(d.brightness) + ' Hz'],
        ['Onsets per second', d.rhythm.toFixed(2)],
        [
            'Prominent pitch class',
            d.tonality > 0.18
                ? ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'][d.tonic]
                : 'Mixed',
        ],
        ['Suggested world', themes[d.theme]],
    ]
    return (
        <>
            <p>
                Estimated from the track’s rhythm, pitch distribution and energy. Instrument identities are
                unknown.
            </p>
            {rows.map(([label, v]) => (
                <div key={label} className="row">
                    {label}
                    <strong>{v}</strong>
                </div>
            ))}
            <h3>Visual identity</h3>
            <Palette s={s} change={change} />
        </>
    )
}
export function Studio({
    s,
    change,
    score,
    edits,
    setEdits,
    time,
    seek,
}: Props & {
    score: Analysis
    edits: Cue[]
    setEdits: (c: Cue[]) => void
    time: () => number
    seek: (t: number) => void
}) {
    const [effect, setEffect] = useState<Effect>('Crystal Bloom'),
        [size, setSize] = useState(0.2),
        [x, setX] = useState(0.5),
        [y, setY] = useState(0.34),
        [duration, setDuration] = useState(4)
    return (
        <>
            <Palette s={s} change={change} />
            <h3>Timeline</h3>
            <Select
                label="Insert effect"
                value={effect}
                options={effects}
                on={(v) => setEffect(v as Effect)}
            />
            <Slider label="Scale" value={size} on={setSize} min={0.04} max={0.42} step={0.01} />
            <Slider label="Horizontal" value={x} on={setX} min={0.05} max={0.95} />
            <Slider label="Height" value={1 - y} on={(v) => setY(1 - v)} min={0.35} max={0.9} />
            <Slider
                label="Lifetime"
                value={duration}
                on={setDuration}
                min={1}
                max={8}
                step={0.25}
                suffix=" s"
            />
            <button
                className="wide"
                onClick={() =>
                    setEdits([
                        ...edits,
                        cue(
                            effect,
                            Math.max(0, Math.min(score.duration - 0.01, time())),
                            x,
                            y,
                            size,
                            s.palette[edits.length % 3],
                            s.seed + edits.length,
                            duration,
                        ),
                    ])
                }
            >
                <Plus />
                Add at playhead
            </button>
            <p>
                Added cues overlay the generated show for this session. Edit burst seconds or click a cue to
                seek.
            </p>
            {edits.map((c, i) => (
                <div className="row" key={i}>
                    <button className="text" onClick={() => seek(c.time)}>
                        {clock(c.time)} · {c.effect}
                    </button>
                    <input
                        aria-label={'Cue ' + (i + 1) + ' seconds'}
                        type="number"
                        min={0}
                        max={score.duration}
                        step=".1"
                        value={+c.time.toFixed(2)}
                        onChange={(e) =>
                            setEdits(
                                edits.map((a, j) =>
                                    i === j
                                        ? retime(a, Math.max(0, Math.min(score.duration, +e.target.value)))
                                        : a,
                                ),
                            )
                        }
                    />
                    <Icon label="Delete cue" click={() => setEdits(edits.filter((a) => a !== c))}>
                        <Trash2 />
                    </Icon>
                </div>
            ))}
        </>
    )
}
export function ExportPanel({
    snapshot,
    record,
    live,
}: {
    snapshot: (w: number) => void
    record: (w: number, q: number) => void
    live: boolean
}) {
    const [width, setWidth] = useState('1920'),
        [quality, setQuality] = useState('8')
    return (
        <>
            <Select
                label="Width in pixels"
                options={['1280', '1920', '2560', '3840']}
                value={width}
                on={setWidth}
            />
            <p>The image keeps your screen’s aspect ratio and excludes controls.</p>
            <button className="wide" onClick={() => snapshot(+width)}>
                <Camera />
                Save PNG
            </button>
            {format ? (
                <>
                    <h3>Video</h3>
                    <Select
                        label="Bitrate · Mbps"
                        options={['4', '8', '16', '24']}
                        value={quality}
                        on={setQuality}
                    />
                    <p>
                        {live
                            ? 'Live capture includes firework sounds. Your microphone is excluded.'
                            : 'Recording includes music and fireworks at the current mix.'}{' '}
                        Saves as {format.includes('mp4') ? 'MP4' : 'WebM'} when stopped.
                    </p>
                    <button className="wide" onClick={() => record(+width, +quality)}>
                        <Video />
                        Start recording
                    </button>
                </>
            ) : (
                <p>This browser does not support video recording.</p>
            )}
        </>
    )
}
export function Help() {
    return (
        <>
            <p>
                Drop a song anywhere, choose Upload music, or play Afterglow, an original electronic piece
                made for Sonolumen.
            </p>
            <h3>Playback</h3>
            <p>
                Press Space to play or pause. Seek with the waveform or the left and right arrows. Gold marks
                indicate estimated section changes.
            </p>
            <h3>Explore</h3>
            <p>
                Use the mode menu during playback. Drag to steer in Free flight. In Conductor, click or drag
                across the sky or press 1–9 to launch formations. Adjust intensity with + and −.
            </p>
            <p>
                Press H to hide or reveal the interface. Move the pointer or tap to bring it back. Escape
                closes a panel.
            </p>
            <h3>Privacy & safety</h3>
            <p>
                Music stays on this device. Analysis is cached locally. Microphone input is never played back.
                Stop or return home to release it.
            </p>
            <p>
                The show includes bright bursts of light. Reduced flashes is on by default. Brightness and
                motion controls are in Settings.
            </p>
        </>
    )
}
