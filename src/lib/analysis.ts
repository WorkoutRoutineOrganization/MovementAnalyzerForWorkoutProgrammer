import { makeScale, type Point, type Setup } from './geometry.ts'

export type Lift = 'snatch' | 'clean' | 'power' | 'pull' | 'squat'

export const LIFTS: Record<Lift, string> = {
  snatch: 'Snatch',
  clean: 'Clean',
  power: 'Power snatch or power clean',
  pull: 'Pull or deadlift',
  squat: 'Squat',
}

export type Landmark = Point & { visibility: number }

/** One video frame: where the end of the bar and MediaPipe's 33 body points are, in pixels. */
export type Frame = { time: number; bar: Point | null; body: Landmark[] | null }

export type Fault = 'hips' | 'drift' | 'jump' | 'depth'

export type Verdict = 'found' | 'clear' | 'unsure' | 'hidden'

export type Check = {
  fault: Fault
  verdict: Verdict
  /** What was measured, in the unit of the fault. Null when it couldn't be. */
  value: number | null
  /** Seconds into the video of the frame that shows it. */
  time: number | null
}

export type Measures = {
  /** Metres the bar rose. For a squat, metres the hips went down. */
  height: number | null
  /** Metres the bar went in front of and behind where it left the floor. */
  forward: number | null
  backward: number | null
  /** Highest upward speed of the bar in metres a second. */
  speed: number | null
}

export type Analysis = { checks: Check[]; measures: Measures }

/**
 * Where a value counts as a mistake. Between `unsure` and `found` the app says it isn't sure.
 * These are starting points that no study has confirmed. They are to be tuned on marked lifts.
 */
export const LIMITS = {
  /** Hip rise divided by bar rise, over the first 20 cm of the pull. */
  hips: { unsure: 1.3, found: 1.5 },
  /** Metres between the bar and the middle of the leg. */
  drift: { unsure: 0.2, found: 0.27 },
  /** Metres the feet landed in front. */
  jumpForward: { unsure: 0.04, found: 0.08 },
  /** Metres the feet landed behind. Many good lifters land a little behind. */
  jumpBackward: { unsure: 0.1, found: 0.15 },
  /** Metres the hip joint stayed above the knee joint. */
  depth: { unsure: 0.01, found: 0.06 },
}

const MIN_VISIBILITY = 0.5
const FIRST_PULL = 0.2

export function checksFor(lift: Lift): Fault[] {
  if (lift === 'squat') return ['depth']
  if (lift === 'pull') return ['hips', 'drift']
  if (lift === 'power') return ['hips', 'drift', 'jump']
  return ['hips', 'drift', 'jump', 'depth']
}

export function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = sorted.length >> 1
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

/** Drops single wrong values, then averages what is left. */
export function smooth(values: number[]): number[] {
  // The window is always even on both sides, or it would shift the ends.
  const around = (list: number[], i: number) => {
    const reach = Math.min(2, i, list.length - 1 - i)
    return list.slice(i - reach, i + reach + 1)
  }
  const clean = values.map((_, i) => median(around(values, i)))
  return clean.map((_, i) => {
    const window = around(clean, i)
    return window.reduce((sum, v) => sum + v, 0) / window.length
  })
}

const JOINTS = {
  left: { hip: 23, knee: 25, ankle: 27, heel: 29, toe: 31 },
  right: { hip: 24, knee: 26, ankle: 28, heel: 30, toe: 32 },
}
type Joint = keyof (typeof JOINTS)['left']

type Body = {
  at: (joint: Joint, i: number) => Point
  seen: (joints: Joint[], from: number, to: number) => boolean
  /** 1 when the lifter faces the right of the picture, -1 for the left. */
  facing: 1 | -1
}

