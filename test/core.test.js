import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStepRunner, runSteps, StepTimeoutError } from '../src/core.js';

const tick = () => new Promise((r) => setImmediate(r));

// Manual timers so slow/timeout tests don't wait in real time.
function fakeTimers() {
  let id = 0;
  const pending = new Map();
  return {
    setTimeout(fn, ms) { pending.set(++id, { fn, ms }); return id; },
    clearTimeout(i) { pending.delete(i); },
    fire(ms) { for (const [i, t] of [...pending]) if (t.ms === ms) { pending.delete(i); t.fn(); } },
    count: () => pending.size,
  };
}

function deferred() {
  let resolve, reject;
  const promise = new Promise((a, b) => { resolve = a; reject = b; });
  return { promise, resolve, reject };
}

test('runs steps in order and passes each result to the next', async () => {
  const seen = [];
  const res = await createStepRunner([
    { label: 'A', run: (input) => { seen.push(input); return 1; } },
    { label: 'B', run: async (n) => { seen.push(n); return n + 1; } },
    { label: 'C', run: (n) => { seen.push(n); return n * 10; } },
  ], { input: 'start' }).start();
  assert.deepEqual(seen, ['start', 1, 2]);
  assert.equal(res.status, 'success');
  assert.equal(res.result, 20);
  assert.deepEqual(res.results, [1, 2, 20]);
});

test('state moves pending -> active -> done and ends in success', async () => {
  const runner = createStepRunner([{ label: 'A', run: () => 1 }, { label: 'B', run: () => 2 }]);
  const statuses = [];
  runner.subscribe((s) => statuses.push(s.steps.map((x) => x.status).join(',')));
  await runner.start();
  assert.deepEqual(statuses, ['active,pending', 'done,pending', 'done,active', 'done,done', 'done,done']);
  assert.equal(runner.getState().status, 'success');
});

test('a failure stops the run; retry resumes at the failed step with the same input', async () => {
  let calls = { a: 0, b: 0, c: 0 };
  let failB = true;
  const inputsB = [];
  const runner = createStepRunner([
    { label: 'Create order', run: () => { calls.a++; return 'order-1'; } },
    { label: 'Pay', run: (order) => { calls.b++; inputsB.push(order); if (failB) throw new Error('bank timeout'); return 'paid'; } },
    { label: 'Confirm', run: (p) => { calls.c++; return p + '!'; } },
  ]);
  const done = runner.start();
  await tick();
  const s = runner.getState();
  assert.equal(s.status, 'error');
  assert.equal(s.current, 1);
  assert.equal(s.error.message, 'bank timeout');
  assert.equal(s.retryable, true);
  assert.deepEqual(s.steps.map((x) => x.status), ['done', 'failed', 'pending']);

  failB = false;
  assert.equal(runner.retry(), true);
  const res = await done;
  assert.equal(res.result, 'paid!');
  assert.deepEqual(calls, { a: 1, b: 2, c: 1 }, 'first step must not run again');
  assert.deepEqual(inputsB, ['order-1', 'order-1']);
});

test('retryable: false refuses retry', async () => {
  const runner = createStepRunner([{ label: 'Charge card', retryable: false, run: () => { throw new Error('unknown'); } }]);
  const done = runner.start();
  await tick();
  assert.equal(runner.getState().retryable, false);
  assert.equal(runner.retry(), false);
  runner.cancel();
  const res = await done;
  assert.equal(res.status, 'cancelled');
  assert.equal(res.failed, true);
  assert.equal(res.step, 0);
  assert.equal(res.error.message, 'unknown');
});

test('cancel while a step runs aborts its signal and ignores its late result', async () => {
  const d = deferred();
  let signal;
  let secondRan = false;
  const runner = createStepRunner([
    { label: 'Upload', run: (_, ctx) => { signal = ctx.signal; return d.promise; } },
    { label: 'Process', run: () => { secondRan = true; } },
  ]);
  const done = runner.start();
  await tick();
  runner.cancel();
  assert.equal(signal.aborted, true);
  d.resolve('late');
  const res = await done;
  await tick();
  assert.equal(res.status, 'cancelled');
  assert.equal(res.failed, false);
  assert.equal(secondRan, false);
  assert.equal(runner.getState().status, 'cancelled');
});

