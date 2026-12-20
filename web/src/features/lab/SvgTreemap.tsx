import { useEffect, useMemo } from 'react';
import { decodeBlob } from '../treemap/columns';
import type { TreeBlobPayload } from '../treemap/columns';
import { layoutTreemap } from '../treemap/layout';
import { leafBucket } from '../treemap/palette';
import type { TreeModel } from '../treemap/treeModel';

export interface SvgSource {
  model: TreeModel;
  extGroup: Uint8Array;
  fills: string[];
  blobs: Map<number, TreeBlobPayload>;
}

interface Props {
  source: SvgSource;
  snapshotId: number;
  width: number;
  height: number;
  onPainted: (snapshotId: number) => void;
}

/**
 * The naive baseline: decode and lay out on the main thread during render,
 * then let React create one <rect> per visible file. Kept for the lab only.
 */
export function SvgTreemap({ source, snapshotId, width, height, onPainted }: Props) {
  const rects = useMemo(() => {
    const blob = source.blobs.get(snapshotId);
    if (!blob) return [];
    const cols = decodeBlob(source.model, blob);
    const layout = layoutTreemap(source.model, cols.sums, 0, width, height);
    const out: { id: number; x: number; y: number; w: number; h: number; fill: string }[] = [];
    const { model } = source;
    for (let i = 0; i < model.count; i += 1) {
      if (model.isDir[i]) continue;
      const w = layout[i * 4 + 2] ?? 0;
      const h = layout[i * 4 + 3] ?? 0;
      if (w <= 0 || h <= 0) continue;
      const bucket = leafBucket(
        'change',
        cols.status[i] ?? 0,
        cols.entropy[i] ?? 0,
        source.extGroup[i] ?? 1,
      );
      out.push({
        id: i,
        x: layout[i * 4] ?? 0,
        y: layout[i * 4 + 1] ?? 0,
        w,
        h,
        fill: source.fills[bucket] ?? 'currentColor',
      });
    }
    return out;
  }, [source, snapshotId, width, height]);

  useEffect(() => {
    onPainted(snapshotId);
  }, [rects, snapshotId, onPainted]);

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${String(width)} ${String(height)}`}
      role="img"
      aria-label={`SVG treemap, ${String(rects.length)} rectangles`}
      data-testid="lab-svg"
    >
      {rects.map((r) => (
        <rect key={r.id} x={r.x} y={r.y} width={r.w} height={r.h} fill={r.fill} />
      ))}
    </svg>
  );
}
