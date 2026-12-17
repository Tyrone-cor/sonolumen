# SONOLUMEN

Where sound becomes light.

## Implementation plan and design decisions

1. Establish the Vite / React shell and a browser-local audio graph. Keep the visual stage independent of React renders.
2. Build a Three.js scene with an offscreen sky, additive particles, an ocean composite and reusable geometry. Prefer WebGPU on secure origins. Use the Three.js WebGL 2 backend when unavailable. Keep particle motion a function of absolute age so seeking can reconstruct a frame.
3. Decode with Web Audio, extract spectral and temporal features in a worker, cache compact analysis in IndexedDB and generate a deterministic score. Use causal analysis for microphone input.
4. Derive camera cues, palette and effect choices from track features. Schedule anticipation, quiet passages and climaxes against the same audio clock.
5. Add the effect registry, alternate worlds, manual flight, conducting, simulation controls and editable cues.
6. Add local capture, adaptive quality, accessible controls and motion and flash limits.
7. Exercise the analysis and scheduler with synthetic fixtures, build with strict types and review the actual browser output.

The workspace started empty. No backend or external audio service is needed. Use Node 22.16+ and npm. Run `npm ci`, then `npm run dev`. Run `npm test` and `npm run build` for verification.

## Performing

Open the local URL printed by Vite. Choose **Play demo** for Afterglow, an original 112 BPM, 24-bar electronic piece synthesized by the worker. Drop a file or choose **Upload music** for a local track. **Live mic** asks for permission and never routes microphone input to the speakers or recording.

| Control | Function |
| --- | --- |
| Space, left and right arrows | Play or pause and seek by five seconds |
| H, pointer movement, Escape | Hide controls, reveal controls, close panels |
| Free flight | Drag to look around, W A S D to move, Q and E to descend and rise |
| Conductor | Click, drag or press 1–9 for formations. Use + and − for intensity |
| God mode | Adjust gravity, air resistance, steady wind, lighting and the post-burst time scale |
| Studio | Place additional formations at the playhead, retime or delete them, change the palette and regenerate with a seed |
| Musical DNA | Review measured features and estimates. The shuffle button changes the seed |
| Settings → Audio Settings | Balance music, fireworks and each stage. Adjust spatial audio, delay, distance, reverberation and dynamic range. Levels and switches are saved on this device. |
| Export | Capture the scene without controls. Stop recording to save a local MP4 or WebM |

Bright bursts can affect photosensitive viewers. Reduced flashes starts enabled. It spaces launches, limits flicker and bloom, and disables shock distortion. Reduced motion follows the OS preference initially. It locks automatic camera motion, water animation and launch streaks and limits the expansion range. Both options are in Settings.

## Listening and recording

The player volume controls the master mix. Use **Music volume** for the soundtrack alone. **Balanced** is the default. **Wide** keeps more contrast between sparks and thunder, and **Night** lowers the output and compresses loud peaks. Reset audio settings restores just the mix. For live microphone shows, headphones help keep sound effects out of the microphone.

The mix includes mortar reports, rising whistles or hissing propulsion, primary bursts, secondary pops and crackling stars. A worker synthesizes three variations of each of eleven sounds locally. A stereo impulse response adds short reflections and a diffuse tail. No external sound files are needed. The microphone remains analysis-only, including during video recording.

## Architecture and limits

