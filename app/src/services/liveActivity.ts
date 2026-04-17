/**
 * Live Activities / Dynamic Island (iOS) + Widgets (Android)
 *
 * JARVIS had holographic projections. We have Dynamic Island.
 * The spirit is the same: ambient, glanceable status that's always visible
 * without the user opening the app.
 *
 * iOS: Live Activities via ActivityKit (iOS 16.2+, expo-activity-kit)
 * Android: App Widgets via AppWidgetProvider (expo-widget or native module)
 *
 * What ALREADY shows ambiently:
 *   - Next action: "Leaving in 12 min for 7 AM with Sarah"
 *   - Count of pending approvals: "3 drafts ready"
 *   - Current mode: 🎧 Focus / 🌙 Wind-down / 💼 At work
 *   - Mic-listening indicator (pulsing dot)
 *   - Screen-time-saved metric
 *
 * Dynamic Island specifically (iPhone 14 Pro+):
 *   - Compact leading: ALREADY "A" logo
 *   - Compact trailing: action count ("3")
 *   - Expanded: full action list
 *   - Long-press: voice mode
 */

export interface LiveActivityState {
  nextAction: {
    icon: string;
    title: string;
    subtitle?: string;
    timeRemaining?: string;
  } | null;
  pendingApprovals: number;
  currentMode: 'focus' | 'wind_down' | 'at_work' | 'at_home' | 'traveling' | 'idle';
  isListening: boolean;
  screenTimeSavedMinutes: number;
}

export interface LiveActivityApi {
  start(state: LiveActivityState): Promise<void>;
  update(state: Partial<LiveActivityState>): Promise<void>;
  end(): Promise<void>;
  isSupported(): boolean;
}

/**
 * iOS implementation (stub — wire to expo-activity-kit in production).
 */
class IOSLiveActivity implements LiveActivityApi {
  private activityId: string | null = null;

  isSupported(): boolean {
    // In production: check iOS version >= 16.2 and activity authorization
    return false;
  }

  async start(state: LiveActivityState): Promise<void> {
    // In production:
    //   import { ActivityKit } from 'expo-activity-kit';
    //   const activity = await ActivityKit.start({
    //     attributes: { appName: 'ALREADY' },
    //     contentState: state,
    //     pushType: 'token',
    //   });
    //   this.activityId = activity.id;
    console.log('[LiveActivity:iOS] Start (stub)', state);
  }

  async update(state: Partial<LiveActivityState>): Promise<void> {
    console.log('[LiveActivity:iOS] Update (stub)', state);
  }

  async end(): Promise<void> {
    console.log('[LiveActivity:iOS] End (stub)');
    this.activityId = null;
  }
}

/**
 * Android widget implementation (stub — wire via native module).
 */
class AndroidWidget implements LiveActivityApi {
  isSupported(): boolean {
    return false;
  }

  async start(state: LiveActivityState): Promise<void> {
    console.log('[Widget:Android] Start (stub)', state);
  }

  async update(state: Partial<LiveActivityState>): Promise<void> {
    console.log('[Widget:Android] Update (stub)', state);
  }

  async end(): Promise<void> {
    console.log('[Widget:Android] End (stub)');
  }
}

/**
 * Platform-agnostic facade.
 */
function createLiveActivity(): LiveActivityApi {
  // In production: switch on Platform.OS
  return new IOSLiveActivity();
}

export const liveActivity = createLiveActivity();

/**
 * Convenience: keep Live Activity in sync with the Zustand store.
 * Call this once on app startup.
 */
export function wireLiveActivity(
  subscribe: (cb: (state: LiveActivityState) => void) => () => void
): () => void {
  if (!liveActivity.isSupported()) {
    console.log('[LiveActivity] Not supported on this platform');
    return () => {};
  }

  let started = false;
  const unsubscribe = subscribe(async (state) => {
    if (!started) {
      await liveActivity.start(state);
      started = true;
    } else {
      await liveActivity.update(state);
    }
  });

  return () => {
    unsubscribe();
    liveActivity.end();
  };
}