function readBody(frames: Frame[], toMetres: (p: Point) => Point): Body | null {
  const withBody = frames.filter((f) => f.body)
  if (withBody.length < frames.length / 2) return null
  // The side nearest the phone is the one that is seen best.
  const seenOn = (side: 'left' | 'right') =>
    median(withBody.map((f) => f.body![JOINTS[side].knee].visibility + f.body![JOINTS[side].hip].visibility))
  const side = JOINTS[seenOn('left') >= seenOn('right') ? 'left' : 'right']

  const tracks = {} as Record<Joint, { x: number[]; y: number[]; visibility: number[] }>
  for (const joint of Object.keys(side) as Joint[]) {
    const x: number[] = []
    const y: number[] = []
    const visibility: number[] = []
    let last = withBody[0].body![side[joint]] as Point
    for (const frame of frames) {
      const landmark = frame.body?.[side[joint]]
      if (landmark) last = landmark
      const p = toMetres(last)
      x.push(p.x)
      y.push(p.y)
      visibility.push(landmark?.visibility ?? 0)
    }
    tracks[joint] = { x: smooth(x), y: smooth(y), visibility }
  }
  const toe = median(tracks.toe.x.map((x, i) => x - tracks.heel.x[i]))
  return {
    at: (joint, i) => ({ x: tracks[joint].x[i], y: tracks[joint].y[i] }),
    seen: (joints, from, to) =>
      joints.every((j) => median(tracks[j].visibility.slice(from, to + 1)) >= MIN_VISIBILITY),
    facing: toe >= 0 ? 1 : -1,
  }
}

type Events = {
  liftOff: number
  /** The bar has risen 20 cm. */
  firstPull: number
  /** The highest point of the pull. */
  peak: number
  /** The lowest point of the bar after the pull, or null when it never came down. */
  catch: number | null
}

/** Finds the parts of a lift from the floor in the height of the bar. */
export function findEvents(y: number[]): Events | null {
  const highest = y.indexOf(Math.max(...y))
  const start = Math.min(...y.slice(0, highest + 1))
  const passed = y.findIndex((v, i) => v > start + 0.03 && y.slice(i, i + 3).every((w) => w > start + 0.03) && i > y.indexOf(start))
  if (passed < 0) return null
  let liftOff = passed
  while (liftOff > 0 && y[liftOff] > start + 0.01) liftOff--

  let peak = passed
  let dropped = false
  for (let i = passed; i < y.length; i++) {
    if (y[i] > y[peak]) peak = i
    else if (y[peak] - start > 0.45 && y[peak] - y[i] > 0.04) {
      dropped = true
      break
    }
  }
  const firstPull = y.findIndex((v, i) => i >= passed && v >= start + FIRST_PULL)
  if (firstPull < 0) return null

  let bottom: number | null = null
  if (dropped) {
    bottom = peak
    for (let i = peak; i < y.length; i++) {
      if (y[i] < y[bottom]) bottom = i
      else if (y[i] - y[bottom] > 0.04) break
    }
  }
  return { liftOff, firstPull, peak, catch: bottom }
}

function judge(value: number, limit: { unsure: number; found: number }): Verdict {
  if (value >= limit.found) return 'found'
  return value >= limit.unsure ? 'unsure' : 'clear'
}

const hidden = (fault: Fault): Check => ({ fault, verdict: 'hidden', value: null, time: null })

/** Where the leg is at a height, on the line from ankle to knee to hip. Null above the hip. */
function legAt(body: Body, i: number, y: number): number | null {
  const [ankle, knee, hip] = (['ankle', 'knee', 'hip'] as const).map((j) => body.at(j, i))
  if (y >= hip.y) return null
  const [low, high] = y < knee.y ? [ankle, knee] : [knee, hip]
  if (high.y - low.y < 0.02) return Math.max(low.x * body.facing, high.x * body.facing) * body.facing
  const share = Math.max(0, (y - low.y) / (high.y - low.y))
  return low.x + (high.x - low.x) * share
}

function checkHips(body: Body, y: number[], { liftOff, firstPull }: Events, time: number[]): Check {
  if (!body.seen(['hip'], liftOff, firstPull)) return hidden('hips')
  const ratio = (body.at('hip', firstPull).y - body.at('hip', liftOff).y) / (y[firstPull] - y[liftOff])
  return { fault: 'hips', verdict: judge(ratio, LIMITS.hips), value: ratio, time: time[firstPull] }
}

