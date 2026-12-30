import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import type { Point } from './lib/geometry.ts'
import type { Video } from './lib/video.ts'
import type { Marks } from './TechniquePage.tsx'
import { VideoPicture } from './VideoPicture.tsx'

const MARKS = [
  { name: 'Bar end', ask: 'Put the cross on the middle of the end of the bar.' },
  { name: 'Plate top', ask: 'Put the cross on the top edge of a 45 cm plate.' },
  { name: 'Plate bottom', ask: 'Put the cross on the bottom edge of the same plate.' },
  { name: 'Upright top', ask: 'Put the cross high on something upright, such as a rack or a door frame.' },
  { name: 'Upright bottom', ask: 'Put the cross low on the same upright.' },
]
const NEEDED = 3
const ZOOM = 4
const LOUPE = 132

type Props = { video: Video; time: number; onBack: () => void; onMarked: (marks: Marks) => void }

export function MarkStep({ video, time, onBack, onMarked }: Props) {
  const [points, setPoints] = useState<(Point | null)[]>(MARKS.map(() => null))
  const [active, setActive] = useState(0)
  const [distance, setDistance] = useState('3')
  const picture = useRef<HTMLCanvasElement>(null)
  const loupe = useRef<HTMLCanvasElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const point = points[active]

  const drawLoupe = useCallback(() => {
    if (!loupe.current || !picture.current) return
    const context = loupe.current.getContext('2d')!
    context.fillRect(0, 0, LOUPE, LOUPE)
    if (!point) return
    const side = LOUPE / ZOOM
    context.drawImage(picture.current, point.x - side / 2, point.y - side / 2, side, side, 0, 0, LOUPE, LOUPE)
  }, [point])
  useEffect(drawLoupe, [drawLoupe])
  useEffect(() => heading.current?.focus(), [])

  function put(next: Point) {
    const inside = {
      x: Math.min(video.width - 1, Math.max(0, next.x)),
      y: Math.min(video.height - 1, Math.max(0, next.y)),
    }
    setPoints((all) => all.map((old, i) => (i === active ? inside : old)))
  }

  function tap(event: PointerEvent<HTMLDivElement>) {
    if (event.type === 'pointermove' && event.buttons === 0) return
    if (event.type === 'pointerdown') event.currentTarget.setPointerCapture(event.pointerId)
    const box = picture.current!.getBoundingClientRect()
    put({
      x: ((event.clientX - box.left) / box.width) * video.width,
      y: ((event.clientY - box.top) / box.height) * video.height,
    })
  }

  function nudge(x: number, y: number) {
    put(point ? { x: point.x + x, y: point.y + y } : { x: video.width / 2, y: video.height / 2 })
  }

  function press(event: KeyboardEvent) {
    const steps: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
    const step = steps[event.key]
    if (!step) return
    event.preventDefault()
    nudge(...step)
  }

  const metres = Number(distance)
  const [barEnd, plateTop, plateBottom, uprightTop, uprightBottom] = points
  const plate = plateTop && plateBottom ? Math.hypot(plateTop.x - plateBottom.x, plateTop.y - plateBottom.y) : null
  const upright = uprightTop && uprightBottom ? Math.hypot(uprightTop.x - uprightBottom.x, uprightTop.y - uprightBottom.y) : null
  const problem =
    plate !== null && plate < 30
      ? 'The plate is too small in this video. Check the two plate marks, or film from closer.'
      : upright !== null && upright < video.height / 10
        ? 'Put the two upright marks further apart.'
        : !(metres >= 1 && metres <= 20)
          ? 'Enter a distance from 1 to 20 metres.'
          : ''
  const ready = barEnd && plateTop && plateBottom && !uprightTop === !uprightBottom && problem === ''

  return (
    <section>
      <h2 ref={heading} tabIndex={-1}>
        Mark the bar
      </h2>
      <ol className="marks">
        {MARKS.map(({ name }, i) => (
          <li key={name}>
            <button type="button" aria-pressed={i === active} onClick={() => setActive(i)}>
              {points[i] ? '✓ ' : ''}
              {name}
              {i >= NEEDED && <small> optional</small>}
            </button>
          </li>
        ))}
      </ol>
      <p role="status">{MARKS[active].ask} Drag to adjust.</p>
      <div
        className="target"
        role="application"
        aria-label={`${MARKS[active].name}. Move the cross with the arrow keys.`}
        tabIndex={0}
        onPointerDown={tap}
        onPointerMove={tap}
        onKeyDown={press}
      >
        <VideoPicture video={video} time={time} canvasRef={picture} onDrawn={drawLoupe}>
          {plateTop && plateBottom && <Line from={plateTop} to={plateBottom} />}
          {uprightTop && uprightBottom && <Line from={uprightTop} to={uprightBottom} />}
          {points.map((p, i) => p && <Cross key={MARKS[i].name} at={p} size={video.height / 60} active={i === active} />)}
        </VideoPicture>
        {/* Out of the way of the finger. */}
        <div className="loupe" hidden={!point} style={point && point.y < video.height / 2 ? { bottom: 0 } : { top: 0 }}>
          <canvas ref={loupe} width={LOUPE} height={LOUPE} aria-hidden="true" />
        </div>
      </div>
      <div className="fine">
        <div className="nudge" role="group" aria-label="Move the cross a little">
          <button type="button" aria-label="Up" onClick={() => nudge(0, -1)}>
            ↑
          </button>
          <button type="button" aria-label="Left" onClick={() => nudge(-1, 0)}>
            ←
          </button>
          <button type="button" aria-label="Right" onClick={() => nudge(1, 0)}>
            →
          </button>
          <button type="button" aria-label="Down" onClick={() => nudge(0, 1)}>
            ↓
          </button>
        </div>
        {active < MARKS.length - 1 && (
          <button type="button" disabled={!point} onClick={() => setActive(active + 1)}>
            Next mark
          </button>
        )}
      </div>
      <p className="muted">Mark an upright if the phone may have been tilted. A tilt of 1 degree looks like 2 cm of drift.</p>
      <label>
        Metres from the phone to the bar
        <input type="number" inputMode="decimal" min={1} max={20} step={0.5} value={distance} onChange={(e) => setDistance(e.target.value)} />
      </label>
      <p className="error" role="alert">
        {problem}
      </p>
      <div className="row">
        <button type="button" onClick={onBack}>
          Other video
        </button>
        <button
          type="button"
          className="primary"
          disabled={!ready}
          onClick={() =>
            onMarked({
              width: video.width,
              height: video.height,
              barEnd: barEnd!,
              plateTop: plateTop!,
              plateBottom: plateBottom!,
              upright: uprightTop && uprightBottom ? [uprightTop, uprightBottom] : null,
              distance: metres,
            })
          }
        >
          Find mistakes
        </button>
      </div>
    </section>
  )
}

function Line({ from, to }: { from: Point; to: Point }) {
  return <line className="guide" x1={from.x} y1={from.y} x2={to.x} y2={to.y} />
}

function Cross({ at: { x, y }, size, active }: { at: Point; size: number; active: boolean }) {
  return <path className={active ? 'cross active' : 'cross'} d={`M${x - size} ${y}H${x + size}M${x} ${y - size}V${y + size}`} />
}
