# Changelog

## 0.1.5

### Fixed

- A `formatError` that throws no longer takes the screen down. The default title and message are shown, and the error is logged. `formatError` now runs once per failure, not on every render.
- Overlapping `wrap()` calls: the loader stays up until the last one has finished. Before, the first to finish hid it while the others were still working.
- `run()` started while the simple loader was up used to hide it for good when the run ended. The simple loader now comes back until its own `hide()` or `wrap()` is done.
- `hide()` only closes a loader opened by `show()`; it no longer closes a `wrap()` that is still working.
- Screen readers no longer hear the title again between every two steps.
- If the provider unmounts during a run, the run is cancelled: `ctx.signal` is aborted and `run()` resolves as cancelled. Before, the step kept running and `run()` never settled.
- `showSteps: false` hid the progress bar and the step announcements along with the list. It now hides only the list.
- Core: `cancel()` called from inside a `subscribe()` listener did not stop the run; the next step still started and the state went back to `running`. Now no further step starts and the state stays `cancelled`.
- Core: a step's `timeoutMs` timer is cleared on cancel. Under Node it used to keep the process alive until it fired.
- Core: after `cancel()`, the step that was running is `pending` again in `getState().steps`, not `active`.
- Core: the steps array is copied when the runner is created, so changing your array later does not change the run.
- `react-native-step-loader/core` now resolves on React Native 0.70 to 0.78, where Metro does not read package `exports`.

### Added

- `<StepLoaderModal showSteps={false}>` hides the step list and keeps the progress bar.

### Docs

- Types and README say what `showSteps` really does, that `start()` throws when called twice, and how `show()`, `hide()` and `wrap()` behave together.

## 0.1.4

### Docs

- README links to lightcode.in and hanif-2000.github.io now carry `utm_source=npm` tags, so visits that come from the README can be counted. No code changes.

## 0.1.3

### Docs

- npm homepage now points to the package's card on [hanif-2000.github.io/open-source](https://hanif-2000.github.io/open-source/).
- More search keywords.
- README links to the other packages by the same author. No code changes.

## 0.1.2

- README: animated GIF of a full run (upload fails, Try again resumes at that step). No code changes.

## 0.1.1

- README: screenshot of every state (running, progress, slow, failed, success, simple loader). No code changes.

## 0.1.0

First release.

- `StepLoaderProvider` and `useStepLoader()` with `run(steps)`, `show()`, `hide()` and `wrap()`.
- Steps pass results forward; a failed step can be retried without running earlier steps again.
- `retryable: false` for steps that must not run twice, such as payments.
- Per-step progress bar (`ctx.progress`), slow notice (`slowAfterMs`), per-step `timeoutMs`, cancellation through `ctx.signal`.
- Android back button ignored while work runs; acts as Cancel after a failure.
- `StepLoaderModal` for your own state, and `react-native-step-loader/core` for the UI-free runner.
- Dark and light themes, custom labels, TypeScript types.
