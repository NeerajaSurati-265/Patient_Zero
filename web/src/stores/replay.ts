import { create } from 'zustand';

export type ReplaySpeed = 0.5 | 1 | 2;

export interface ReplayState {
  active: boolean;
  playing: boolean;
  speed: ReplaySpeed;
  start: () => void;
  stop: () => void;
  setPlaying: (playing: boolean) => void;
  setSpeed: (speed: ReplaySpeed) => void;
}

export const useReplayStore = create<ReplayState>()((set) => ({
  active: false,
  playing: false,
  speed: 1,
  start: () => set({ active: true, playing: true }),
  stop: () => set({ active: false, playing: false }),
  setPlaying: (playing) => set({ playing }),
  setSpeed: (speed) => set({ speed }),
}));
