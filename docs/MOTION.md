# Motion backlog

Animation in the web client: what is built, where it lives, and what was ruled out.

## Rules for any animation

- Respect `prefers-reduced-motion`: show the final state instantly. Use `reducedMotion()` from `src/motion.ts`.
- Keep feedback around 150–300 ms and entrances under a second. Animate `transform`, `opacity`, `clip-path` or SVG strokes, never width, height or margins.
- Never delay answer feedback while the quiz timer or lock-in is running.
- Motion explains a change. No looping, pulsing or decorative animation.
- One easing curve: `--ease` in CSS, `EASE` in `src/motion.ts`.

## Built

| Effect                              | Where                                                                      | How                                                                                                                               |
| ----------------------------------- | -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Number roll                         | Results score and correct count; leaderboard points on a Socket.IO push    | `useTween` in `src/motion.ts` (`requestAnimationFrame`, ease-out cubic)                                                           |
| Leaderboard reorder                 | A rank change slides rows from their old place                             | FLIP with `offsetTop` and `Element.animate` in `quiz/Leaderboard.tsx`                                                             |
| Answer-tile ticks                   | Results strip: each check, cross or dash draws itself after its tile turns | `pathLength={1}` on icon paths plus the `draw` keyframes in `index.css`                                                           |
| Theme wipe                          | Picking a theme spreads it in a circle from the picker                     | `document.startViewTransition` plus a `clip-path: circle()` animation in `ThemePicker.tsx`; unsupported browsers switch instantly |
| Accuracy ring, tile turn, stat rise | Results page entrance (predates this doc)                                  | CSS keyframes in `index.css`                                                                                                      |

Known quirk: while leaderboard points roll (600 ms), a row that just moved up can briefly show a lower number than the row beneath it.

## Ideas not built

- CSS digit-roll odometer instead of the count-up, if the score ever needs more ceremony.
- Checkmark draw in the "Check your answers" list (it reuses the same icons, so it is one CSS selector away).

## Considered and skipped

| Effect / library                          | Why not                                                                 |
| ----------------------------------------- | ----------------------------------------------------------------------- |
| Swipe actions, drag lift, delete collapse | Nothing in the app is swiped, dragged or deleted                        |
| Avatar fan-out, carousel depth            | No avatar stacks or carousels                                           |
| Text decode (scramble then resolve)       | Delays reading on a timed quiz                                          |
| Toast stack                               | The app has no notifications yet. If it gets them, use Sonner           |
| Magic UI                                  | Built on Tailwind; this project uses plain CSS                          |
| Three.js, p5.js                           | No 3D or canvas drawing needed                                          |
| GSAP                                      | No scroll-driven or long timeline sequences                             |
| Motion                                    | Only worth adding if several effects need it; CSS covers the list above |

## Library reference

- **Motion** (formerly Framer Motion): React animation, layout and enter/exit transitions, gestures.
- **GSAP**: timeline animation, ScrollTrigger for scroll-driven sequences, SVG and text.
- **Magic UI**: copy-paste animated React components built with Tailwind and Motion.
- **Three.js**: 3D in the browser (WebGL/WebGPU); React Three Fiber for React.
- **p5.js**: creative coding on a 2D canvas, generative art.
