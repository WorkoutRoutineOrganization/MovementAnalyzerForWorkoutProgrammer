import type { Point } from './geometry.ts'

// The package's own types don't match what it exports, so only what is used is described here.
type Mat = { delete: () => void; data32F: Float32Array; data: Uint8Array; cols: number; rows: number; roi: (r: unknown) => Mat; clone: () => Mat }
type OpenCv = {
  Mat: new () => Mat
  Size: new (w: number, h: number) => unknown
  Rect: new (x: number, y: number, w: number, h: number) => unknown
  TermCriteria: new (type: number, count: number, epsilon: number) => unknown
  matFromImageData: (image: ImageData) => Mat
  matFromArray: (rows: number, cols: number, type: number, values: number[]) => Mat
  cvtColor: (from: Mat, to: Mat, code: number) => void
  calcOpticalFlowPyrLK: (a: Mat, b: Mat, p: Mat, q: Mat, status: Mat, error: Mat, window: unknown, levels: number, stop: unknown) => void
  matchTemplate: (image: Mat, part: Mat, result: Mat, method: number) => void
  minMaxLoc: (m: Mat) => { maxVal: number; maxLoc: Point }
  CV_32FC2: number
  COLOR_RGBA2GRAY: number
  TM_CCOEFF_NORMED: number
}

let loading: Promise<OpenCv> | null = null

export function loadOpenCv(): Promise<OpenCv> {
  loading ??= (async () => {
    // It is one 13 MB script, so it is loaded as it is instead of through the bundler.
    await new Promise<void>((resolve, reject) => {
      const script = document.createElement('script')
      script.src = `${import.meta.env.BASE_URL}vision/opencv.js`
      script.onload = () => resolve()
      script.onerror = () => reject(new Error('OpenCV could not be loaded.'))
      document.head.append(script)
    })
    const cv = (await (window as unknown as { cv: unknown }).cv) as OpenCv & { onRuntimeInitialized?: () => void }
    if (!cv.Mat) await new Promise<void>((ready) => (cv.onRuntimeInitialized = ready))
    return cv
  })()
  loading.catch(() => (loading = null))
  return loading
}

/** How alike two pictures of the bar end have to be, from 0 to 1. */
const ALIKE = 0.55
const MAX_MISSES = 4

/**
 * Follows the end of the bar. Each frame it sees how a small group of points moved, and then
 * compares the place it finds with the picture that was marked, so that small errors don't add up.
 */
export class BarTracker {
  private readonly cv: OpenCv
  private readonly part: Mat
  private readonly half: number
  /** From the middle of the kept picture to the marked point. */
  private readonly offset: Point
  private previous: Mat
  private at: Point
  private step: Point = { x: 0, y: 0 }
  private misses = 0

  constructor(cv: OpenCv, first: ImageData, barEnd: Point, plateSize: number) {
    this.cv = cv
    // The end of the bar is 5 cm wide and the plate 45 cm. This leaves some room around it.
    this.half = Math.max(6, Math.round(plateSize / 13))
    this.previous = this.grey(first)
    const { x, y } = this.inside(barEnd, this.half, this.previous)
    const view = this.previous.roi(new cv.Rect(x - this.half, y - this.half, this.half * 2 + 1, this.half * 2 + 1))
    this.part = view.clone()
    view.delete()
    this.at = barEnd
    this.offset = { x: barEnd.x - x, y: barEnd.y - y }
  }

  /** The end of the bar in the next frame, or null once it is lost. */
  next(image: ImageData): Point | null {
    if (this.misses > MAX_MISSES) return null
    const current = this.grey(image)
    const moved = this.flow(current)
    const guess = moved ?? { x: this.at.x + this.step.x, y: this.at.y + this.step.y }
    const match = this.compare(current, guess, moved ? this.half : this.half * 4)
    this.previous.delete()
    this.previous = current

    if (match.score < ALIKE) this.misses++
    else this.misses = 0
    // A blurred frame can look different and still have been followed well.
    const found = match.score >= ALIKE ? match.at : guess
    this.step = { x: found.x - this.at.x, y: found.y - this.at.y }
    this.at = found
    return this.misses > MAX_MISSES ? null : found
  }

