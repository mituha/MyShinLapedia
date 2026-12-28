import { useMemo } from 'react';
import {
  Clock,
  Globe,
  Link2,
  MapPin,
  Pin,
  Sparkles,
} from 'lucide-react';
import { NovelaidMarkdown } from 'novelaid-markdown';
import {
  CANON_STATUS_LABELS,
  FIELD_LEVEL_LABELS,
  formatTimeSpan,
  getEntryAuthor,
  getEntrySources,
  getEntryUpdatedDate,
  getPlaceRelationLabel,
  isAiSource,
  normalizeEntryId,
  normalizeEntryWorlds,
  personProfileRows,
  RELATION_TYPE_LABELS,
  resolveEntryFields,
  stripDuplicateHeading,
  type CalendarDef,
  type RootShinlapediaConfig,
} from '@schema';
import { useSettings } from '../contexts/SettingsContext';
import { collectBacklinks } from '../core/entry-service';
import {
  buildEntryRelationDsl,
  parseInternalLinkUrl,
  preprocessWikiLinks,
} from '../core/markdown-bridge';
import type { EffectiveTheme } from '../core/settings/types';
import type { LoadedEntry } from '../core/types';

interface EntryViewerProps {
  entry: LoadedEntry;
  allEntries: LoadedEntry[];
  worldConfig: RootShinlapediaConfig | null;
  theme: EffectiveTheme;
  onNavigateEntry: (targetId: string) => void;
  onCreateMissingEntry: (targetId: string) => void;
}

const BACKLINK_REASON_LABELS = {
  link: '本文リンク',
  relation: '関係',
  within: '包含される子場所',
  relative: '相対位置参照',
} as const;

