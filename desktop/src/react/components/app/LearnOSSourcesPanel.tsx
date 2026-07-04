import React, { useMemo, useRef, useState } from 'react';
import { useStore } from '../../stores';
import { ingestFileAsSource, educationApi } from '../../hooks/use-education-api';
import type { LearnOSSourceMetadata } from '../../../../../shared/learnos-sources';

// Golden Tree 品牌标识（来自 crystal-studio favicon.svg）
export const GoldenTreeIcon: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 48 46"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    style={{ color: 'var(--lo-brand-gold)' }}
    {...props}
  >
    <path
      d="M25.946 44.938c-.664.845-2.021.375-2.021-.698V33.937a2.26 2.26 0 0 0-2.262-2.262H10.287c-.92 0-1.456-1.04-.92-1.788l7.48-10.471c1.07-1.497 0-3.578-1.842-3.578H1.237c-.92 0-1.456-1.04-.92-1.788L10.013.474c.214-.297.556-.474.92-.474h28.894c.92 0 1.456 1.04.92 1.788l-7.48 10.471c-1.07 1.498 0 3.579 1.842 3.579h11.377c.943 0 1.473 1.088.89 1.83L25.947 44.94z"
      fill="currentColor"
    />
  </svg>
);

interface RadarData {
  concept: number;
  quiz: number;
  analogy: number;
  practical: number;
  reflection: number;
  debate: number;
}

const RADAR_FALLBACK: RadarData = {
  concept: 0, quiz: 0, analogy: 0, practical: 0, reflection: 0, debate: 0,
};

const KIND_LABEL: Record<string, string> = {
  pdf: 'PDF',
  markdown: 'MD',
  text: 'TXT',
  html: 'WEB',
  unknown: '文件',
};

const STATUS_LABEL: Record<string, string> = {
  pending: '排队中',
  parsing: '解析中',
  ready: '',
  error: '解析失败',
};

function SourceCard({
  source,
  selected,
  active,
  onToggle,
  onOpen,
  onDelete,
}: {
  source: LearnOSSourceMetadata;
  selected: boolean;
  active: boolean;
  onToggle: () => void;
  onOpen: () => void;
  onDelete: () => void;
}) {
  const busy = source.status === 'pending' || source.status === 'parsing';
  return (
    <div
      className={`learnos-crystal-card ${active ? 'active' : ''} ${source.status}`}
      data-kind={source.kind}
      onClick={onOpen}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => { if (e.key === 'Enter') onOpen(); }}
    >
      <div className="crystal-card-glare" />
      <div className="crystal-card-head">
        <input
          type="checkbox"
          checked={selected}
          disabled={source.status !== 'ready'}
          onClick={(e) => e.stopPropagation()}
          onChange={onToggle}
          title={selected ? '从对话上下文移除' : '加入对话上下文'}
        />
        <span className="crystal-card-title" title={source.title}>{source.title}</span>
        <span className={`source-tag kind-${source.kind}`}>{KIND_LABEL[source.kind] ?? source.kind}</span>
      </div>
      {busy && (
        <div className="crystal-card-status parsing">
          <span className="spinner">⌛</span> {STATUS_LABEL[source.status]}
        </div>
      )}
      {source.status === 'error' && (
        <div className="crystal-card-status error" title={source.error?.message}>
          ⚠ {source.error?.message ?? STATUS_LABEL.error}
        </div>
      )}
      {source.status === 'ready' && source.stats && (
        <div className="crystal-card-meta">
          {source.stats.pageCount ? `${source.stats.pageCount} 页 · ` : ''}
          {source.stats.chunkCount} 个知识块
        </div>
      )}
      <button
        className="crystal-card-delete"
        title="删除来源"
        onClick={(e) => { e.stopPropagation(); onDelete(); }}
      >
        ×
      </button>
    </div>
  );
}

