import '@testing-library/jest-dom/vitest';

// jsdom has no canvas; components that would draw get a null context instead of a warning.
HTMLCanvasElement.prototype.getContext = (() =>
  null) as typeof HTMLCanvasElement.prototype.getContext;
