import { describe, expect, test } from 'vitest'
import { analyse, type Fault, type Frame, type Landmark, type Lift } from './analysis.ts'
import { PLATE_DIAMETER, type Setup } from './geometry.ts'

// A pretend phone films a pretend lifter, in metres: x to the right, y up from the floor,
// z away from the phone, starting at the end of the bar.
type Scene = {
  distance?: number
  /** What the lifter tells the app, when that isn't the real distance. */
  toldDistance?: number
  tilt?: number
  markUpright?: boolean
  facing?: 1 | -1
  visibility?: number
}
const FOCAL = 1500
const SIZE = { width: 1080, height: 1920 }
const CAMERA_HEIGHT = 0.9

function camera({ distance = 3, tilt = 0, facing = 1 }: Scene) {
  return (x: number, y: number, z: number) => {
    const scale = FOCAL / (distance + z)
    const [a, b] = [x * facing * scale, (y - CAMERA_HEIGHT) * scale]
    return {
      x: SIZE.width / 2 + a * Math.cos(tilt) + b * Math.sin(tilt),
      y: SIZE.height / 2 + a * Math.sin(tilt) - b * Math.cos(tilt),
    }
  }
}

type Pose = { bar: [number, number]; hip: [number, number]; knee: [number, number]; foot: number }

/** Moves evenly between key poses, given as [seconds, pose]. */
function film(keys: [number, Pose][], scene: Scene = {}): { setup: Setup; frames: Frame[] } {
  const see = camera(scene)
  const frames: Frame[] = []
  for (let n = 0; n <= keys.at(-1)![0] * 60; n++) {
    const time = n / 60
    const next = Math.max(1, keys.findIndex(([t]) => t >= time))
    const [t0, a] = keys[next - 1]
    const [t1, b] = keys[next]
    const mix = (from: number, to: number) => from + ((to - from) * (time - t0)) / (t1 - t0)
    const pair = (from: [number, number], to: [number, number]) => [mix(from[0], to[0]), mix(from[1], to[1])] as const
    const foot = mix(a.foot, b.foot)
    const body = Array.from({ length: 33 }, (): Landmark => ({ x: 0, y: 0, visibility: 0.1 }))
    const put = (i: number, x: number, y: number) => {
      body[i] = { ...see(x, y, 0.9), visibility: scene.visibility ?? 0.95 }
    }
    put(24, ...pair(a.hip, b.hip))
    put(26, ...pair(a.knee, b.knee))
    put(28, foot - 0.05, 0.08)
    put(30, foot - 0.1, 0.03)
    put(32, foot + 0.12, 0.02)
    frames.push({ time, bar: see(...pair(a.bar, b.bar), 0), body })
  }
  const [barX, barY] = keys[0][1].bar
  return {
    setup: {
      ...SIZE,
      plateTop: see(barX, barY + PLATE_DIAMETER / 2, 0.3),
      plateBottom: see(barX, barY - PLATE_DIAMETER / 2, 0.3),
      upright: scene.markUpright ? [see(1, 2, 0.9), see(1, 0, 0.9)] : null,
      distance: scene.toldDistance ?? scene.distance ?? 3,
    },
    frames,
  }
}

/** A clean snatch. The changes put one mistake in it. */
function snatch(change: { hips?: number; bar?: number; land?: number; catchHip?: number } = {}): [number, Pose][] {
  const { hips = 0, bar = 0, land = 0, catchHip = 0.42 } = change
  return [
    [0, { bar: [0.05, 0.225], hip: [-0.3, 0.6], knee: [0.1, 0.5], foot: 0 }],
    [0.3, { bar: [0.05, 0.225], hip: [-0.3, 0.6], knee: [0.1, 0.5], foot: 0 }],
    [0.7, { bar: [0.04 + bar, 0.475], hip: [-0.3, 0.85 + hips], knee: [-0.02, 0.52], foot: 0 }],
    [0.9, { bar: [0.07 + bar, 0.85], hip: [-0.08, 0.92], knee: [0.05, 0.5], foot: 0 }],
    [1.15, { bar: [0.05, 1.4], hip: [0, 1.0], knee: [0, 0.53], foot: 0 }],
    [1.45, { bar: [-0.05, 1.2], hip: [-0.2, catchHip], knee: [0.2, 0.5], foot: land }],
    [1.7, { bar: [-0.05, 1.2], hip: [-0.2, catchHip], knee: [0.2, 0.5], foot: land }],
    [2.6, { bar: [-0.03, 1.95], hip: [0, 1.0], knee: [0, 0.53], foot: land }],
  ]
}

function verdicts(lift: Lift, keys: [number, Pose][], scene?: Scene) {
  const { setup, frames } = film(keys, scene)
  return Object.fromEntries(analyse(lift, setup, frames).checks.map((c) => [c.fault, c.verdict])) as Record<Fault, string>
}
const allClear = { hips: 'clear', drift: 'clear', jump: 'clear', depth: 'clear' }

