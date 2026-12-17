import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'

const site = process.env.DEV_URL || 'http://localhost:5173'
const browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || 'msedge',
    headless: true,
    args: ['--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'],
})
try {
    const page = await browser.newPage({ viewport: { width: 1100, height: 880 } })
    const errors = []
    page.on('pageerror', (error) => errors.push(error))
    await page.route('**/tests/sound-check.html', (r) =>
        r.fulfill({ contentType: 'text/html', body: '<title>Audio render</title>' }),
    )
    await page.goto(site + '/tests/sound-check.html')
    const levels = await page.evaluate(async () => {
        const { Mixer } = await import('/src/audio/mixer.ts')
        const { synthesize } = await import('/src/audio/synthesis.ts')
        const { emissions } = await import('/src/audio/fireworks.ts')
        const { audioDefaults } = await import('/src/audio/preferences.ts')
        const { cue } = await import('/src/model.ts')
        const pcm = synthesize(),
            rate = 44100
        const shot = cue('Supernova', 1, 0.83, 0.2, 0.223, '#ffffff', 5, 3, 0.6, 1)
        const events = emissions([shot], 1)
        async function render(settings = {}, channel = 'explosion', count = 1, z = 10) {
            const ctx = new OfflineAudioContext(2, rate * 3, rate)
            const mixer = new Mixer(ctx, pcm, {
                ...audioDefaults,
                reverb: 0,
                propagation: false,
                ...settings,
            })
            mixer.camera({
                aspect: 16 / 9,
                position: { x: 0, y: 0, z },
                quaternion: { x: 0, y: 0, z: 0, w: 1 },
            })
            const event = events.find((e) => e.channel === channel)
            for (let i = 0; i < count; i++) mixer.schedule(event, 0.2)
            mixer.update()
            const out = await ctx.startRendering()
            const l = out.getChannelData(0),
                r = out.getChannelData(1)
            const rms = (a) => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length)
            const peak = (a) => a.reduce((p, v) => Math.max(p, Math.abs(v)), 0)
            return {
                start: r.findIndex((v) => Math.abs(v) > 0.0001) / rate,
                peak: Math.max(peak(l), peak(r)),
                left: rms(l),
                right: rms(r),
                tail: rms(r.subarray(rate * 2.6)),
            }
        }
        return {
            dry: await render(),
            delayed: await render({ propagation: true }),
            flat: await render({ spatial: false }),
            wet: await render({ reverb: 1 }),
            off: await render({ enabled: false }),
            quiet: await render({ explosion: 0 }),
            far: await render({}, 'explosion', 1, 36),
            farFull: await render({ attenuation: false }, 'explosion', 1, 36),
            stress: await render({ master: 1, effects: 1, explosion: 1, range: 'Wide' }, 'explosion', 90),
            launch: await render({}, 'launch'),
            ascent: await render({}, 'ascent'),
            detail: await render({}, 'detail'),
            night: await render({ range: 'Night' }),
        }
    })
    console.table(levels)
    const { dry, delayed, flat, wet, off, quiet, far, farFull, stress, launch, ascent, detail, night } =
        levels
    assert(dry.start > 0.199 && dry.start < 0.22)
    assert(Math.abs(delayed.start - dry.start - (Math.hypot((0.33 * 10 * 16) / 9, 3, 10) * 7) / 343) < 0.002)
    assert(dry.right > 1.5 * dry.left && Math.abs(flat.right - flat.left) < 0.0001)
    assert(wet.tail > 0.000001 && dry.tail < 0.000001)
    assert(off.peak === 0 && quiet.peak === 0 && stress.peak <= 0.961 && stress.peak > 0.3)
    assert(far.right < farFull.right * 0.65)
    assert(night.peak < dry.peak)
    for (const s of [launch, ascent, detail]) assert(s.peak > 0.01)

    const playback = await page.evaluate(async () => {
        const { AudioEngine } = await import('/src/audio/engine.ts')
        const { cue } = await import('/src/model.ts')
        const { audioDefaults } = await import('/src/audio/preferences.ts')
        const engine = new AudioEngine()
        engine.configure({ ...audioDefaults, music: 0 })
        const ctx = await engine.unlock()
        engine.buffer = ctx.createBuffer(1, ctx.sampleRate * 10, ctx.sampleRate)
        engine.score([cue('Supernova', 1.25, 0.3, 0.3, 0.22, '#ffffff', 5, 3, 0.2, 1.25)], 1)
        const tap = engine.tap(),
            probe = ctx.createAnalyser(),
            samples = new Float32Array(2048)
        ctx.createMediaStreamSource(new MediaStream([tap.track])).connect(probe)
        const listen = async (ms) => {
            let peak = 0
            const start = performance.now()
            while (performance.now() - start < ms) {
                await new Promise((resolve) => setTimeout(resolve, 15))
                probe.getFloatTimeDomainData(samples)
                for (const v of samples) peak = Math.max(peak, Math.abs(v))
            }
            return peak
        }
        engine.play()
        const first = await listen(550)
        engine.pause()
        await listen(240)
        const paused = await listen(400)
        engine.play()
        const resumed = await listen(1080)
        engine.seek(8)
        await listen(240)
        const sought = await listen(480)
        engine.restart()
        const restart = await listen(520)
        engine.configure({ ...audioDefaults, music: 0, enabled: false })
        await listen(200)
        const disabled = await listen(930)
        tap.close()
        tap.track.stop()
        engine.dispose()
        return { first, paused, resumed, sought, restart, disabled }
    })
    console.log('Effects-only recording output', playback)
    assert(playback.first > 0.02 && playback.resumed > 0.02 && playback.restart > 0.02)
    assert(playback.paused < 0.0001 && playback.sought < 0.0001 && playback.disabled < 0.0001)
    await page.goto(site)
    const open = async () => {
        await page.getByRole('button', { name: 'Settings', exact: true }).click()
        await page.getByText('Audio Settings', { exact: true }).click()
    }
    await open()
    const master = page.getByRole('slider', { name: 'Master volume' })
    await master.press('ArrowLeft')
    await page.getByRole('switch', { name: 'Speed-of-sound delay' }).uncheck()
    await page.getByLabel('Dynamic range').selectOption('Night')
    await page.reload()
    await open()
    assert.equal(await master.inputValue(), '77')
    assert.equal(await page.getByRole('switch', { name: 'Speed-of-sound delay' }).isChecked(), false)
    assert.equal(await page.getByLabel('Dynamic range').inputValue(), 'Night')
    await page.getByText('Reset audio settings', { exact: true }).click()
    assert.equal(await master.inputValue(), '78')
    assert.equal(await page.getByRole('switch', { name: 'Speed-of-sound delay' }).isChecked(), true)
    assert.equal(await page.getByLabel('Dynamic range').inputValue(), 'Balanced')
    await master.scrollIntoViewIfNeeded()
    await mkdir('artifacts', { recursive: true })
    await page.screenshot({ path: 'artifacts/audio-settings.png' })
    assert.deepEqual(errors, [])
} finally {
    await browser.close()
}
