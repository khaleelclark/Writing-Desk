import type { Draft, SaveAcknowledgement, SaveRequest } from '@/lib/contracts'

export type SaveState = {
  phase: 'saved' | 'pending' | 'saving' | 'failed'
  failures: number
  error: string
}

type PendingSave = { snapshot: SaveRequest; firstEditAt: number; lastEditAt: number }

export const initialSaveState: SaveState = { phase: 'saved', failures: 0, error: '' }

export function createAutosave(
  send: (snapshot: SaveRequest) => Promise<SaveAcknowledgement>,
  onState: (state: SaveState) => void,
  describeFailure: (error: unknown) => { message: string; transient: boolean },
) {
  let timer: ReturnType<typeof setTimeout> | undefined
  let queued: PendingSave | undefined
  let inFlight = false
  let saveRequested = false
  let failures = 0
  let error = ''
  let retryAt: number | undefined
  let disposed = false

  function clearTimer() {
    clearTimeout(timer)
    timer = undefined
  }

  function reportState() {
    const phase = inFlight ? 'saving' : failures ? 'failed' : queued ? 'pending' : 'saved'
    onState({ phase, failures, error })
  }

  function schedule() {
    clearTimer()
    if (disposed || inFlight || !queued) return
    const deadline = failures
      ? retryAt
      : Math.min(queued.lastEditAt + 2_000, queued.firstEditAt + 10_000)
    if (deadline !== undefined) {
      timer = setTimeout(() => void save(), Math.max(0, deadline - Date.now()))
    }
  }

  async function save() {
    if (disposed || inFlight || !queued) return
    clearTimer()
    const sent = queued
    queued = undefined
    inFlight = true
    saveRequested = false
    reportState()
    try {
      const acknowledgement = await send(sent.snapshot)
      if (acknowledgement.editId !== sent.snapshot.editId) {
        throw new Error('The server did not confirm this save.')
      }
      failures = 0
      error = ''
      retryAt = undefined
    } catch (failure) {
      // A newer draft already contains every edit in the failed snapshot.
      queued ??= sent
      failures += 1
      const details = describeFailure(failure)
      error = details.message
      retryAt = details.transient
        ? Date.now() + Math.min(2_000 * 2 ** (failures - 1), 30_000)
        : undefined
    } finally {
      inFlight = false
      if (!disposed) {
        if (saveRequested) {
          void save()
        } else {
          reportState()
          schedule()
        }
      }
    }
  }

  return {
    enqueue(draft: Draft) {
      const now = Date.now()
      queued = {
        snapshot: { ...draft, editId: crypto.randomUUID() },
        firstEditAt: queued?.firstEditAt ?? now,
        lastEditAt: now,
      }
      reportState()
      schedule()
    },
    saveNow() {
      if (inFlight && queued) saveRequested = true
      return save()
    },
    isDirty: () => inFlight || queued !== undefined,
    dispose() {
      disposed = true
      clearTimer()
    },
  }
}
