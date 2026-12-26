import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { createStepRunner } from './core.js';

export { createStepRunner, runSteps, StepTimeoutError } from './core.js';

const h = React.createElement;

export const darkTheme = {
  backdrop: 'rgba(5,8,12,0.74)',
  card: '#171B22',
  border: '#262C36',
  text: '#F2F4F7',
  muted: '#AEB7C4',
  pending: '#8A94A3',
  track: '#262C36',
  accent: '#4C8DFF',
  onAccent: '#FFFFFF',
  success: '#2FB67C',
  danger: '#FF8A3D',
  onBadge: '#0E1116',
  radius: 20,
  fontFamily: undefined,
};

export const lightTheme = {
  ...darkTheme,
  backdrop: 'rgba(15,20,28,0.45)',
  card: '#FFFFFF',
  border: '#E3E7ED',
  text: '#12161C',
  muted: '#4A5462',
  pending: '#6B7585',
  track: '#E3E7ED',
  accent: '#2563EB',
  success: '#15803D',
  danger: '#C2410C',
  onBadge: '#FFFFFF',
};

export const defaultLabels = {
  wait: 'Please wait',
  tryAgain: 'Try again',
  cancel: 'Cancel',
  close: 'Close',
  done: 'Done',
  slow: 'Taking longer than usual. Please keep the app open.',
};

function makeStyles(t) {
  const font = t.fontFamily ? { fontFamily: t.fontFamily } : null;
  return StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: t.backdrop, alignItems: 'center', justifyContent: 'center', padding: 24 },
    card: { width: '100%', maxWidth: 400, backgroundColor: t.card, borderColor: t.border, borderWidth: StyleSheet.hairlineWidth, borderRadius: t.radius, paddingVertical: 24, paddingHorizontal: 20, alignItems: 'center' },
    visual: { marginBottom: 14, alignItems: 'center', justifyContent: 'center' },
    badge: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
    badgeText: { color: t.onBadge, fontSize: 28, fontWeight: '700', ...font },
    title: { color: t.text, fontSize: 19, fontWeight: '700', textAlign: 'center', ...font },
    subtitle: { color: t.muted, fontSize: 14, lineHeight: 20, textAlign: 'center', marginTop: 6, ...font },
    list: { alignSelf: 'stretch', marginTop: 16 },
    row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 5 },
    dot: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', marginRight: 10 },
    dotText: { fontSize: 12, fontWeight: '700', ...font },
    stepText: { flex: 1, fontSize: 14, ...font },
    barWrap: { alignSelf: 'stretch', marginTop: 12 },
    bar: { height: 8, borderRadius: 4, backgroundColor: t.track, overflow: 'hidden' },
    barFill: { height: 8, borderRadius: 4, backgroundColor: t.accent },
    barText: { color: t.muted, fontSize: 12, textAlign: 'right', marginTop: 4, ...font },
    slow: { alignSelf: 'stretch', marginTop: 14, borderRadius: 10, paddingVertical: 8, paddingHorizontal: 10, backgroundColor: 'rgba(255,138,61,0.12)' },
    slowText: { color: t.danger, fontSize: 13, textAlign: 'center', ...font },
    actions: { alignSelf: 'stretch', marginTop: 18 },
    primary: { minHeight: 46, borderRadius: 12, backgroundColor: t.accent, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
    primaryText: { color: t.onAccent, fontSize: 15, fontWeight: '600', ...font },
    secondary: { minHeight: 46, borderRadius: 12, borderWidth: 1, borderColor: t.border, alignItems: 'center', justifyContent: 'center' },
    secondaryText: { color: t.text, fontSize: 15, fontWeight: '500', ...font },
    pressed: { opacity: 0.75 },
  });
}

function StepRow({ step, index, theme, s }) {
  const st = step.status;
  let dot;
  if (st === 'active') {
    dot = h(View, { style: s.dot }, h(ActivityIndicator, { size: 'small', color: theme.accent }));
  } else {
    const look = st === 'done'
      ? { backgroundColor: theme.success }
      : st === 'failed'
        ? { backgroundColor: theme.danger }
        : { borderWidth: 2, borderColor: theme.pending };
    const mark = st === 'done' ? '✓' : st === 'failed' ? '!' : String(index + 1);
    const color = st === 'pending' ? theme.pending : theme.onBadge;
    dot = h(View, { style: [s.dot, look] }, h(Text, { style: [s.dotText, { color }] }, mark));
  }
  const textColor = st === 'done' ? theme.success : st === 'failed' ? theme.danger : st === 'active' ? theme.text : theme.pending;
  return h(
    View,
    { style: s.row, accessible: true, accessibilityLabel: `${step.label}, ${st === 'active' ? 'in progress' : st}` },
    dot,
    h(Text, { style: [s.stepText, { color: textColor, fontWeight: st === 'active' || st === 'failed' ? '600' : '400' }] }, step.label),
  );
}