export function EntryViewer({
  entry,
  allEntries,
  worldConfig,
  theme,
  onNavigateEntry,
  onCreateMissingEntry,
}: EntryViewerProps) {
  const fm = entry.frontmatter;
  const entryById = useMemo(
    () => new Map(allEntries.map((e) => [e.id, e])),
    [allEntries],
  );
  const existingIds = useMemo(() => new Set(allEntries.map((e) => e.id)), [allEntries]);

  const calendarsById = useMemo(
    () => new Map<string, CalendarDef>((worldConfig?.calendars ?? []).map((c) => [c.id, c])),
    [worldConfig],
  );
  const worldsById = useMemo(
    () => new Map((worldConfig?.worlds ?? []).map((w) => [w.id, w])),
    [worldConfig],
  );

  const preprocessedBody = useMemo(() => {
    const bodyWithoutDupH1 = stripDuplicateHeading(entry.body, entry.lemma);
    return preprocessWikiLinks(bodyWithoutDupH1, existingIds);
  }, [entry.body, entry.lemma, existingIds]);

  const profileRows = useMemo(() => personProfileRows(fm?.profile), [fm?.profile]);

  const resolvedFields = useMemo(() => {
    if (!fm) return [];
    const fmMap = new Map(
      allEntries
        .filter((e): e is LoadedEntry & { frontmatter: NonNullable<LoadedEntry['frontmatter']> } =>
          Boolean(e.frontmatter),
        )
        .map((e) => [e.id, e.frontmatter]),
    );
    return resolveEntryFields(fm.id, fmMap);
  }, [fm, allEntries]);

  const relationDsl = useMemo(
    () => buildEntryRelationDsl(entry, entryById),
    [entry, entryById],
  );

  const backlinks = useMemo(
    () => collectBacklinks(entry.id, allEntries),
    [entry.id, allEntries],
  );

  const handleLinkClick = (url: string) => {
    const internal = parseInternalLinkUrl(url);
    if (!internal) {
      if (/^https?:\/\//i.test(url)) {
        window.open(url, '_blank', 'noopener,noreferrer');
      }
      return;
    }
    if (internal.kind === 'entry') {
      onNavigateEntry(internal.targetId);
    } else {
      onCreateMissingEntry(internal.targetId);
    }
  };

  const renderEntryLinkButton = (target: string) => {
    const targetId = normalizeEntryId(target);
    const exists = existingIds.has(targetId);
    return (
      <button
        type="button"
        className={`link-btn ${exists ? '' : 'missing'}`}
        onClick={() => (exists ? onNavigateEntry(targetId) : onCreateMissingEntry(targetId))}
        title={exists ? `「${targetId}」を開く` : `未作成項目「${targetId}」を新規作成`}
      >
        {target}
      </button>
    );
  };

  const { settings } = useSettings();
  const worlds = normalizeEntryWorlds(fm?.world, worldConfig?.default_world);
  const markdownTheme = theme;
  const viewerFont =
    settings.viewerFontFamily === 'serif' ? 'var(--font-serif)' : 'var(--font-sans)';
  const viewerSize =
    typeof settings.viewerFontSize === 'number' ? settings.viewerFontSize : 16;
  const timeText = fm?.time ? formatTimeSpan(fm.time, calendarsById) : '';
  const hasPlace = Boolean(
    fm?.place && (fm.place.within || (fm.place.relative && fm.place.relative.length > 0) || fm.place.geo),
  );
  const hasTime = Boolean(fm?.time && (timeText || fm.time.note));
  const hasFields = resolvedFields.length > 0;
  const author = fm ? getEntryAuthor(fm) : undefined;
  const updatedDate = fm ? getEntryUpdatedDate(fm) : '';
  const sources = fm ? getEntrySources(fm) : [];

  return (
    <div className="viewer-scroll">
      <article className="entry-article">
        {entry.errors.length > 0 && (
          <div className="error-banner" role="alert">
            <strong>スキーマ検証エラー:</strong>
            <ul style={{ margin: '0.35rem 0 0', paddingLeft: '1.25rem' }}>
              {entry.errors.map((err, idx) => (
                <li key={idx}>{err}</li>
              ))}
            </ul>
          </div>
        )}

        <nav className="breadcrumb" aria-label="パンくず">
          <span>{worldConfig?.title ?? 'プロジェクト'}</span>
          <span>/</span>
          <span>{fm?.category ?? '未分類'}</span>
          <span>/</span>
          <span>{entry.lemma}</span>
        </nav>

        <header className="entry-header">
          {!entry.rubyAnalysis.primaryRubyHtml && entry.rubyAnalysis.primaryReading && (
            <p className="entry-reading">{entry.rubyAnalysis.primaryReading}</p>
          )}
          {entry.rubyAnalysis.primaryRubyHtml ? (
            <h1
              className="entry-lemma entry-lemma-ruby"
              dangerouslySetInnerHTML={{ __html: entry.rubyAnalysis.primaryRubyHtml }}
            />
          ) : (
            <h1 className="entry-lemma">{entry.lemma}</h1>
          )}
          {entry.rubyAnalysis.altReadings.length > 0 && (
            <p className="entry-alt-readings">
              <span className="entry-alt-readings-label">別読み:</span>{' '}
              {entry.rubyAnalysis.altReadings.join(' / ')}
            </p>
          )}

          <div className="entry-meta-row">
            {fm?.category && <span className="category-badge">{fm.category}</span>}

            {worlds.map((wId) => {
              const def = worldsById.get(wId);
              return (
                <span key={wId} className="world-badge">
                  <Globe size={12} style={{ verticalAlign: '-1px', marginRight: '0.25rem' }} />
                  {def ? def.name : wId}
                </span>
              );
            })}

            {fm?.canon && (
              <span className={`canon-badge ${fm.canon.status}`}>
                {fm.canon.pinned && <Pin size={12} />}
                {CANON_STATUS_LABELS[fm.canon.status]}
                {fm.canon.publishable ? '・公開可' : '・非公開'}
              </span>
            )}

            {fm?.tags.map((tag) => (
              <span key={tag} className="tag-chip">
                #{tag}
              </span>
            ))}
          </div>

          {(author || updatedDate || entry.inheritedFromDir || sources.length > 0 || fm?.canon?.note) && (
            <div style={{ marginTop: '0.55rem', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              {author && <span>記録者: {author}</span>}
              {author && updatedDate && <span> ／ </span>}
              {updatedDate && <span>更新: {updatedDate}</span>}
              {(author || updatedDate) && entry.folderPath && <span> ／ </span>}
              {entry.folderPath && <span>フォルダー: {entry.folderPath}</span>}
              {entry.inheritedFromDir && (
                <span>（{entry.inheritedFromDir}/shinlapedia.yaml から既定値を継承）</span>
              )}
              {sources.map((src, idx) => (
                <div key={idx}>
                  出典:{' '}
                  {isAiSource(src)
                    ? `${src.generator} (${src.model})`
                    : [src.work, src.chapter, src.path, src.url].filter(Boolean).join(' / ')}
                </div>
              ))}
              {fm?.canon?.note && <div>正史メモ: {fm.canon.note}</div>}
            </div>
          )}
        </header>

        {(hasPlace || hasTime || hasFields) && (
          <section className="meta-cards-grid" aria-label="世界設定メタデータ">
            {hasPlace && fm?.place && (
              <div className="meta-card">
                <h2 className="meta-card-title">
                  <MapPin size={14} />
                  場所・相対配置
                </h2>
                <div className="meta-dl">
                  {fm.place.within && (
                    <div className="meta-row">
                      <span className="meta-label">包含（within）</span>
                      <span>{renderEntryLinkButton(fm.place.within)}</span>
                    </div>
                  )}
                  {fm.place.relative && fm.place.relative.length > 0 && (
                    <div className="meta-row">
                      <span className="meta-label">相対位置</span>
                      <ul className="meta-list">
                        {fm.place.relative.map((rel, i) => (
                          <li key={i}>
                            {renderEntryLinkButton(rel.target)} の {getPlaceRelationLabel(rel.relation)}
                            {rel.distance && `（${rel.distance.value}${rel.distance.unit}）`}
                            {rel.note && ` — ${rel.note}`}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {fm.place.geo && (
                    <div className="meta-row">
                      <span className="meta-label">地図座標</span>
                      <span>
                        lat {fm.place.geo.lat}, lng {fm.place.geo.lng}
                        {fm.place.geo.pinned ? '（ピン固定）' : '（仮配置）'}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {hasTime && fm?.time && (
              <div className="meta-card">
                <h2 className="meta-card-title">
                  <Clock size={14} />
                  時間・存在期間
                </h2>
                <div className="meta-dl">
                  {timeText && (
                    <div className="meta-row">
                      <span className="meta-label">期間</span>
                      <span>{timeText}</span>
                    </div>
                  )}
                  {fm.time.note && (
                    <div className="meta-row">
                      <span className="meta-label">補足</span>
                      <span>{fm.time.note}</span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {hasFields && (
              <div className="meta-card">
                <h2 className="meta-card-title">
                  <Sparkles size={14} />
                  場（Fields）
                </h2>
                <div className="meta-dl">
                  {resolvedFields.map((f) => (
                    <div key={f.key} className="meta-row">
                      <span className="meta-label">{f.key}</span>
                      <div>
                        <span className="field-level-pill">
                          {FIELD_LEVEL_LABELS[f.normalizedLevel]}
                        </span>
                        {f.inheritedFrom && (
                          <span className="inherited-note">
                            （{renderEntryLinkButton(f.inheritedFrom)} より継承）
                          </span>
                        )}
                        {f.value.note && (
                          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.15rem' }}>
                            {f.value.note}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {profileRows.length > 0 && (
          <section aria-label="プロフィール">
            <h2 className="entry-section-title">プロフィール</h2>
            <table className="profile-table">
              <tbody>
                {profileRows.map((row) => (
                  <tr key={row.field}>
                    <th scope="row">{row.label}</th>
                    <td>{row.value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        <div
          className="entry-body"
          style={{ fontFamily: viewerFont, fontSize: `${viewerSize}px` }}
        >
          <NovelaidMarkdown
            content={preprocessedBody}
            filePath={entry.fileName}
            theme={markdownTheme}
            onLinkClick={handleLinkClick}
          />
        </div>

        {fm?.relations && fm.relations.length > 0 && (
          <section className="entry-section" aria-label="関係">
            <h2 className="entry-section-title">関係</h2>
            {relationDsl && (
              <div style={{ marginBottom: '1rem' }}>
                <NovelaidMarkdown
                  content={`\`\`\`novelaid\n${relationDsl}\n\`\`\``}
                  theme={markdownTheme}
                />
              </div>
            )}
            <ul className="relation-list">
              {fm.relations.map((rel, idx) => {
                const validText = rel.valid ? formatTimeSpan(rel.valid, calendarsById) : '';
                return (
                  <li key={idx} className="relation-item">
                    <strong>{renderEntryLinkButton(rel.target)}</strong>
                    {rel.type && (
                      <span className="mini-tag">{RELATION_TYPE_LABELS[rel.type]}</span>
                    )}
                    {rel.label && <span>{rel.label}</span>}
                    {validText && (
                      <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                        ［{validText}］
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {backlinks.length > 0 && (
          <section className="entry-section" aria-label="この項目を参照している項目">
            <h2 className="entry-section-title">
              <Link2 size={16} style={{ verticalAlign: '-2px', marginRight: '0.35rem' }} />
              関連・被リンク（{backlinks.length}）
            </h2>
            <ul className="backlink-list">
              {backlinks.map((bl, idx) => (
                <li key={`${bl.entryId}-${bl.reason}-${idx}`} className="backlink-item">
                  {renderEntryLinkButton(bl.lemma)}
                  {bl.category && <span className="mini-tag">{bl.category}</span>}
                  <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                    {BACKLINK_REASON_LABELS[bl.reason]}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </article>
    </div>
  );
}
