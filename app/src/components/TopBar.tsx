import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  FolderOpen,
  History,
  Map as MapIcon,
  Moon,
  Sparkles,
  Sun,
} from 'lucide-react';
import type { LoadedProject } from '../core/types';

export type AppTheme = 'paper' | 'dark';

interface TopBarProps {
  project: LoadedProject | null;
  theme: AppTheme;
  canPickFolder: boolean;
  onPickFolder: () => void;
  onOpenSample: () => void;
  onToggleTheme: () => void;
  onOpenValidation: () => void;
}

export function TopBar({
  project,
  theme,
  canPickFolder,
  onPickFolder,
  onOpenSample,
  onToggleTheme,
  onOpenValidation,
}: TopBarProps) {
  const errCount = project?.validation.errors.length ?? 0;
  const warnCount = project?.validation.warnings.length ?? 0;

  const badgeClass =
    errCount > 0 ? 'err' : warnCount > 0 ? 'warn' : 'ok';

  return (
    <header className="top-bar">
      <div className="top-bar-left">
        <div className="app-brand">
          <BookOpen size={18} />
          <h1 className="app-brand-title">MyShinLapedia</h1>
        </div>

        {project && (
          <span className="project-pill" title={project.rootPath}>
            {project.worldConfig?.title ?? project.rootPath}
            {project.sourceKind === 'bundled-sample' ? '（サンプル）' : ''}
          </span>
        )}

        {canPickFolder && (
          <button type="button" className="btn" onClick={onPickFolder}>
            <FolderOpen size={15} />
            フォルダを開く
          </button>
        )}

        <button type="button" className="btn" onClick={onOpenSample}>
          <Sparkles size={15} />
          サンプル世界
        </button>
      </div>

      <div className="top-bar-center">
        <div className="view-tabs" role="tablist" aria-label="ビュー切替">
          <button type="button" className="view-tab active" role="tab" aria-selected="true">
            <BookOpen size={14} />
            項目
          </button>
          <button
            type="button"
            className="view-tab"
            role="tab"
            aria-selected="false"
            disabled
            title="マイルストーン 2 で実装予定"
          >
            <MapIcon size={14} />
            地図（予定）
          </button>
          <button
            type="button"
            className="view-tab"
            role="tab"
            aria-selected="false"
            disabled
            title="マイルストーン 2 で実装予定"
          >
            <History size={14} />
            歴史（予定）
          </button>
        </div>
      </div>

      <div className="top-bar-right">
        {project && (
          <button
            type="button"
            className={`validation-badge ${badgeClass}`}
            onClick={onOpenValidation}
            title="プロジェクト検証結果を開く"
          >
            {errCount > 0 ? (
              <AlertCircle size={14} />
            ) : warnCount > 0 ? (
              <AlertTriangle size={14} />
            ) : (
              <CheckCircle2 size={14} />
            )}
            {errCount > 0
              ? `エラー ${errCount}`
              : warnCount > 0
                ? `警告 ${warnCount}`
                : '検証 OK'}
          </button>
        )}

        <button
          type="button"
          className="btn"
          onClick={onToggleTheme}
          title="表示テーマ切替"
        >
          {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
          {theme === 'dark' ? '紙面' : 'ダーク'}
        </button>
      </div>
    </header>
  );
}