function Button({ label, onPress, primary, s }) {
  return h(
    Pressable,
    { onPress, accessibilityRole: 'button', style: ({ pressed }) => [primary ? s.primary : s.secondary, pressed && s.pressed] },
    h(Text, { style: primary ? s.primaryText : s.secondaryText }, label),
  );
}

/**
 * The modal on its own, driven by props. Use it when you keep the state yourself;
 * StepLoaderProvider + useStepLoader() render it for you.
 */
export function StepLoaderModal(props) {
  const {
    visible,
    status = 'running',
    title,
    subtitle,
    steps,
    showSteps = true,
    slow = false,
    animation,
    retryable = true,
    onRetry,
    onCancel,
    theme: themeProp,
    labels: labelsProp,
  } = props;
  const theme = useMemo(() => ({ ...darkTheme, ...themeProp }), [themeProp]);
  const labels = { ...defaultLabels, ...labelsProp };
  const s = useMemo(() => makeStyles(theme), [theme]);

  const list = Array.isArray(steps) ? steps : [];
  const active = list.find((x) => x.status === 'active');
  const showBar = status === 'running' && active && typeof active.progress === 'number';
  const pct = showBar ? Math.round(active.progress * 100) : 0;

  // Tell screen readers what is happening as it changes: each step once when it starts, and the
  // title for an error, for success, or when the loader appears with no step running. Between two
  // steps there can be a render with no active step; that one must not read the title again.
  const settledStatus = status === 'error' || status === 'success';
  const announce = settledStatus ? title : active ? active.label : title;
  const spoken = useRef(null); // { text } for the last announcement since the loader appeared
  useEffect(() => {
    if (!visible) { spoken.current = null; return; }
    if (!announce) return;
    if (!settledStatus && !active && list.length > 0 && spoken.current) return;
    if (spoken.current && spoken.current.text === announce) return;
    spoken.current = { text: announce };
    AccessibilityInfo.announceForAccessibility?.(announce);
  }, [visible, announce, settledStatus, active, list.length]);

  let visual;
  if (status === 'error' || status === 'success') {
    const bg = status === 'error' ? theme.danger : theme.success;
    visual = h(View, { style: [s.badge, { backgroundColor: bg }] }, h(Text, { style: s.badgeText }, status === 'error' ? '!' : '✓'));
  } else {
    visual = animation ?? h(ActivityIndicator, { size: 'large', color: theme.accent });
  }

  const onRequestClose = () => {
    // Android back: ignored while work runs, acts as Cancel once a step has failed.
    if (status === 'error') onCancel?.();
  };

  return h(
    Modal,
    { visible: !!visible, transparent: true, animationType: 'fade', statusBarTranslucent: true, onRequestClose },
    h(
      View,
      { style: s.backdrop },
      h(
        View,
        { style: s.card, accessibilityViewIsModal: true, accessibilityLiveRegion: 'polite' },
        h(View, { style: s.visual }, visual),
        title ? h(Text, { style: s.title, accessibilityRole: 'header' }, title) : null,
        subtitle ? h(Text, { style: s.subtitle }, subtitle) : null,
        showSteps !== false && list.length > 1 ? h(View, { style: s.list }, list.map((step, i) => h(StepRow, { key: `${i}-${step.label}`, step, index: i, theme, s }))) : null,
        showBar
          ? h(View, { style: s.barWrap },
            h(View, { style: s.bar, accessibilityRole: 'progressbar', accessibilityValue: { min: 0, max: 100, now: pct } },
              h(View, { style: [s.barFill, { width: `${pct}%` }] })),
            h(Text, { style: s.barText }, `${pct}%`))
          : null,
        status === 'running' && slow ? h(View, { style: s.slow }, h(Text, { style: s.slowText }, labels.slow)) : null,
        status === 'error'
          ? h(View, { style: s.actions },
            retryable && onRetry ? h(Button, { label: labels.tryAgain, onPress: onRetry, primary: true, s }) : null,
            h(Button, { label: retryable ? labels.cancel : labels.close, onPress: onCancel, s }))
          : null,
      ),
    ),
  );
}

const Ctx = createContext(null);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function describeError(error, step, index, options) {
  let custom;
  try {
    custom = options.formatError?.(error, { index, label: step.label });
  } catch (e) {
    // A formatError that throws must not take the screen down: use the default text.
    console.error('react-native-step-loader: formatError threw, showing the default message', e);
  }
  return {
    title: custom?.title ?? `${step.label} failed`,
    message: custom?.message ?? (error && error.message ? error.message : 'Something went wrong.'),
  };
}

