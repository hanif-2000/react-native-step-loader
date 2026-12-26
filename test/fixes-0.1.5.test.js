// Regression tests for the fixes in 0.1.5.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import React from 'react';
import { createStepRunner } from '../src/core.js';

register('./rn-hooks.js', import.meta.url);
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const { create, act } = (await import('react-test-renderer')).default;
const { StepLoaderProvider, useStepLoader, StepLoaderModal } = await import('../src/index.js');
const { announced } = await import('./rn-stub.js');

const h = React.createElement;
const tick = () => new Promise((r) => setImmediate(r));

function mount(props = {}) {
  let api;
  function Probe() { api = useStepLoader(); return h('View', null, 'APP'); }
  let root;
  act(() => { root = create(h(StepLoaderProvider, props, h(Probe))); });
  return { root, get api() { return api; } };
}

const modal = (root) => root.root.findByType('Modal');
const texts = (root) => root.root.findAllByType('Text').map((t) => [].concat(t.props.children).join(''));
const bars = (root) => root.root.findAll((n) => n.props.accessibilityRole === 'progressbar');

function deferred() {
  let resolve, reject;
  const promise = new Promise((a, b) => { resolve = a; reject = b; });
  return { promise, resolve, reject };
}

function fakeTimers() {
  let id = 0;
  const pending = new Map();
  return {
    setTimeout(fn, ms) { pending.set(++id, { fn, ms }); return id; },
    clearTimeout(i) { pending.delete(i); },
    count: () => pending.size,
  };
}

async function quiet(fn) {
  const orig = console.error;
  const logged = [];
  console.error = (...args) => { logged.push(args.map(String).join(' ')); };
  try { await fn(); } finally { console.error = orig; }
  return logged;
}

// ---- core ----

test('core: cancel() from a listener after a step finishes stops the run for good', async () => {
  const ran = [];
  const seen = [];
  const runner = createStepRunner([
    { label: 'Create order', run: () => { ran.push('order'); return 1; } },
    { label: 'Pay', run: () => { ran.push('pay'); return 2; } },
  ], { slowAfterMs: 0 });
  runner.subscribe((s) => {
    seen.push(s.status);
    if (s.status === 'running' && s.steps[0].status === 'done') runner.cancel();
  });
  const res = await runner.start();
  await tick();
  await tick();
  assert.equal(res.status, 'cancelled');
  assert.deepEqual(ran, ['order'], 'the next step must not start');
  assert.equal(runner.getState().status, 'cancelled');
  assert.equal(seen[seen.length - 1], 'cancelled', 'nothing is emitted after cancelled');
  assert.equal(runner.retry(), false);
});

test('core: cancel() from a listener as a step becomes active means its run() is never called', async () => {
  let calls = 0;
  const runner = createStepRunner([{ label: 'A', run: () => { calls++; } }], { slowAfterMs: 0 });
  runner.subscribe((s) => { if (s.status === 'running') runner.cancel(); });
  const res = await runner.start();
  await tick();
  assert.equal(res.status, 'cancelled');
  assert.equal(calls, 0);
});

test('core: cancel() from a listener on the final success does not turn the result into cancelled', async () => {
  const runner = createStepRunner([{ label: 'A', run: () => 'ok' }], { slowAfterMs: 0 });
  runner.subscribe((s) => { if (s.status === 'success') runner.cancel(); });
  const res = await runner.start();
  assert.equal(res.status, 'success');
  assert.equal(runner.getState().status, 'success');
});

test('core: cancel clears the running step\'s timeout timer', async () => {
  const timers = fakeTimers();
  const runner = createStepRunner([{ label: 'A', timeoutMs: 5000, run: () => new Promise(() => {}) }], { slowAfterMs: 0, timers });
  const done = runner.start();
  await tick();
  assert.equal(timers.count(), 1);
  runner.cancel();
  await done;
  assert.equal(timers.count(), 0, 'no timer is left behind');
});

test('core: a step that settles leaves no timeout timer, also across a retry', async () => {
  const timers = fakeTimers();
  let n = 0;
  const runner = createStepRunner([
    { label: 'A', timeoutMs: 5000, run: () => { n++; if (n === 1) throw new Error('once'); return 1; } },
  ], { slowAfterMs: 0, timers });
  const done = runner.start();
  await tick();
  assert.equal(runner.getState().status, 'error');
  assert.equal(timers.count(), 0);
  runner.retry();
  const res = await done;
  assert.equal(res.status, 'success');
  assert.equal(timers.count(), 0);
});

