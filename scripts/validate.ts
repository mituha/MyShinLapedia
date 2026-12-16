import fs from 'node:fs/promises';
import path from 'node:path';
import YAML from 'yaml';
import {
  validateProjectData,
  type ProjectEntryInput,
  type ProjectYamlFileInput,
} from '../schema/validate-project.js';

/**
 * Markdown 文字列から YAML frontmatter と本文を分離する（Node / ブラウザ両対応形式）
 */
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

async function readDirSafe(dirPath: string): Promise<string[]> {
  try {
    return await fs.readdir(dirPath);
  } catch {
    return [];
  }
}

async function loadYamlDir(dirPath: string): Promise<ProjectYamlFileInput[]> {
  const files = (await readDirSafe(dirPath)).filter((f) => /\.ya?ml$/i.test(f)).sort();
  const result: ProjectYamlFileInput[] = [];
  for (const fileName of files) {
    const raw = await fs.readFile(path.join(dirPath, fileName), 'utf8');
    try {
      result.push({ fileName, data: YAML.parse(raw) });
    } catch (err) {
      result.push({
        fileName,
        data: null,
        parseError: `YAML パースエラー: ${err instanceof Error ? err.message : String(err)}`,
      });
    }
  }
  return result;
}

async function main() {
  const targetArg = process.argv[2] ?? path.join('templates', 'sample-world');
  const projectDir = path.resolve(process.cwd(), targetArg);

  console.log(`検証対象プロジェクト: ${targetArg}`);

  // 1. world.yaml
  let worldConfigRaw: unknown = null;
  let worldConfigError: string | undefined;
  try {
    const rawWorld = await fs.readFile(path.join(projectDir, 'world.yaml'), 'utf8');
    worldConfigRaw = YAML.parse(rawWorld);
  } catch (err) {
    worldConfigError = `world.yaml の読み込みに失敗しました: ${err instanceof Error ? err.message : String(err)}`;
  }

  // 2. entries/*.md
  const entriesDir = path.join(projectDir, 'entries');
  const mdFiles = (await readDirSafe(entriesDir)).filter((f) => f.toLowerCase().endsWith('.md')).sort();
  const entries: ProjectEntryInput[] = [];
  for (const fileName of mdFiles) {
    const raw = await fs.readFile(path.join(entriesDir, fileName), 'utf8');
    const parsed = splitFrontmatter(raw);
    entries.push({
      fileName,
      frontmatter: parsed.frontmatter,
      body: parsed.body,
      parseError: parsed.parseError,
    });
  }

  // 3. events/*.yaml & rulesets/*.yaml
  const eventFiles = await loadYamlDir(path.join(projectDir, 'events'));
  const rulesetFiles = await loadYamlDir(path.join(projectDir, 'rulesets'));

  const result = validateProjectData({
    worldConfigRaw,
    worldConfigError,
    entries,
    eventFiles,
    rulesetFiles,
  });

  if (result.worldConfig) {
    console.log(
      `✓ world.yaml OK (${result.worldConfig.title} / 世界 ${result.worldConfig.worlds.length} / 暦 ${result.worldConfig.calendars.length})`,
    );
  }
  console.log(
    `✓ 項目 ${result.stats.entryCount} 件 / イベント ${result.stats.eventCount} 件 / ルールセット ${result.stats.rulesetCount} 件 / 内部リンク延べ ${result.stats.totalLinks} 件 / 未作成リンク ${result.stats.missingLinkCount} 件`,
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
