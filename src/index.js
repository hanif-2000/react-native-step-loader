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

  // Tell screen readers what is happening as it changes.
  const announce = status === 'error' ? title : status === 'success' ? title : active ? active.label : title;
  useEffect(() => {
    if (visible && announce) AccessibilityInfo.announceForAccessibility?.(announce);
  }, [visible, announce]);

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
        list.length > 1 ? h(View, { style: s.list }, list.map((step, i) => h(StepRow, { key: `${i}-${step.label}`, step, index: i, theme, s }))) : null,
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
  const custom = options.formatError?.(error, { index, label: step.label });
  return {
    title: custom?.title ?? `${step.label} failed`,
    message: custom?.message ?? (error && error.message ? error.message : 'Something went wrong.'),
  };
}

/** Put this once around your app. It renders the modal; screens call useStepLoader(). */
export function StepLoaderProvider({ children, theme, labels }) {
  const [view, setView] = useState(null);
  const mode = useRef(null); // null | 'run' | 'simple'
  const runner = useRef(null);

  const api = useMemo(() => {
    const a = {
    run(steps, options = {}) {
      if (mode.current === 'run') {
        return Promise.reject(new Error('react-native-step-loader: a run is already in progress'));
      }
      let r;
      try { r = createStepRunner(steps, options); } catch (e) { return Promise.reject(e); }
      mode.current = 'run';
      runner.current = r;
      const unsub = r.subscribe((state) => setView({ kind: 'run', state, steps, options }));
      const done = r.start();
      return done.then(async (res) => {
        unsub();
        const success = options.success === false ? null : options.success || {};
        if (res.status === 'success' && success) await wait(success.durationMs ?? 1200);
        if (runner.current === r) {
          runner.current = null;
          mode.current = null;
          setView(null);
        }
        return res;
      });
    },
    show(options = {}) {
      if (mode.current === 'run') throw new Error('react-native-step-loader: show() called while a run is in progress');
      mode.current = 'simple';
      setView({ kind: 'simple', options });
    },
    hide() {
      if (mode.current !== 'simple') return;
      mode.current = null;
      setView(null);
    },
    async wrap(work, options = {}) {
      a.show(options);
      try {
        return await (typeof work === 'function' ? work() : work);
      } finally {
        a.hide();
      }
    },
    };
    return a;
  }, []);

  let modalProps = { visible: false };
  if (view && view.kind === 'simple') {
    const o = view.options;
    modalProps = { visible: true, status: 'running', title: o.title ?? (labels?.wait ?? defaultLabels.wait), subtitle: o.subtitle, animation: o.animation };
  } else if (view && view.kind === 'run') {
    const { state, steps, options } = view;
    const r = runner.current;
    let title = options.title ?? (labels?.wait ?? defaultLabels.wait);
    let subtitle = options.subtitle;
    if (state.status === 'error') {
      const info = describeError(state.error, steps[state.current], state.current, options);
      title = info.title;
      subtitle = info.message;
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
      steps: options.showSteps === false ? null : state.steps,
      slow: state.slow,
      animation: options.animation,
      retryable: state.retryable,
      onRetry: () => r?.retry(),
      onCancel: () => r?.cancel(),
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
