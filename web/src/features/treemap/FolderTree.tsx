import type { KeyboardEvent } from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { FixedSizeList } from 'react-window';
import type { ListChildComponentProps } from 'react-window';
import { formatCompact } from '../../lib/format';
import { useViewStore } from '../../stores/view';
import styles from './FolderTree.module.css';
import { useTreemapStatus } from './TreemapController';
import { useTreemapController } from './context';
import { ancestorsOf } from './treeModel';

interface Row {
  id: number;
  level: number;
  expandable: boolean;
  expanded: boolean;
}

const ROW_H = 26;

/**
 * Keyboard and screen-reader alternative to the canvas: the same folders as
 * an ARIA tree. Virtualised with react-window, so focus stays on the tree
 * element and the active row is announced through aria-activedescendant.
 */
export function FolderTree() {
  const controller = useTreemapController();
  const visible = useViewStore((s) => s.showFolderList);
  const zoomPath = useViewStore((s) => s.zoomPath);
  const root = zoomPath[zoomPath.length - 1] ?? 0;
  const frameSnapshotId = useTreemapStatus((s) => s.frameSnapshotId);
  const [expanded, setExpanded] = useState<ReadonlySet<number>>(() => new Set());
  const [active, setActive] = useState(0);
  const listRef = useRef<FixedSizeList>(null);

  const rows = useMemo<Row[]>(() => {
    const model = controller.model;
    if (!model || frameSnapshotId === null) return [];
    const out: Row[] = [];
    const walk = (node: number, level: number) => {
      const start = model.childStart[node] ?? 0;
      const end = model.childStart[node + 1] ?? 0;
      for (let c = start; c < end; c += 1) {
        const child = model.childList[c] ?? 0;
        if (!model.isDir[child]) continue;
        const hasSubfolders = Array.from(
          model.childList.subarray(model.childStart[child] ?? 0, model.childStart[child + 1] ?? 0),
        ).some((g) => model.isDir[g] === 1);
        const isOpen = expanded.has(child);
        out.push({ id: child, level, expandable: hasSubfolders, expanded: isOpen });
        if (isOpen) walk(child, level + 1);
      }
    };
    walk(root, 1);
    return out;
  }, [controller, root, expanded, frameSnapshotId]);

  useEffect(() => {
    listRef.current?.scrollToItem(active);
  }, [active]);

  const cols = controller.currentColumns;
  const nameOf = (id: number) => {
    const p = controller.paths[id] ?? '';
    return p.slice(p.lastIndexOf('/') + 1);
  };

  const toggle = (id: number, open?: boolean) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      const shouldOpen = open ?? !next.has(id);
      if (shouldOpen) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const zoomInto = (id: number) => {
    const model = controller.model;
    if (!model) return;
    useViewStore.getState().zoomInto(id, ancestorsOf(model, id).slice(0, -1));
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const row = rows[active];
    if (!row) return;
    switch (e.key) {
      case 'ArrowDown':
        setActive(Math.min(rows.length - 1, active + 1));
        break;
      case 'ArrowUp':
        setActive(Math.max(0, active - 1));
        break;
      case 'Home':
        setActive(0);
        break;
      case 'End':
        setActive(rows.length - 1);
        break;
      case 'ArrowRight':
        if (row.expandable && !row.expanded) toggle(row.id, true);
        else if (row.expanded) setActive(active + 1);
        break;
      case 'ArrowLeft':
        if (row.expanded) toggle(row.id, false);
        else {
          const parentIndex = rows.findIndex(
            (r) => r.id === (controller.model?.parent[row.id] ?? -1),
          );
          if (parentIndex >= 0) setActive(parentIndex);
        }
        break;
      case 'Enter':
      case ' ':
        zoomInto(row.id);
        break;
      default:
        return;
    }
    e.preventDefault();
  };

  const Item = ({ index, style }: ListChildComponentProps) => {
    const row = rows[index];
    if (!row) return null;
    const files = cols?.fileCount[row.id] ?? 0;
    const enc = cols?.encryptedCount[row.id] ?? 0;
    return (
      <div
        id={`folder-${String(row.id)}`}
        role="treeitem"
        aria-level={row.level}
        aria-expanded={row.expandable ? row.expanded : undefined}
        aria-selected={index === active}
        tabIndex={-1}
        onKeyDown={onKeyDown}
        aria-label={`${nameOf(row.id)}, ${String(files)} files, ${String(enc)} encrypted`}
        className={`${styles.row ?? ''} ${index === active ? (styles.active ?? '') : ''}`}
        style={{ ...style, paddingLeft: 8 + (row.level - 1) * 14 }}
        onClick={() => {
          setActive(index);
          if (row.expandable) toggle(row.id);
        }}
        onDoubleClick={() => zoomInto(row.id)}
      >
        <span className={styles.label}>
          <span className={styles.twisty} aria-hidden="true">
            {row.expandable ? (row.expanded ? '▾' : '▸') : ''}
          </span>
          {nameOf(row.id)}
        </span>
        <span className={styles.num}>{formatCompact(files)}</span>
        <span className={`${styles.num ?? ''} ${enc > 0 ? (styles.infected ?? '') : ''}`}>
          {enc > 0 ? formatCompact(enc) : '—'}
        </span>
      </div>
    );
  };

  return (
    <div
      className={`${styles.drawer ?? ''} ${visible ? '' : (styles.hidden ?? '')}`}
      data-testid="folder-tree"
    >
      <div className={styles.head}>
        <h3 className={styles.title}>Folder register</h3>
        <span className={styles.hint}>↑↓ move · → open · Enter zoom</span>
      </div>
      <div
        className={styles.tree}
        role="tree"
        aria-label="Folders"
        tabIndex={0}
        aria-activedescendant={rows[active] ? `folder-${String(rows[active].id)}` : undefined}
        onKeyDown={onKeyDown}
      >
        <FixedSizeList
          ref={listRef}
          height={Math.max(200, Math.min(rows.length * ROW_H, 600))}
          width="100%"
          itemCount={rows.length}
          itemSize={ROW_H}
          overscanCount={8}
        >
          {Item}
        </FixedSizeList>
      </div>
    </div>
  );
}