  close() {
    this.previous.delete()
    this.part.delete()
  }

  private grey(image: ImageData): Mat {
    const colour = this.cv.matFromImageData(image)
    const grey = new this.cv.Mat()
    this.cv.cvtColor(colour, grey, this.cv.COLOR_RGBA2GRAY)
    colour.delete()
    return grey
  }

  private inside(p: Point, margin: number, image: Mat): Point {
    const clamp = (v: number, size: number) => Math.min(size - 1 - margin, Math.max(margin, Math.round(v)))
    return { x: clamp(p.x, image.cols), y: clamp(p.y, image.rows) }
  }

  private flow(current: Mat): Point | null {
    const { cv, at, half } = this
    const points: number[] = []
    for (let dx = -2; dx <= 2; dx++) {
      for (let dy = -2; dy <= 2; dy++) {
        if (dx * dx + dy * dy <= 5) points.push(at.x + (dx * half) / 3, at.y + (dy * half) / 3)
      }
    }
    const from = cv.matFromArray(points.length / 2, 1, cv.CV_32FC2, points)
    const [to, back, status, backStatus, error] = Array.from({ length: 5 }, () => new cv.Mat())
    const window = new cv.Size(21, 21)
    const stop = new cv.TermCriteria(3, 20, 0.03)
    try {
      cv.calcOpticalFlowPyrLK(this.previous, current, from, to, status, error, window, 3, stop)
      cv.calcOpticalFlowPyrLK(current, this.previous, to, back, backStatus, error, window, 3, stop)
      const steps: Point[] = []
      for (let i = 0; i < points.length / 2; i++) {
        const [x, y] = [points[i * 2], points[i * 2 + 1]]
        // A point that doesn't come back to where it started was not followed properly.
        const miss = Math.hypot(back.data32F[i * 2] - x, back.data32F[i * 2 + 1] - y)
        if (status.data[i] && backStatus.data[i] && miss < 1) {
          steps.push({ x: to.data32F[i * 2] - x, y: to.data32F[i * 2 + 1] - y })
        }
      }
      if (steps.length < 6) return null
      const middle = (values: number[]) => values.sort((a, b) => a - b)[values.length >> 1]
      return { x: at.x + middle(steps.map((s) => s.x)), y: at.y + middle(steps.map((s) => s.y)) }
    } finally {
      for (const mat of [from, to, back, status, backStatus, error]) mat.delete()
    }
  }

  private compare(current: Mat, guess: Point, reach: number): { at: Point; score: number } {
    const { cv, half, offset } = this
    const centre = this.inside({ x: guess.x - offset.x, y: guess.y - offset.y }, half, current)
    const left = Math.max(0, centre.x - half - reach)
    const upper = Math.max(0, centre.y - half - reach)
    const right = Math.min(current.cols, centre.x + half + reach + 1)
    const bottom = Math.min(current.rows, centre.y + half + reach + 1)
    const area = current.roi(new cv.Rect(left, upper, right - left, bottom - upper))
    const result = new cv.Mat()
    try {
      cv.matchTemplate(area, this.part, result, cv.TM_CCOEFF_NORMED)
      const { maxVal, maxLoc } = cv.minMaxLoc(result)
      // The best place is usually between two pixels. A parabola through its neighbours finds it.
      const value = (x: number, y: number) => result.data32F[y * result.cols + x]
      const between = (a: number, b: number, c: number) => (a + c - 2 * b < 0 ? (a - c) / (2 * (a + c - 2 * b)) : 0)
      const { x, y } = maxLoc
      const fineX = x > 0 && x < result.cols - 1 ? between(value(x - 1, y), maxVal, value(x + 1, y)) : 0
      const fineY = y > 0 && y < result.rows - 1 ? between(value(x, y - 1), maxVal, value(x, y + 1)) : 0
      return {
        at: { x: left + x + fineX + half + offset.x, y: upper + y + fineY + half + offset.y },
        score: maxVal,
      }
    } finally {
      area.delete()
      result.delete()
    }
  }
}
