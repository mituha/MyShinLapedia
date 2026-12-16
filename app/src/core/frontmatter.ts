import YAML from 'yaml';

export interface ParsedMarkdownDocument {
  frontmatter: Record<string, unknown> | null;
  frontmatterRaw: string;
  body: string;
  parseError?: string;
}

/**
 * Markdown 文字列から YAML frontmatter と本文を安全に分離する（ブラウザ互換）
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

  try {
    const parsed = YAML.parse(frontmatterRaw);
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {
        frontmatter: null,
        frontmatterRaw,
        body,
        parseError: 'frontmatter は YAML オブジェクト形式で記述してください',
      };
    }
    return {
      frontmatter: parsed as Record<string, unknown>,
      frontmatterRaw,
      body,
    };
  } catch (err) {
    return {
      frontmatter: null,
      frontmatterRaw,
      body,
      parseError: `YAML パースエラー: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

/**
 * frontmatter オブジェクトと本文から Markdown 全文をシリアライズする
 */
export function serializeMarkdownDocument(
  frontmatter: Record<string, unknown>,
  body: string,
): string {
  const yamlStr = YAML.stringify(frontmatter, {
    lineWidth: 0,
    defaultStringType: 'PLAIN',
  }).trimEnd();
  const cleanBody = body.replace(/^\r?\n/, '');
  return `---\n${yamlStr}\n---\n\n${cleanBody}${cleanBody.endsWith('\n') ? '' : '\n'}`;
}
