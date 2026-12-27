export type MetadataPatch = Record<string, unknown>;

export interface MergeMetadataOptions {
  /** 更新者名（指定時は generated.by / generated.at または updated_at を自動更新） */
  actor?: string;
  /** 更新日時 ISO 文字列（テスト容易化のため注入可能） */
  nowIso?: string;
  /** updated_at / generated を自動更新するか（既定: true） */
  touchTimestamp?: boolean;
}

export interface PinnedCheckOptions {
  /** pinned: true への明示的な上書きを許可するか（既定: false） */
  allowPinnedOverride?: boolean;
}

export interface PinnedCheckResult {
  blocked: boolean;
  reasons: string[];
}

const DEEP_MERGE_OBJECT_KEYS = new Set(['place', 'time', 'fields', 'canon', 'profile', 'generated']);

const CANON_PROTECTED_KEYS = new Set([
  'id',
  'lemma',
  'reading',
  'category',
  'world',
  'place',
  'time',
  'fields',
  'relations',
  'profile',
  'canon',
]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function deepClone<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => deepClone(item)) as unknown as T;
  }
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = deepClone(v);
    }
    return out as T;
  }
  return value;
}

function mergeNestedRecord(
  base: Record<string, unknown>,
  patch: Record<string, unknown>,
): Record<string, unknown> {
  const next: Record<string, unknown> = deepClone(base);
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue;
    if (value === null) {
      delete next[key];
      continue;
    }
    if (isPlainObject(value) && isPlainObject(next[key])) {
      next[key] = mergeNestedRecord(next[key] as Record<string, unknown>, value);
    } else {
      next[key] = deepClone(value);
    }
  }
  return next;
}

/**
 * 未知キーを保持しながら、frontmatter へ部分パッチを安全に適用する
 * - null 指定のキーは削除（ただし time.to や relations[].valid.to 等の内部 null は必要に応じて保持）
 * - place / time / fields / canon / profile / generated はネストマージを行う
 */
export function mergeMetadataPatch(
  baseMetadata: Record<string, unknown>,
  patch: MetadataPatch,
  options: MergeMetadataOptions = {},
): Record<string, unknown> {
  const next: Record<string, unknown> = deepClone(baseMetadata);

  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue;
    if (value === null) {
      delete next[key];
      continue;
    }
    if (DEEP_MERGE_OBJECT_KEYS.has(key) && isPlainObject(value)) {
      const existing = isPlainObject(next[key]) ? (next[key] as Record<string, unknown>) : {};
      // time.to: null は「現在も存在」を表すため time 内部の null はそのまま残す
      if (key === 'time') {
        next[key] = { ...deepClone(existing), ...deepClone(value) };
      } else {
        next[key] = mergeNestedRecord(existing, value);
      }
    } else {
      next[key] = deepClone(value);
    }
  }

  if (options.touchTimestamp !== false) {
    const nowIso = options.nowIso ?? new Date().toISOString();
    const today = nowIso.slice(0, 10);
    if (isPlainObject(next.generated)) {
      next.generated = {
        ...next.generated,
        ...(options.actor ? { by: options.actor } : {}),
        at: nowIso,
      };
    } else if (options.actor) {
      next.generated = { by: options.actor, at: nowIso };
    } else {
      next.updated_at = today;
    }
  }

  return next;
}

/**
 * canon.pinned / place.geo.pinned に対する保護違反をチェックする
 */
export function checkPinnedProtection(
  currentMetadata: Record<string, unknown>,
  patch: MetadataPatch,
  options: PinnedCheckOptions = {},
): PinnedCheckResult {
  if (options.allowPinnedOverride) {
    return { blocked: false, reasons: [] };
  }

  const reasons: string[] = [];
  const canon = isPlainObject(currentMetadata.canon) ? currentMetadata.canon : null;
  const isCanonPinned = canon?.pinned === true;

  if (isCanonPinned) {
    const touchedProtected = Object.keys(patch).filter((k) => CANON_PROTECTED_KEYS.has(k));
    if (touchedProtected.length > 0) {
      reasons.push(
        `canon.pinned が有効なため、保護対象フィールド（${touchedProtected.join(', ')}）の自動変更はブロックされました`,
      );
    }
  }

  const place = isPlainObject(currentMetadata.place) ? currentMetadata.place : null;
  const geo = place && isPlainObject(place.geo) ? place.geo : null;
  const isGeoPinned = geo?.pinned === true;

  if (isGeoPinned && isPlainObject(patch.place) && patch.place.geo !== undefined) {
    const nextGeo = patch.place.geo;
    if (nextGeo === null) {
      reasons.push('place.geo.pinned が有効なため、地図座標の削除はブロックされました');
    } else if (isPlainObject(nextGeo)) {
      const latChanged = nextGeo.lat !== undefined && nextGeo.lat !== geo?.lat;
      const lngChanged = nextGeo.lng !== undefined && nextGeo.lng !== geo?.lng;
      if (latChanged || lngChanged) {
        reasons.push('place.geo.pinned が有効なため、地図座標の自動移動はブロックされました');
      }
    }
  }

  return {
    blocked: reasons.length > 0,
    reasons,
  };
}
