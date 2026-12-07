import { watch } from 'vue'

/**
 * The rule every per-person store follows: an answer that was asked for before the account
 * changed, or that a newer call of the same kind has replaced, is for nobody and must change
 * nothing. A store asks for a ticket when it starts a call and checks it when the answer comes:
 *
 *   const live = scope.begin('group')   // latest-wins among calls with the same key
 *   const result = await service.get(id)
 *   if (!live()) return
 *
 * `begin()` without a key only guards against the account changing (writes and one-off loads).
 * The scope calls `clear` itself when the signed-in person changes, so the store never
 * carries the previous person's data; a store's own `clear()` calls `invalidate()` first.
 */
export interface SessionScope {
  /** Start a call. The ticket is true until the account changes or, with a key, a later call with that key starts. */
  begin(key?: string): () => boolean
  /** Make every ticket handed out so far false (the store is being cleared). */
  invalidate(): void
}

export function createSessionScope(userId: () => string | null, clear: () => void): SessionScope {
  let epoch = 0
  const latest = new Map<string, number>()

  watch(
    userId,
    (id, previousId) => {
      if (id !== previousId) clear()
    },
    { flush: 'sync' },
  )

  return {
    begin(key) {
      const startedIn = epoch
      if (key === undefined) return () => startedIn === epoch
      const call = (latest.get(key) ?? 0) + 1
      latest.set(key, call)
      return () => startedIn === epoch && latest.get(key) === call
    },
    invalidate() {
      epoch += 1
    },
  }
}
