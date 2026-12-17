import { synthesize } from './synthesis'
const pcm = synthesize()
self.postMessage(pcm, {
    transfer: Object.values(pcm)
        .flat()
        .map((channel) => channel.buffer),
})
