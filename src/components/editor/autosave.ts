import type { Draft, SaveAcknowledgement, SaveRequest } from '@/lib/contracts'

export type SaveState = {
  phase: 'saved' | 'pending' | 'saving' | 'failed'
  failures: number
  error: string
  failure: FailureKind | undefined
}

type FailureKind = 'transient' | 'validation' | 'conflict' | 'blocked'
type PendingSave = { snapshot: Omit<SaveRequest, 'baseRevision'>; firstEditAt: number; lastEditAt: number }

export const initialSaveState: SaveState = { phase: 'saved', failures: 0, error: '', failure: undefined }

export function createAutosave(
  initialRevision: number,
  send: (snapshot: SaveRequest) => Promise<SaveAcknowledgement>,
  onState: (state: SaveState) => void,
  describeFailure: (error: unknown) => { message: string; kind: FailureKind },
) {
  let timer: ReturnType<typeof setTimeout> | undefined
  let queued: PendingSave | undefined
  let unconfirmed: PendingSave | undefined
  let revision = initialRevision
  let inFlight = false
  let saveRequested = false
  let failures = 0
  let error = ''
  let retryAt: number | undefined
  let failure: FailureKind | undefined
  let disposed = false

  function clearTimer() {
    clearTimeout(timer)
    timer = undefined
  }

  function reportState() {
    const phase = inFlight ? 'saving' : failures ? 'failed' : queued ? 'pending' : 'saved'
    onState({ phase, failures, error, failure })
  }

  function clearFailure() {
    failures = 0
    error = ''
    retryAt = undefined
    failure = undefined
  }

  function schedule() {
    clearTimer()
    const pending = unconfirmed ?? queued
    if (disposed || inFlight || !pending) return
    const deadline = failures
      ? retryAt
      : Math.min(pending.lastEditAt + 2_000, pending.firstEditAt + 10_000)
    if (deadline !== undefined) {
      timer = setTimeout(() => void save(), Math.max(0, deadline - Date.now()))
    }
  }

  async function save() {
    const sent = unconfirmed ?? queued
    if (disposed || inFlight || !sent || failure === 'conflict') return
    clearTimer()
    if (sent === queued) queued = undefined
    unconfirmed = undefined
    inFlight = true
    saveRequested = false
    reportState()
    try {
      const acknowledgement = await send({ ...sent.snapshot, baseRevision: revision })
      if (acknowledgement.editId !== sent.snapshot.editId || acknowledgement.revision !== revision + 1) {
        throw new Error('The server did not confirm this save.')
      }
      revision = acknowledgement.revision
      clearFailure()
    } catch (cause) {
      const details = describeFailure(cause)
      if (details.kind === 'validation' && queued) {
        clearFailure()
      } else {
        failures += 1
        error = details.message
        failure = details.kind
        retryAt = undefined
        if (details.kind === 'transient') {
          // Resolve this write before sending newer edits based on its revision.
          unconfirmed = sent
          retryAt = Date.now() + Math.min(2_000 * 2 ** (failures - 1), 30_000)
        } else {
          queued ??= sent
        }
      }
    } finally {
      inFlight = false
      if (!disposed) {
        if (saveRequested && failure !== 'conflict') {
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
      if (failure === 'validation') clearFailure()
      reportState()
      schedule()
    },
    saveNow() {
      if (inFlight && queued) saveRequested = true
      return save()
    },
    isDirty: () => inFlight || queued !== undefined || unconfirmed !== undefined,
    dispose() {
      disposed = true
      clearTimer()
    },
  }
}
