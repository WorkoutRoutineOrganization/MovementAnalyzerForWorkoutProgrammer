// Puts OpenCV's and MediaPipe's files where the page can load them from its own address, so that
// nothing has to be fetched from anywhere else while someone uses it.
import { createHash } from 'node:crypto'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const root = new URL('..', import.meta.url)
const wasm = new URL('node_modules/@mediapipe/tasks-vision/wasm/', root)
const target = new URL('public/vision/', root)
const model = {
  url: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task',
  sha256: '5134a3aad27a58b93da0088d431f366da362b44e3ccfbe3462b3827a839011b1',
}

await mkdir(target, { recursive: true })
for (const name of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm']) {
  await copyFile(new URL(name, wasm), new URL(name, target))
}
await copyFile(new URL('node_modules/@techstark/opencv-js/dist/opencv.js', root), new URL('opencv.js', target))

const file = new URL('pose_landmarker_full.task', target)
const hash = (data) => createHash('sha256').update(data).digest('hex')
const existing = await readFile(file).catch(() => null)
if (!existing || hash(existing) !== model.sha256) {
  const response = await fetch(model.url)
  if (!response.ok) throw new Error(`Could not download the body model: ${response.status}`)
  const data = Buffer.from(await response.arrayBuffer())
  if (hash(data) !== model.sha256) throw new Error('The downloaded body model is not the expected file.')
  await writeFile(file, data)
}
console.log(`Body model ready in ${fileURLToPath(target)}`)
