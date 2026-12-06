import { onScopeDispose, ref, watch, type Ref } from 'vue'

export const READING_STAGES = ['Uploading', 'Reading pages', 'Checking totals', 'Verifying rows']

// Reading a statement is one request, so the backend reports no progress. While it runs the card
// steps through the stages on a timer, and it waits on the last one until the answer arrives:
// the card never claims it has finished.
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

  onScopeDispose(stop)

  return { stage }
}
