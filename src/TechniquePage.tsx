import { useEffect, useRef, useState } from 'react'
import { ChooseStep } from './ChooseStep.tsx'
import { MarkStep } from './MarkStep.tsx'
import { ResultStep } from './ResultStep.tsx'
import { analyse, type Analysis, type Frame, type Lift } from './lib/analysis.ts'
import { readFrames } from './lib/analyseVideo.ts'
import type { Point, Setup } from './lib/geometry.ts'
import type { Video } from './lib/video.ts'

export type Marks = Setup & { barEnd: Point }
type Range = { from: number; to: number }

type Step =
  | { name: 'choose' }
  | { name: 'mark'; lift: Lift; video: Video; range: Range }
  | { name: 'wait'; lift: Lift; video: Video; range: Range; share: number }
  | { name: 'result'; lift: Lift; video: Video; frames: Frame[]; analysis: Analysis }

export function TechniquePage() {
  const [step, setStep] = useState<Step>({ name: 'choose' })
  const [error, setError] = useState('')
  const work = useRef<AbortController | null>(null)
  const open = useRef<Video | null>(null)
  useEffect(
    () => () => {
      work.current?.abort()
      open.current?.close()
    },
    [],
  )

  function restart() {
    open.current?.close()
    open.current = null
    setError('')
    setStep({ name: 'choose' })
  }

  async function start(lift: Lift, video: Video, range: Range, marks: Marks) {
    const controller = new AbortController()
    work.current = controller
    setError('')
    setStep({ name: 'wait', lift, video, range, share: 0 })
    try {
      const report = (share: number) => {
        if (!controller.signal.aborted) setStep({ name: 'wait', lift, video, range, share })
      }
      const frames = await readFrames(video, range, marks, report, controller.signal)
      setStep({ name: 'result', lift, video, frames, analysis: analyse(lift, marks, frames) })
    } catch (reason) {
      if (controller.signal.aborted) return
      console.error(reason)
      setError('The video could not be analysed. Try a shorter part of it, or reload the page.')
      setStep({ name: 'mark', lift, video, range })
    }
  }

  return (
    <>
      <h1>Lifting technique</h1>
      <p className="error" role="alert">
        {error}
      </p>
      {step.name === 'choose' && (
        <ChooseStep
          onChosen={(lift, video, range) => {
            open.current = video
            setStep({ name: 'mark', lift, video, range })
          }}
        />
      )}
      {step.name === 'mark' && (
        <MarkStep
          video={step.video}
          time={step.range.from}
          onBack={restart}
          onMarked={(marks) => start(step.lift, step.video, step.range, marks)}
        />
      )}
      {step.name === 'wait' && (
        <section>
          <h2>Following the bar and your body</h2>
          <progress value={step.share} max={1} aria-label="Progress" />
          <p className="muted">The video stays on this device. Keep this page open.</p>
          <button
            type="button"
            onClick={() => {
              work.current?.abort()
              setStep({ name: 'mark', lift: step.lift, video: step.video, range: step.range })
            }}
          >
            Cancel
          </button>
        </section>
      )}
      {step.name === 'result' && (
        <ResultStep lift={step.lift} video={step.video} frames={step.frames} analysis={step.analysis} onAgain={restart} />
      )}
    </>
  )
}