/** Put this once around your app. It renders the modal; screens call useStepLoader(). */
export function StepLoaderProvider({ children, theme, labels }) {
  const [view, setView] = useState(null);
  const active = useRef(null); // the run in progress: { runner, unsub }
  // Who is holding the simple loader open, oldest first: at most one entry for show(), one per wrap().
  const holders = useRef([]);

  const api = useMemo(() => {
    // Show the simple loader for its newest holder, or nothing. A run keeps the screen while it lasts.
    const syncSimple = () => {
      if (active.current) return;
      const list = holders.current;
      setView(list.length ? { kind: 'simple', options: list[list.length - 1].options } : null);
    };
    const release = (holder) => {
      const i = holders.current.indexOf(holder);
      if (i === -1) return;
      holders.current.splice(i, 1);
      syncSimple();
    };
    const a = {
    run(steps, options = {}) {
      if (active.current) {
        return Promise.reject(new Error('react-native-step-loader: a run is already in progress'));
      }
      let r;
      try { r = createStepRunner(steps, options); } catch (e) { return Promise.reject(e); }
      const unsub = r.subscribe((state) => {
        // Work out the error text once per failure, here, and not on every render.
        const errorInfo = state.status === 'error' ? describeError(state.error, steps[state.current], state.current, options) : null;
        setView({ kind: 'run', runner: r, state, options, errorInfo });
      });
      active.current = { runner: r, unsub };
      const done = r.start();
      return done.then(async (res) => {
        unsub();
        const success = options.success === false ? null : options.success || {};
        if (res.status === 'success' && success) await wait(success.durationMs ?? 1200);
        if (active.current && active.current.runner === r) {
          active.current = null;
          syncSimple(); // back to the simple loader if show() or wrap() still holds it, otherwise hide
        }
        return res;
      });
    },
    show(options = {}) {
      if (active.current) throw new Error('react-native-step-loader: show() called while a run is in progress');
      // show() has one slot: calling it again replaces the title, and one hide() closes it.
      holders.current = holders.current.filter((x) => x.kind !== 'show');
      holders.current.push({ kind: 'show', options });
      syncSimple();
    },
    hide() {
      const shown = holders.current.find((x) => x.kind === 'show');
      if (shown) release(shown);
    },
    async wrap(work, options = {}) {
      if (active.current) throw new Error('react-native-step-loader: show() called while a run is in progress');
      const holder = { kind: 'wrap', options };
      holders.current.push(holder);
      syncSimple();
      try {
        return await (typeof work === 'function' ? work() : work);
      } finally {
        release(holder); // only this wrap's hold; other wrap() calls and show() keep the loader up
      }
    },
    };
    return a;
  }, []);

  // If the provider goes away during a run, stop the run: the step's signal is aborted and
  // run() resolves as cancelled, the same as when the user cancels.
  useEffect(() => () => {
    const cur = active.current;
    if (!cur) return;
    active.current = null;
    cur.unsub();
    cur.runner.cancel();
    const list = holders.current;
    setView(list.length ? { kind: 'simple', options: list[list.length - 1].options } : null);
  }, []);

  let modalProps = { visible: false };
  if (view && view.kind === 'simple') {
    const o = view.options;
    modalProps = { visible: true, status: 'running', title: o.title ?? (labels?.wait ?? defaultLabels.wait), subtitle: o.subtitle, animation: o.animation };
  } else if (view && view.kind === 'run') {
    const { state, options, errorInfo } = view;
    const r = view.runner;
    let title = options.title ?? (labels?.wait ?? defaultLabels.wait);
    let subtitle = options.subtitle;
    if (state.status === 'error' && errorInfo) {
      title = errorInfo.title;
      subtitle = errorInfo.message;
    } else if (state.status === 'success') {
      const success = options.success || {};
      title = success.title ?? (labels?.done ?? defaultLabels.done);
      subtitle = success.subtitle;
    }
    modalProps = {
      visible: state.status !== 'cancelled' && !(state.status === 'success' && options.success === false),
      status: state.status === 'cancelled' ? 'running' : state.status,
      title,
      subtitle,
      steps: state.steps,
      showSteps: options.showSteps !== false,
      slow: state.slow,
      animation: options.animation,
      retryable: state.retryable,
      onRetry: () => r.retry(),
      onCancel: () => r.cancel(),
    };
  }

  return h(Ctx.Provider, { value: api }, children, h(StepLoaderModal, { ...modalProps, theme, labels }));
}

/** run(steps), show(), hide() and wrap() from the nearest StepLoaderProvider. */
export function useStepLoader() {
  const api = useContext(Ctx);
  if (!api) throw new Error('react-native-step-loader: wrap your app in <StepLoaderProvider>');
  return api;
}
