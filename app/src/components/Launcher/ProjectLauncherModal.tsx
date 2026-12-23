import React, { useCallback, useEffect } from 'react';
import { BookOpen, Sparkles } from 'lucide-react';
import { ProjectLauncher as LibProjectLauncher } from 'restar-app';
import 'restar-app/index.css';
import { useProject } from '../../contexts/ProjectContext';
import './ProjectLauncherModal.css';

export const ProjectLauncherModal: React.FC = () => {
  const {
    inTauri,
    projectPath,
    recentProjects,
    appVersion,
    isLauncherOpen,
    closeLauncher,
    pickDirectory,
    openProject,
    createProject,
    openSampleWorld,
    removeRecentProject,
  } = useProject();

  const isModalMode = Boolean(projectPath);

  useEffect(() => {
    if (!isLauncherOpen || !isModalMode) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeLauncher();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isLauncherOpen, isModalMode, closeLauncher]);

  const handleOpenProject = useCallback(
    async (path: string) => {
      await openProject(path);
    },
    [openProject],
  );

  const handleCreateProject = useCallback(
    async (params: { parentDir: string; name: string }): Promise<string | undefined> => {
      return await createProject(params.parentDir, params.name);
    },
    [createProject],
  );

  if (!isLauncherOpen) return null;

  const launcherBody = (
    <div className="myshin-launcher-wrapper">
      <LibProjectLauncher
        title="MyShinLapedia"
        subtitle="世界設定作業台 — 世界プロジェクトを選択または新規作成してください"
        version={appVersion ? `v${appVersion}` : undefined}
        logoIcon={<BookOpen size={44} style={{ color: 'var(--accent-link)' }} />}
        recentProjects={recentProjects}
        onOpenProject={handleOpenProject}
        onPickDirectory={pickDirectory}
        onCreateProject={inTauri ? handleCreateProject : undefined}
        onRemoveRecent={removeRecentProject}
        isBackEnabled={isModalMode}
        onBack={closeLauncher}
        labels={{
          openFolder: '世界／小説フォルダーを開く',
          openFolderDesc: 'shinlapedia.yaml を含む単独フォルダー、または小説プロジェクトフォルダーを選択して開きます',
          createProject: '新しい世界プロジェクトを作成する',
          createProjectDesc: 'shinlapedia.yaml と階層フォルダー構成（地名 / 人物 / 世界観 / events / rulesets / maps）を自動生成します',
          parentDirLabel: '保存先フォルダ',
          projectNameLabel: '世界の名前（フォルダ名）',
          createButton: '世界を作成して開く',
          cancelButton: 'キャンセル',
          browseButton: '参照...',
          backButtonTitle: '作業画面へ戻る (Esc)',
        }}
      />

      <div className="myshin-launcher-sample-bar">
        <div className="myshin-launcher-sample-info">
          <Sparkles size={16} />
          <span>まずは動作確認・テンプレート体験をしたい場合:</span>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            void openSampleWorld();
          }}
        >
          <Sparkles size={14} />
          サンプル世界（アルカディア）を開く
        </button>
      </div>
    </div>
  );

  if (!isModalMode) {
    return <div className="project-launcher-fullscreen">{launcherBody}</div>;
  }

  return (
    <div
      className="project-launcher-modal-overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          closeLauncher();
        }
      }}
      role="dialog"
      aria-modal="true"
      aria-label="世界プロジェクトの選択"
    >
      {launcherBody}
    </div>
  );
};