export function LearnOSSourcesPanel() {
  const eduSources = useStore((s) => s.eduSources);
  const selectedSourceIds = useStore((s) => s.selectedSourceIds);
  const activeSourceId = useStore((s) => s.activeSourceId);
  const learningProfile = useStore((s) => s.learningProfile);
  const toggleSelectedSource = useStore((s) => s.toggleSelectedSource);
  const setActiveSource = useStore((s) => s.setActiveSource);
  const upsertEduSource = useStore((s) => s.upsertEduSource);
  const removeEduSource = useStore((s) => s.removeEduSource);
  const addToast = useStore((s) => s.addToast);

  const [isDragging, setIsDragging] = useState(false);
  const [ingesting, setIngesting] = useState<string | null>(null);
  const [inlineText, setInlineText] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  // 画像 → 雷达图数据（六维掌握度）；画像缺失时显示空雷达
  const radarData = useMemo<RadarData>(() => {
    const mastery = (learningProfile as Record<string, unknown> | null)?.mastery;
    if (mastery && typeof mastery === 'object') {
      return { ...RADAR_FALLBACK, ...(mastery as Partial<RadarData>) };
    }
    return RADAR_FALLBACK;
  }, [learningProfile]);

  const ingestFiles = async (files: FileList | File[]) => {
    for (const file of Array.from(files)) {
      setIngesting(file.name);
      try {
        const res = await ingestFileAsSource(file);
        upsertEduSource(res.source);
        if (res.source.status === 'error') {
          addToast(`「${file.name}」解析失败：${res.source.error?.message ?? '未知错误'}`, 'warning');
        }
      } catch (error) {
        addToast(
          `「${file.name}」灌入失败：${error instanceof Error ? error.message : String(error)}`,
          'error',
        );
      } finally {
        setIngesting(null);
      }
    }
  };

  const handleAddInlineText = async (e: React.FormEvent) => {
    e.preventDefault();
    const content = inlineText.trim();
    if (!content) return;
    setIngesting('文本片段');
    try {
      const res = await educationApi.createSource({
        title: content.slice(0, 40),
        input: { kind: 'inline_text', content, mediaType: 'text/plain' },
        parseNow: true,
      });
      upsertEduSource(res.source);
      setInlineText('');
    } catch (error) {
      addToast(`文本添加失败：${error instanceof Error ? error.message : String(error)}`, 'error');
    } finally {
      setIngesting(null);
    }
  };

  const handleDelete = async (sourceId: string) => {
    try {
      await educationApi.deleteSource(sourceId);
      removeEduSource(sourceId);
    } catch (error) {
      addToast(`删除失败：${error instanceof Error ? error.message : String(error)}`, 'error');
    }
  };

  const getRadarPath = () => {
    const center = 100;
    const r = 60;
    const angles = [0, 60, 120, 180, 240, 300];
    const keys: (keyof RadarData)[] = ['concept', 'quiz', 'analogy', 'practical', 'reflection', 'debate'];
    return keys
      .map((key, i) => {
        const value = Math.max(0, Math.min(100, radarData[key])) / 100;
        const angleRad = (angles[i] * Math.PI) / 180;
        const x = center + r * value * Math.sin(angleRad);
        const y = center - r * value * Math.cos(angleRad);
        return `${x},${y}`;
      })
      .join(' ');
  };

  return (
    <div className="learnos-sources-panel">
      {/* ── 品牌与标题 ── */}
      <div className="panel-section header-section">
        <h2><GoldenTreeIcon /> 源材料文献库</h2>
        <p className="section-subtitle">{eduSources.length} 份材料 · Grounding 知识引擎</p>
      </div>

      {/* ── 拖拽/点选灌入 ── */}
      <div className="panel-section upload-section">
        <input
          type="file"
          ref={fileInputRef}
          multiple
          style={{ display: 'none' }}
          accept=".pdf,.md,.markdown,.txt,.html,.htm"
          onChange={(e) => { if (e.target.files?.length) void ingestFiles(e.target.files); }}
        />
        <div
          className={`learnos-dropzone ${isDragging ? 'dragging' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            if (e.dataTransfer.files?.length) void ingestFiles(e.dataTransfer.files);
          }}
          onClick={() => fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => { if (e.key === 'Enter') fileInputRef.current?.click(); }}
        >
          {ingesting ? (
            <span className="upload-status-indicator">
              <span className="spinner">⌛</span> 正在灌入 {ingesting}…
            </span>
          ) : (
            <span>{isDragging ? '松开以添加材料' : '拖入 PDF / Markdown / 文本，或点击选择'}</span>
          )}
        </div>

        <form onSubmit={handleAddInlineText} className="add-source-form">
          <input
            type="text"
            placeholder="粘贴文本片段作为学习材料…"
            value={inlineText}
            onChange={(e) => setInlineText(e.target.value)}
          />
          <button type="submit" disabled={!inlineText.trim() || !!ingesting}>添加</button>
        </form>
      </div>

      {/* ── 来源卡片列表 ── */}
      <div className="panel-section sources-list-section">
        <h3>文献列表</h3>
        <div className="sources-checkbox-list">
          {eduSources.length === 0 && (
            <p className="sources-empty-hint">还没有学习材料。添加第一份材料以解锁研学对话。</p>
          )}
          {eduSources.map((source) => (
            <SourceCard
              key={source.sourceId}
              source={source}
              selected={selectedSourceIds.includes(source.sourceId)}
              active={activeSourceId === source.sourceId}
              onToggle={() => toggleSelectedSource(source.sourceId)}
              onOpen={() => setActiveSource(source.sourceId)}
              onDelete={() => void handleDelete(source.sourceId)}
            />
          ))}
        </div>
      </div>

      {/* ── 画像掌握度雷达图 ── */}
      <div className="panel-section profile-section">
        <h3>📊 研学掌握度画像</h3>
        <div className="radar-chart-container">
          <svg viewBox="0 0 200 200" className="radar-svg">
            <polygon points="100,40 152,70 152,130 100,160 48,130 48,70" className="grid-polygon outer" />
            <polygon points="100,70 126,85 126,115 100,130 74,115 74,85" className="grid-polygon inner" />
            <line x1="100" y1="100" x2="100" y2="40" className="axis-line" />
            <line x1="100" y1="100" x2="152" y2="70" className="axis-line" />
            <line x1="100" y1="100" x2="152" y2="130" className="axis-line" />
            <line x1="100" y1="100" x2="100" y2="160" className="axis-line" />
            <line x1="100" y1="100" x2="48" y2="130" className="axis-line" />
            <line x1="100" y1="100" x2="48" y2="70" className="axis-line" />
            <text x="100" y="32" textAnchor="middle">概念</text>
            <text x="162" y="68" textAnchor="start">练习</text>
            <text x="162" y="142" textAnchor="start">类比</text>
            <text x="100" y="174" textAnchor="middle">实操</text>
            <text x="38" y="142" textAnchor="end">复盘</text>
            <text x="38" y="68" textAnchor="end">对垒</text>
            <polygon points={getRadarPath()} className="data-polygon" />
          </svg>
        </div>
        <div className="radar-stats-legend">
          <div>概念掌握: {radarData.concept}%</div>
          <div>练习通过: {radarData.quiz}%</div>
          <div>类比例证: {radarData.analogy}%</div>
          <div>实操沙盒: {radarData.practical}%</div>
          <div>复盘反思: {radarData.reflection}%</div>
          <div>辩论抗压: {radarData.debate}%</div>
        </div>
      </div>
    </div>
  );
}
