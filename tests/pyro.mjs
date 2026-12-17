// Exercise the real GPU paths in a clean Vite page, separately from the audio environment composite.
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
await mkdir('artifacts', { recursive: true })
const browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || 'msedge',
    args: ['--enable-unsafe-swiftshader'],
})
try {
    for (const fallback of [false, true]) {
        const page = await browser.newPage({ viewport: { width: 1152, height: 720 } })
        page.on('console', (m) => {
            if (m.type() === 'error') console.log(m.text())
        })
        if (fallback)
            await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }))
        await page.route('**/tests/pyro-check.html', (r) =>
            r.fulfill({
                contentType: 'text/html',
                body: '<body style="margin:0"><canvas style="width:100%;height:100%"></canvas></body>',
            }),
        )
        await page.goto((process.env.DEV_URL || 'http://localhost:5173') + '/tests/pyro-check.html')
        const result = await page.evaluate(async () => {
            const { Stage } = await import('/src/scene/stage.ts')
            const { quiet, defaults, cue } = await import('/src/model.ts')
            const { direct } = await import('/src/director.ts')
            const { analyze } = await import('/src/audio/analyze.ts')
            const { compose } = await import('/src/audio/demo.ts')
            const st = new Stage(document.querySelector('canvas'))
            st.settings = { ...defaults, quality: 'High', motion: 0 }
            st.home = false
            st.time = 3
            st.cues = [cue('Starburst', 2, 0.5, 0.295, 0.196, '#ff9964', 726)]
            await st.startRendering()
            const frame = () =>
                new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
            async function sample(time, f) {
                st.time = time
                st.features = f
                await frame()
                const target = st.target
                const raw = await st.renderer.readRenderTargetPixelsAsync(
                    target,
                    0,
                    0,
                    target.width,
                    target.height,
                )
                let hash = 0,
                    lit = 0
                for (let i = 0; i < raw.length; i++) {
                    if (i % 4 === 0 && raw[i] > 0) lit++
                    hash = (Math.imul(hash, 31) + raw[i]) | 0
                }
                return { hash, lit }
            }
            const loud = {
                ...quiet,
                sub: 1,
                bass: 1,
                high: 1,
                mid: 1,
                flux: 10,
                onset: true,
                silence: false,
                level: 1,
            }
            const first = await sample(3, quiet)
            const later = await sample(3.62, loud)
            const replay = await sample(3, loud)
            const { samples, rate } = compose()
            const score = analyze(samples, rate)
            st.cues = direct(score, st.settings)
            const peak = st.cues.find((c) => c.effect === 'Supernova').time
            window.renderAt = async (offset) => {
                st.time = peak + offset
                st.features = score.frames[Math.floor(st.time / score.step)]
                await frame()
            }
            return {
                first,
                later,
                replay,
                gpu: st.gpu,
                peak,
                group: st.cues.filter((c) => c.time === peak).length,
            }
        })
        console.log(result)
        assert.deepEqual(
            result.first,
            result.replay,
            'Changing the instantaneous spectrum moved the particles',
        )
        assert(result.first.lit > 500 && result.later.lit > 500)
        assert.notEqual(result.first.hash, result.later.hash)
        assert.equal(result.group, 5)
        if (fallback) assert(!result.gpu)
        for (const [offset, stage] of [
            [-0.45, 'rise'],
            [0.14, 'ignition'],
            [0.95, 'volley'],
            [1.95, 'fall'],
        ]) {
            await page.evaluate((t) => window.renderAt(t), offset)
            await page.screenshot({ path: 'artifacts/' + (fallback ? 'gl-' : '') + stage + '.png' })
        }
        await page.close()
    }
} finally {
    await browser.close()
}
