/**
 * Active Session State — the conversation "in progress" across devices.
 *
 * At any moment a user has (at most) one active session. The session owns:
 *   - Conversation history
 *   - Current mode (idle, listening, thinking, speaking)
 *   - Bound device (where the voice is actually coming from)
 *   - Pending approvals
 *   - Current research mission(s)
 *
 * When the user says "Already" on their watch while the phone is
 * locked, the session migrates from the idle phone to the active watch.
 * This file is the state; handoff.ts is the migration logic.
 */

import { v4 as uuidv4 } from 'uuid';
import { EventEmitter } from 'events';

export type SessionMode = 'idle' | 'listening' | 'thinking' | 'speaking' | 'interrupted';

export interface SessionTurn {
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  deviceId?: string;
}

export interface Session {
  id: string;
  userId: string;
  boundDeviceId: string | null;
  mode: SessionMode;
  history: SessionTurn[];
  pendingActionIds: string[];
  activeMissionIds: string[];
  createdAt: string;
  lastActivityAt: string;
  metadata: Record<string, unknown>;
}

export const sessionEvents = new EventEmitter();

class SessionService {
  private sessions = new Map<string, Session>(); // userId → session (one per user)

  getOrCreate(userId: string, deviceId?: string): Session {
    let session = this.sessions.get(userId);
    if (session) {
      if (deviceId && session.boundDeviceId !== deviceId) {
        this.rebind(userId, deviceId);
      }
      return session;
    }

    session = {
      id: uuidv4(),
      userId,
      boundDeviceId: deviceId ?? null,
      mode: 'idle',
      history: [],
      pendingActionIds: [],
      activeMissionIds: [],
      createdAt: new Date().toISOString(),
      lastActivityAt: new Date().toISOString(),
      metadata: {},
    };

    this.sessions.set(userId, session);
    sessionEvents.emit('session.created', { userId, sessionId: session.id });
    return session;
  }

  get(userId: string): Session | null {
    return this.sessions.get(userId) ?? null;
  }

  setMode(userId: string, mode: SessionMode): void {
    const session = this.sessions.get(userId);
    if (!session) return;
    const previousMode = session.mode;
    session.mode = mode;
    session.lastActivityAt = new Date().toISOString();
    sessionEvents.emit('session.mode_change', { userId, from: previousMode, to: mode });
  }

  rebind(userId: string, newDeviceId: string): void {
    const session = this.sessions.get(userId);
    if (!session) return;
    const previousDeviceId = session.boundDeviceId;
    session.boundDeviceId = newDeviceId;
    session.lastActivityAt = new Date().toISOString();
    sessionEvents.emit('session.rebound', {
      userId,
      from: previousDeviceId,
      to: newDeviceId,
    });
  }

  appendTurn(userId: string, turn: Omit<SessionTurn, 'timestamp'>): void {
    const session = this.getOrCreate(userId);
    session.history.push({
      ...turn,
      timestamp: new Date().toISOString(),
    });
    // Keep last 40 turns in memory — older ones flush to persistent storage
    if (session.history.length > 40) {
      session.history.splice(0, session.history.length - 40);
    }
    session.lastActivityAt = new Date().toISOString();
  }

  addPendingAction(userId: string, actionId: string): void {
    const session = this.getOrCreate(userId);
    if (!session.pendingActionIds.includes(actionId)) {
      session.pendingActionIds.push(actionId);
    }
  }

  resolvePendingAction(userId: string, actionId: string): void {
    const session = this.sessions.get(userId);
    if (!session) return;
    session.pendingActionIds = session.pendingActionIds.filter(id => id !== actionId);
  }

  addMission(userId: string, missionId: string): void {
    const session = this.getOrCreate(userId);
    if (!session.activeMissionIds.includes(missionId)) {
      session.activeMissionIds.push(missionId);
    }
  }

  resolveMission(userId: string, missionId: string): void {
    const session = this.sessions.get(userId);
    if (!session) return;
    session.activeMissionIds = session.activeMissionIds.filter(id => id !== missionId);
  }

  end(userId: string): void {
    this.sessions.delete(userId);
    sessionEvents.emit('session.ended', { userId });
  }
}

export const sessions = new SessionService();
