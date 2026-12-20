/**
 * Static tree structure built from the columnar `treeStructure` payload.
 *
 * Nodes arrive in depth-first order, so a node's subtree is the contiguous id
 * range [id, subtreeEnd[id]). Children are stored in CSR form
 * (childStart/childList), like a sparse-matrix row index.
 */
export interface TreeModel {
  count: number;
  parent: Int32Array;
  isDir: Uint8Array;
  depth: Uint8Array;
  subtreeEnd: Int32Array;
  childStart: Int32Array;
  childList: Int32Array;
}

export function buildTreeModel(parent: Int32Array, isDir: Uint8Array): TreeModel {
  const count = parent.length;
  const depth = new Uint8Array(count);
  const subtreeEnd = new Int32Array(count);
  const childCount = new Int32Array(count + 1);

  for (let i = 1; i < count; i += 1) {
    const p = parent[i] ?? 0;
    depth[i] = (depth[p] ?? 0) + 1;
    childCount[p] = (childCount[p] ?? 0) + 1;
  }

  const childStart = new Int32Array(count + 1);
  for (let i = 0; i < count; i += 1) {
    childStart[i + 1] = (childStart[i] ?? 0) + (childCount[i] ?? 0);
  }
  const childList = new Int32Array(Math.max(0, count - 1));
  const cursor = childStart.slice(0, count);
  for (let i = 1; i < count; i += 1) {
    const p = parent[i] ?? 0;
    const slot = cursor[p] ?? 0;
    childList[slot] = i;
    cursor[p] = slot + 1;
  }

  for (let i = 0; i < count; i += 1) subtreeEnd[i] = i + 1;
  for (let i = count - 1; i > 0; i -= 1) {
    const p = parent[i] ?? 0;
    const end = subtreeEnd[i] ?? 0;
    if (end > (subtreeEnd[p] ?? 0)) subtreeEnd[p] = end;
  }

  return { count, parent, isDir, depth, subtreeEnd, childStart, childList };
}

/** Ancestor chain from the root to `node`, inclusive: [0, …, node]. */
export function ancestorsOf(model: TreeModel, node: number): number[] {
  const chain: number[] = [];
  let cur = node;
  while (cur >= 0) {
    chain.push(cur);
    cur = model.parent[cur] ?? -1;
  }
  return chain.reverse();
}

export function isAncestor(model: TreeModel, ancestor: number, node: number): boolean {
  return node >= ancestor && node < (model.subtreeEnd[ancestor] ?? ancestor);
}

/** Sum file sizes up the tree. Children always have larger ids than parents. */
export function subtreeSums(model: TreeModel, size: Float32Array): Float64Array {
  const sums = new Float64Array(model.count);
  for (let i = 0; i < model.count; i += 1) {
    if (!model.isDir[i]) sums[i] = size[i] ?? 0;
  }
  for (let i = model.count - 1; i > 0; i -= 1) {
    const p = model.parent[i] ?? 0;
    sums[p] = (sums[p] ?? 0) + (sums[i] ?? 0);
  }
  return sums;
}

/**
 * Fix each folder's child order once (largest first, by the first snapshot's
 * sizes). Reusing it for every snapshot keeps cells from jumping around while
 * scrubbing; squarify only needs the order to be roughly descending.
 */
export function sortChildrenBySize(model: TreeModel, sums: Float64Array): void {
  const { childStart, childList, count } = model;
  for (let p = 0; p < count; p += 1) {
    const start = childStart[p] ?? 0;
    const end = childStart[p + 1] ?? 0;
    if (end - start < 2) continue;
    const slice = Array.from(childList.subarray(start, end));
    slice.sort((a, b) => (sums[b] ?? 0) - (sums[a] ?? 0) || a - b);
    childList.set(slice, start);
  }
}
