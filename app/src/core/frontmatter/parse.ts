import YAML from 'yaml';

export interface ParsedMarkdownDocument {
  frontmatter: Record<string, unknown> | null;
  frontmatterRaw: string;
  body: string;
  parseError?: string;
}

export interface ParsedYamlFrontmatterText {
  frontmatter: Record<string, unknown> | null;
  parseError?: string;
}

/**
 * Markdown 文字列から YAML frontmatter と本文を安全に分離する（ブラウザ・Pure TS 互換）
 */
export function parseMarkdownDocument(raw: string): ParsedMarkdownDocument {
  const normalized = raw.replace(/^\uFEFF/, '');
  const match = normalized.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n([\s\S]*))?$/);
  if (!match) {
    return {
      frontmatter: null,
      frontmatterRaw: '',
      body: normalized,
      parseError: 'YAML frontmatter（--- ... ---）が見つかりません',
    };
  }

  const frontmatterRaw = match[1];
  const body = match[2] ?? '';
  const yamlRes = parseYamlFrontmatterText(frontmatterRaw);
  if (yamlRes.parseError || !yamlRes.frontmatter) {
    return {
      frontmatter: null,
      frontmatterRaw,
      body,
      parseError: yamlRes.parseError ?? 'frontmatter が不正です',
    };
  }

  return {
    frontmatter: yamlRes.frontmatter,
    frontmatterRaw,
    body,
  };
}

/**
 * プレーンな YAML 文字列（--- 区切り無し・有り両対応）を frontmatter オブジェクトへパースする
 */
export function parseYamlFrontmatterText(yamlText: string): ParsedYamlFrontmatterText {
  const trimmed = yamlText.replace(/^\uFEFF/, '').trim();
  const unwrapped = trimmed.startsWith('---')
    ? trimmed.replace(/^---\r?\n/, '').replace(/\r?\n---$/, '')
    : yamlText.replace(/^\uFEFF/, '');

  try {
    const parsed = YAML.parse(unwrapped);
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {
        frontmatter: null,
        parseError: 'frontmatter は YAML オブジェクト形式で記述してください',
      };
    }
    return {
      frontmatter: parsed as Record<string, unknown>,
    };
  } catch (err) {
    return {
      frontmatter: null,
      parseError: `YAML パースエラー: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

/**
 * novelaide 流儀に合わせ、未知フィールドは保持しつつ空文字・空配列の任意キーのみ整理する
 */
export function cleanFrontmatterObject(
  frontmatter: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(frontmatter)) {
    if (value === undefined) continue;
    if (value === '' && key !== 'reading') continue;
    if (Array.isArray(value) && value.length === 0) continue;
    out[key] = value;
  }
  return out;
}

/**
 * frontmatter オブジェクトを YAML 文字列（--- 区切りなし）へシリアライズする
 */
export function serializeFrontmatterYaml(frontmatter: Record<string, unknown>): string {
  const cleaned = cleanFrontmatterObject(frontmatter);
  return YAML.stringify(cleaned, {
    lineWidth: 0,
    defaultStringType: 'PLAIN',
  }).trimEnd();
}

/**
 * frontmatter オブジェクトと本文から Markdown 全文をシリアライズする
 */
export function serializeMarkdownDocument(
  frontmatter: Record<string, unknown>,
  body: string,
): string {
  const yamlStr = serializeFrontmatterYaml(frontmatter);
  const cleanBody = body.replace(/^\r?\n/, '');
  return `---\n${yamlStr}\n---\n\n${cleanBody}${cleanBody.endsWith('\n') ? '' : '\n'}`;
}