test('core: after cancel the running step is pending again; a failed step stays failed', async () => {
  const a = createStepRunner([{ label: 'A', run: (_, ctx) => { ctx.progress(0.5); return new Promise(() => {}); } }], { slowAfterMs: 0 });
  const doneA = a.start();
  await tick();
  assert.equal(a.getState().steps[0].status, 'active');
  a.cancel();
  await doneA;
  assert.deepEqual(a.getState().steps, [{ label: 'A', status: 'pending', progress: null }]);

  const b = createStepRunner([{ label: 'B', run: () => { throw new Error('x'); } }], { slowAfterMs: 0 });
  const doneB = b.start();
  await tick();
  b.cancel();
  const res = await doneB;
  assert.equal(res.failed, true);
  assert.equal(b.getState().steps[0].status, 'failed');
});

test('core: the steps array is copied at creation', async () => {
  const ran = [];
  const steps = [{ label: 'A', run: () => { ran.push('A'); return 1; } }];
  const runner = createStepRunner(steps, { slowAfterMs: 0 });
  steps.push({ label: 'B', run: () => { ran.push('B'); return 2; } });
  const res = await runner.start();
  assert.deepEqual(ran, ['A']);
  assert.deepEqual(res.results, [1]);
  assert.equal(runner.getState().steps.length, 1);
});

test('core: the root-level core.js is the same module as src/core.js', async () => {
  const root = await import('../core.js');
  assert.equal(root.createStepRunner, createStepRunner);
  assert.equal(typeof root.runSteps, 'function');
  assert.equal(typeof root.StepTimeoutError, 'function');
});

// ---- provider ----

test('a formatError that throws falls back to the default text and keeps the app mounted', async () => {
  const { root, api } = mount();
  let res;
  let calls = 0;
  const logged = await quiet(async () => {
    await act(async () => {
      api.run([{ label: 'Uploading', run: () => { throw new Error('Network dropped'); } }], {
        formatError: (e) => { calls++; return { message: e.response.data.message }; },
      }).then((r) => { res = r; });
      await tick();
    });
  });
  assert.notEqual(root.toJSON(), null, 'the tree is still mounted');
  const t = texts(root);
  assert.ok(t.includes('Uploading failed'));
  assert.ok(t.includes('Network dropped'));
  assert.ok(logged.some((l) => l.includes('formatError threw')));
  assert.equal(calls, 1, 'formatError runs once per failure');
  const cancel = root.root.findAllByType('Pressable').find((p) => p.findAllByType('Text').some((x) => x.props.children === 'Cancel'));
  await act(async () => { cancel.props.onPress(); await tick(); });
  assert.equal(res.status, 'cancelled');
  assert.equal(res.failed, true);
});

test('overlapping wrap() calls keep the loader up until the last one ends', async () => {
  const { root, api } = mount();
  const a = deferred();
  const b = deferred();
  let failed;
  await act(async () => {
    api.wrap(a.promise, { title: 'A' }).catch((e) => { failed = e; });
    api.wrap(() => b.promise, { title: 'B' });
    await tick();
  });
  assert.ok(texts(root).includes('B'), 'the newest title shows');
  await act(async () => { a.reject(new Error('boom')); await tick(); });
  assert.equal(failed.message, 'boom');
  assert.equal(modal(root).props.visible, true, 'B is still working');
  assert.ok(texts(root).includes('B'));
  await act(async () => { b.resolve(2); await tick(); });
  assert.equal(modal(root).props.visible, false);
});

test('hide() closes show() only: it cannot close a wrap() in flight, and extra calls do no harm', async () => {
  const { root, api } = mount();
  const d = deferred();
  act(() => { api.hide(); api.hide(); });
  await act(async () => { api.wrap(d.promise, { title: 'Saving' }); await tick(); });
  act(() => { api.hide(); api.hide(); });
  assert.equal(modal(root).props.visible, true, 'wrap still holds the loader');
  await act(async () => { d.resolve(); await tick(); });
  assert.equal(modal(root).props.visible, false);

  // show() has one slot: a second show() replaces the title and one hide() closes it.
  act(() => { api.show({ title: 'One' }); api.show({ title: 'Two' }); });
  assert.ok(texts(root).includes('Two'));
  act(() => api.hide());
  assert.equal(modal(root).props.visible, false);
  act(() => api.show({ title: 'Again' }));
  assert.equal(modal(root).props.visible, true, 'the count did not go negative');
  act(() => api.hide());
  assert.equal(modal(root).props.visible, false);
});

test('show() stays up when a wrap() that started later finishes first', async () => {
  const { root, api } = mount();
  const d = deferred();
  act(() => api.show({ title: 'Feed' }));
  await act(async () => { api.wrap(d.promise, { title: 'Saving' }); await tick(); });
  await act(async () => { d.resolve(); await tick(); });
  assert.equal(modal(root).props.visible, true);
  assert.ok(texts(root).includes('Feed'));
  act(() => api.hide());
  assert.equal(modal(root).props.visible, false);
});