describe('a snatch without mistakes', () => {
  test.each<[string, Scene]>([
    ['from 3 m', {}],
    ['from 2 m', { distance: 2 }],
    ['from 5 m', { distance: 5 }],
    ['facing left', { facing: -1 }],
    ['with a tilted phone and a marked upright', { tilt: 0.06, markUpright: true }],
    ['when the distance is half a metre off', { toldDistance: 3.5 }],
  ])('is clear %s', (_, scene) => {
    expect(verdicts('snatch', snatch(), scene)).toEqual(allClear)
  })
})

describe('a snatch with one mistake', () => {
  test.each<[Fault, Parameters<typeof snatch>[0]]>([
    ['hips', { hips: 0.17 }],
    ['drift', { bar: 0.25 }],
    ['jump', { land: 0.12 }],
    ['jump', { land: -0.2 }],
    ['depth', { catchHip: 0.65 }],
  ])('finds only %s (%o)', (fault, change) => {
    for (const scene of [{}, { facing: -1 as const }, { distance: 4 }]) {
      expect(verdicts('snatch', snatch(change), scene)).toEqual({ ...allClear, [fault]: 'found' })
    }
  })

  test('a small jump back is fine and a small jump forward is not certain', () => {
    expect(verdicts('snatch', snatch({ land: -0.06 })).jump).toBe('clear')
    expect(verdicts('snatch', snatch({ land: 0.06 })).jump).toBe('unsure')
  })
})

test('measures the bar in metres', () => {
  for (const scene of [{}, { distance: 2 }, { tilt: 0.06, markUpright: true }]) {
    const { setup, frames } = film(snatch(), scene)
    const { measures } = analyse('snatch', setup, frames)
    expect(measures.height).toBeCloseTo(1.175, 1)
    expect(measures.forward).toBeCloseTo(0.02, 1)
    expect(Math.abs(measures.speed! - 2.2)).toBeLessThan(0.1)
  }
})

test('a tilted phone without an upright gives false drift, which is why the page asks for one', () => {
  const { setup, frames } = film(snatch(), { tilt: 0.06 })
  const straight = film(snatch())
  const wrong = analyse('snatch', setup, frames).measures.forward!
  expect(wrong - analyse('snatch', straight.setup, straight.frames).measures.forward!).toBeGreaterThan(0.03)
})

test('says that the body is hidden instead of guessing', () => {
  expect(verdicts('snatch', snatch({ hips: 0.17 }), { visibility: 0.2 })).toEqual({
    hips: 'hidden',
    drift: 'hidden',
    jump: 'hidden',
    depth: 'hidden',
  })
})

test('without any body the bar is still measured', () => {
  const { setup, frames } = film(snatch())
  const { checks, measures } = analyse('snatch', setup, frames.map((f) => ({ ...f, body: null })))
  expect(checks.every((c) => c.verdict === 'hidden')).toBe(true)
  expect(measures.height).toBeCloseTo(1.175, 1)
  expect(measures.forward).toBeNull()
})

test('losing the bar after the pull still allows the checks of the pull', () => {
  const { setup, frames } = film(snatch({ hips: 0.17 }))
  const cut = frames.map((f) => (f.time > 1.1 ? { ...f, bar: null } : f))
  const found = Object.fromEntries(analyse('snatch', setup, cut).checks.map((c) => [c.fault, c.verdict]))
  expect(found).toEqual({ hips: 'found', drift: 'clear', jump: 'hidden', depth: 'hidden' })
})

test('a pull is only checked for what a pull can show', () => {
  expect(verdicts('pull', snatch().slice(0, 5))).toEqual({ hips: 'clear', drift: 'clear' })
})

test('one wild body point does not make a mistake', () => {
  const { setup, frames } = film(snatch())
  frames[42].body![24].y -= 300
  frames[80].body![32].x += 400
  expect(analyse('snatch', setup, frames).checks.map((c) => c.verdict)).toEqual(['clear', 'clear', 'clear', 'clear'])
})

describe('squat', () => {
  const squat = (bottom: number): [number, Pose][] => [
    [0, { bar: [0, 1.45], hip: [0, 0.95], knee: [0, 0.5], foot: 0 }],
    [1.5, { bar: [0.02, 1.45 - (0.95 - bottom)], hip: [-0.2, bottom], knee: [0.15, 0.48], foot: 0 }],
    [2.5, { bar: [0, 1.45], hip: [0, 0.95], knee: [0, 0.5], foot: 0 }],
  ]
  test('deep and shallow', () => {
    expect(verdicts('squat', squat(0.42)).depth).toBe('clear')
    expect(verdicts('squat', squat(0.6)).depth).toBe('found')
  })
})

test('a video in which nothing moves finds nothing', () => {
  const still = snatch()[0][1]
  const { setup, frames } = film([[0, still], [1, still]])
  const { checks, measures } = analyse('snatch', setup, frames)
  expect(checks.every((c) => c.verdict === 'hidden')).toBe(true)
  expect(measures.height).toBeNull()
})
