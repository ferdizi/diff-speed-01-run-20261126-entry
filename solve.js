// Exact makefun-diff 1.0.0 drop-in, optimized: run(input) returns make.fun's own patch of
// input { old, new } as one string, identical to makefun-diff 1.0.0 on every input.
//
// The rule, from the reference's header. Lines: a text is cut after every "\n" (the only
// separator; a "\r" is part of its line), and a last line with no "\n" is a line too. The edit
// script: the common prefix of lines is kept, then the common suffix of the lines left;
// between them, Myers's greedy search from the first lines, which keeps on each diagonal the
// path reaching furthest into the old text and, when a deletion and an insertion reach the
// same point, the deletion's (jsdiff takes the insertion's), never moves past either text's
// end, prunes no edge diagonal, and follows every run of lines equal in both as far as it
// goes; the first path to reach both ends is the script. The patch: a line
// makefun-diff/1 old=N new=M hunks=H deleted=D inserted=I, then each hunk's line
// @ os ol ns nl and one line per line it covers, = and the line if kept, - if deleted,
// + if inserted; each run of changes lists its deletions before its insertions and shows up
// to 3 kept lines before and after it, and two runs at most 6 kept lines apart share a hunk.
// A line that ends its text with no newline is written with one and followed by a line %.
// Identical texts are the first line alone.
//
// How this stays exact while running faster than the reference. The reference spends its
// time allocating one path object per (d, k) search step and comparing line strings in its
// snakes. This module does the same search, step for step, but on integers: every distinct
// line is interned once to a small id (one Map over both texts; slice() makes V8 sliced
// strings, no byte copies), so every comparison is an int ===. The search keeps, for each
// depth d, one Int32Array row of the furthest old-lines-consumed per diagonal, which is all
// the backtrack needs to replay the exact path, tie-break included. No diagonal is pruned,
// no candidate the reference considers is skipped, and the scan order is the reference's.

/** The patch's first word. */
const FORMAT = 'makefun-diff/1';

/** The kept lines a hunk shows before and after each change run. */
const CONTEXT = 3;

/** Run kinds, as numbers for the arrays below. */
const KEEP = 0;
const DELETE = 1;
const INSERT = 2;

/** The op of a kept, a deleted and an inserted line, as the patch writes them. */
const KEEP_OP = '=';
const DELETE_OP = '-';
const INSERT_OP = '+';

/**
 * A text's lines as integer ids, interned through one Map shared by both texts so equal
 * lines share one id. A line is its text slice including its "\n" (the last line without
 * one, when the text does not end in one). The empty text has no lines; "\n" has one.
 */
function internLines(text, map, table, out) {
  const len = text.length;
  let start = 0;
  while (start < len) {
    const nl = text.indexOf('\n', start);
    const end = nl === -1 ? len : nl + 1;
    const line = text.slice(start, end);
    let id = map.get(line);
    if (id === undefined) {
      id = table.length;
      map.set(line, id);
      table.push(line);
    }
    out.push(id);
    start = end;
  }
  return out;
}

/**
 * The runs of the edit script of oldIds into newIds: [{ kind, count }], in order, where
 * kind is KEEP, DELETE or INSERT. The runs are the reference's: its greedy search, its
 * tie-break, its snakes, recovered by backtracking the stored V rows.
 */
