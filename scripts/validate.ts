import fs from 'node:fs/promises';
import path from 'node:path';
import YAML from 'yaml';
import {
  EXCLUDED_SCAN_DIRS,
  MAX_SCAN_DEPTH,
  SHINLAPEDIA_CONFIG_FILE,
} from '../schema/folder.js';
import {
  validateProjectData,
  type ProjectEntryInput,
  type ProjectFolderConfigInput,
  type ProjectYamlFileInput,
} from '../schema/validate-project.js';

const EXCLUDED_DIR_SET = new Set<string>(EXCLUDED_SCAN_DIRS);

function splitFrontmatter(raw: string): { frontmatter: unknown; body: string; parseError?: string } {
  const normalized = raw.replace(/^\uFEFF/, '');
  const match = normalized.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n([\s\S]*))?$/);
  if (!match) {
    return {
      frontmatter: null,
      body: normalized,
      parseError: 'YAML frontmatter（--- ... ---）が見つかりません',
    };
  }
  try {
    const frontmatter = YAML.parse(match[1]);
    return {
      frontmatter,
      body: match[2] ?? '',
    };
  } catch (err) {
    return {
      frontmatter: null,
      body: match[2] ?? '',
      parseError: `YAML パースエラー: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

async function readDirSafe(dirPath: string) {
  try {
    return await fs.readdir(dirPath, { withFileTypes: true });
  } catch {
    return [];
  }
}

async function loadYamlDir(dirPath: string): Promise<ProjectYamlFileInput[]> {
  const dirents = (await readDirSafe(dirPath))
    .filter((d) => d.isFile() && /\.ya?ml$/i.test(d.name))
    .sort((a, b) => a.name.localeCompare(b.name));
  const result: ProjectYamlFileInput[] = [];
  for (const d of dirents) {
    const raw = await fs.readFile(path.join(dirPath, d.name), 'utf8');
    try {
      result.push({ fileName: d.name, data: YAML.parse(raw) });
    } catch (err) {
      result.push({
        fileName: d.name,
        data: null,
        parseError: `YAML パースエラー: ${err instanceof Error ? err.message : String(err)}`,
      });
    }
  }
  return result;
}

async function scanSettingsRootRecursive(
  settingsRoot: string,
  currentDir: string,
  relDir: string,
  depth: number,
  folderConfigs: ProjectFolderConfigInput[],
  entries: ProjectEntryInput[],
): Promise<void> {
  if (depth > MAX_SCAN_DEPTH) return;

  const dirents = await readDirSafe(currentDir);
  dirents.sort((a, b) => a.name.localeCompare(b.name));

  // サブフォルダー直下に shinlapedia.yaml があれば先に読み、exclude: true なら配下を走査しない
  if (relDir !== '') {
    const cfgDirent = dirents.find((d) => d.isFile() && d.name === SHINLAPEDIA_CONFIG_FILE);
    if (cfgDirent) {
      const raw = await fs.readFile(path.join(currentDir, cfgDirent.name), 'utf8');
      try {
        const parsed = YAML.parse(raw);
        folderConfigs.push({ dirRelativePath: relDir, data: parsed });
        if (parsed && typeof parsed === 'object' && (parsed as { exclude?: boolean }).exclude === true) {
          return;
        }
      } catch (err) {
        folderConfigs.push({
          dirRelativePath: relDir,
          data: null,
          parseError: `YAML パースエラー: ${err instanceof Error ? err.message : String(err)}`,
        });
      }
    }
  }

  for (const d of dirents) {
    if (d.name.startsWith('.')) continue; // .shinlapedia / .git 等の隠しファイル・フォルダーを除外
    if (d.isSymbolicLink()) continue; // シンボリックリンク循環防止

    const fullPath = path.join(currentDir, d.name);
    const nextRel = relDir ? `${relDir}/${d.name}` : d.name;

    if (d.isDirectory()) {
      if (EXCLUDED_DIR_SET.has(d.name)) continue;
      await scanSettingsRootRecursive(
        settingsRoot,
        fullPath,
        nextRel,
        depth + 1,
        folderConfigs,
        entries,
      );
    } else if (d.isFile() && d.name.toLowerCase().endsWith('.md')) {
      const raw = await fs.readFile(fullPath, 'utf8');
      const parsed = splitFrontmatter(raw);
      entries.push({
        fileName: d.name,
        relativePath: nextRel,
        frontmatter: parsed.frontmatter,
        body: parsed.body,
        parseError: parsed.parseError,
      });
    }
  }
}

async function main() {
  const targetArg = process.argv[2] ?? path.join('templates', 'sample-world');
  const settingsRoot = path.resolve(process.cwd(), targetArg);

  console.log(`検証対象設定ルート: ${targetArg}`);

  // 1. ルート shinlapedia.yaml
  let worldConfigRaw: unknown = null;
  let worldConfigError: string | undefined;
  try {
    const rawConfig = await fs.readFile(path.join(settingsRoot, SHINLAPEDIA_CONFIG_FILE), 'utf8');
    worldConfigRaw = YAML.parse(rawConfig);
  } catch (err) {
    worldConfigError = `${SHINLAPEDIA_CONFIG_FILE} の読み込みに失敗しました: ${
      err instanceof Error ? err.message : String(err)
    }`;
  }

  // 2. 設定ルート配下の再帰走査
  const folderConfigs: ProjectFolderConfigInput[] = [];
  const entries: ProjectEntryInput[] = [];
  await scanSettingsRootRecursive(settingsRoot, settingsRoot, '', 0, folderConfigs, entries);

  // 3. events/*.yaml & rulesets/*.yaml
  const eventFiles = await loadYamlDir(path.join(settingsRoot, 'events'));
  const rulesetFiles = await loadYamlDir(path.join(settingsRoot, 'rulesets'));

  const result = validateProjectData({
    worldConfigRaw,
    worldConfigError,
    folderConfigs,
    entries,
    eventFiles,
    rulesetFiles,
  });

  if (result.worldConfig) {
    console.log(
      `✓ ${SHINLAPEDIA_CONFIG_FILE} OK (${result.worldConfig.title} / 世界 ${result.worldConfig.worlds.length} / 暦 ${result.worldConfig.calendars.length} / フォルダー記述 ${result.stats.folderConfigCount})`,
    );
  }
  console.log(
    `✓ 項目 ${result.stats.entryCount} 件 (非項目スキップ ${result.stats.skippedCount} 件) / イベント ${result.stats.eventCount} 件 / ルールセット ${result.stats.rulesetCount} 件 / 内部リンク延べ ${result.stats.totalLinks} 件 / 未作成リンク ${result.stats.missingLinkCount} 件`,
  );

  if (result.infos.length > 0) {
    console.log(`\nℹ 情報 (${result.infos.length} 件):`);
    for (const info of result.infos) {
      console.log(`  - [${info.file ?? '-'}] ${info.message}`);
    }
  }

  if (result.warnings.length > 0) {
    console.log(`\n⚠ 警告 (${result.warnings.length} 件):`);
    for (const w of result.warnings) {
      console.log(`  - [${w.file ?? '-'}] ${w.message}`);
    }
  }

  if (result.errors.length > 0) {
    console.error(`\n✗ エラー (${result.errors.length} 件):`);
    for (const e of result.errors) {
      console.error(`  - [${e.file ?? '-'}] ${e.message}`);
    }
    process.exit(1);
  }

  console.log('\n✅ すべての検証をパスしました。');
}

main().catch((err) => {
  console.error('検証処理で予期しないエラーが発生しました:', err);
  process.exit(1);
});
