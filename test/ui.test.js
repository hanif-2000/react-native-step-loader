import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import React from 'react';

register('./rn-hooks.js', import.meta.url);
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const { create, act } = (await import('react-test-renderer')).default;
const { StepLoaderProvider, useStepLoader, StepLoaderModal } = await import('../src/index.js');
const { announced } = await import('./rn-stub.js');

const h = React.createElement;
const tick = () => new Promise((r) => setImmediate(r));
const flush = async () => { await act(async () => { await tick(); }); };

function mount(props = {}) {
  let api;
  function Probe() { api = useStepLoader(); return null; }
  let root;
  act(() => { root = create(h(StepLoaderProvider, props, h(Probe))); });
  return { root, get api() { return api; } };
}

const modal = (root) => root.root.findByType('Modal');
const texts = (root) => root.root.findAllByType('Text').map((t) => [].concat(t.props.children).join(''));
const press = async (root, label) => {
  const btn = root.root.findAllByType('Pressable').find((p) => p.findAllByType('Text').some((t) => t.props.children === label));
  assert.ok(btn, `button "${label}" not found; texts: ${texts(root).join(' | ')}`);
  await act(async () => { btn.props.onPress(); await tick(); });
};

function deferred() {
  let resolve, reject;
  const promise = new Promise((a, b) => { resolve = a; reject = b; });
  return { promise, resolve, reject };
}

test('run shows the steps, then the success screen, then hides and resolves', async () => {
  const { root, api } = mount();
  assert.equal(modal(root).props.visible, false);
  const d = deferred();
  let res;
  await act(async () => {
    api.run([
      { label: 'Uploading photo', run: () => 'url' },
      { label: 'Generating', run: () => d.promise },
    ], { title: 'Creating your portrait', success: { title: 'Ready', durationMs: 30 } }).then((r) => { res = r; });
    await tick();
  });
  assert.equal(modal(root).props.visible, true);
  const t = texts(root);
  assert.ok(t.includes('Creating your portrait'));
  assert.ok(t.includes('Uploading photo') && t.includes('Generating'));
  assert.ok(t.includes('✓'), 'first step shows a check');
  assert.equal(root.root.findAllByType('Pressable').length, 0, 'no buttons while running');

  await act(async () => { d.resolve('img'); await tick(); });
  assert.ok(texts(root).includes('Ready'));
  assert.equal(res, undefined, 'resolves only after the success screen');
  await act(async () => { await new Promise((r) => setTimeout(r, 60)); });
  assert.equal(modal(root).props.visible, false);
  assert.deepEqual({ status: res.status, result: res.result }, { status: 'success', result: 'img' });
});

test('a failed step shows Try again and Cancel; Try again resumes at that step', async () => {
  const { root, api } = mount();
  let n = 0;
  let res;
  await act(async () => {
    api.run([
      { label: 'Compressing', run: () => 'file' },
      { label: 'Uploading', run: (f) => { n++; if (n === 1) throw new Error('Network dropped'); return f + '-up'; } },
    ], { success: false }).then((r) => { res = r; });
    await tick();
  });
  const t = texts(root);
  assert.ok(t.includes('Uploading failed'));
  assert.ok(t.includes('Network dropped'));
  await press(root, 'Try again');
  await flush();
  assert.equal(res.status, 'success');
  assert.equal(res.result, 'file-up');
  assert.equal(modal(root).props.visible, false);
});

test('retryable: false shows only Close, and Close resolves as cancelled', async () => {
  const { root, api } = mount();
  let res;
  await act(async () => {
    api.run([{ label: 'Charging card', retryable: false, run: () => { throw new Error('unknown'); } }], {
      formatError: () => ({ title: 'Payment status unknown', message: 'Please don’t pay again.' }),
    }).then((r) => { res = r; });
    await tick();
  });
  assert.ok(texts(root).includes('Payment status unknown'));
  assert.ok(!texts(root).includes('Try again'));
  await press(root, 'Close');
  await flush();
  assert.equal(res.status, 'cancelled');
  assert.equal(res.failed, true);
  assert.equal(modal(root).props.visible, false);
});

test('Android back is ignored while running and cancels after a failure', async () => {
  const { root, api } = mount();
  let fail;
  let res;
  await act(async () => {
    api.run([{ label: 'A', run: () => new Promise((_, rej) => { fail = rej; }) }]).then((r) => { res = r; });
    await tick();
  });
  await act(async () => { modal(root).props.onRequestClose(); await tick(); });
  assert.equal(res, undefined);
  assert.equal(modal(root).props.visible, true);
  await act(async () => { fail(new Error('x')); await tick(); });
  await act(async () => { modal(root).props.onRequestClose(); await tick(); });
  await flush();
  assert.equal(res.status, 'cancelled');
});

test('progress from a step shows as a bar with a percentage', async () => {
  const { root, api } = mount();
  let report;
  await act(async () => {
    api.run([
      { label: 'Uploading', run: (_, ctx) => { report = ctx.progress; return new Promise(() => {}); } },
      { label: 'Processing', run: () => {} },
    ]);
    await tick();
  });
  await act(async () => { report(0.64); });
  assert.ok(texts(root).includes('64%'));
  const bar = root.root.findAll((n) => n.props.accessibilityRole === 'progressbar');
  assert.equal(bar[0].props.accessibilityValue.now, 64);
});

test('a second run while one is active is rejected', async () => {
  const { api } = mount();
  await act(async () => { api.run([{ label: 'A', run: () => new Promise(() => {}) }]); await tick(); });
  await assert.rejects(() => api.run([{ label: 'B', run: () => 1 }]), /already in progress/);
});

test('show / hide / wrap work, including wrap destructured from the hook', async () => {
  const { root, api } = mount({ labels: { wait: 'Hold on' } });
  act(() => api.show({ title: 'Loading your feed' }));
  assert.equal(modal(root).props.visible, true);
  assert.ok(texts(root).includes('Loading your feed'));
  act(() => api.hide());
  assert.equal(modal(root).props.visible, false);

  const { wrap } = api;
  const d = deferred();
  let out;
  await act(async () => { wrap(() => d.promise).then((v) => { out = v; }); await tick(); });
  assert.equal(modal(root).props.visible, true);
  assert.ok(texts(root).includes('Hold on'), 'falls back to the provider label');
  await act(async () => { d.resolve(42); await tick(); });
  assert.equal(out, 42);
  assert.equal(modal(root).props.visible, false);
});

test('wrap hides the loader even when the work throws', async () => {
  const { root, api } = mount();
  await act(async () => {
    await assert.rejects(() => api.wrap(Promise.reject(new Error('boom'))), /boom/);
  });
  assert.equal(modal(root).props.visible, false);
});

test('useStepLoader outside the provider throws a clear error', () => {
  function Bad() { useStepLoader(); return null; }
  const orig = console.error;
  console.error = () => {};
  try {
    assert.throws(() => act(() => { create(h(Bad)); }), /StepLoaderProvider/);
  } finally { console.error = orig; }
});

test('StepLoaderModal works on its own and announces the active step', () => {
  announced.length = 0;
  let root;
  act(() => {
    root = create(h(StepLoaderModal, {
      visible: true,
      title: 'Setting up',
      steps: [{ label: 'Creating account', status: 'done' }, { label: 'Verifying phone', status: 'active' }],
      slow: true,
      labels: { slow: 'Still working…' },
    }));
  });
  assert.ok(texts(root).includes('Still working…'));
  assert.ok(announced.includes('Verifying phone'));
});
