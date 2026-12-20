import React from 'react';
import { FolderOpen } from 'lucide-react';
import { useProject } from '../../contexts/ProjectContext';
import { useSettings } from '../../contexts/SettingsContext';
import type { SettingTabPlugin, SettingTabProps } from '../../core/settings/types';

const ProjectSettingsTab: React.FC<SettingTabProps> = () => {
  const { project, openLauncher } = useProject();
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
          <div className="setting-desc">{wc?.subtitle || 'world.yaml に定義された世界設定プロジェクト'}</div>
        </div>
        <div className="setting-control" style={{ fontWeight: 700 }}>
          {wc?.title ?? '（world.yaml 未設定）'}
        </div>
      </div>

      <div className="setting-row">
        <div className="setting-info">
          <label className="setting-label">プロジェクトパス</label>
          <div className="setting-desc" style={{ wordBreak: 'break-all', fontFamily: 'var(--font-mono)' }}>
            {project.rootPath}
          </div>
        </div>
      </div>

      <div className="setting-row">
        <div className="setting-info">
          <label className="setting-label">構成サマリー</label>
          <div className="setting-desc">
            既定世界: {wc?.default_world ?? '-'} ／ 世界数: {wc?.worlds.length ?? 0} ／ 暦数:{' '}
            {wc?.calendars.length ?? 0}
          </div>
        </div>
        <div className="setting-control" style={{ fontSize: '0.82rem', color: 'var(--text-muted)', textAlign: 'right' }}>
          項目 {stats.entryCount} 件 / イベント {stats.eventCount} 件 / ルール {stats.rulesetCount} 件
        </div>
      </div>

      <div className="setting-row">
        <div className="setting-info">
          <label className="setting-label">検証ステータス</label>
          <div className="setting-desc">現在のスキーマおよび整合性検証の集計結果です。</div>
        </div>
        <div className="setting-control" style={{ fontSize: '0.84rem' }}>
          エラー {project.validation.errors.length} ／ 警告 {project.validation.warnings.length} ／ 未作成リンク{' '}
          {project.validation.missingLinks.length}
        </div>
      </div>

      <div className="setting-row">
        <div className="setting-info">
          <label className="setting-label">プロジェクトの切り替え</label>
          <div className="setting-desc">別の世界設定フォルダを開くか、新しい世界プロジェクトを作成します。</div>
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
  keywords: ['プロジェクト', '世界', 'world.yaml', 'パス', '暦', '切り替え', '統計'],
  defaultValues: {},
  render: (props) => <ProjectSettingsTab {...props} />,
};
