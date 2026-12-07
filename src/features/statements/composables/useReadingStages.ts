import { onScopeDispose, ref, watch, type Ref } from 'vue'

export const READING_STAGES = ['Uploading', 'Reading pages', 'Checking totals', 'Verifying rows']

// How long each remaining stage shows when the answer arrives before they were all reached.
const FINISH_STEP_MS = 220

// Reading a statement is one request, so the backend reports no progress. While it runs the card
// steps through the stages on a timer and waits on the last one. When the answer arrives,
// `finish()` runs the stages that were not reached yet, so a fast read still shows every step
// done (all four, 100%) before the screen moves on.
export function useReadingStages(active: Ref<boolean>, stepMs = 1500) {
  const stage = ref(0)
  let timer: ReturnType<typeof setInterval> | null = null

  function stop() {
    if (timer) clearInterval(timer)
    timer = null
  }

  watch(
    active,
    (isActive) => {
      stop()
      stage.value = 0
      if (!isActive) return
      timer = setInterval(() => {
        if (stage.value < READING_STAGES.length - 1) stage.value += 1
      }, stepMs)
    },
    { flush: 'sync' },
  )

  function finish(): Promise<void> {
    stop()
    return new Promise((resolve) => {
      const next = () => {
        if (stage.value >= READING_STAGES.length) return resolve()
        stage.value += 1
        setTimeout(next, FINISH_STEP_MS)
      }
      setTimeout(next, stage.value >= READING_STAGES.length ? 0 : FINISH_STEP_MS)
    })
  }

  onScopeDispose(stop)

  return { stage, finish }
}
