import { createContext, useContext } from 'react';
import type { TreemapController } from './TreemapController';

export const TreemapContext = createContext<TreemapController | null>(null);

export function useTreemapController(): TreemapController {
  const c = useContext(TreemapContext);
  if (!c) throw new Error('useTreemapController must be used inside <TreemapProvider>');
  return c;
}
