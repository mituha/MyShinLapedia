export interface RecentProjectItem {
  name: string;
  path: string;
}

export const MAX_RECENT_PROJECTS = 10;

export function normalizeProjectPath(path: string): string {
  return path.trim().replace(/[\\/]+$/, '').replace(/\\/g, '/').toLowerCase();
}

export function isSameProjectPath(a: string, b: string): boolean {
  return normalizeProjectPath(a) === normalizeProjectPath(b);
}

export function extractProjectFolderName(path: string): string {
  const parts = path.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] || 'Untitled';
}

/**
 * 最近使ったプロジェクト履歴に先頭追加し、重複排除・上限トリミングを行う
 */
export function upsertRecentProject(
  current: RecentProjectItem[],
  item: RecentProjectItem,
  maxItems = MAX_RECENT_PROJECTS,
): RecentProjectItem[] {
  const filtered = current.filter((p) => !isSameProjectPath(p.path, item.path));
  return [{ name: item.name, path: item.path }, ...filtered].slice(0, maxItems);
}

/**
 * 履歴から指定パスを除外する
 */
export function removeRecentProjectItem(
  current: RecentProjectItem[],
  targetPath: string,
): RecentProjectItem[] {
  return current.filter((p) => !isSameProjectPath(p.path, targetPath));
}
