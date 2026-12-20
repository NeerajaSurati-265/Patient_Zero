import { bytesToBase64 } from '../lib/base64';
import type { TreeBlobPayload } from '../features/treemap/columns';
import { buildTreeModel } from '../features/treemap/treeModel';
import type { TreeModel } from '../features/treemap/treeModel';

/** Deterministic pseudo-random numbers for tests (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface RandomTree {
  model: TreeModel;
  parent: Int32Array;
  isDir: Uint8Array;
  size: Float32Array;
  paths: string[];
}

/** A random DFS-ordered tree: folders nest up to `maxDepth`, files hang off folders. */
export function randomTree(nFolders: number, nFiles: number, seed = 1, maxDepth = 5): RandomTree {
  const r = rng(seed);
  interface Node {
    children: Node[];
    dir: boolean;
    size: number;
    depth: number;
    name: string;
  }
  const root: Node = { children: [], dir: true, size: 0, depth: 0, name: '' };
  const folders: Node[] = [root];
  for (let i = 0; i < nFolders; i += 1) {
    const candidates = folders.filter((f) => f.depth < maxDepth);
    const p = candidates[Math.floor(r() * candidates.length)] ?? root;
    const f: Node = { children: [], dir: true, size: 0, depth: p.depth + 1, name: `d${String(i)}` };
    p.children.push(f);
    folders.push(f);
  }
  for (let i = 0; i < nFiles; i += 1) {
    const p = folders[Math.floor(r() * folders.length)] ?? root;
    p.children.push({
      children: [],
      dir: false,
      size: Math.round(Math.exp(r() * 8) * 100),
      depth: p.depth + 1,
      name: `f${String(i)}.txt`,
    });
  }
  const parent: number[] = [];
  const isDir: number[] = [];
  const size: number[] = [];
  const paths: string[] = [];
  const emit = (n: Node, p: number, path: string) => {
    const id = parent.length;
    parent.push(p);
    isDir.push(n.dir ? 1 : 0);
    size.push(n.dir ? 0 : n.size);
    paths.push(path || '/');
    for (const c of n.children) emit(c, id, `${path}/${c.name}`);
  };
  emit(root, -1, '');
  const parentArr = Int32Array.from(parent);
  const isDirArr = Uint8Array.from(isDir);
  return {
    model: buildTreeModel(parentArr, isDirArr),
    parent: parentArr,
    isDir: isDirArr,
    size: Float32Array.from(size),
    paths,
  };
}

function b64(arr: ArrayBufferView): string {
  return bytesToBase64(new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength));
}

export function blobFor(
  tree: RandomTree,
  snapshotId: number,
  status: Uint8Array = new Uint8Array(tree.model.count),
): TreeBlobPayload {
  const n = tree.model.count;
  const entropy = new Uint8Array(n).fill(5 * 32);
  status.forEach((s, i) => {
    if (s === 4) entropy[i] = 255;
  });
  return {
    snapshotId: String(snapshotId),
    count: n,
    size: b64(tree.size),
    entropy: b64(entropy),
    status: b64(status),
    modifiedAt: b64(new Uint32Array(n).fill(1796011927)),
    modifiedBy: b64(new Uint8Array(n).fill(1)),
  };
}
