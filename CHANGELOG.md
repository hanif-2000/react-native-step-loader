# Changelog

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
