import { create } from 'zustand';
import type { Signal, Stats } from '../types';

interface SignalState {
  signals: Signal[];
  stats: Stats;
  connected: boolean;
  mode: 'demo' | 'live';

  addSignal: (signal: Signal) => void;
  updateStats: (stats: Partial<Stats>) => void;
  setConnected: (connected: boolean) => void;
  setMode: (mode: 'demo' | 'live') => void;
  reset: () => void;
}

export const useSignalStore = create<SignalState>((set) => ({
  signals: [],
  stats: { auto: 0, review: 0, insights: 0, saved: 0 },
  connected: false,
  mode: 'demo',

  addSignal: (signal) =>
    set((state) => ({ signals: [...state.signals, signal] })),

  updateStats: (newStats) =>
    set((state) => ({
      stats: {
        auto: state.stats.auto + (newStats.auto || 0),
        review: state.stats.review + (newStats.review || 0),
        insights: state.stats.insights + (newStats.insights || 0),
        saved: Math.round((state.stats.saved + (newStats.saved || 0)) * 100) / 100,
      },
    })),

  setConnected: (connected) => set({ connected }),
  setMode: (mode) => set({ mode }),
  reset: () => set({ signals: [], stats: { auto: 0, review: 0, insights: 0, saved: 0 } }),
}));
