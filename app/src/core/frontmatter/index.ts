export {
  cleanFrontmatterObject,
  parseMarkdownDocument,
  parseYamlFrontmatterText,
  serializeFrontmatterYaml,
  serializeMarkdownDocument,
  type ParsedMarkdownDocument,
  type ParsedYamlFrontmatterText,
} from './parse';

export {
  checkPinnedProtection,
  mergeMetadataPatch,
  type MergeMetadataOptions,
  type MetadataPatch,
  type PinnedCheckOptions,
  type PinnedCheckResult,
} from './patch';

export {
  diffBodyLines,
  diffMetadata,
  type BodyDiffHunk,
  type MetadataDiffItem,
} from './diff';

export {
  buildRelationDsl,
  type BuildRelationDslOptions,
  type RelationEdgeInput,
  type RelationTargetInfo,
} from './relation-dsl';
