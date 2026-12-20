import { useViewStore } from './view';

describe('useViewStore', () => {
  beforeEach(() => useViewStore.setState({ zoomPath: [0], colourMode: 'change' }));

  it('zooms in along an ancestor chain and back out', () => {
    const s = useViewStore.getState();
    s.zoomInto(42, [0, 7]);
    expect(useViewStore.getState().zoomPath).toEqual([0, 7, 42]);
    s.zoomOut();
    expect(useViewStore.getState().zoomPath).toEqual([0, 7]);
    s.zoomToLevel(0);
    expect(useViewStore.getState().zoomPath).toEqual([0]);
    s.zoomOut();
    expect(useViewStore.getState().zoomPath).toEqual([0]);
  });

  it('toggles the theme and writes it to the document', () => {
    useViewStore.getState().setTheme('light');
    useViewStore.getState().toggleTheme();
    expect(useViewStore.getState().theme).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    useViewStore.getState().toggleTheme();
    expect(document.documentElement.dataset.theme).toBe('light');
  });

  it('changes colour mode without touching zoom', () => {
    useViewStore.getState().zoomInto(5, [0]);
    useViewStore.getState().setColourMode('entropy');
    expect(useViewStore.getState()).toMatchObject({ colourMode: 'entropy', zoomPath: [0, 5] });
  });
});
