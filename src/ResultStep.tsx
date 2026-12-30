import { useEffect, useRef, useState } from 'react'
import { LIFTS, type Analysis, type Frame, type Lift } from './lib/analysis.ts'
import { explain, FAULTS, measureRows, VERDICTS } from './lib/faults.ts'
import { lastLift, saveLift } from './lib/history.ts'
import type { Video } from './lib/video.ts'
import { VideoPicture } from './VideoPicture.tsx'

// Pairs of MediaPipe's body points to join: arms, trunk, legs and feet.
const BONES = [
  [11, 13], [13, 15], [12, 14], [14, 16],
  [11, 12], [23, 24], [11, 23], [12, 24],
  [23, 25], [25, 27], [24, 26], [26, 28],
  [27, 29], [29, 31], [28, 30], [30, 32],
]

type Props = { lift: Lift; video: Video; frames: Frame[]; analysis: Analysis; onAgain: () => void }

export function ResultStep({ lift, video, frames, analysis, onAgain }: Props) {
  const [index, setIndex] = useState(0)
  const [before] = useState(() => lastLift(lift))
  const [weight, setWeight] = useState('')
  const [message, setMessage] = useState('')
  const [saved, setSaved] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const picture = useRef<HTMLDivElement>(null)
  useEffect(() => heading.current?.focus(), [])

  const frame = frames[index]
  const path = frames.flatMap((f) => (f.bar ? [`${f.bar.x},${f.bar.y}`] : []))
  const lost = frames.findIndex((f) => !f.bar)
  const rows = measureRows(analysis.measures, lift === 'squat')
  const earlier = before ? measureRows(before.measures, lift === 'squat') : []
  const found = analysis.checks.filter((c) => c.verdict === 'found').length
  const judged = analysis.checks.filter((c) => c.verdict !== 'hidden').length
  const all = analysis.checks.length
  const summary =
    found > 0
      ? `${found} likely mistake${found > 1 ? 's' : ''}`
      : judged < all
        ? `only ${judged} of ${all} checks worked`
        : 'no clear mistake found'

  function show(time: number) {
    const nearest = frames.reduce((best, f, i) => (Math.abs(f.time - time) < Math.abs(frames[best].time - time) ? i : best), 0)
    setIndex(nearest)
    picture.current?.scrollIntoView({ block: 'nearest' })
  }

  function save() {
    const kilos = weight === '' ? null : Number(weight)
    if (kilos !== null && !(kilos > 0 && kilos <= 1000)) return setMessage('Enter a weight in kilos, or leave it empty.')
    try {
      saveLift({ ...analysis, lift, weight: kilos, savedAt: new Date().toISOString() })
      setSaved(true)
      setMessage('Saved on this device. The next lift of this kind is compared with it.')
    } catch {
      setMessage('This browser could not save the result.')
    }
  }

  return (
    <section>
      <h2 ref={heading} tabIndex={-1}>
        {LIFTS[lift]}: {summary}
      </h2>
      <div ref={picture}>
        {frame && (
          <VideoPicture video={video} time={frame.time}>
            <polyline className="path" points={path.join(' ')} />
            {frame.body &&
              BONES.map(([a, b]) => {
                const [p, q] = [frame.body![a], frame.body![b]]
                const sure = Math.min(p.visibility, q.visibility) >= 0.5
                return <line key={`${a}-${b}`} className={sure ? 'bone' : 'bone guess'} x1={p.x} y1={p.y} x2={q.x} y2={q.y} />
              })}
            {frame.bar && <circle className="bar" cx={frame.bar.x} cy={frame.bar.y} r={video.height / 110} />}
          </VideoPicture>
        )}
      </div>
      <label>
        Look through the lift
        <input type="range" min={0} max={Math.max(0, frames.length - 1)} value={index} onChange={(e) => setIndex(Number(e.target.value))} />
      </label>
      {lost >= 0 && (
        <p className="note">
          The bar was lost {(frames[lost].time - frames[0].time).toFixed(1)} s into the lift, so only the part before that was checked.
        </p>
      )}
      <ul className="checks">
        {analysis.checks.map((check) => (
          <li key={check.fault} className={check.verdict}>
            <h3>{FAULTS[check.fault].name}</h3>
            <p className="verdict">{VERDICTS[check.verdict]}</p>
            <p>{explain(check)}</p>
            {check.verdict === 'found' && (
              <p className="cue">
                <strong>Try this:</strong> {FAULTS[check.fault].cue(check.value!)}
              </p>
            )}
            {check.time !== null && (
              <button type="button" onClick={() => show(check.time!)}>
                Show the moment<span className="only-read-aloud"> for {FAULTS[check.fault].name.toLowerCase()}</span>
              </button>
            )}
          </li>
        ))}
      </ul>
      <p className="muted">
        The limits behind these answers haven’t been tested on real lifters yet. Look at the moment yourself before you change anything.
      </p>
      {rows.length > 0 && (
        <>
          <h2>Measurements</h2>
          <table>
            <thead>
              <tr>
                <td />
                <th scope="col">This lift</th>
                {before && (
                  <th scope="col">
                    {new Date(before.savedAt).toLocaleDateString()}
                    {before.weight !== null && `, ${before.weight} kg`}
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {rows.map(({ name, value }) => (
                <tr key={name}>
                  <th scope="row">{name}</th>
                  <td>{value}</td>
                  {before && <td>{earlier.find((row) => row.name === name)?.value ?? '–'}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      <label>
        Weight in kilos (optional)
        <input type="number" inputMode="decimal" min={0} step={0.5} value={weight} disabled={saved} onChange={(e) => setWeight(e.target.value)} />
      </label>
      <p role="status">{message}</p>
      <div className="row">
        <button type="button" onClick={onAgain}>
          Another lift
        </button>
        <button type="button" className="primary" onClick={save} disabled={saved}>
          Save measurements
        </button>
      </div>
    </section>
  )
}
