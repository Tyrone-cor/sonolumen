import { createRoot } from 'react-dom/client'
import { useEffect, useRef, useState, useCallback } from 'react'
import {
    Upload,
    Play,
    Mic,
    SlidersHorizontal,
    Maximize,
    Minimize,
    CircleHelp,
    ChevronDown,
    Waves,
    Headphones,
    Check,
    X,
    Dna,
    Camera,
    Square,
    LoaderCircle,
    ArrowLeft,
} from 'lucide-react'
import '@fontsource-variable/manrope'
import './style.css'
import './ui.css'
import { Stage } from './scene/stage'
import { AudioEngine } from './audio/engine'
import { Capture } from './record'
import { direct, LiveDirector } from './director'
import { type Mode, type Settings, type Stats, type Cue, initial, themes } from './model'
import { Preferences, DNA, Help, Studio, ExportPanel, Palette } from './ui/Panels'
import { useInteraction } from './ui/useInteraction'
import { Player } from './ui/Player'
import { Icon, Slider } from './ui/controls'

type Panel = 'Settings' | 'Musical DNA' | 'How to play' | 'Export' | 'Environments' | Mode | null
const modes: Mode[] = ['Cinema', 'Free flight', 'Conductor', 'God mode', 'Studio']
function App() {
    const canvas = useRef<HTMLCanvasElement>(null),
        input = useRef<HTMLInputElement>(null)
    const stage = useRef<Stage | null>(null),
        capture = useRef<Capture | null>(null)
    const [audio] = useState(() => new AudioEngine())
    const [title, setTitle] = useState(''),
        [busy, setBusy] = useState(''),
        [error, setError] = useState(''),
        [fatal, setFatal] = useState('')
    const [mode, setMode] = useState<Mode>('Cinema'),
        [panel, setPanel] = useState<Panel>(null)
    const [s, set] = useState(initial),
        [edits, setEdits] = useState<Cue[]>([])
    const [recording, setRecording] = useState(false),
        [hidden, hide] = useState(false),
        [drag, setDrag] = useState(false)
    const [stats, setStats] = useState<Stats>(),
        [full, setFull] = useState(false)
    const home = !title,
        session = useRef(0),
        pendingPlayback = useRef(false),
        lastActivity = useRef(0)
    const change = useCallback((patch: Partial<Settings>) => set((prev) => ({ ...prev, ...patch })), [])
    const wake = useCallback(() => {
        lastActivity.current = performance.now()
        hide(false)
    }, [])
    const exit = useCallback(() => {
        session.current++
        pendingPlayback.current = false
        capture.current?.stop()
        setRecording(false)
        audio.clear()
        setBusy('')
        setTitle('')
        setPanel(null)
        setMode('Cinema')
        setEdits([])
        setError('')
        wake()
        if (stage.current) {
            stage.current.keys.clear()
            stage.current.manual = []
            stage.current.yaw = stage.current.pitch = 0
        }
    }, [audio, wake])
    const toggle = useCallback(() => {
        if (!audio.live) {
            if (audio.playing) audio.pause()
            else audio.play()
            wake()
        }
    }, [audio, wake])
    async function open(kind: 'file' | 'demo' | 'live', file?: File) {
        if (kind === 'file' && !file) return
        exit()
        const n = session.current
        setBusy(kind === 'live' ? 'Waiting for microphone permission' : 'Preparing audio')
        try {
            if (kind === 'live') await audio.listen()
            else
                await audio.load(file, (stage) => {
                    if (n === session.current) setBusy(stage)
                })
            if (n !== session.current) return
            const d = audio.analysis?.dna
            pendingPlayback.current = !!d
            if (d)
                change({
                    ...(s.autoTheme ? { theme: d.theme } : {}),
                    ...(!s.customPalette ? { palette: d.palette } : {}),
                })
            setTitle(file?.name || (kind === 'demo' ? 'Afterglow' : 'Live microphone'))
            wake()
        } catch (e) {
            if (n === session.current) {
                exit()
                setError(e instanceof Error ? e.message : 'Unable to open audio.')
            }
        } finally {
            if (n === session.current) setBusy('')
        }
    }
    useEffect(() => {
        let st: Stage
        try {
            st = new Stage(canvas.current!)
        } catch {
            setFatal('Graphics unavailable. Enable WebGPU or WebGL 2 and reload.')
            return
        }
        stage.current = st
        capture.current = new Capture(st, audio)
        audio.prepare()
        st.onCamera = (camera) => audio.camera(camera, st.settings)
        st.stats = setStats
        const live = new LiveDirector()
        st.beforeFrame = () => {
            st.time = audio.showTime
            st.loopDuration = audio.loop && !audio.live ? audio.duration : 0
            st.features = audio.features()
            if (audio.live) {
                st.cues = live.update(st.time, st.features, st.settings, audio.liveBpm)
                audio.liveShells(st.cues, st.settings.speed)
            } else live.reset()
        }
        st.startRendering().catch((e) => {
            console.error(e)
            setFatal(
                'Unable to start graphics. Enable hardware acceleration and WebGL 2 or WebGPU, then reload.',
            )
        })
        const fullscreen = () => setFull(!!document.fullscreenElement)
        document.addEventListener('fullscreenchange', fullscreen)
        audio.ended = () => {
            wake()
            capture.current?.stop()
            if (!audio.buffer) exit()
        }
        return () => {
            document.removeEventListener('fullscreenchange', fullscreen)
            st.dispose()
            audio.dispose()
        }
    }, [audio, exit, wake])
    useEffect(() => {
        const st = stage.current
        if (!st) return
        st.home = home
        st.mode = mode
        st.settings = s
        try {
            localStorage.setItem('sonolumen.v1', JSON.stringify(s))
        } catch {
            /* private browsing */
        }
    }, [s, mode, home])
    useEffect(() => audio.configure(s.audio), [audio, s.audio])
    useEffect(() => {
        if (stage.current && !audio.live) {
            stage.current.cues = audio.analysis
                ? [...direct(audio.analysis, s), ...edits].sort((a, b) => a.time - b.time)
                : []
            audio.score(stage.current.cues, s.speed)
            audio.leadIn = stage.current.cues.reduce((seconds, c) => Math.max(seconds, -c.launchTime), 0)
            if (pendingPlayback.current && audio.buffer) {
                pendingPlayback.current = false
                audio.restart()
            }
        }
    }, [audio, title, edits, s.seed, s.palette, s.preferred, s.response, s.customPalette, s.safe, s.speed])
    useEffect(() => {
        if (home || panel || mode !== 'Cinema' || recording) return
        const timer = setInterval(() => {
            if (
                audio.playing &&
                performance.now() - lastActivity.current > 4400 &&
                !document.activeElement?.matches('input,select,button:focus-visible')
            )
                hide(true)
        }, 450)
        return () => clearInterval(timer)
    }, [audio, home, panel, mode, recording])
    useInteraction({
        stage,
        canvas,
        audio,
        s,
        panel,
        mode,
        busy,
        home,
        hidden,
        toggle,
        wake,
        hide,
        setPanel,
        change,
    })
    function switchMode(next: Mode) {
        setMode(next)
        setPanel(next === 'Cinema' ? null : next)
        wake()
        if (stage.current) {
            stage.current.pitch = stage.current.yaw = 0
        }
    }
    function show(name: Panel) {
        wake()
        setPanel(panel === name ? null : name)
    }
    const props = { s, change }
    return (
        <div
            className="app"
            onDragOver={(e) => {
                e.preventDefault()
                setDrag(true)
            }}
            onDragLeave={(e) => {
                if (!e.relatedTarget) setDrag(false)
            }}
            onDrop={(e) => {
                e.preventDefault()
                setDrag(false)
                void open('file', e.dataTransfer.files[0])
            }}
        >
            <canvas
                className="stage"
                ref={canvas}
                aria-label="Interactive fireworks over a night ocean"
                onClick={() => {
                    if (panel) show(null)
                }}
            />
            <input
                type="file"
                ref={input}
                hidden
                accept="audio/*,.flac,.m4a,.ogg,.opus,.wav,.mp3,.aac"
                onChange={(e) => {
                    void open('file', e.target.files?.[0])
                    e.target.value = ''
                }}
            />
            <div className={hidden ? 'ui hidden' : 'ui'} inert={hidden}>
                <header>
                    {home ? (
                        <div className="brand">
                            <img alt="" src="/symbol.svg" />
                            SONOLUMEN
                        </div>
                    ) : (
                        <div className="mode">
                            <Icon label="Return home" click={exit}>
                                <ArrowLeft />
                            </Icon>
                            <select
                                aria-label="Experience mode"
                                value={mode}
                                onChange={(e) => switchMode(e.target.value as Mode)}
                            >
                                {modes
                                    .filter((m) => m !== 'Studio' || !audio.live)
                                    .map((m) => (
                                        <option key={m}>{m}</option>
                                    ))}
                            </select>
                            {mode !== 'Cinema' && (
                                <button className="modeEdit" onClick={() => show(mode)}>
                                    Edit
                                </button>
                            )}
                        </div>
                    )}
                    <nav>
                        {!home && audio.analysis && (
                            <Icon label="Musical DNA" click={() => show('Musical DNA')}>
                                <Dna />
                            </Icon>
                        )}
                        {!home && !recording && (
                            <Icon label="Export" click={() => show('Export')}>
                                <Camera />
                            </Icon>
                        )}
                        <Icon label="How to play" click={() => show('How to play')}>
                            <CircleHelp />
                        </Icon>
                        <Icon label="Settings" click={() => show('Settings')}>
                            <SlidersHorizontal />
                        </Icon>
                        {document.fullscreenEnabled && (
                            <Icon
                                label={full ? 'Exit fullscreen' : 'Fullscreen'}
                                click={() =>
                                    void (
                                        full
                                            ? document.exitFullscreen()
                                            : document.documentElement.requestFullscreen()
                                    ).catch(() => setError('Fullscreen is unavailable here.'))
                                }
                            >
                                {full ? <Minimize /> : <Maximize />}
                            </Icon>
                        )}
                    </nav>
                </header>
                {home && !busy && !fatal && (
                    <>
                        <main>
                            <h1>SONOLUMEN</h1>
                            <p>Where sound becomes light.</p>
                            <div className="actions">
                                <button className="primary" onClick={() => input.current?.click()}>
                                    <Upload />
                                    Upload music
                                </button>
                                <button onClick={() => void open('demo')}>
                                    <Play />
                                    Play demo
                                </button>
                                <button onClick={() => void open('live')}>
                                    <Mic />
                                    Live mic
                                </button>
                            </div>
                        </main>
                        <footer>
                            <button
                                onClick={() => show('Environments')}
                                aria-expanded={panel === 'Environments'}
                            >
                                <Waves />
                                {themes[s.theme]}
                                <ChevronDown />
                            </button>
                            <span>
                                <Headphones /> Headphones recommended
                            </span>
                        </footer>
                    </>
                )}
                {!home && (
                    <Player
                        audio={audio}
                        onVolume={(master) => {
                            audio.mute(false)
                            change({ audio: { ...s.audio, master } })
                        }}
                        title={title}
                        hide={() => hide(true)}
                        exit={exit}
                        toggle={toggle}
                    />
                )}
                {panel === 'Environments' && (
                    <div className="worlds glass">
                        {themes.map((v, i) => (
                            <button
                                key={v}
                                onClick={() => {
                                    change({ theme: i, autoTheme: false })
                                    show(null)
                                }}
                            >
                                <i
                                    style={{
                                        background: [
                                            '#7fa0ff',
                                            '#2cedff',
                                            '#c78aff',
                                            '#ffacdc',
                                            '#ff6b44',
                                            '#ffcb67',
                                            '#54ffb5',
                                        ][i],
                                    }}
                                />
                                {v}
                                {s.theme === i && <Check />}
                            </button>
                        ))}
                    </div>
                )}
                {panel && panel !== 'Environments' && (
                    <aside className="glass" aria-label={panel} key={panel}>
                        <div className="panelTitle">
                            <h2>{panel}</h2>
                            <Icon label="Close panel" click={() => show(null)}>
                                <X />
                            </Icon>
                        </div>
                        <div className="scroll">
                            {panel === 'How to play' && <Help />}
                            {panel === 'Settings' && <Preferences {...props} />}
                            {panel === 'God mode' && <Preferences {...props} physics />}
                            {panel === 'Free flight' && (
                                <>
                                    <p>
                                        Close this panel, drag to look around, and fly with W A S D. Rise with
                                        E and descend with Q.
                                    </p>
                                    <Slider
                                        label="Speed"
                                        value={s.flight}
                                        on={(flight) => change({ flight })}
                                        max={12}
                                        min={1}
                                    />
                                    <Slider
                                        label="Field of view"
                                        min={35}
                                        max={90}
                                        step={1}
                                        value={s.fov}
                                        on={(fov) => change({ fov })}
                                    />
                                </>
                            )}
                            {panel === 'Conductor' && (
                                <>
                                    <p>
                                        Click or drag in the sky to conduct. Press 1–9 for formations and + or
                                        − to change intensity.
                                    </p>
                                    <Palette {...props} />
                                    <Slider
                                        label="Intensity"
                                        value={s.intensity}
                                        on={(intensity) => change({ intensity })}
                                    />
                                </>
                            )}
                            {panel === 'Studio' && audio.analysis && (
                                <Studio
                                    {...props}
                                    score={audio.analysis}
                                    edits={edits}
                                    setEdits={setEdits}
                                    time={() => audio.time}
                                    seek={(v) => audio.seek(v)}
                                />
                            )}
                            {panel === 'Musical DNA' && audio.analysis && (
                                <DNA {...props} score={audio.analysis} />
                            )}
                            {panel === 'Export' && (
                                <ExportPanel
                                    live={audio.live}
                                    snapshot={(w) => capture.current?.snapshot(w, setError)}
                                    record={(w, q) => {
                                        setRecording(true)
                                        show(null)
                                        capture.current?.start(w, q, (msg) => {
                                            setRecording(false)
                                            setError(msg)
                                        })
                                    }}
                                />
                            )}
                        </div>
                    </aside>
                )}
                {s.stats && stats && (
                    <div className="monitor">
                        {stats.backend}
                        <br />
                        {stats.fps.toFixed(1)} FPS · {stats.ms.toFixed(1)} ms
                        <br />
                        {stats.count.toLocaleString()} particles · {stats.batches} batches
                        <br />
                        {stats.width} × {stats.height}
                    </div>
                )}
            </div>
            {recording && (
                <button
                    className="record"
                    onClick={() => {
                        capture.current?.stop()
                        setRecording(false)
                    }}
                >
                    <Square />
                    Stop recording
                </button>
            )}
            {(busy || fatal) && (
                <section className="loading glass" role="status">
                    {busy && <LoaderCircle />}
                    {fatal || busy}
                    {!fatal && <button onClick={exit}>Cancel</button>}
                </section>
            )}
            {error && (
                <div className="error glass" role="alert">
                    {error}
                    <Icon label="Dismiss" click={() => setError('')}>
                        <X />
                    </Icon>
                </div>
            )}
            {drag && <div className="drop">Drop your music here</div>}
        </div>
    )
}
createRoot(document.getElementById('root')!).render(<App />)