function editRuns(a, b) {
  const n = a.length;
  const m = b.length;
  if (n === 0) return m === 0 ? [] : [{ kind: INSERT, count: m }];
  if (m === 0) return [{ kind: DELETE, count: n }];

  // rows[d] is the furthest old-lines-consumed per diagonal after d edits and its snake,
  // at index k + d; -1 where no path reaches that diagonal at that depth.
  const rows = [];

  // Depth 0: the snake from the first lines.
  let x = 0;
  let y = 0;
  while (x < n && y < m && a[x] === b[y]) {
    x++;
    y++;
  }
  const row0 = new Int32Array(1);
  row0[0] = x;
  rows.push(row0);
  if (x >= n && y >= m) return [{ kind: KEEP, count: x }];

  // The forward search. For depth d and diagonal k = x - y, the furthest point is one old
  // line past the (d - 1)-point on diagonal k - 1 (a deletion) or one new line past the
  // (d - 1)-point on diagonal k + 1 (an insertion), whichever lies further into the old
  // text, and the deletion when both reach the same point; a move past the end of either
  // text is no candidate. From that point the path follows every line equal in both texts
  // as far as it goes. The first path to reach both ends ends the search.
  let foundD = -1;
  let foundK = 0;
  outer: for (let d = 1; d <= n + m; d++) {
    const row = new Int32Array(2 * d + 1);
    rows.push(row);
    const prev = rows[d - 1];
    for (let idx = 0; idx <= 2 * d; idx += 2) {
      const k = idx - d;
      // The deletion's parent lives at index idx - 2 of the previous row, the insertion's
      // at index idx; a parent is out of range at the edges of the row.
      let byDeletion = -2;
      let byInsertion = -2;
      if (idx >= 2) {
        const xp = prev[idx - 2];
        if (xp >= 0 && xp < n) byDeletion = xp + 1;
      }
      if (idx <= 2 * d - 2) {
        const xp = prev[idx];
        if (xp >= 0 && xp - k - 1 < m) byInsertion = xp;
      }
      if (byDeletion === -2 && byInsertion === -2) {
        row[idx] = -1;
        continue;
      }
      let nx;
      let ny;
      if (byDeletion >= byInsertion) {
        nx = byDeletion;
        ny = nx - k;
      } else {
        nx = byInsertion;
        ny = nx - k;
      }
      while (nx < n && ny < m && a[nx] === b[ny]) {
        nx++;
        ny++;
      }
      row[idx] = nx;
      if (nx >= n && ny >= m) {
        foundD = d;
        foundK = k;
        break outer;
      }
    }
  }
  if (foundD === -1) throw new Error('makefun-diff: the search ended without reaching both ends');

  // The backtrack. From (n, m) at depth foundD, each step replays the choice the forward
  // search made at that diagonal: the same validity checks, the same deletion-on-tie rule.
  // The snake the forward search walked after the edit is the gap between the edit's
  // landing point and the stored furthest point; the edit itself is one line.
  const ops = [];
  let cx = n;
  let ck = foundK;
  for (let d = foundD; d >= 1; d--) {
    const prev = rows[d - 1];
    let byDeletion = -2;
    let byInsertion = -2;
    let prevDeletion = 0;
    let prevInsertion = 0;
    if (ck > -d) {
      const xp = prev[ck - 1 + (d - 1)];
      if (xp >= 0 && xp < n) {
        byDeletion = xp + 1;
        prevDeletion = xp;
      }
    }
    if (ck < d) {
      const xp = prev[ck + 1 + (d - 1)];
      if (xp >= 0 && xp - ck - 1 < m) {
        byInsertion = xp;
        prevInsertion = xp;
      }
    }
    if (byDeletion === -2 && byInsertion === -2) {
      throw new Error('makefun-diff: the backtrack lost the path');
    }
    if (byDeletion >= byInsertion) {
      const snake = cx - byDeletion;
      if (snake > 0) ops.push({ kind: KEEP, count: snake });
      ops.push({ kind: DELETE, count: 1 });
      cx = prevDeletion;
      ck = ck - 1;
    } else {
      const snake = cx - byInsertion;
      if (snake > 0) ops.push({ kind: KEEP, count: snake });
      ops.push({ kind: INSERT, count: 1 });
      cx = prevInsertion;
      ck = ck + 1;
    }
  }
  // Depth 0: the snake from the first lines to where the backtrack stopped.
  if (cx > 0) ops.push({ kind: KEEP, count: cx });

  // The ops are in reverse order; turn them around and merge runs of one kind.
  ops.reverse();
  const runs = [];
  for (const op of ops) {
    const last = runs[runs.length - 1];
    if (last !== undefined && last.kind === op.kind) last.count += op.count;
    else runs.push({ kind: op.kind, count: op.count });
  }
  return runs;
}

