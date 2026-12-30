import { useEffect, useRef, useState } from 'react'
import { LIFTS, type Lift } from './lib/analysis.ts'
import { openVideo, type Video } from './lib/video.ts'
import { VideoPicture } from './VideoPicture.tsx'

const LONGEST = 12

export function ChooseStep({ onChosen }: { onChosen: (lift: Lift, video: Video, range: { from: number; to: number }) => void }) {
  const [lift, setLift] = useState<Lift>('snatch')
  const [video, setVideo] = useState<Video | null>(null)
  const [from, setFrom] = useState(0)
  const [to, setTo] = useState(0)
  const [shown, setShown] = useState(0)
  const [error, setError] = useState('')
  const [opening, setOpening] = useState(false)
  // A video that isn't passed on has to be closed here.
  const mine = useRef<Video | null>(null)
  useEffect(() => () => mine.current?.close(), [])

  async function choose(file: File | undefined) {
    if (!file) return
    mine.current?.close()
    mine.current = null
    setVideo(null)
    setError('')
    setOpening(true)
    try {
      const opened = await openVideo(file)
      mine.current = opened
      setVideo(opened)
      setFrom(opened.start)
      setTo(opened.end)
      setShown(opened.start)
    } catch (reason) {
      setError(reason instanceof Error && reason.message ? reason.message : 'This video could not be opened.')
    } finally {
      setOpening(false)
    }
  }

  const length = to - from
  const problem = length < 0.5 ? 'Choose at least half a second.' : length > LONGEST ? `Choose at most ${LONGEST} seconds, with one lift in it.` : ''

  return (
    <section>
      <ul className="tips">
        <li>Film from the side, with the phone level, still, and pointed at the bar.</li>
        <li>Stand at least 3 m away and keep the whole body in view.</li>
        <li>Use 60 frames a second, not slow motion.</li>
      </ul>
      <label>
        Lift
        <select value={lift} onChange={(e) => setLift(e.target.value as Lift)}>
          {Object.entries(LIFTS).map(([key, name]) => (
            <option key={key} value={key}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Video
        <input type="file" accept="video/*" onChange={(e) => void choose(e.target.files?.[0])} />
      </label>
      <p role="status">{opening ? 'Opening the video…' : ''}</p>
      <p className="error" role="alert">
        {error}
      </p>
      {video && (
        <>
          <h2>Cut it to one lift</h2>
          <p>
            {lift === 'squat'
              ? 'Start when you stand still with the bar, and stop when you stand up again.'
              : 'Start just before the bar leaves the floor, and stop after you catch it or stand up.'}
          </p>
          <VideoPicture video={video} time={shown} />
          {(
            [
              ['Start', from, setFrom],
              ['End', to, setTo],
            ] as const
          ).map(([name, value, set]) => (
            <label key={name}>
              <span>
                {name} <output>{(value - video.start).toFixed(2)} s</output>
              </span>
              <input
                type="range"
                min={video.start}
                max={video.end}
                step={0.01}
                value={value}
                onChange={(e) => {
                  set(Number(e.target.value))
                  setShown(Math.min(Number(e.target.value), video.end - 0.02))
                }}
              />
            </label>
          ))}
          <p className="error" role="alert">
            {problem}
          </p>
          <button
            type="button"
            className="primary"
            disabled={problem !== ''}
            onClick={() => {
              mine.current = null
              onChosen(lift, video, { from, to })
            }}
          >
            Next: mark the bar
          </button>
        </>
      )}
    </section>
  )
}