- **Audio** uses Web Audio decoding. Browser codecs and available memory determine file support. The entire decoded track must fit in memory. The worker performs Hann-windowed FFTs at 40 ms intervals and uses adaptive flux, spectral peaks, chroma, RMS and onset spacing. The tempo vote is refined against onset phase. Downbeats assume groups of four. Section labels and confidence values are heuristics. The timbre interface estimates percussive, bright, sustained and tonal characteristics without identifying instruments. A microphone supplies only recent samples. When tempo is available, a live launch targets a future beat counted from the observed onset. Without a reliable tempo, the shell uses its nominal flight time. A tempo change never retargets a shell already in flight.
- **Storage** keeps preferences in localStorage and up to eight analyses in IndexedDB, keyed by a version and file digest when available. Raw uploads and recordings are never sent to a service. Clear site data to remove the cache. Studio cues last for the current performance.
- **Pyromusical score** refines FFT onset candidates using changes in 3 ms windows of audio energy. The director selects musical attacks and transitions, using sparse cues for sustained passages. Each shell stores its mortar position, burst coordinates, launch time and target burst time. Its nominal flight time depends on height, range and shell size. The director can choose a nearby earlier accent within 13% of that flight time. Symmetric pairs, successive station sweeps and layered fans use the same scheduler. Downbeat and section estimates remain approximate.
- **Synchronization** uses the AudioContext clock. Playback waits for the opening shells to ascend when the first accent requires a lead-in. The waveform stays at zero during that interval. Studio edits refer to burst seconds and preserve the fuse interval. Seeking reconstructs launches and decaying shells at the new playhead. Visual time scale affects only the sparks and smoke after ignition. Manual cues use elapsed wall time. Actual burst presentation is limited by frame cadence, audio device latency and the accuracy of the detected event.
- **Firework audio** schedules the actual shell cues 160 ms ahead on the audio clock, including launches before track time zero. The camera controls the listener. Web Audio pans the sources in stereo, rolls off distant highs and optionally attenuates volume. The acoustic scale is seven metres per scene unit, about 70 metres to the firing line. Propagation at 343 m/s is enabled by default and applies only to sound. Switching it off keeps reports on the musical cue apart from audio processing and device latency. Each ascent follows the fuse. Secondary effects use representative trajectories from the seeded particle field. The mixer prioritizes launches and bursts within a 40-voice budget and applies volley gain, compression and a soft output ceiling. Pause saves active sample offsets. Seeking discards queued transients and old reflections, then restores ongoing ascent and crackling sounds.
- **Ballistics** treat each of the 13 formations as a seeded distribution of initial velocities. The GPU evaluates linear air drag and constant gravity relative to a steady wind. Trail samples use prior ages of the same trajectory. Sparkle affects light only. The per-frame audio features feed the environment and live scheduler. They have no input to the burst simulation. A wider, slowly moving camera keeps the firing line in view without chasing individual shells.
- **Graphics** use Three.js TSL, WebGPU compute and a shared WebGL 2 vertex path. The pool holds up to eight batches of 48,000 spark and trail instances. Capacity is a ceiling, not a measured throughput guarantee. The simulation uses analytic trajectories and translucent smoke sprites. It omits particle collisions and fluid dynamics. Perspective particles are composited with a generated sky plate, procedural theme layers, mip-based glow and displaced screen-space reflections. Free flight moves through the particle stage while the distant environment remains a backdrop. See [the sky asset notes](ART.md).
- **Capture** requires native canvas capture and a supported MediaRecorder codec for video. It requests 30 FPS, keeps the current aspect ratio and caps the long vertical dimension at 7,680 pixels. Playback audio follows volume and mute. Actual cadence depends on the encoder and graphics hardware. The app checks video metadata before download. Recording data accumulates in memory until stopped.
- **Hosting** requires a secure context for microphone access and WebGPU. Localhost works for development. Serve the contents of `dist/` at the site root over HTTPS.

## Verification

Run `npm test` for seeded geometry, rhythm, silence, irregular signals, synthetic timbres, a three-minute fixture, the original demo and playback state. The style fixtures use synthesized signals and do not establish accuracy on commercial recordings.

With the development server running, use `npm run test:sound` to render Web Audio in Edge and check stereo balance, delay, distance, reverb, limiting, settings persistence and the effects-only recorder output during transport changes.

Use `npm run test:pyro` for a GPU regression check. It compares the particle render target at the same age under silence and a loud spectrum, checks that advancing time changes the result, and captures four stages of the demo volley. It runs the default backend and a forced WebGL 2 fallback. Set `DEV_URL` for a different Vite development origin.

Use `npm run test:browser` for end-to-end checks. The Playwright suite uses installed Edge by default. Set `BROWSER_CHANNEL` to select another installed Chromium channel and `APP_URL` to target a production preview. It runs WebGPU where available and forces the WebGL 2 fallback separately. It exercises a generated WAV, corrupt input, synthesized microphone input, denial, seeking, recording and mode changes. The headless test disables accelerated video encoding because that encoder returned audio-only files on the test machine. Artifacts go to the ignored `artifacts/` directory. Real-device microphone quality, mobile hardware performance and cross-browser codec support require additional hardware testing.
