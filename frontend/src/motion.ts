// The player asked their OS for less motion. CSS animations and transitions are already cut short
// for them in index.css; this is for the ones driven from JS (count-ups, the ruler's and the map's
// camera moves, smooth scrolling), which jump straight to their end state instead.
export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true
  )
}
