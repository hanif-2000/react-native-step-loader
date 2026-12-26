// The step runner: plain JavaScript, no React, no React Native.
// It runs async steps one after another, passes each result to the next step,
// stops on the first failure and can resume from the failed step.

export class StepTimeoutError extends Error {
  constructor(label, ms) {
    super(`"${label}" did not finish within ${ms} ms`);
    this.name = 'StepTimeoutError';
  }
}

const defaultTimers = {
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (id) => clearTimeout(id),
};

function validate(steps) {
  if (!Array.isArray(steps) || steps.length === 0) {
    throw new TypeError('react-native-step-loader: steps must be a non-empty array');
  }
  steps.forEach((step, i) => {
    if (!step || typeof step.run !== 'function') {
      throw new TypeError(`react-native-step-loader: step ${i} needs a run() function`);
    }
    if (typeof step.label !== 'string' || step.label.trim() === '') {
      throw new TypeError(`react-native-step-loader: step ${i} needs a label`);
    }
  });
}

/**
 * Create a runner for a list of steps. Nothing runs until start() is called.
 */
export function createStepRunner(stepList, options = {}) {
  validate(stepList);
  // Our own copy of the list: adding or removing steps on the caller's array later changes nothing here.
  const steps = stepList.slice();
  const slowAfterMs = options.slowAfterMs ?? 8000;
  const timers = options.timers ?? defaultTimers;

  let state = {
    status: 'idle', // idle | running | error | success | cancelled
    current: 0,
    steps: steps.map((s) => ({ label: s.label, status: 'pending', progress: null })),
    slow: false,
    error: null,
    retryable: true,
  };

  const listeners = new Set();
  const results = [];
  let token = 0; // bumps on every step start and on cancel; stale work checks it and stops
  let slowTimer = null;
  let stepTimer = null; // the running step's timeoutMs timer
  let controller = null;
  let settled = false;
  let resolveDone;
  const done = new Promise((resolve) => { resolveDone = resolve; });

  function emit(patch) {
    state = { ...state, ...patch };
    for (const fn of listeners) {
      try { fn(state); } catch (e) { console.error('react-native-step-loader: a state listener threw', e); }
    }
  }

  function withStep(i, patch) {
    const next = state.steps.slice();
    next[i] = { ...next[i], ...patch };
    return next;
  }

  function clearSlow() {
    if (slowTimer !== null) { timers.clearTimeout(slowTimer); slowTimer = null; }
  }

  function clearStepTimer() {
    if (stepTimer !== null) { timers.clearTimeout(stepTimer); stepTimer = null; }
  }

  function finish(result) {
    if (settled) return;
    settled = true;
    clearSlow();
    clearStepTimer();
    resolveDone(result);
  }

  function withTimeout(work, step, my) {
    if (!(step.timeoutMs > 0)) return work;
    return new Promise((resolve, reject) => {
      clearStepTimer();
      const id = timers.setTimeout(() => {
        if (stepTimer === id) stepTimer = null;
        if (my === token) controller?.abort();
        reject(new StepTimeoutError(step.label, step.timeoutMs));
      }, step.timeoutMs);
      stepTimer = id;
      const clear = () => {
        timers.clearTimeout(id);
        if (stepTimer === id) stepTimer = null;
      };
      work.then(
        (v) => { clear(); resolve(v); },
        (e) => { clear(); reject(e); },
      );
    });
  }

  async function runFrom(start) {
    for (let i = start; i < steps.length; i++) {
      const my = ++token;
      const step = steps[i];
      controller = typeof AbortController === 'function' ? new AbortController() : null;
      clearSlow();
      emit({ status: 'running', current: i, slow: false, error: null, steps: withStep(i, { status: 'active', progress: null }) });
      if (my !== token) return; // a listener cancelled the run: do not start this step
      if (slowAfterMs > 0) {
        slowTimer = timers.setTimeout(() => {
          if (my === token && state.status === 'running') emit({ slow: true });
        }, slowAfterMs);
      }

      const input = i === 0 ? options.input : results[i - 1];
      const ctx = {
        index: i,
        signal: controller ? controller.signal : undefined,
        progress(p) {
          if (my !== token || state.status !== 'running') return;
          const v = Math.max(0, Math.min(1, Number(p) || 0));
          emit({ steps: withStep(i, { progress: v }) });
        },
      };

      let output;
      try {
        output = await withTimeout(Promise.resolve().then(() => step.run(input, ctx)), step, my);
      } catch (error) {
        if (my !== token) return; // cancelled while this step was running
        clearSlow();
        emit({ status: 'error', slow: false, error, retryable: step.retryable !== false, steps: withStep(i, { status: 'failed' }) });
        return;
      }
      if (my !== token) return;
      results[i] = output;
      const p = state.steps[i].progress;
      emit({ steps: withStep(i, { status: 'done', progress: p === null ? null : 1 }) });
      if (my !== token) return; // a listener cancelled the run: do not start the next step
    }
    clearSlow();
    emit({ status: 'success', current: steps.length, slow: false });
    finish({ status: 'success', result: results[steps.length - 1], results: results.slice() });
  }

  function fail(error) {
    // Only reachable if the runner itself breaks; surface it as a failed step.
    emit({ status: 'error', error, retryable: false });
  }

  return {
    /**
     * Start from the first step. The promise resolves when the run succeeds or is cancelled; it never rejects.
     * Calling start() a second time, or after cancel(), throws.
     */
    start() {
      if (state.status !== 'idle') throw new Error('react-native-step-loader: this runner was already started');
      runFrom(0).catch(fail);
      return done;
    },
    /** Run the failed step again, with the same input it had. Returns false if there is nothing to retry. */
    retry() {
      if (state.status !== 'error' || !state.retryable) return false;
      runFrom(state.current).catch(fail);
      return true;
    },
    /** Stop the run. A step still running is aborted through ctx.signal and its result is ignored. No further step starts. */
    cancel() {
      if (settled || state.status === 'success') return;
      const { current, error } = state;
      const failed = state.status === 'error';
      token++;
      controller?.abort();
      clearSlow();
      clearStepTimer();
      // The step that was running did not finish: it goes back to pending. A failed step stays failed.
      const active = state.steps[current] && state.steps[current].status === 'active';
      emit({ status: 'cancelled', slow: false, ...(active ? { steps: withStep(current, { status: 'pending', progress: null }) } : null) });
      finish({ status: 'cancelled', step: current, failed, error: failed ? error : null, results: results.slice() });
    },
    getState() { return state; },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    done,
  };
}

/** Run steps without any UI. Same result shape as the hook's run(). Failed steps are not retried. */
export function runSteps(steps, options = {}) {
  const runner = createStepRunner(steps, options);
  const unsub = runner.subscribe((s) => { if (s.status === 'error') runner.cancel(); });
  return runner.start().finally(unsub);
}
