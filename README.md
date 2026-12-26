# react-native-step-loader

A blocking modal for multi-step async work in React Native. Pass your steps to `run()` and it shows each one as it runs, reports progress, warns when a step is slow, and retries from the step that failed.

Use it for anything that takes several async calls in a row while the user waits: AI generation, uploads, signup, checkout, device pairing, data sync.

<p align="center">
  <img src="https://raw.githubusercontent.com/hanif-2000/react-native-step-loader/main/docs/demo.gif" width="300" alt="Animated example: a video upload runs Compressing, then Uploading with a progress bar; the upload fails, the user taps Try again, it resumes at Uploading and ends with Video published">
</p>
<p align="center"><sub>Animated mockup of the default dark theme: an upload fails, Try again resumes at that step.</sub></p>

![Screens from react-native-step-loader: running steps, upload progress, slow notice, retryable and non-retryable failures, success, and a simple loader](https://raw.githubusercontent.com/hanif-2000/react-native-step-loader/main/docs/states.png)

- **One call:** `await loader.run(steps)` replaces hand-written loading, stage, error and retry state.
- **Retry from the failed step:** earlier steps don't run again, so an order isn't created twice and a video isn't compressed twice.
- **Safe for money:** mark a step `retryable: false` and the error screen shows only Close, so the user can't pay twice.
- **Progress per step:** call `ctx.progress(0.64)` and a bar appears.
- **Slow notice:** after 8 seconds on one step, a calm "Taking longer than usual" line.
- **Can't be dismissed by accident:** the Android back button does nothing while work runs.
- **Zero dependencies:** core React Native only, no Reanimated, no Gesture Handler. Works in Expo and bare apps.
- **Typed**, and accessible: screen readers hear each step as it starts.

## Install

```sh
npm install react-native-step-loader
```

No native code, no pod install, no rebuild.

## Quick start

Wrap your app once:

```tsx
import { StepLoaderProvider } from 'react-native-step-loader';

export default function App() {
  return (
    <StepLoaderProvider>
      <Navigation />
    </StepLoaderProvider>
  );
}
```

Then run steps from any screen:

```tsx
import { useStepLoader } from 'react-native-step-loader';

function UploadButton({ file }) {
  const loader = useStepLoader();

  async function upload() {
    const res = await loader.run(
      [
        { label: 'Compressing video', run: () => compress(file) },
        {
          label: 'Uploading',
          run: (compressed, ctx) => uploadFile(compressed, { onProgress: ctx.progress, signal: ctx.signal }),
        },
        { label: 'Processing', run: (uploadId) => waitForProcessing(uploadId) },
      ],
      { title: 'Uploading your video', success: { title: 'Video published' } },
    );

    if (res.status === 'success') navigation.navigate('Video', { id: res.result });
  }

  return <Button title="Upload" onPress={upload} />;
}
```

Each step's `run(input, ctx)` gets the previous step's result as `input`. If **Uploading** fails, the modal shows the error with **Try again** and **Cancel**. Try again runs **Uploading** again with the same compressed file; **Compressing video** does not run again.

`run()` never rejects for a failed step. It resolves when the steps finish or the user cancels:

```ts
type RunResult<T> =
  | { status: 'success'; result: T; results: unknown[] }
  | { status: 'cancelled'; step: number; failed: boolean; error: unknown; results: unknown[] };
```

## Payments: `retryable: false`

Some steps can't safely run twice. If a payment call times out, the card may or may not have been charged. Mark that step `retryable: false` and give the user a clear message instead of a retry button:

```tsx
await loader.run(
  [
    { label: 'Creating order', run: () => api.createOrder(cart) },
    { label: 'Processing payment', retryable: false, run: (order) => pay(order) },
    { label: 'Confirming order', run: (payment) => api.confirm(payment) },
  ],
  {
    title: 'Placing your order',
    formatError: (error, step) =>
      step.label === 'Processing payment'
        ? { title: 'Payment status unknown', message: 'Your bank may have charged you. Please don’t pay again. We’ll confirm your order within 15 minutes.' }
        : undefined,
  },
);
```

## Simple loader

For a single wait, skip the steps:

```tsx
const loader = useStepLoader();

loader.show({ title: 'Loading your feed' });
loader.hide();

// or: show, await, hide (also when it throws)
const feed = await loader.wrap(() => api.feed(), { title: 'Loading your feed' });
```

`wrap()` calls can overlap: the loader stays up until the last one has finished. `show()` has one slot: calling it again replaces the title, and one `hide()` closes it. `hide()` never closes a `wrap()` that is still working. If `run()` starts while the simple loader is up, the steps take over the screen and the simple loader comes back when the run ends, until its own `hide()` or `wrap()` is done.

## Your own animation

Pass any element to replace the spinner, for example a Lottie view:

```tsx
await loader.run(steps, {
  title: 'Creating your portrait',
  animation: <LottieView source={require('./portrait.json')} autoPlay loop style={{ width: 120, height: 120 }} />,
});
```

## API

### `loader.run(steps, options)`

Each step:

| Field | Type | |
|---|---|---|
| `label` | `string` | Shown in the list. Required. |
| `run(input, ctx)` | `function` | The work. May be async. `ctx.progress(0..1)`, `ctx.signal` (aborted on cancel or timeout), `ctx.index`. |
| `retryable` | `boolean` | `false` hides Try again when this step fails. Default `true`. |
| `timeoutMs` | `number` | Fail the step with `StepTimeoutError` after this long. |

Options:

| Option | Default | |
|---|---|---|
| `title`, `subtitle` | `labels.wait` | Shown above the steps. |
| `input` | `undefined` | Passed to the first step. |
| `animation` | spinner | Any React element. |
| `slowAfterMs` | `8000` | When to show the slow notice. `0` turns it off. |
| `showSteps` | `true` | `false` hides the step list. The title and the progress bar stay, and screen readers still hear each step. |
| `success` | `{ title: labels.done, durationMs: 1200 }` | Confirmation after the last step. `false` skips it. |
| `formatError(error, step)` | `"<label> failed"` + `error.message` | Return `{ title, message }` for the error screen. If it throws, the default text is shown. |

Only one run at a time: calling `run()` while one is active rejects, so a double tap can't start the work twice.

If the provider unmounts while a run is in progress, the run is cancelled: `ctx.signal` is aborted and `run()` resolves with `status: 'cancelled'`.

### `<StepLoaderProvider theme labels>`

```tsx
import { StepLoaderProvider, lightTheme } from 'react-native-step-loader';

<StepLoaderProvider
  theme={{ ...lightTheme, accent: '#7C3AED', fontFamily: 'Inter-Regular' }}
  labels={{ tryAgain: 'Reintentar', cancel: 'Cancelar', slow: 'Está tardando más de lo normal.' }}
>
```

Theme keys: `backdrop`, `card`, `border`, `text`, `muted`, `pending`, `track`, `accent`, `onAccent`, `success`, `danger`, `onBadge`, `radius`, `fontFamily`. Built-in: `darkTheme` (default) and `lightTheme`.

Labels: `wait`, `tryAgain`, `cancel`, `close`, `done`, `slow`.

### `<StepLoaderModal />`

The modal on its own, if you keep the state yourself:

```tsx
<StepLoaderModal
  visible
  title="Setting up your account"
  steps={[
    { label: 'Creating account', status: 'done' },
    { label: 'Verifying phone', status: 'active' },
    { label: 'Setting up profile', status: 'pending' },
  ]}
/>
```

### Without UI: `react-native-step-loader/core`

The runner has no React dependency, so you can use it in tests or with your own UI:

```ts
import { createStepRunner } from 'react-native-step-loader/core';

const runner = createStepRunner(steps, { slowAfterMs: 5000 });
runner.subscribe((state) => render(state)); // status, current, steps[], slow, error, retryable
const result = await runner.start();        // runner.retry(), runner.cancel()
```

After `cancel()` no further step starts and the state stays `cancelled`; the step that was running goes back to `pending`. `start()` can be called once: a second call, or a call after `cancel()`, throws.

## Compared with

| | Spinner overlays | Progress steppers | react-native-step-loader |
|---|---|---|---|
| Runs your async work | No | No | Yes |
| Shows which step is running | No | Yes, you move it by hand | Yes, automatically |
| Retry from the failed step | No | No | Yes |
| Blocks double charge | No | No | `retryable: false` |
| Progress and slow notice | No | No | Yes |

## Requirements

React Native 0.70 or newer, React 17 or newer. Expo Go works.

## More packages by Hanif Mohammad

- [rn-firebase-notifications-kit](https://www.npmjs.com/package/rn-firebase-notifications-kit) — Firebase push notifications for React Native in two calls, plus a doctor command that checks your native setup.
- [rn-16kb-check](https://www.npmjs.com/package/rn-16kb-check) — Check APK/AAB builds for Google Play's 16 KB page size requirement and name the package behind each failing library. Also [runs in the browser](https://lightcode.in/tools/16kb-check?utm_source=npm&utm_medium=readme&utm_campaign=react-native-step-loader).
- [rn-privacy-manifest-check](https://www.npmjs.com/package/rn-privacy-manifest-check) — Find which packages use Apple's required-reason APIs and check your PrivacyInfo.xcprivacy declares them.
- [eas-config-check](https://www.npmjs.com/package/eas-config-check) — Catch Expo / EAS config mismatches (projectId, bundle IDs, updates URL) before they break a build. Also [runs in the browser](https://lightcode.in/tools/eas-config-check?utm_source=npm&utm_medium=readme&utm_campaign=react-native-step-loader).
- [use-timezone-overlap](https://www.npmjs.com/package/use-timezone-overlap) — A React / React Native hook that shows your working hours in the visitor's time zone.

All packages, with download counts: [hanif-2000.github.io/open-source](https://hanif-2000.github.io/open-source/?utm_source=npm&utm_medium=readme&utm_campaign=react-native-step-loader). Built by [LightCode](https://lightcode.in?utm_source=npm&utm_medium=readme&utm_campaign=react-native-step-loader).

## License

MIT
