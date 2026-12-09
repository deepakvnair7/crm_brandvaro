// Runtime preferences read outside React (animations, haptics). SessionProvider keeps them in sync.
import * as Haptics from 'expo-haptics';

export const runtime = { haptics: true, reduceMotion: false };
export function setRuntime(patch) { Object.assign(runtime, patch); }

const safe = (p) => { p?.catch?.(() => {}); };
export const haptic = {
  tap() { if (runtime.haptics) safe(Haptics.selectionAsync()); },
  success() { if (runtime.haptics) safe(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)); },
  warn() { if (runtime.haptics) safe(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)); },
  error() { if (runtime.haptics) safe(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)); },
};

// Motion durations collapse to zero when the person prefers reduced motion.
export const ms = (n) => (runtime.reduceMotion ? 0 : n);
