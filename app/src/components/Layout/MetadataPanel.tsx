import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  Code2,
  Eye,
  EyeOff,
  Lock,
  MapPin,
  Pin,
  RotateCcw,
  Save,
  Sparkles,
  Unlock,
} from 'lucide-react';
import {
  CANON_STATUS_LABELS,
  FIELD_LEVEL_LABELS,
  formatTimeSpan,
  normalizeEntryWorlds,
  resolveEntryFields,
  type CalendarDef,
} from '@schema';
import {
  proposeReplaceFrontmatter,
  proposeUpdateMetadata,
  type EntryChangeProposal,
} from '../../core/entry-tools';
import {
  parseYamlFrontmatterText,
  serializeFrontmatterYaml,
  type MetadataPatch,
} from '../../core/frontmatter';
import type { LoadedEntry, LoadedProject } from '../../core/types';

const KNOWN_FRONTMATTER_KEYS = new Set([
  'id',
  'lemma',
  'ruby',
  'reading',
  'title',
  'name',
  'category',
  'tags',
  'tagGroups',
  'summary',
  'synonyms',
  'antonyms',
  'status',
  'world',
  'profile',
  'relations',
  'source',
  'sources',
  'generated',
  'updated_at',
  'place',
  'time',
  'fields',
  'canon',
]);

interface MetadataPanelProps {
  project: LoadedProject;
  entry: LoadedEntry | null;
  actor: string;
  isBusy: boolean;
  onApplyProposal: (proposal: EntryChangeProposal) => Promise<void>;
  onNavigateEntry: (targetId: string) => void;
}

