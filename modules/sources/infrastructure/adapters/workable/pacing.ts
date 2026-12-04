import { setTimeout as delay } from 'node:timers/promises'
import { throwIfAborted } from '../connector.ts'
import type { Clock } from '../http-request.ts'

/** The pause between the starts of two Workable requests (WK-R04). */
export const workablePauseMs = { min: 4000, max: 10_000 } as const

/**
 * The gate every request to Workable passes before it starts (WK-R04). One
 * gate is shared by every Workable list of a worker process, so lists synced
 * at the same time wait their turn: a request starts after a pause drawn at
 * random between 4 and 10 s since the previous Workable request started. The
 * first request of the process does not wait. A waiting request holds only
 * its own run.
 */
export type WorkablePacing = {
  /** Resolves when the caller may start its request; rejects when aborted. */
  wait(signal: AbortSignal): Promise<void>
}

export function createWorkablePacing(
  options: {
    clock?: Pick<Clock, 'now'>
    sleep?: (ms: number) => Promise<unknown>
    /** A number in [0, 1), as `Math.random` gives. */
    random?: () => number
  } = {},
): WorkablePacing {
  const now = options.clock ? () => options.clock!.now() : () => Date.now()
  const sleep = options.sleep ?? ((ms: number) => delay(ms))
  const random = options.random ?? Math.random
  let previousStart: number | undefined
  // Turns are taken one at a time, in the order the requests arrive.
  let queue: Promise<void> = Promise.resolve()
  return {
    wait(signal) {
      const turn = queue.then(async () => {
        throwIfAborted(signal)
        if (previousStart !== undefined) {
          const { min, max } = workablePauseMs
          const pause = min + random() * (max - min)
          const remaining = previousStart + pause - now()
          if (remaining > 0) await sleep(remaining)
          throwIfAborted(signal)
        }
        previousStart = now()
      })
      queue = turn.catch(() => {})
      return turn
    },
  }
}
