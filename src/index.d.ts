import type { ReactElement, ReactNode } from 'react';
import type { RunResult, RunnerOptions, Step, StepState } from './core.js';

export * from './core.js';

export interface StepLoaderTheme {
  backdrop: string;
  card: string;
  border: string;
  text: string;
  muted: string;
  pending: string;
  track: string;
  accent: string;
  onAccent: string;
  success: string;
  danger: string;
  onBadge: string;
  radius: number;
  fontFamily: string | undefined;
}

export interface StepLoaderLabels {
  wait: string;
  tryAgain: string;
  cancel: string;
  close: string;
  done: string;
  slow: string;
}

export const darkTheme: StepLoaderTheme;
export const lightTheme: StepLoaderTheme;
export const defaultLabels: StepLoaderLabels;

export interface RunOptions extends RunnerOptions {
  /** Shown above the steps while they run. Default labels.wait. */
  title?: string;
  subtitle?: string;
  /** Replaces the spinner, e.g. a Lottie view. */
  animation?: ReactNode;
  /**
   * Show the list of steps. Default true; the list is only drawn when there are two or more steps.
   * false hides the list. The title, the progress bar and the screen-reader announcements stay.
   */
  showSteps?: boolean;
  /** The confirmation shown after the last step. false skips it. Default title labels.done, 1200 ms. */
  success?: false | { title?: string; subtitle?: string; durationMs?: number };
  /** Title and message for a failed step. Default "<label> failed" and the error's message. */
  formatError?(error: unknown, step: { index: number; label: string }): { title?: string; message?: string } | undefined;
}

export interface SimpleOptions {
  title?: string;
  subtitle?: string;
  animation?: ReactNode;
}

export interface StepLoader {
  /**
   * Show the modal and run the steps. Resolves on success or cancel; never rejects for a failed step.
   * Rejects when another run is in progress or the steps are not valid.
   * If the provider unmounts during the run, the run is cancelled and this resolves as cancelled.
   */
  run<T = unknown>(steps: Step[], options?: RunOptions): Promise<RunResult<T>>;
  /**
   * Show a simple loader without steps. Throws while a run is in progress.
   * Calling it again replaces the title; one hide() closes it however many times show() was called.
   */
  show(options?: SimpleOptions): void;
  /** Close the loader opened by show(). Does nothing when show() is not open; it never closes a wrap() that is still working. */
  hide(): void;
  /**
   * Show the loader, await the work, then let go of it — also when the work throws.
   * Calls can overlap: the loader stays up until the last wrap() has finished and show() has been hidden.
   */
  wrap<T>(work: Promise<T> | (() => Promise<T>), options?: SimpleOptions): Promise<T>;
}

export interface StepLoaderProviderProps {
  children?: ReactNode;
  theme?: Partial<StepLoaderTheme>;
  labels?: Partial<StepLoaderLabels>;
}

export function StepLoaderProvider(props: StepLoaderProviderProps): ReactElement;
export function useStepLoader(): StepLoader;

export interface StepLoaderModalProps {
  visible: boolean;
  status?: 'running' | 'error' | 'success';
  title?: string;
  subtitle?: string;
  steps?: Array<Pick<StepState, 'label' | 'status'> & { progress?: number | null }> | null;
  /** false hides the step list; the progress bar of the active step still shows. Default true. */
  showSteps?: boolean;
  slow?: boolean;
  animation?: ReactNode;
  /** When false, the error screen shows only Close. Default true. */
  retryable?: boolean;
  onRetry?(): void;
  onCancel?(): void;
  theme?: Partial<StepLoaderTheme>;
  labels?: Partial<StepLoaderLabels>;
}

/** The modal on its own, for when you keep the state yourself. */
export function StepLoaderModal(props: StepLoaderModalProps): ReactElement;
