# MovementAnalyzerForWorkoutProgrammer
Finds technical mistakes in lifts filmed with one phone, and suggests a correction. It goes with [WorkoutProgrammer](https://github.com/WorkoutRoutineOrganization/WorkoutProgrammer).

Everything runs in the browser. Videos are never uploaded, and only the measurements can be saved, on the same device.

## Run it
You need [Node.js](https://nodejs.org) 22.12 or later.

1. Run `npm install`. This also downloads the 9 MB body model.
2. Run `npm run build`, and then `npm run preview -- --host`.
3. Open the "Network" address on a phone on the same network, starting with `https`. The phone warns that it doesn't know the certificate, because it was made on your own computer. Continue anyway.

| Command | What it does |
|---|---|
| `npm run dev` | Starts the page and updates it while you edit |
| `npm test` | Runs the tests |
| `npm run lint` | Looks for common mistakes |
| `npm run build` | Checks the types and builds the page into `dist` |

## Filming
- Film from the side, with the phone still, level, and pointed at the bar.
- Stand at least 3 m away, and keep the whole body in view.
- Use 60 frames a second. Slow motion can give wrong speeds.
- Use a 45 cm plate, because it sets the scale.

## What it looks for

| Mistake | Lifts | Measured as | Not sure from | Mistake from |
|---|---|---|---|---|
| Hips rising before the bar | Snatch, clean, power versions, pulls | Hip rise divided by bar rise, over the first 20 cm | 1.3 | 1.5 |
| Bar drifting away | Snatch, clean, power versions, pulls | Bar to the middle of the leg, from 20 cm up to the hip | 20 cm | 27 cm |
| Jumping forward | Snatch, clean, power versions | How far the feet landed from where they were | 4 cm | 8 cm |
| Jumping back | Snatch, clean, power versions | The same | 10 cm | 15 cm |
| Squat too shallow | Snatch, clean, squat | Hip joint above the knee joint at the bottom | 1 cm | 6 cm |

**These limits are guesses to start from.** No study has confirmed them, and they haven't been tested on real lifters. They are together in `LIMITS` in `src/lib/analysis.ts`. The corrections are common coaching advice, and are in `src/lib/faults.ts`.

It can't see a rounded back, knees caving in, or differences between left and right.

## How it works
1. [Mediabunny](https://mediabunny.dev) reads every frame of the chosen part.
2. OpenCV follows the marked end of the bar, and MediaPipe finds the body.
3. `src/lib/geometry.ts` turns pixels into metres. The legs are about 90 cm further from the phone than the end of the bar, so they look smaller. That is why the page asks for the distance.
4. `src/lib/analysis.ts` finds the parts of the lift and checks for each mistake.

MediaPipe tries to send usage metrics (not the video) to Google. The `Content-Security-Policy` line in `index.html` stops this. Keep it on any page that uses this code.
