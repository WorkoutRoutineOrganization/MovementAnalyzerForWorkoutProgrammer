import type { Check, Fault, Measures, Verdict } from './analysis.ts'

const cm = (metres: number) => `${Math.round(Math.abs(metres) * 100)} cm`

export const VERDICTS: Record<Verdict, string> = {
  found: 'Likely mistake',
  unsure: 'Not sure',
  clear: 'Looks fine',
  hidden: 'Couldn’t tell',
}

/** `cue` is common coaching advice. It can be changed here without touching the measurements. */
export const FAULTS: Record<Fault, { name: string; measured: (value: number) => string; cue: (value: number) => string }> = {
  hips: {
    name: 'Hips rising before the bar',
    measured: (v) => `Your hips rose ${v.toFixed(1)} times as far as the bar in the first 20 cm.`,
    cue: () => 'Push the floor away with your legs, and keep your chest at the same angle until the bar passes your knees.',
  },
  drift: {
    name: 'Bar drifting away',
    measured: (v) => `The bar was at most ${cm(v)} in front of the middle of your leg.`,
    cue: () => 'Tighten your lats and sweep the bar back towards you, so it stays close to your legs.',
  },
  jump: {
    name: 'Jumping forward or back',
    measured: (v) => (Math.abs(v) < 0.01 ? 'You landed where you started.' : `You landed ${cm(v)} ${v > 0 ? 'in front of' : 'behind'} where you started.`),
    cue: (v) =>
      v > 0
        ? 'Keep your whole foot down for longer, and finish by pushing straight up instead of onto your toes.'
        : 'Stay over the bar for longer, and finish by pushing straight up instead of leaning back.',
  },
  depth: {
    name: 'Squat too shallow',
    measured: (v) =>
      Math.abs(v) < 0.01
        ? 'At the bottom, your hips were level with your knees.'
        : `At the bottom, your hips were ${cm(v)} ${v > 0 ? 'above' : 'below'} your knees.`,
    cue: () => 'Use a lighter weight and pause at the bottom until you reach full depth every time.',
  },
}

export function explain({ fault, verdict, value }: Check): string {
  if (value === null) return 'The bar or this part of your body wasn’t clear enough in the video.'
  const measured = FAULTS[fault].measured(value)
  return verdict === 'unsure' ? `${measured} That is too close to the limit to call.` : measured
}

export function measureRows(measures: Measures, squat: boolean): { name: string; value: string; number: number }[] {
  const rows: [string, number | null, (v: number) => string][] = [
    [squat ? 'Hips went down' : 'Bar height', measures.height, cm],
    ['Furthest forward', measures.forward, cm],
    ['Furthest back', measures.backward, cm],
    ['Top bar speed', measures.speed, (v) => `${v.toFixed(2)} m/s`],
  ]
  return rows.flatMap(([name, number, show]) => (number === null ? [] : [{ name, value: show(number), number }]))
}
