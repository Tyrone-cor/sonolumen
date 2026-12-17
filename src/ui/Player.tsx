import { useEffect, useRef, useState } from 'react'
import { Pause, Play, RotateCcw, Repeat, Volume2, VolumeX, EyeOff, Mic, Square } from 'lucide-react'
import { type AudioEngine } from '../audio/engine'
import { clock, type Analysis } from '../model'
import { Icon } from './controls'

function Waveform({ score, time, seek }: { score: Analysis; time: number; seek: (t: number) => void }) {
    const ref = useRef<HTMLCanvasElement>(null)
    useEffect(() => {
        const ctx = ref.current!.getContext('2d')!
        const w = (ref.current!.width = 1200),
            h = (ref.current!.height = 80)
        score.wave.forEach((_, i) => {
            if (i % 3) return
            const k = Math.max(2, score.wave[i] * h * 0.86)
            ctx.fillStyle = i / 640 <= time / score.duration ? '#dacaff' : '#8992b59c'
            ctx.fillRect((i * w) / 640, (h - k) / 2, 3, k)
        })
        for (const m of score.events) {
            if (m.type === 'Transient' || m.type === 'Beat') continue
            ctx.fillStyle = m.type === 'Downbeat' ? '#d2dcff77' : '#ffc280'
            ctx.fillRect(
                (m.time / score.duration) * w,
                0,
                m.type === 'Downbeat' ? 2 : 4,
                m.type === 'Downbeat' ? 6 : 12,
            )
        }
    }, [score, time])
    return (
        <div className="wave">
            <canvas ref={ref} />
            <input
                type="range"
                aria-label="Seek"
                min={0}
                max={score.duration}
                step={0.01}
                value={time}
                aria-valuetext={clock(time)}
                onChange={(e) => seek(+e.target.value)}
            />
        </div>
    )
}
export function Player({
    audio,
    onVolume,
    title,
    hide,
    exit,
    toggle,
}: {
    audio: AudioEngine
    onVolume: (master: number) => void
    title: string
    hide: () => void
    exit: () => void
    toggle: () => void
}) {
    const [, refresh] = useState(0)
    useEffect(() => {
        const timer = setInterval(() => refresh((v) => v + 1), 100)
        return () => clearInterval(timer)
    }, [])
    const { playing, loop, muted, volume, time, duration, live, analysis } = audio
    if (live)
        return (
            <div className="player live">
                <Mic />
                Live mic {audio.liveBpm > 0 && <span>≈ {audio.liveBpm} BPM</span>} <time>{clock(time)}</time>
                <button onClick={exit}>
                    <Square />
                    Stop
                </button>
                <Icon label="Hide controls" click={hide}>
                    <EyeOff />
                </Icon>
            </div>
        )
    if (!analysis) return null
    return (
        <div className="player">
            <div className="track">
                <small>{audio.showTime < 0 ? 'LAUNCHING' : 'NOW PLAYING'}</small>
                <strong title={title}>{title}</strong>
            </div>
            <div className="transport">
                <Icon label="Restart" click={() => audio.restart()}>
                    <RotateCcw />
                </Icon>
                <button className="play" aria-label={playing ? 'Pause' : 'Play'} onClick={toggle}>
                    {playing ? <Pause /> : <Play />}
                </button>
                <Icon label="Loop" active={loop} click={() => audio.toggleLoop()}>
                    <Repeat />
                </Icon>
            </div>
            <div className="timeline">
                <time>{clock(time)}</time>
                <Waveform score={analysis} time={time} seek={(v) => audio.seek(v)} />
                <time>{clock(duration)}</time>
            </div>
            <div className="volume">
                <Icon label={muted ? 'Unmute' : 'Mute'} click={() => audio.mute(!muted)}>
                    {muted || !volume ? <VolumeX /> : <Volume2 />}
                </Icon>
                <input
                    type="range"
                    min="0"
                    max="1"
                    step=".01"
                    aria-label="Volume"
                    value={muted ? 0 : volume}
                    onChange={(e) => onVolume(+e.target.value)}
                />
            </div>
            <Icon label="Hide controls" click={hide}>
                <EyeOff />
            </Icon>
        </div>
    )
}
