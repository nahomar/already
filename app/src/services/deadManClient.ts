/**
 * Dead-Man Client — pairs with server/services/safety/deadManSwitch.ts.
 *
 * Every user interaction (app open, tap, voice command, notification)
 * pings the server's "touch" endpoint, which resets the inactivity timer.
 *
 * If the phone goes offline and can't touch the server, the server-side
 * watchdog will eventually fire the dead-man alert — which is exactly the
 * behavior we want for the "something happened to the user" case.
 */

const API_BASE = process.env.EXPO_PUBLIC_API_BASE || 'http://localhost:3001';

let lastTouchAt = 0;
const MIN_TOUCH_INTERVAL_MS = 30_000; // throttle to at most once per 30s

export async function touch(userId: string, location?: { lat: number; lng: number }): Promise<void> {
  const now = Date.now();
  if (now - lastTouchAt < MIN_TOUCH_INTERVAL_MS) return;
  lastTouchAt = now;

  try {
    await fetch(`${API_BASE}/api/safety/touch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, location }),
    });
  } catch {
    // Best effort — never block the user on this.
  }
}

export async function getStatus(userId: string): Promise<{
  enrolled: boolean;
  lastActivityAt: string | null;
  hoursSinceActivity: number | null;
  currentStage: string | null;
}> {
  try {
    const res = await fetch(`${API_BASE}/api/safety/deadman/${userId}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as {
      enrolled: boolean;
      lastActivityAt: string | null;
      hoursSinceActivity: number | null;
      currentStage: string | null;
    };
  } catch {
    return { enrolled: false, lastActivityAt: null, hoursSinceActivity: null, currentStage: null };
  }
}