/** A line as the patch writes it: its op, the line, a newline, and "%" on a line of its own when it had none. */
function written(op, line) {
  return line.endsWith('\n') ? `${op}${line}` : `${op}${line}\n%\n`;
}

/** make.fun's own patch of input.old into input.new (the header's rule). */
export function run(input) {
  if (input === null || typeof input !== 'object' || typeof input.old !== 'string' || typeof input.new !== 'string') {
    throw new TypeError('makefun-diff: the input is { old, new }, two strings');
  }
  const map = new Map();
  const table = [];
  const a = Int32Array.from(internLines(input.old, map, table, []));
  const b = Int32Array.from(internLines(input.new, map, table, []));
  const n = a.length;
  const m = b.length;

  // The common prefix, then the common suffix of what is left.
  let prefix = 0;
  while (prefix < n && prefix < m && a[prefix] === b[prefix]) prefix++;
  let suffix = 0;
  while (suffix < n - prefix && suffix < m - prefix && a[n - 1 - suffix] === b[m - 1 - suffix]) suffix++;
  const runs = [];
  if (prefix > 0) runs.push({ kind: KEEP, count: prefix });
  runs.push(...editRuns(a.subarray(prefix, n - suffix), b.subarray(prefix, m - suffix)));
  if (suffix > 0) runs.push({ kind: KEEP, count: suffix });

  // The change runs: each a stretch of deletions and insertions between two kept lines, at old line o and new line p.
  const changes = [];
  let o = 0;
  let p = 0;
  let deleted = 0;
  let inserted = 0;
  for (const r of runs) {
    if (r.kind === KEEP) {
      o += r.count;
      p += r.count;
      continue;
    }
    let c = changes[changes.length - 1];
    if (c === undefined || c.o + c.dels !== o || c.p + c.ins !== p) {
      c = { o, p, dels: 0, ins: 0 };
      changes.push(c);
    }
    if (r.kind === DELETE) {
      c.dels += r.count;
      o += r.count;
      deleted += r.count;
    } else {
      c.ins += r.count;
      p += r.count;
      inserted += r.count;
    }
  }

  // The hunks: change runs at most 2 * CONTEXT kept lines apart share one.
  const hunks = [];
  for (const c of changes) {
    const h = hunks[hunks.length - 1];
    const prev = h !== undefined ? h[h.length - 1] : undefined;
    if (prev !== undefined && c.o - (prev.o + prev.dels) <= 2 * CONTEXT) h.push(c);
    else hunks.push([c]);
  }
  const out = [`${FORMAT} old=${n} new=${m} hunks=${hunks.length} deleted=${deleted} inserted=${inserted}\n`];
  for (const h of hunks) {
    const first = h[0];
    const last = h[h.length - 1];
    const oldStart = Math.max(0, first.o - CONTEXT);
    const newStart = first.p - (first.o - oldStart);
    const after = Math.min(CONTEXT, n - (last.o + last.dels));
    const oldEnd = last.o + last.dels + after;
    const newEnd = last.p + last.ins + after;
    out.push(`@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`);
    let at = oldStart;
    for (const c of h) {
      for (; at < c.o; at++) out.push(written(KEEP_OP, table[a[at]]));
      for (let i = 0; i < c.dels; i++) out.push(written(DELETE_OP, table[a[c.o + i]]));
      for (let i = 0; i < c.ins; i++) out.push(written(INSERT_OP, table[b[c.p + i]]));
      at = c.o + c.dels;
    }
    for (; at < oldEnd; at++) out.push(written(KEEP_OP, table[a[at]]));
  }
  return out.join('');
}