export const MetadataPanel: React.FC<MetadataPanelProps> = ({
  project,
  entry,
  actor,
  isBusy,
  onApplyProposal,
  onNavigateEntry,
}) => {
  const initialYaml = useMemo(
    () => (entry?.rawFrontmatter ? serializeFrontmatterYaml(entry.rawFrontmatter) : ''),
    [entry?.rawFrontmatter],
  );

  const [yamlDraft, setYamlDraft] = useState(initialYaml);
  const [yamlExpanded, setYamlExpanded] = useState(true);
  const [applyError, setApplyError] = useState<string | null>(null);

  // 項目切替または保存後リロード時に YAML ドラフトを同期
  useEffect(() => {
    setYamlDraft(initialYaml);
    setApplyError(null);
  }, [entry?.id, initialYaml]);

  const calendarsById = useMemo(
    () => new Map<string, CalendarDef>((project.worldConfig?.calendars ?? []).map((c) => [c.id, c])),
    [project.worldConfig],
  );

  const resolvedFields = useMemo(() => {
    if (!entry?.frontmatter) return [];
    const fmMap = new Map(
      project.entries
        .filter((e): e is LoadedEntry & { frontmatter: NonNullable<LoadedEntry['frontmatter']> } =>
          Boolean(e.frontmatter),
        )
        .map((e) => [e.id, e.frontmatter]),
    );
    return resolveEntryFields(entry.frontmatter.id, fmMap);
  }, [entry, project.entries]);

  const customFields = useMemo(() => {
    if (!entry?.rawFrontmatter) return [];
    return Object.entries(entry.rawFrontmatter).filter(([k]) => !KNOWN_FRONTMATTER_KEYS.has(k));
  }, [entry?.rawFrontmatter]);

  const isYamlDirty = yamlDraft.trim() !== initialYaml.trim();

  // プレーン YAML ドラフトのリアルタイム検証＋差分プレビュー
  const yamlPreview = useMemo(() => {
    if (!entry || !isYamlDirty) {
      return { parseError: null as string | null, proposal: null as EntryChangeProposal | null };
    }
    const parsed = parseYamlFrontmatterText(yamlDraft);
    if (parsed.parseError || !parsed.frontmatter) {
      return {
        parseError: parsed.parseError ?? 'YAML の形式が不正です',
        proposal: null,
      };
    }
    try {
      const proposal = proposeReplaceFrontmatter(project, entry.id, parsed.frontmatter, {
        actor,
        allowPinnedOverride: true,
        summary: `「${entry.lemma}」のメタデータ YAML を更新`,
      });
      return { parseError: null, proposal };
    } catch (err) {
      return {
        parseError: err instanceof Error ? err.message : String(err),
        proposal: null,
      };
    }
  }, [actor, entry, isYamlDirty, project, yamlDraft]);

  if (!entry) {
    return (
      <div className="metadata-panel-empty">
        <p>項目を選択すると、frontmatter メタデータと YAML 編集部が表示されます。</p>
      </div>
    );
  }

  const fm = entry.frontmatter;
  const worlds = normalizeEntryWorlds(fm?.world, project.worldConfig?.default_world);
  const canonStatus = fm?.canon?.status ?? 'draft';
  const isCanonPinned = fm?.canon?.pinned === true;
  const isPublishable = fm?.canon?.publishable === true;
  const hasGeo = Boolean(fm?.place?.geo);
  const isGeoPinned = fm?.place?.geo?.pinned === true;
  const timeText = fm?.time ? formatTimeSpan(fm.time, calendarsById) : '';

  const runQuickPatch = async (patch: MetadataPatch, summary: string) => {
    setApplyError(null);
    try {
      const proposal = proposeUpdateMetadata(project, entry.id, patch, {
        actor,
        allowPinnedOverride: true,
        summary,
      });
      await onApplyProposal(proposal);
    } catch (err) {
      setApplyError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleApplyYaml = async () => {
    if (!yamlPreview.proposal) return;
    setApplyError(null);
    try {
      await onApplyProposal(yamlPreview.proposal);
    } catch (err) {
      setApplyError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="metadata-panel">
      {/* ヘッダーサマリー */}
      <section className="meta-panel-section">
        <div className="meta-panel-entry-head">
          <div className="meta-panel-entry-title">{entry.lemma}</div>
          <code className="meta-panel-entry-path">{entry.relativePath}</code>
          {entry.inheritedFromDir && (
            <div className="meta-panel-note">
              フォルダー継承: <code>{entry.inheritedFromDir}/shinlapedia.yaml</code>
            </div>
          )}
        </div>

        <div className="meta-panel-badges">
          {fm?.category && <span className="category-badge">{fm.category}</span>}
          <span className={`canon-badge ${canonStatus}`}>{CANON_STATUS_LABELS[canonStatus]}</span>
          {worlds.map((w) => (
            <span key={w} className="mini-tag">
              {w}
            </span>
          ))}
        </div>
      </section>

      {/* クイック保護・公開コントロール（Entry ツール層経由） */}
      <section className="meta-panel-section">
        <h3 className="meta-panel-heading">正史・保護コントロール</h3>
        <div className="meta-toggle-list">
          <button
            type="button"
            className={`meta-toggle-btn ${isCanonPinned ? 'active' : ''}`}
            disabled={isBusy}
            onClick={() =>
              runQuickPatch(
                { canon: { status: canonStatus, pinned: !isCanonPinned, publishable: isPublishable } },
                `「${entry.lemma}」の正史固定を ${!isCanonPinned ? 'ON' : 'OFF'} に変更`,
              )
            }
            title="AI エージェントや自動処理による意図しない上書きから保護します"
          >
            {isCanonPinned ? <Lock size={13} /> : <Unlock size={13} />}
            <span>正史固定 (canon.pinned)</span>
            <strong className="meta-toggle-state">{isCanonPinned ? 'ON' : 'OFF'}</strong>
          </button>

          <button
            type="button"
            className={`meta-toggle-btn ${isPublishable ? 'active' : ''}`}
            disabled={isBusy}
            onClick={() =>
              runQuickPatch(
                { canon: { status: canonStatus, pinned: isCanonPinned, publishable: !isPublishable } },
                `「${entry.lemma}」の公開設定を ${!isPublishable ? '公開可' : '非公開'} に変更`,
              )
            }
            title="ShinLapedia 公開書き出しの対象に含めるかどうかを切り替えます"
          >
            {isPublishable ? <Eye size={13} /> : <EyeOff size={13} />}
            <span>公開設定 (publishable)</span>
            <strong className="meta-toggle-state">{isPublishable ? '公開可' : '非公開'}</strong>
          </button>

          {hasGeo && fm?.place?.geo && (
            <button
              type="button"
              className={`meta-toggle-btn ${isGeoPinned ? 'active' : ''}`}
              disabled={isBusy}
              onClick={() =>
                runQuickPatch(
                  { place: { geo: { ...fm.place!.geo!, pinned: !isGeoPinned } } },
                  `「${entry.lemma}」の座標ピン固定を ${!isGeoPinned ? 'ON' : 'OFF'} に変更`,
                )
              }
              title="地図レイアウト再生成時に座標を動かさないよう固定します"
            >
              <Pin size={13} />
              <span>座標ピン固定 (geo.pinned)</span>
              <strong className="meta-toggle-state">{isGeoPinned ? 'ON' : 'OFF'}</strong>
            </button>
          )}
        </div>
      </section>

      {/* 構造化サマリー（場所・時間・場・関係） */}
      {(fm?.place || timeText || resolvedFields.length > 0 || (fm?.relations && fm.relations.length > 0)) && (
        <section className="meta-panel-section">
          <h3 className="meta-panel-heading">構造化サマリー</h3>
          <div className="meta-summary-list">
            {fm?.place?.within && (
              <div className="meta-summary-row">
                <span className="meta-summary-key">
                  <MapPin size={12} /> 包含
                </span>
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => onNavigateEntry(fm.place!.within!)}
                >
                  {fm.place.within}
                </button>
              </div>
            )}
            {fm?.place?.geo && (
              <div className="meta-summary-row">
                <span className="meta-summary-key">座標</span>
                <span>
                  {fm.place.geo.lat}, {fm.place.geo.lng}
                </span>
              </div>
            )}
            {timeText && (
              <div className="meta-summary-row">
                <span className="meta-summary-key">期間</span>
                <span>{timeText}</span>
              </div>
            )}
            {resolvedFields.map((f) => (
              <div key={f.key} className="meta-summary-row">
                <span className="meta-summary-key">
                  <Sparkles size={12} /> {f.key}
                </span>
                <span>
                  {FIELD_LEVEL_LABELS[f.normalizedLevel]}
                  {f.inheritedFrom ? `（${f.inheritedFrom}継承）` : ''}
                </span>
              </div>
            ))}
            {fm?.relations && fm.relations.length > 0 && (
              <div className="meta-summary-row">
                <span className="meta-summary-key">関係</span>
                <span>{fm.relations.length} 件</span>
              </div>
            )}
          </div>
        </section>
      )}

      {/* 未知・カスタムフィールド（novelaide 互換保持確認） */}
      {customFields.length > 0 && (
        <section className="meta-panel-section">
          <h3 className="meta-panel-heading">カスタム属性（互換保持）</h3>
          <div className="meta-summary-list">
            {customFields.map(([key, value]) => (
              <div key={key} className="meta-summary-row">
                <span className="meta-summary-key">{key}</span>
                <span className="meta-summary-val">
                  {typeof value === 'string' ? value : JSON.stringify(value)}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* プレーン YAML 編集部（frontmatter 専用・本文非破壊） */}
      <section className="meta-panel-section meta-yaml-section">
        <button
          type="button"
          className="meta-yaml-header-btn"
          onClick={() => setYamlExpanded((prev) => !prev)}
        >
          <span className="meta-panel-heading" style={{ margin: 0 }}>
            <Code2 size={13} style={{ verticalAlign: '-2px', marginRight: '0.3rem' }} />
            YAML 編集（frontmatter 専用）
          </span>
          <span className="meta-yaml-toggle-label">{yamlExpanded ? '折りたたむ' : '展開'}</span>
        </button>

        {yamlExpanded && (
          <div className="meta-yaml-body">
            <p className="meta-panel-note">
              本文（Markdown）には触れず、frontmatter のみスキーマ検証付きで安全適用します。
            </p>
            <textarea
              className="meta-yaml-textarea"
              value={yamlDraft}
              onChange={(e) => {
                setYamlDraft(e.target.value);
                setApplyError(null);
              }}
              spellCheck={false}
              aria-label="frontmatter YAML エディター"
              rows={12}
            />

            {yamlPreview.parseError && (
              <div className="meta-yaml-error" role="alert">
                <AlertCircle size={13} />
                <span>{yamlPreview.parseError}</span>
              </div>
            )}

            {yamlPreview.proposal && yamlPreview.proposal.validationErrors.length > 0 && (
              <div className="meta-yaml-error" role="alert">
                <AlertCircle size={13} />
                <span>{yamlPreview.proposal.validationErrors.join(' / ')}</span>
              </div>
            )}

            {applyError && (
              <div className="meta-yaml-error" role="alert">
                <AlertCircle size={13} />
                <span>{applyError}</span>
              </div>
            )}

            <div className="meta-yaml-actions">
              <span className="meta-yaml-status">
                {!isYamlDirty ? (
                  '変更なし'
                ) : yamlPreview.parseError ||
                  (yamlPreview.proposal?.validationErrors.length ?? 0) > 0 ? (
                  'エラーあり'
                ) : (
                  <>
                    <Check size={12} style={{ verticalAlign: '-1px', marginRight: '0.2rem' }} />
                    差分 {yamlPreview.proposal?.metadataDiffs.length ?? 0} 件（検証 OK）
                  </>
                )}
              </span>

              <div className="meta-yaml-buttons">
                <button
                  type="button"
                  className="btn"
                  disabled={!isYamlDirty || isBusy}
                  onClick={() => {
                    setYamlDraft(initialYaml);
                    setApplyError(null);
                  }}
                >
                  <RotateCcw size={12} />
                  戻す
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={
                    !isYamlDirty ||
                    isBusy ||
                    Boolean(yamlPreview.parseError) ||
                    !yamlPreview.proposal ||
                    yamlPreview.proposal.validationErrors.length > 0
                  }
                  onClick={handleApplyYaml}
                >
                  <Save size={12} />
                  YAML を適用
                </button>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
