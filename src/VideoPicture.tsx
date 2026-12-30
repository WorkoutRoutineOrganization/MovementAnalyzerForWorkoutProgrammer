import { useEffect, useRef, type ReactNode, type Ref } from 'react'
import type { Video } from './lib/video.ts'

type Props = {
  video: Video
  time: number
  /** Drawn over the picture, in its pixels. */
  children?: ReactNode
  canvasRef?: Ref<HTMLCanvasElement>
  onDrawn?: () => void
}

/** Shows the video at a time. When the time changes quickly, it skips to the newest. */
export function VideoPicture({ video, time, children, onDrawn, canvasRef }: Props) {
  const canvas = useRef<HTMLCanvasElement | null>(null)
  const wanted = useRef(time)
  const busy = useRef(false)

  useEffect(() => {
    wanted.current = time
    if (busy.current) return
    busy.current = true
    void (async () => {
      let drawn = NaN
      try {
        while (drawn !== wanted.current) {
          drawn = wanted.current
          const picture = await video.pictureAt(drawn)
          if (!picture || !canvas.current) continue
          canvas.current.getContext('2d')!.drawImage(picture, 0, 0)
          onDrawn?.()
        }
      } catch {
        // The video was closed while a picture was on its way.
      } finally {
        busy.current = false
      }
    })()
  }, [video, time, onDrawn])

  return (
    <div className="picture" style={{ aspectRatio: `${video.width} / ${video.height}`, width: `min(100%, ${(65 * video.width) / video.height}vh)` }}>
      <canvas
        ref={(element) => {
          canvas.current = element
          if (typeof canvasRef === 'function') canvasRef(element)
          else if (canvasRef) canvasRef.current = element
        }}
        width={video.width}
        height={video.height}
      />
      <svg viewBox={`0 0 ${video.width} ${video.height}`} aria-hidden="true">
        {children}
      </svg>
    </div>
  )
}
