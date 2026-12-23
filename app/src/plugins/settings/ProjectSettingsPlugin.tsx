import React from 'react';
import { FolderOpen, FolderSync } from 'lucide-react';
import { useProject } from '../../contexts/ProjectContext';
import { useSettings } from '../../contexts/SettingsContext';
import type { SettingTabPlugin, SettingTabProps } from '../../core/settings/types';

const ProjectSettingsTab: React.FC<SettingTabProps> = () => {
  const {
    inTauri,
    project,
    openLauncher,
    reselectSettingsRootForCurrentWorkspace,
  } = useProject();
  const { closeSettings } = useSettings();

  if (!project) {
    return (
      <div className="settings-section">
        <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--text-muted)' }}>
          現在プロジェクトは開かれていません。
        </p>
        <div style={{ marginTop: '0.9rem' }}>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              closeSettings();
              openLauncher();
            }}
          >
            <FolderOpen size={14} />
            プロジェクトランチャーを開く
          </button>
        </div>
      </div>
    );
  }

  const wc = project.worldConfig;
  const stats = project.validation.stats;

  return (
    <div className="settings-section">
      <div className="setting-row">
        <div className="setting-info">
          <label className="setting-label">プロジェクトタイトル</label>
          <div className="setting-desc">
            {wc?.subtitle || 'shinlapedia.yaml に定義された世界設定プロジェクト'}
          </div>
        </div>
        <div className="setting-control" style={{ fontWeight: 700 }}>
          {wc?.title ?? '（shinlapedia.yaml 未設定）'}
        </div>
      </div>

      <div className="setting-row">
        <div className="setting-info">
          <label className="setting-label">運用形態</label>
          <div className="setting-desc">
            {project.operationMode === 'attached'
              ? '小説プロジェクト併用形態（小説エリアは読み取り専用、設定ルート配下のみ書き込み可）'
              : '単独形態（ワークスペース全体が設定ルート）'}
          </div>
        </div>
        <div className="setting-control" style={{ fontWeight: 600, fontSize: '0.84rem' }}>
          {project.operationMode === 'attached' ? '小説併用' : '単独'}
        </div>
      </div>

      <div className="setting-row">
        <div className="setting-info">
          <label className="setting-label">ワークスペースパス</label>
          <div className="setting-desc" style={{ wordBreak: 'break-all', fontFamily: 'var(--font-mono)' }}>
            {project.workspaceRoot}
          </div>
        </div>
      </div>

      <div className="setting-row">
        <div className="setting-info">
          <label className="setting-label">設定ルート（shinlapedia.yaml）</label>
          <div className="setting-desc" style={{ wordBreak: 'break-all', fontFamily: 'var(--font-mono)' }}>
            {project.settingsRoot}
          </div>
        </div>
        {inTauri && (
          <div className="setting-control">
            <button
              type="button"
              className="btn"
              onClick={() => {
                closeSettings();
                void reselectSettingsRootForCurrentWorkspace();
              }}
            >
              <FolderSync size={14} />
              再選択
            </button>
          </div>
        )}
      </div>

      <div className="setting-row">
        <div className="setting-info">
          <label className="setting-label">構成サマリー</label>
          <div className="setting-desc">
            既定世界: {wc?.default_world ?? '-'} ／ 世界数: {wc?.worlds.length ?? 0} ／ 暦数:{' '}
            {wc?.calendars.length ?? 0} ／ フォルダー記述: {stats.folderConfigCount}
          </div>
        </div>
        <div
          className="setting-control"
          style={{ fontSize: '0.82rem', color: 'var(--text-muted)', textAlign: 'right' }}
        >
          項目 {stats.entryCount} 件 / イベント {stats.eventCount} 件 / ルール {stats.rulesetCount} 件
        </div>
      </div>

      <div className="setting-row">
        <div className="setting-info">
          <label className="setting-label">プロジェクトの切り替え</label>
          <div className="setting-desc">別の世界設定／小説フォルダーを開くか、新規作成します。</div>
        </div>
        <div className="setting-control">
          <button
            type="button"
            className="btn"
            onClick={() => {
              closeSettings();
              openLauncher();
            }}
          >
            <FolderOpen size={14} />
            ランチャーを開く
          </button>
        </div>
      </div>
    </div>
  );
};

export const projectSettingsPlugin: SettingTabPlugin = {
  id: 'project',
  title: 'プロジェクト',
  icon: 'BookOpen',
  order: 40,
  keywords: ['プロジェクト', '世界', 'shinlapedia.yaml', 'パス', '暦', '切り替え', '統計', '設定ルート'],
  defaultValues: {},
  render: (props) => <ProjectSettingsTab {...props} />,
};
