export type StepStatus = 'pending' | 'active' | 'done' | 'failed';
export type RunStatus = 'idle' | 'running' | 'error' | 'success' | 'cancelled';

export interface StepContext {
  /** Index of this step in the list. */
  index: number;
  /** Aborted when the run is cancelled or the step times out. Pass it to fetch(). */
  signal: AbortSignal | undefined;
  /** Report progress for this step, 0 to 1. Shows a progress bar under the steps. */
  progress(value: number): void;
}

export interface Step<In = any, Out = any> {
  /** Shown in the step list, e.g. "Uploading video". */
  label: string;
  /** The work. Receives the previous step's result (or options.input for the first step). */
  run(input: In, ctx: StepContext): Out | Promise<Out>;
  /** Set to false when running the step again could repeat a side effect, such as charging a card. Default true. */
  retryable?: boolean;
  /** Fail the step with StepTimeoutError after this many milliseconds. */
  timeoutMs?: number;
}

export interface StepState {
  label: string;
  status: StepStatus;
  /** 0 to 1 once the step has reported progress, otherwise null. */
  progress: number | null;
}

export interface RunnerState {
  status: RunStatus;
  /** Index of the step that is running or failed. Equals the step count after success. */
  current: number;
  steps: StepState[];
  /** True once the current step has run longer than slowAfterMs. */
  slow: boolean;
  error: unknown;
  /** False when the failed step has retryable: false. */
  retryable: boolean;
}

export interface RunnerOptions {
  /** Passed to the first step's run(). */
  input?: unknown;
  /** Show the "taking longer than usual" notice after this long on one step. 0 turns it off. Default 8000. */
  slowAfterMs?: number;
  /** For tests: replace setTimeout / clearTimeout. */
  timers?: { setTimeout(fn: () => void, ms: number): unknown; clearTimeout(id: unknown): void };
}

export type RunResult<T = unknown> =
  | { status: 'success'; result: T; results: unknown[] }
  | {
      status: 'cancelled';
      /** Index of the step that was running or had failed. */
      step: number;
      /** True when the run was cancelled after a step failed. */
      failed: boolean;
      error: unknown;
      /** Results of the steps that finished. */
      results: unknown[];
    };

export interface StepRunner<T = unknown> {
  /** Start from the first step. Resolves on success or cancel; never rejects. */
  start(): Promise<RunResult<T>>;
  /** Run the failed step again with the same input. Returns false if there is nothing to retry. */
  retry(): boolean;
  /** Stop the run and abort the running step. */
  cancel(): void;
  getState(): RunnerState;
  subscribe(listener: (state: RunnerState) => void): () => void;
  done: Promise<RunResult<T>>;
}

export function createStepRunner<T = unknown>(steps: Step[], options?: RunnerOptions): StepRunner<T>;

/** Run steps without any UI. A failed step ends the run as cancelled. */
export function runSteps<T = unknown>(steps: Step[], options?: RunnerOptions): Promise<RunResult<T>>;

export class StepTimeoutError extends Error {
  constructor(label: string, ms: number);
}