test('run() during the simple loader hands the screen back to it when the run ends', async () => {
  const { root, api } = mount();
  act(() => api.show({ title: 'Loading your feed' }));
  let res;
  await act(async () => {
    api.run([{ label: 'Saving', run: () => 1 }], { success: false }).then((r) => { res = r; });
    await tick();
  });
  assert.equal(res.status, 'success');
  assert.equal(modal(root).props.visible, true, 'show() was never hidden');
  assert.ok(texts(root).includes('Loading your feed'));
  act(() => api.hide());
  assert.equal(modal(root).props.visible, false);
});

test('hide() or a finished wrap() during a run means the simple loader does not come back', async () => {
  const { root, api } = mount();
  const w = deferred();
  const step = deferred();
  act(() => api.show({ title: 'Feed' }));
  await act(async () => { api.wrap(w.promise, { title: 'Saving' }); await tick(); });
  let res;
  await act(async () => {
    api.run([{ label: 'Working', run: () => step.promise }, { label: 'More', run: () => 1 }], { title: 'Run', success: false }).then((r) => { res = r; });
    await tick();
  });
  assert.ok(texts(root).includes('Run'));
  await act(async () => { api.hide(); w.resolve(); await tick(); });
  assert.ok(texts(root).includes('Run'), 'the run keeps the screen');
  await act(async () => { step.resolve(); await tick(); });
  assert.equal(res.status, 'success');
  assert.equal(modal(root).props.visible, false);
});

test('unmounting the provider during a run aborts the step and resolves run() as cancelled', async () => {
  const { root, api } = mount();
  let signal;
  let res;
  await act(async () => {
    api.run([
      { label: 'Uploading', run: (_, ctx) => { signal = ctx.signal; return new Promise(() => {}); } },
      { label: 'Next', run: () => 1 },
    ], { slowAfterMs: 0 }).then((r) => { res = r; });
    await tick();
  });
  assert.equal(signal.aborted, false);
  await act(async () => { root.unmount(); await tick(); });
  assert.equal(signal.aborted, true);
  assert.equal(res.status, 'cancelled');
  assert.equal(res.step, 0);
  assert.equal(res.failed, false);
});

test('showSteps: false hides the list but keeps the progress bar and the step announcement', async () => {
  const { root, api } = mount();
  announced.length = 0;
  await act(async () => {
    api.run([
      { label: 'Uploading', run: (_, ctx) => { ctx.progress(0.5); return new Promise(() => {}); } },
      { label: 'Processing', run: () => 1 },
    ], { title: 'Sending', showSteps: false, slowAfterMs: 0 });
    await tick();
  });
  const t = texts(root);
  assert.ok(t.includes('Sending'));
  assert.ok(!t.includes('Uploading') && !t.includes('Processing'), 'no step list');
  assert.equal(bars(root).length, 1);
  assert.ok(t.includes('50%'));
  assert.ok(announced.includes('Uploading'));
  act(() => root.unmount());
});

// ---- announcements ----

test('the title is not announced again between steps', async () => {
  // Without act(), every state the runner emits is rendered on its own, as on a React Native
  // root that does not batch updates. That includes the moment between two steps.
  globalThis.IS_REACT_ACT_ENVIRONMENT = false;
  try {
    announced.length = 0;
    let api;
    function Probe() { api = useStepLoader(); return null; }
    const root = create(h(StepLoaderProvider, null, h(Probe)));
    await tick();
    const res = await api.run([
      { label: 'Compressing', run: () => tick() },
      { label: 'Uploading', run: () => tick() },
    ], { title: 'Uploading your video', success: { durationMs: 20 } });
    await tick();
    assert.equal(res.status, 'success');
    assert.deepEqual(announced, ['Compressing', 'Uploading', 'Done']);
    root.unmount();
  } finally {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  }
});

test('announcements: simple title once, a new title when it changes, a retried step again after its error', () => {
  announced.length = 0;
  let root;
  const render = (props) => act(() => {
    if (root) root.update(h(StepLoaderModal, props)); else root = create(h(StepLoaderModal, props));
  });
  render({ visible: true, title: 'Loading A' });
  render({ visible: true, title: 'Loading A' });
  render({ visible: true, title: 'Loading B' });
  assert.deepEqual(announced, ['Loading A', 'Loading B']);

  announced.length = 0;
  render({ visible: false });
  const steps = (status) => [{ label: 'Uploading', status }, { label: 'Processing', status: 'pending' }];
  render({ visible: true, title: 'Please wait', steps: steps('active') });
  render({ visible: true, title: 'Please wait', steps: [{ label: 'Uploading', status: 'active', progress: 0.4 }, steps('active')[1]] });
  render({ visible: true, status: 'error', title: 'Uploading failed', steps: steps('failed') });
  render({ visible: true, title: 'Please wait', steps: steps('active') });
  render({ visible: true, title: 'Please wait', steps: steps('done') });
  assert.deepEqual(announced, ['Uploading', 'Uploading failed', 'Uploading']);
});