function checkDrift(body: Body, x: number[], y: number[], events: Events, time: number[]): Check {
  const { firstPull, peak } = events
  if (!body.seen(['hip', 'knee', 'ankle'], firstPull, peak)) return hidden('drift')
  // Before this the plates cover the shin, so the body points are guesses.
  let worst: { gap: number; i: number } | null = null
  for (let i = firstPull; i <= peak; i++) {
    const leg = legAt(body, i, y[i])
    if (leg === null) break
    const gap = (x[i] - leg) * body.facing
    if (!worst || gap > worst.gap) worst = { gap, i }
  }
  if (!worst) return hidden('drift')
  return { fault: 'drift', verdict: judge(worst.gap, LIMITS.drift), value: worst.gap, time: time[worst.i] }
}

function checkJump(body: Body, y: number[], events: Events, time: number[]): Check {
  const { firstPull, peak, catch: caught } = events
  if (caught === null) return hidden('jump')
  const foot = (i: number) => (body.at('heel', i).x + body.at('toe', i).x) / 2
  // The feet are still flat here, and the plates no longer cover them.
  let last = firstPull
  while (last < peak && y[last] < y[firstPull] + 0.3) last++
  const from = Math.max(peak, caught - 2)
  const to = Math.min(y.length - 1, caught + 2)
  if (!body.seen(['heel', 'toe'], firstPull, last) || !body.seen(['heel', 'toe'], from, to)) return hidden('jump')
  const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => foot(a + i))
  const moved = (median(range(from, to)) - median(range(firstPull, last))) * body.facing
  const verdict = moved >= 0 ? judge(moved, LIMITS.jumpForward) : judge(-moved, LIMITS.jumpBackward)
  return { fault: 'jump', verdict, value: moved, time: time[caught] }
}

function checkDepth(body: Body, i: number | null, time: number[]): Check {
  if (i === null || !body.seen(['hip', 'knee'], Math.max(0, i - 2), i + 2)) return hidden('depth')
  const above = body.at('hip', i).y - body.at('knee', i).y
  return { fault: 'depth', verdict: judge(above, LIMITS.depth), value: above, time: time[i] }
}

export function analyse(lift: Lift, setup: Setup, frames: Frame[]): Analysis {
  const nothing: Analysis = {
    checks: checksFor(lift).map(hidden),
    measures: { height: null, forward: null, backward: null, speed: null },
  }
  // Tracking stops for good once the bar is lost, so only the end can be missing.
  const lost = frames.findIndex((f) => !f.bar)
  const used = lost < 0 ? frames : frames.slice(0, lost)
  if (used.length < 8) return nothing

  const scale = makeScale(setup)
  const time = used.map((f) => f.time)
  const bar = used.map((f) => scale.bar(f.bar!))
  const x = smooth(bar.map((p) => p.x))
  const y = smooth(bar.map((p) => p.y))
  const body = readBody(used, scale.body)
  const speeds = y.slice(2).map((v, i) => (v - y[i]) / (time[i + 2] - time[i]))

  if (lift === 'squat') {
    if (!body) return { ...nothing, measures: { ...nothing.measures, speed: Math.max(...speeds) } }
    let lowest = 0
    for (let i = 1; i < used.length; i++) if (body.at('hip', i).y < body.at('hip', lowest).y) lowest = i
    return {
      checks: [checkDepth(body, lowest, time)],
      measures: {
        height: body.at('hip', 0).y - body.at('hip', lowest).y,
        forward: null,
        backward: null,
        speed: Math.max(...speeds.slice(Math.max(0, lowest - 1))),
      },
    }
  }

  const events = findEvents(y)
  if (!events) return nothing
  const { liftOff, peak } = events
  // Without the body there is no telling which way is forward.
  const away = body ? x.slice(liftOff, peak + 1).map((v) => (v - x[liftOff]) * body.facing) : null
  const measures: Measures = {
    height: y[peak] - y[liftOff],
    forward: away && Math.max(0, ...away),
    backward: away && Math.max(0, ...away.map((v) => -v)),
    speed: Math.max(...speeds.slice(liftOff, peak)),
  }
  if (!body) return { ...nothing, measures }
  const run: Record<Fault, () => Check> = {
    hips: () => checkHips(body, y, events, time),
    drift: () => checkDrift(body, x, y, events, time),
    jump: () => checkJump(body, y, events, time),
    depth: () => checkDepth(body, events.catch, time),
  }
  return { checks: checksFor(lift).map((fault) => run[fault]()), measures }
}
