import type { PoseLandmarker } from '@mediapipe/tasks-vision'
import type { Frame } from './analysis.ts'
import { BarTracker, loadOpenCv } from './barTracker.ts'
import type { Point, Setup } from './geometry.ts'
import type { Video } from './video.ts'

async function loadBodyFinder(): Promise<PoseLandmarker> {
  const { FilesetResolver, PoseLandmarker } = await import('@mediapipe/tasks-vision')
  const base = `${import.meta.env.BASE_URL}vision`
  const files = await FilesetResolver.forVisionTasks(base)
  const create = (delegate: 'GPU' | 'CPU') =>
    PoseLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: `${base}/pose_landmarker_full.task`, delegate },
      runningMode: 'VIDEO',
    })
  // Not every phone can use its graphics chip for this.
  return create('GPU').catch(() => create('CPU'))
}

/** Finds the bar and the body in every frame. `onProgress` gets a number from 0 to 1. */
export async function readFrames(
  video: Video,
  range: { from: number; to: number },
  marks: Setup & { barEnd: Point },
  onProgress: (share: number) => void,
  signal: AbortSignal,
): Promise<Frame[]> {
  const [cv, finder] = await Promise.all([loadOpenCv(), loadBodyFinder()])
  const canvas = document.createElement('canvas')
  canvas.width = video.width
  canvas.height = video.height
  const context = canvas.getContext('2d', { willReadFrequently: true })!
  const plate = Math.hypot(marks.plateTop.x - marks.plateBottom.x, marks.plateTop.y - marks.plateBottom.y)

  const frames: Frame[] = []
  let tracker: BarTracker | null = null
  try {
    for await (const { canvas: picture, timestamp } of video.pictures(range.from, range.to)) {
      signal.throwIfAborted()
      context.drawImage(picture, 0, 0)
      const image = context.getImageData(0, 0, canvas.width, canvas.height)
      let bar: Point | null
      if (tracker) bar = tracker.next(image)
      else {
        tracker = new BarTracker(cv, image, marks.barEnd, plate)
        bar = marks.barEnd
      }
      const found = finder.detectForVideo(canvas, Math.round(timestamp * 1000)).landmarks[0]
      const body = found?.map((p) => ({ x: p.x * canvas.width, y: p.y * canvas.height, visibility: p.visibility ?? 0 }))
      frames.push({ time: timestamp, bar, body: body ?? null })
      onProgress((timestamp - range.from) / (range.to - range.from))
      // Lets the page show the progress and react to taps.
      await new Promise((resolve) => setTimeout(resolve))
    }
    return frames
  } finally {
    tracker?.close()
    finder.close()
  }
}
