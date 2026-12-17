import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
const gl = process.argv.includes('gl')
const browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || 'msedge',
    headless: true,
    args: [
        '--disable-accelerated-video-encode',
        '--enable-unsafe-swiftshader',
        '--use-fake-device-for-media-stream',
        '--use-fake-ui-for-media-stream',
        ...(gl ? ['--disable-webgpu', '--disable-features=WebGPU'] : []),
    ],
})
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
const errors = []
const button = (name) => page.getByRole('button', { name, exact: true })
const click = async (name) => {
    await button(name).click({ timeout: 12000 })
    console.log(name)
}
const snap = async (name) => {
    await page.screenshot({ path: 'artifacts/' + name + '.png' })
}
await mkdir('artifacts', { recursive: true })
page.on('pageerror', (e) => {
    errors.push(e)
    console.log(e)
})
page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') console.log(m.text().slice(0, 500))
})
try {
    if (gl) await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }))
    await page.goto(process.env.APP_URL || 'http://localhost:5173')
    await page.waitForSelector('h1')
    await click('Settings')
    await page.getByRole('switch', { name: 'Performance monitor' }).check()
    await page.waitForSelector('.monitor')
    await click('Close panel')
    const monitor = await page.locator('.monitor').innerText()
    console.log(monitor)
    if (gl) assert.match(monitor, /WebGL/)
    await click('Settings')
    await page.getByRole('switch', { name: 'Performance monitor' }).uncheck()
    await click('Close panel')
    await snap(gl ? 'fallback' : 'welcome')
    if (gl) {
        await click('Celestial Ocean')
        await click('Aurora Realm')
        await click('Settings')
        await page.getByRole('switch', { name: 'Reduced motion' }).check()
        await page.getByRole('switch', { name: 'Performance monitor' }).check()
        await page.waitForTimeout(2500)
        console.log('Adaptive', await page.locator('.monitor').innerText())
        await page.getByLabel('Quality', { exact: true }).selectOption('Medium')
        await page.getByRole('switch', { name: 'Performance monitor' }).uncheck()
        await click('Close panel')
        await snap('aurora')
        await click('Aurora Realm')
        await click('Celestial Ocean')
        await page.setViewportSize({ width: 390, height: 844 })
        await page.waitForTimeout(1200)
        await snap('mobile')
        await click('Play demo')
        await click('Pause')
        const mode = page.getByLabel('Experience mode')
        await mode.selectOption('Free flight')
        await click('Close panel')
        await page.keyboard.down('w')
        await page.mouse.move(200, 200)
        await page.mouse.down()
        await page.mouse.move(225, 225)
        await page.mouse.up()
        await page.keyboard.up('w')
        await mode.selectOption('Conductor')
        await click('Close panel')
        await page.mouse.click(152, 200)
        await page.keyboard.press('2')
        await mode.selectOption('God mode')
        await page.getByRole('slider', { name: 'Gravity' }).press('ArrowRight')
        await click('Close panel')
        await snap('player-mobile')
        await click('Return home')
        await page.addInitScript(() =>
            Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
                value: async () => {
                    throw new DOMException('Permission denied', 'NotAllowedError')
                },
            }),
        )
        await page.reload()
        await click('Live mic')
        await page.getByRole('alert').waitFor({ timeout: 6000 })
        await click('Dismiss')
    } else {
        await click('Play demo')
        await click('Pause')
        const wave = await page.locator('.wave').boundingBox()
        await page.mouse.click(wave.x + wave.width * 0.32, wave.y + 10)
        await page.getByText('0:17', { exact: true }).waitFor({ timeout: 5000 })
        await page.waitForTimeout(700)
        await snap('performance')
        await click('Musical DNA')
        console.log(await page.locator('aside').innerText())
        await click('Regenerate show')
        await click('Close panel')
        await page.getByLabel('Experience mode').selectOption('Studio')
        await click('Add at playhead')
        await page.getByLabel('Cue 1 seconds').fill('12')
        await click('Delete cue')
        await click('Close panel')
        await click('Loop')
        await click('Mute')
        await click('Unmute')
        await click('Restart')
        await click('Export')
        await page.getByLabel('Width in pixels').selectOption('1280')
        const png = page.waitForEvent('download')
        await click('Save PNG')
        console.log((await png).suggestedFilename())
        if (await button('Start recording').count()) {
            // Include the demo's first major volley and enough time for the embers to fall.
            await page.mouse.click(wave.x + wave.width * 0.105, wave.y + 10)
            await click('Start recording')
            await page.waitForTimeout(10600)
            const download = page.waitForEvent('download')
            await click('Stop recording')
            const movie = await download
            await movie.saveAs('artifacts/' + movie.suggestedFilename())
            console.log(movie.suggestedFilename())
            const bytes = await (await import('node:fs/promises')).readFile(await movie.path())
            console.log(
                'Recording bytes',
                bytes.length,
                'video',
                bytes.includes(Buffer.from('vide')),
                'audio',
                bytes.includes(Buffer.from('soun')),
            )
            if (movie.suggestedFilename().endsWith('mp4'))
                assert(bytes.includes(Buffer.from('vide')) && bytes.includes(Buffer.from('soun')))
        }
        await click('Return home')
        const input = page.locator('input[type=file]')
        await input.setInputFiles({
            name: 'corrupt.mp3',
            mimeType: 'audio/mpeg',
            buffer: Buffer.from('bad audio'),
        })
        await page.waitForSelector('[role=alert]')
        await click('Dismiss')
        const rate = 22050,
            n = rate * 6,
            buf = Buffer.alloc(44 + n * 2)
        buf.write('RIFF')
        buf.writeUInt32LE(n * 2 + 36, 4)
        buf.write('WAVEfmt ', 8)
        buf.writeUInt32LE(16, 16)
        buf.writeUInt16LE(1, 20)
        buf.writeUInt16LE(1, 22)
        buf.writeUInt32LE(rate, 24)
        buf.writeUInt32LE(rate * 2, 28)
        buf.writeUInt16LE(2, 32)
        buf.writeUInt16LE(16, 34)
        buf.write('data', 36)
        buf.writeUInt32LE(n * 2, 40)
        for (let i = 0; i < n; i++)
            buf.writeInt16LE(26000 * Math.sin((2 * Math.PI * 220 * i) / rate), 44 + i * 2)
        await input.setInputFiles({ name: 'tone.wav', mimeType: 'audio/wav', buffer: buf })
        await click('Pause')
        await click('Play')
        await click('Return home')
        await click('Live mic')
        await click('Stop')
    }
    assert.deepEqual(errors, [])
} catch (e) {
    await snap('failure')
    console.log(await page.locator('body').innerText())
    throw e
} finally {
    await browser.close()
}
