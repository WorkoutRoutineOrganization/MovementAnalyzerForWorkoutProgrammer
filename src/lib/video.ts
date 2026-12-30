import { ALL_FORMATS, BlobSource, CanvasSink, Input } from 'mediabunny'

export type Picture = HTMLCanvasElement | OffscreenCanvas

export type Video = {
  start: number
  end: number
  width: number
  height: number
  /** The picture at a time, for looking through the video. */
  pictureAt: (time: number) => Promise<Picture | null>
  pictures: (from: number, to: number) => AsyncGenerator<{ canvas: Picture; timestamp: number }>
  close: () => void
}

// Large enough to see the end of the bar, small enough for a phone.
const LONGEST_SIDE = 1280
// Slow motion has more frames than the measurements need.
const SHORTEST_STEP = 1 / 65

export async function openVideo(file: Blob): Promise<Video> {
  if (!('VideoDecoder' in globalThis)) {
    throw new Error(
      isSecureContext
        ? 'This browser is too old to read video. Update it, or try Chrome.'
        : 'Browsers only read video on a secure page. Open this page with https at the start of the address.',
    )
  }
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) })
  try {
    const track = await input.getPrimaryVideoTrack()
    if (!track) throw new Error('This file has no video in it.')
    if (!(await track.canDecode())) {
      throw new Error('This browser can’t read this kind of video. Try Chrome, or film in the "most compatible" (H.264) setting.')
    }
    const shrink = Math.min(1, LONGEST_SIDE / Math.max(track.displayWidth, track.displayHeight))
    const width = Math.round(track.displayWidth * shrink)
    const height = Math.round(track.displayHeight * shrink)
    const size = { width, height, fit: 'fill' as const }
    // Each user keeps its own canvases, so looking around can't disturb an analysis.
    const single = new CanvasSink(track, size)
    const all = new CanvasSink(track, { ...size, poolSize: 2 })
    return {
      start: await track.getFirstTimestamp(),
      end: await track.computeDuration(),
      width,
      height,
      pictureAt: async (time) => (await single.getCanvas(time))?.canvas ?? null,
      async *pictures(from, to) {
        let last = -Infinity
        for await (const picture of all.canvases(from, to)) {
          if (picture.timestamp - last < SHORTEST_STEP) continue
          last = picture.timestamp
          yield picture
        }
      },
      close: () => input.dispose(),
    }
  } catch (error) {
    input.dispose()
    throw error
  }
}
