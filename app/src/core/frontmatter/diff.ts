export interface MetadataDiffItem {
  /** ドット区切りのフィールドパス（例: "place.geo.lat", "canon.pinned"） */
  path: string;
  kind: 'added' | 'modified' | 'removed';
  before?: unknown;
  after?: unknown;
}

export interface BodyDiffHunk {
  kind: 'context' | 'added' | 'removed';
  lineNumberBefore?: number;
  lineNumberAfter?: number;
  text: string;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isDeepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    return a.every((item, idx) => isDeepEqual(item, b[idx]));
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    const keysA = Object.keys(a);
    const keysB = Object.keys(b);
    if (keysA.length !== keysB.length) return false;
    return keysA.every((k) => Object.prototype.hasOwnProperty.call(b, k) && isDeepEqual(a[k], b[k]));
  }
  return false;
}

function collectMetadataDiffs(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  prefix: string,
  out: MetadataDiffItem[],
): void {
  const keys = Array.from(new Set([...Object.keys(before), ...Object.keys(after)])).sort();
  for (const key of keys) {
    const path = prefix ? `${prefix}.${key}` : key;
    const hasBefore = Object.prototype.hasOwnProperty.call(before, key) && before[key] !== undefined;
    const hasAfter = Object.prototype.hasOwnProperty.call(after, key) && after[key] !== undefined;

    if (!hasBefore && hasAfter) {
      out.push({ path, kind: 'added', after: after[key] });
      continue;
    }
    if (hasBefore && !hasAfter) {
      out.push({ path, kind: 'removed', before: before[key] });
      continue;
    }

    const valBefore = before[key];
    const valAfter = after[key];
    if (isDeepEqual(valBefore, valAfter)) continue;

    if (isPlainObject(valBefore) && isPlainObject(valAfter)) {
      collectMetadataDiffs(valBefore, valAfter, path, out);
    } else {
      out.push({ path, kind: 'modified', before: valBefore, after: valAfter });
    }
  }
}

/**
 * 2 つの frontmatter オブジェクト間の構造化差分を算出する
 */
export function diffMetadata(
  before: Record<string, unknown> | null | undefined,
  after: Record<string, unknown> | null | undefined,
): MetadataDiffItem[] {
  const out: MetadataDiffItem[] = [];
  collectMetadataDiffs(before ?? {}, after ?? {}, '', out);
  return out;
}

/**
 * 本文（Markdown）の行単位差分（LCS ベース）を算出する
 * - 変更が無い場合は空配列を返す
 */
export function diffBodyLines(before: string, after: string): BodyDiffHunk[] {
  const normBefore = before.replace(/\r\n/g, '\n');
  const normAfter = after.replace(/\r\n/g, '\n');
  if (normBefore === normAfter) return [];

  const a = normBefore === '' ? [] : normBefore.split('\n');
  const b = normAfter === '' ? [] : normAfter.split('\n');

  // 長大テキストでのメモリ爆発を防ぐフォールバック（行数積が 250,000 超の場合）
  if (a.length * b.length > 250_000) {
    const hunks: BodyDiffHunk[] = [];
    a.forEach((line, idx) => hunks.push({ kind: 'removed', lineNumberBefore: idx + 1, text: line }));
    b.forEach((line, idx) => hunks.push({ kind: 'added', lineNumberAfter: idx + 1, text: line }));
    return hunks;
  }

  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));

  for (let i = m - 1; i >= 0; i -= 1) {
    for (let j = n - 1; j >= 0; j -= 1) {
      if (a[i] === b[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const result: BodyDiffHunk[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      result.push({
        kind: 'context',
        lineNumberBefore: i + 1,
        lineNumberAfter: j + 1,
        text: a[i],
      });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      result.push({ kind: 'removed', lineNumberBefore: i + 1, text: a[i] });
      i += 1;
    } else {
      result.push({ kind: 'added', lineNumberAfter: j + 1, text: b[j] });
      j += 1;
    }
  }
  while (i < m) {
    result.push({ kind: 'removed', lineNumberBefore: i + 1, text: a[i] });
    i += 1;
  }
  while (j < n) {
    result.push({ kind: 'added', lineNumberAfter: j + 1, text: b[j] });
    j += 1;
  }

  return result;
}