test('a late rejection after cancel does not flip the state to error', async () => {
  const d = deferred();
  const runner = createStepRunner([{ label: 'A', run: () => d.promise }]);
  const done = runner.start();
  await tick();
  runner.cancel();
  d.reject(new Error('aborted'));
  await done;
  await tick();
  assert.equal(runner.getState().status, 'cancelled');
});

test('progress is clamped, kept per step, and set to 1 when the step finishes', async () => {
  const seen = [];
  const runner = createStepRunner([
    { label: 'Upload', run: (_, ctx) => { ctx.progress(0.4); ctx.progress(7); ctx.progress(-1); ctx.progress('x'); } },
    { label: 'Process', run: () => {} },
  ]);
  runner.subscribe((s) => seen.push(s.steps[0].progress));
  await runner.start();
  assert.deepEqual(seen.slice(1, 5), [0.4, 1, 0, 0]);
  assert.equal(runner.getState().steps[0].progress, 1);
  assert.equal(runner.getState().steps[1].progress, null, 'steps that never report keep null');
});

test('slow flag turns on after slowAfterMs and resets on the next step', async () => {
  const timers = fakeTimers();
  const d = deferred();
  const runner = createStepRunner([
    { label: 'Slow', run: () => d.promise },
    { label: 'Next', run: () => new Promise(() => {}) },
  ], { slowAfterMs: 5000, timers });
  runner.start();
  await tick();
  assert.equal(runner.getState().slow, false);
  timers.fire(5000);
  assert.equal(runner.getState().slow, true);
  d.resolve();
  await tick();
  assert.equal(runner.getState().current, 1);
  assert.equal(runner.getState().slow, false);
  runner.cancel();
  assert.equal(timers.count(), 0, 'no timers left behind');
});

test('slowAfterMs: 0 disables the slow notice', async () => {
  const timers = fakeTimers();
  const runner = createStepRunner([{ label: 'A', run: () => new Promise(() => {}) }], { slowAfterMs: 0, timers });
  runner.start();
  await tick();
  assert.equal(timers.count(), 0);
  runner.cancel();
});

test('timeoutMs fails the step with StepTimeoutError and aborts it', async () => {
  const timers = fakeTimers();
  let signal;
  const runner = createStepRunner([{ label: 'Verify', timeoutMs: 3000, run: (_, ctx) => { signal = ctx.signal; return new Promise(() => {}); } }], { slowAfterMs: 0, timers });
  runner.start();
  await tick();
  timers.fire(3000);
  await tick();
  const s = runner.getState();
  assert.equal(s.status, 'error');
  assert.ok(s.error instanceof StepTimeoutError);
  assert.equal(signal.aborted, true);
  runner.cancel();
});

test('a synchronous throw inside run() is a normal step failure', async () => {
  const runner = createStepRunner([{ label: 'A', run: () => { throw new Error('sync'); } }]);
  runner.start();
  await tick();
  assert.equal(runner.getState().status, 'error');
  assert.equal(runner.getState().error.message, 'sync');
});

test('start twice throws; cancel after success does nothing', async () => {
  const runner = createStepRunner([{ label: 'A', run: () => 1 }]);
  const res = await runner.start();
  assert.throws(() => runner.start(), /already started/);
  runner.cancel();
  assert.equal(runner.getState().status, 'success');
  assert.equal(res.status, 'success');
});

test('validates steps', () => {
  assert.throws(() => createStepRunner([]), /non-empty/);
  assert.throws(() => createStepRunner([{ label: 'A' }]), /run\(\)/);
  assert.throws(() => createStepRunner([{ run: () => {} }]), /label/);
});

test('a throwing listener does not break the run', async () => {
  const runner = createStepRunner([{ label: 'A', run: () => 1 }, { label: 'B', run: (n) => n + 1 }]);
  runner.subscribe(() => { throw new Error('listener bug'); });
  const logged = [];
  const orig = console.error;
  console.error = (...a) => logged.push(a);
  try {
    const res = await runner.start();
    assert.equal(res.result, 2);
  } finally { console.error = orig; }
  assert.ok(logged.length > 0);
});

test('runSteps resolves cancelled on the first failure', async () => {
  const res = await runSteps([{ label: 'A', run: () => 1 }, { label: 'B', run: () => { throw new Error('no'); } }]);
  assert.equal(res.status, 'cancelled');
  assert.equal(res.failed, true);
  assert.equal(res.step, 1);
  assert.deepEqual(res.results, [1]);
});
