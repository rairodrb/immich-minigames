// Hands share text to the OS share sheet where there is one (phones, mostly). Resolves true when
// that's handled - shared, or the player closed the sheet - and false when the caller should
// show its own fallback instead: no Web Share API, or the browser refused (the click's user
// activation can run out while the text was being fetched).
export async function shareNatively(text: string): Promise<boolean> {
  if (typeof navigator.share !== "function" || !navigator.canShare?.({ text })) return false
  // Desktop browsers with a share sheet are better served by the copyable text box.
  if (!window.matchMedia?.("(pointer: coarse)").matches) return false
  try {
    await navigator.share({ text })
    return true
  } catch (err) {
    return err instanceof DOMException && err.name === "AbortError"
  }
}
