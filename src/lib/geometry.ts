export type Point = { x: number; y: number }

/** What the lifter marked on the first frame, in pixels of the analysed frame. */
export type Setup = {
  width: number
  height: number
  plateTop: Point
  plateBottom: Point
  /** Two points on something upright, or null to trust the phone. */
  upright: [Point, Point] | null
  /** Metres from the phone to the end of the bar. */
  distance: number
}

export const PLATE_DIAMETER = 0.45

// How far behind the end of a 2.2 m bar the parts are, seen from the side, in metres.
// Things further from the phone look smaller, so each needs its own scale.
const PLATE_BEHIND_BAR_END = 0.3
const LEG_BEHIND_BAR_END = 0.9

/** Radians the picture has to turn to make the upright vertical. */
export function tiltOf(upright: [Point, Point] | null): number {
  if (!upright) return 0
  const [top, bottom] = upright[0].y < upright[1].y ? upright : [upright[1], upright[0]]
  return Math.atan2(top.x - bottom.x, bottom.y - top.y)
}

/**
 * Turns pixels into metres from the middle of the picture, with y pointing up.
 * It assumes that the phone looks straight at the side of the bar.
 */
export function makeScale(setup: Setup) {
  const { width, height, plateTop, plateBottom, distance } = setup
  const plate = Math.hypot(plateTop.x - plateBottom.x, plateTop.y - plateBottom.y)
  const pixelsPerMetreAtPlate = plate / PLATE_DIAMETER
  // Pixels per metre is inversely proportional to the distance from the phone.
  const focal = pixelsPerMetreAtPlate * (distance + PLATE_BEHIND_BAR_END)
  const tilt = tiltOf(setup.upright)
  const cos = Math.cos(tilt)
  const sin = Math.sin(tilt)

  const at = (depth: number) => (p: Point): Point => {
    const dx = p.x - width / 2
    const dy = p.y - height / 2
    return {
      x: ((dx * cos + dy * sin) * depth) / focal,
      y: ((dx * sin - dy * cos) * depth) / focal,
    }
  }
  return { bar: at(distance), body: at(distance + LEG_BEHIND_BAR_END) }
}
