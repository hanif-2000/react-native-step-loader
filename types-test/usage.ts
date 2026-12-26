import { useStepLoader, StepLoaderProvider, StepLoaderModal, lightTheme, type RunResult } from '../src/index.js';
import { createStepRunner, runSteps, StepTimeoutError } from '../src/core.js';
import * as rootCore from '../core.js';

async function demo() {
  const loader = useStepLoader();
  const res: RunResult<string> = await loader.run<string>(
    [
      { label: 'Uploading', run: async (_: unknown, ctx) => { ctx.progress(0.5); ctx.signal?.aborted; return 'url'; } },
      { label: 'Charging', retryable: false, timeoutMs: 5000, run: (url: string) => url + '!' },
    ],
    { title: 'Working', success: { durationMs: 500 }, slowAfterMs: 0, formatError: (e, s) => ({ title: s.label }) },
  );
  if (res.status === 'success') res.result.toUpperCase();
  else { res.step; res.failed; }
  loader.show({ title: 'x' });
  loader.hide();
  const n: number = await loader.wrap(async () => 1);
  const r = createStepRunner([{ label: 'a', run: () => 1 }]);
  r.subscribe((s) => s.steps[0].progress);
  r.retry() === true;
  await runSteps([{ label: 'a', run: () => 1 }]);
  new StepTimeoutError('a', 1) instanceof Error;
  StepLoaderProvider({ theme: { accent: '#000' }, labels: { tryAgain: 'Retry' } });
  StepLoaderModal({ visible: true, steps: [{ label: 'a', status: 'done' }], theme: lightTheme });
  StepLoaderModal({ visible: true, showSteps: false, steps: [{ label: 'a', status: 'active', progress: 0.5 }] });
  rootCore.createStepRunner([{ label: 'a', run: () => 1 }]).cancel();
  return n;
}
// @ts-expect-error label is required
createStepRunner([{ run: () => 1 }]);
