// Minimal React Native stand-in: host components render as plain string types.
export const View = 'View';
export const Text = 'Text';
export const Modal = 'Modal';
export const Pressable = 'Pressable';
export const ActivityIndicator = 'ActivityIndicator';
export const StyleSheet = { create: (s) => s, hairlineWidth: 1 };
export const announced = [];
export const AccessibilityInfo = { announceForAccessibility: (m) => announced.push(m) };
