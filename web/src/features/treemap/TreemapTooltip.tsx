import { forwardRef, useImperativeHandle, useRef } from 'react';
import { formatBytes, formatCount, formatEpoch, formatPercent } from '../../lib/format';
import { ENTROPY_SCALE, NO_USER } from './columns';
import { useTreemapController } from './context';
import styles from './TreemapTooltip.module.css';

export interface TooltipHandle {
  show: (id: number, clientX: number, clientY: number) => void;
}

const STATUS_LABEL = ['clean', 'modified', 'added', 'deleted', 'encrypted'] as const;

/**
 * Hover card. Updated imperatively (textContent + transform) on every pointer
 * move, so hovering 100k cells never causes a React render.
 */
export const TreemapTooltip = forwardRef<TooltipHandle>(function TreemapTooltip(_, ref) {
  const controller = useTreemapController();
  const root = useRef<HTMLDivElement>(null);
  const kind = useRef<HTMLSpanElement>(null);
  const status = useRef<HTMLSpanElement>(null);
  const folder = useRef<HTMLSpanElement>(null);
  const name = useRef<HTMLSpanElement>(null);
  const r1k = useRef<HTMLElement>(null);
  const r1v = useRef<HTMLElement>(null);
  const r2k = useRef<HTMLElement>(null);
  const r2v = useRef<HTMLElement>(null);
  const r3k = useRef<HTMLElement>(null);
  const r3v = useRef<HTMLElement>(null);
  const r4k = useRef<HTMLElement>(null);
  const r4v = useRef<HTMLElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const barFill = useRef<HTMLDivElement>(null);
  const lastId = useRef(-1);

  useImperativeHandle(
    ref,
    () => ({
      show(id, x, y) {
        const el = root.current;
        if (!el) return;
        const cols = controller.currentColumns;
        const model = controller.model;
        if (id < 0 || !cols || !model) {
          el.classList.remove(styles.visible ?? '');
          lastId.current = -1;
          return;
        }
        if (id !== lastId.current) {
          lastId.current = id;
          const set = (r: React.RefObject<HTMLElement | null>, text: string) => {
            if (r.current) r.current.textContent = text;
          };
          const isDir = model.isDir[id] === 1;
          const st = cols.status[id] ?? 0;
          let path = controller.paths[id] ?? '';
          if (!isDir && st === 4) path += '.locked';
          const cut = path.lastIndexOf('/');
          set(folder, path.slice(0, cut + 1));
          set(name, path.slice(cut + 1) || '/');
          if (isDir) {
            const files = cols.fileCount[id] ?? 0;
            const enc = cols.encryptedCount[id] ?? 0;
            set(kind, 'Folder specimen');
            set(status, enc > 0 ? 'infected' : 'clean');
            status.current?.setAttribute('data-status', enc > 0 ? 'ENCRYPTED' : 'CLEAN');
            set(r1k, 'Size');
            set(r1v, formatBytes(cols.sums[id] ?? 0));
            set(r2k, 'Files');
            set(r2v, formatCount(files));
            set(r3k, 'Encrypted');
            set(r3v, `${formatCount(enc)} (${formatPercent(files ? enc / files : 0)})`);
            set(r4k, 'Mean entropy');
            set(r4v, `${(cols.meanEntropy[id] ?? 0).toFixed(2)} bits/byte`);
            if (barFill.current) {
              barFill.current.style.width = formatPercent((cols.meanEntropy[id] ?? 0) / 8, 1);
              barFill.current.dataset.hot = String((cols.infectedShare[id] ?? 0) > 0.5);
            }
          } else {
            const ent = (cols.entropy[id] ?? 0) / ENTROPY_SCALE;
            const by = cols.modifiedBy[id] ?? NO_USER;
            set(kind, 'File specimen');
            set(status, STATUS_LABEL[st] ?? 'clean');
            status.current?.setAttribute('data-status', st === 4 ? 'ENCRYPTED' : 'OTHER');
            set(r1k, 'Size');
            set(r1v, formatBytes(cols.size[id] ?? 0));
            set(r2k, 'Entropy');
            set(r2v, `${ent.toFixed(2)} bits/byte`);
            set(r3k, 'Modified');
            set(r3v, formatEpoch(cols.modifiedAt[id] ?? 0) + ' UTC');
            set(r4k, 'Modified by');
            set(r4v, by === NO_USER ? '—' : (controller.users[by] ?? '—'));
            if (barFill.current) {
              barFill.current.style.width = formatPercent(ent / 8, 1);
              barFill.current.dataset.hot = String(ent >= 7.9);
            }
          }
          el.classList.add(styles.visible ?? '');
        }
        const w = el.offsetWidth;
        const h = el.offsetHeight;
        const left = x + 16 + w > window.innerWidth ? x - w - 12 : x + 16;
        const top = y + 16 + h > window.innerHeight ? y - h - 12 : y + 16;
        el.style.transform = `translate3d(${String(Math.max(4, left))}px, ${String(Math.max(4, top))}px, 0)`;
      },
    }),
    [controller],
  );

  return (
    <div ref={root} className={styles.tooltip} aria-hidden="true" data-testid="treemap-tooltip">
      <div className={styles.tag}>
        <span ref={kind}>File specimen</span>
        <span ref={status} className={styles.status} />
      </div>
      <p className={styles.path}>
        <span ref={folder} />
        <span ref={name} className={styles.name} />
      </p>
      <dl className={styles.rows}>
        <dt ref={r1k} />
        <dd ref={r1v} />
        <dt ref={r2k} />
        <dd ref={r2v}>
          <span />
        </dd>
        <dt ref={r3k} />
        <dd ref={r3v} />
        <dt ref={r4k} />
        <dd ref={r4v} />
      </dl>
      <div ref={bar} className={styles.bar}>
        <div ref={barFill} className={styles.barFill} />
        <div className={styles.barMark} />
      </div>
    </div>
  );
});
