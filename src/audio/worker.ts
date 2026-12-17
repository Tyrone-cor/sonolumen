import { compose } from './demo'
import { analyze } from './analyze'
self.onmessage = ({ data }) => {
    try {
        const demo = !data.samples
        if (demo) self.postMessage({ stage: 'Synthesizing Afterglow' })
        const { samples, rate } = demo ? compose() : data
        const analysis = data.analysis || analyze(samples, rate, (stage) => self.postMessage({ stage }))
        self.postMessage(
            { analysis, samples: demo ? samples : null, rate },
            { transfer: demo ? [samples.buffer] : [] },
        )
    } catch {
        self.postMessage({ error: 'Unable to analyze this track.' })
    }
}
