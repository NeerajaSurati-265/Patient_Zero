import { create } from 'zustand';

export type ColourMode = 'change' | 'entropy' | 'infection';
export type Theme = 'light' | 'dark';
export type CaseTab = 'summary' | 'patient-zero' | 'restore' | 'diff';
export type MainView = 'map' | 'blast';

export interface ViewState {
  colourMode: ColourMode;
  zoomPath: number[];
  theme: Theme;
  hoveredIndex: number | null;
  showFolderList: boolean;
  activeTab: CaseTab;
  mainView: MainView;
  setColourMode: (mode: ColourMode) => void;
  zoomInto: (nodeId: number, ancestors: number[]) => void;
  zoomOut: () => void;
  zoomToLevel: (index: number) => void;
  setHovered: (index: number | null) => void;
  toggleTheme: () => void;
  setTheme: (theme: Theme) => void;
  toggleFolderList: () => void;
  setActiveTab: (tab: CaseTab) => void;
  setMainView: (view: MainView) => void;
}

function initialTheme(): Theme {
  if (typeof document === 'undefined') return 'light';
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem('pz-theme', theme);
  } catch {
    /* private mode: theme just isn't remembered */
  }
}

/** zoomPath holds node ids from the root (0) to the current zoom root, inclusive. */
export const useViewStore = create<ViewState>()((set, get) => ({
  colourMode: 'change',
  zoomPath: [0],
  theme: initialTheme(),
  hoveredIndex: null,
  showFolderList: false,
  activeTab: 'summary',
  mainView: 'map',
  setColourMode: (colourMode) => set({ colourMode }),
  zoomInto: (nodeId, ancestors) => set({ zoomPath: [...ancestors, nodeId] }),
  zoomOut: () => {
    const path = get().zoomPath;
    if (path.length > 1) set({ zoomPath: path.slice(0, -1) });
  },
  zoomToLevel: (index) => set((s) => ({ zoomPath: s.zoomPath.slice(0, Math.max(1, index + 1)) })),
  setHovered: (hoveredIndex) => set({ hoveredIndex }),
  toggleTheme: () => get().setTheme(get().theme === 'light' ? 'dark' : 'light'),
  setTheme: (theme) => {
    applyTheme(theme);
    set({ theme });
  },
  toggleFolderList: () => set((s) => ({ showFolderList: !s.showFolderList })),
  setActiveTab: (activeTab) => set({ activeTab }),
  setMainView: (mainView) => set({ mainView }),
}));
