import React, { useEffect, useMemo, useRef, useState } from 'react';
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

const RADAR_KEYS: (keyof RadarData)[] = ['concept', 'quiz', 'analogy', 'practical', 'reflection', 'debate'];

function asViewRecord(value: unknown): Record<string, unknown> {
  const record = value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
  const current = record.current;
  return current && typeof current === 'object' && !Array.isArray(current) ? current as Record<string, unknown> : record;
}

function assessmentScore(record: Record<string, unknown>) {
  if (typeof record.masteryScore === 'number') return record.masteryScore <= 1 ? record.masteryScore * 100 : record.masteryScore;
  const updates = Array.isArray(record.masteryUpdates) ? record.masteryUpdates : [];
  const scores = updates
    .map((item) => asViewRecord(item).mastery)
    .filter((value): value is number => typeof value === 'number');
  if (!scores.length) return 0;
  const average = scores.reduce((sum, value) => sum + value, 0) / scores.length;
  return average <= 1 ? average * 100 : average;
}

export function mapAssessmentToRadarData(assessments: unknown[]): RadarData {
  const buckets: Record<keyof RadarData, number[]> = {
    concept: [], quiz: [], analogy: [], practical: [], reflection: [], debate: [],
  };
  for (const assessment of assessments) {
    const record = asViewRecord(assessment);
    const text = [record.aspect, record.tag, record.topic, record.kind].map((value) => String(value ?? '').toLowerCase()).join(' ');
    const key = text.includes('quiz') || text.includes('自测') || text.includes('练习')
      ? 'quiz'
      : text.includes('analogy') || text.includes('类比')
        ? 'analogy'
        : text.includes('practical') || text.includes('hands-on') || text.includes('lab') || text.includes('实操')
          ? 'practical'
          : text.includes('reflection') || text.includes('复盘') || text.includes('反思')
            ? 'reflection'
            : text.includes('debate') || text.includes('辩论') || text.includes('对垒')
              ? 'debate'
              : text.includes('concept') || text.includes('mastery') || text.includes('概念')
                ? 'concept'
                : null;
    if (key) buckets[key].push(Math.round(Math.max(0, Math.min(100, assessmentScore(record)))));
  }
  return RADAR_KEYS.reduce((acc, key) => {
    const values = buckets[key];
    acc[key] = values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : 0;
    return acc;
  }, { ...RADAR_FALLBACK });
}

function getCourseSpaces(workspace: unknown) {
  const record = asViewRecord(workspace);
  const rawSpaces = Array.isArray(record.spaces)
    ? record.spaces
    : record.index || record.course
      ? [{ id: 'course-workspace', title: record.title, index: record.index || record }]
      : [];
  return rawSpaces.map((space) => {
    const item = asViewRecord(space);
    const index = asViewRecord(item.index);
    const files = Array.isArray(index.files) ? index.files : Array.isArray(item.files) ? item.files : [];
    return {
      id: String(item.id || item.courseId || item.title || 'course-workspace'),
      title: String(item.title || asViewRecord(index.course).title || '课程空间'),
      files: files.map((file) => {
        const current = asViewRecord(file);
        return {
          path: String(current.path || current.filePath || ''),
          title: String(current.title || current.path || current.filePath || '课程材料'),
          summary: current.summary ? String(current.summary) : '',
        };
      }),
    };
  });
}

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
  const assessments = useStore((s) => s.assessments);
  const courseWorkspace = useStore((s) => s.courseWorkspace);
  const activeSpace = useStore((s) => s.activeSpace);
  const setCourseWorkspace = useStore((s) => s.setCourseWorkspace);
  const setActiveSpace = useStore((s) => s.setActiveSpace);
  const toggleSelectedSource = useStore((s) => s.toggleSelectedSource);
  const setActiveSource = useStore((s) => s.setActiveSource);
  const upsertEduSource = useStore((s) => s.upsertEduSource);
  const removeEduSource = useStore((s) => s.removeEduSource);
  const addToast = useStore((s) => s.addToast);

  const [isDragging, setIsDragging] = useState(false);
  const [ingesting, setIngesting] = useState<string | null>(null);
  const [inlineText, setInlineText] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const spaces = useMemo(() => getCourseSpaces(courseWorkspace), [courseWorkspace]);
  const selectedCourseSpace = spaces.find((space) => space.id === activeSpace);
  const isLibrarySpace = activeSpace === 'library';

  useEffect(() => {
    let cancelled = false;
    void educationApi.fetchCourseWorkspace()
      .then((workspace) => {
        if (!cancelled) setCourseWorkspace(workspace);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [setCourseWorkspace]);

  // 画像 → 雷达图数据（六维掌握度）；画像缺失时显示空雷达
  const radarData = useMemo<RadarData>(() => {
    const fromAssessments = mapAssessmentToRadarData(assessments);
    const mastery = (learningProfile as Record<string, unknown> | null)?.mastery;
    const optimistic = mastery && typeof mastery === 'object' ? mastery as Partial<RadarData> : {};
    return RADAR_KEYS.reduce((acc, key) => {
      acc[key] = Math.max(fromAssessments[key], Number(optimistic[key] || 0));
      return acc;
    }, { ...RADAR_FALLBACK });
  }, [assessments, learningProfile]);
  const hasRadarData = RADAR_KEYS.some((key) => radarData[key] > 0);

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
        <select
          aria-label="learnos-space-select"
          className="learnos-space-select"
          value={activeSpace}
          onChange={(event) => setActiveSpace(event.target.value)}
        >
          <option value="library">我的文献库</option>
          {spaces.map((space) => (
            <option key={space.id} value={space.id}>{space.title}</option>
          ))}
        </select>
      </div>

      {/* ── 拖拽/点选灌入 ── */}
      {isLibrarySpace && <div className="panel-section upload-section">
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
      </div>}

      {/* ── 来源卡片列表 ── */}
      <div className="panel-section sources-list-section">
        <h3>文献列表</h3>
        <div className="sources-checkbox-list">
          {!isLibrarySpace && (
            <p className="sources-empty-hint">课程材料，暂不支持勾选进对话</p>
          )}
          {!isLibrarySpace && selectedCourseSpace?.files.map((file) => (
            <div key={file.path || file.title} className="learnos-course-material-row">
              <span className="learnos-course-material-title">{file.title}</span>
              <span className="learnos-course-material-path">{file.path}</span>
              {file.summary && <span className="learnos-course-material-summary">{file.summary}</span>}
            </div>
          ))}
          {isLibrarySpace && eduSources.length === 0 && (
            <p className="sources-empty-hint">还没有学习材料。添加第一份材料以解锁研学对话。</p>
          )}
          {isLibrarySpace && eduSources.map((source) => (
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
          {!hasRadarData ? (
            <p className="learnos-radar-empty">完成研学互动后生成掌握度画像</p>
          ) : (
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
          )}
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
