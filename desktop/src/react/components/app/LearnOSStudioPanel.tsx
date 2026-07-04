import React, { useState, useEffect, useRef } from 'react';
import { useStore } from '../../stores';
import { educationApi } from '../../hooks/use-education-api';
import type { LearnOSNote, LearnOSNoteType } from '../../../../../shared/learnos-notes';

// 研学回答风格（借鉴 Reviva ANSWER_STYLE_DIRECTIVES，经 learnos/turn 注入）
const ANSWER_STYLES = [
  { key: 'socratic', label: '苏格拉底式' },
  { key: 'structured', label: '结构化' },
  { key: 'exam', label: '应试精练' },
  { key: 'patient', label: '循循善诱' },
] as const;

interface NoteCard {
  id: string;
  title: string;
  content: string;
  type: LearnOSNoteType;
  tag?: string;
  mermaid?: string;
}

type AssessmentAspect = 'concept' | 'quiz' | 'analogy' | 'practical' | 'reflection' | 'debate';

function noteToCard(note: LearnOSNote): NoteCard {
  return {
    id: note.noteId,
    title: note.title,
    content: note.content,
    type: note.type,
    tag: note.tag,
    mermaid: note.mermaid,
  };
}

function createOptimisticNote(card: Omit<NoteCard, 'id'>): LearnOSNote {
  const now = new Date().toISOString();
  const noteId = `note_${Date.now().toString(16).padStart(16, '0')}${Math.floor(Math.random() * 0xffff).toString(16).padStart(4, '0')}`;
  return {
    schemaVersion: 1,
    noteId,
    studentId: 'self',
    folderId: null,
    title: card.title,
    content: card.content,
    type: card.type,
    ...(card.tag ? { tag: card.tag } : {}),
    ...(card.mermaid ? { mermaid: card.mermaid } : {}),
    createdAt: now,
    updatedAt: now,
  };
}

export function LearnOSStudioPanel() {
  const selectedSourceIds = useStore((s) => s.selectedSourceIds);
  const learningProfile = useStore((s) => s.learningProfile);
  const setLearningProfile = useStore((s) => s.setLearningProfile);
  const notes = useStore((s) => s.notes);
  const setNotes = useStore((s) => s.setNotes);
  const setNoteFolders = useStore((s) => s.setNoteFolders);
  const upsertNote = useStore((s) => s.upsertNote);
  const removeNote = useStore((s) => s.removeNote);
  const addToast = useStore((s) => s.addToast);
  const [answerStyle, setAnswerStyle] = useState<string>('socratic');
  const cards = notes.map(noteToCard);

  // 掌握度信号：乐观更新画像雷达 + 上报 learnos/turn（后台异步，失败不阻塞 UI）
  const onTriggerAssessment = (aspect: AssessmentAspect, val: number) => {
    const prev = (learningProfile ?? { studentId: 'self' }) as Record<string, unknown>;
    const mastery = { ...((prev.mastery as Record<string, number>) ?? {}), [aspect]: val };
    setLearningProfile({ ...prev, studentId: String(prev.studentId ?? 'self'), mastery });
    void educationApi
      .postLearnOSTurn({
        learningSignal: `studio:${aspect}`,
        topic: aspect,
        sourceIds: selectedSourceIds,
        answerStyle,
      })
      .catch(() => { /* 后端未就绪时静默，画像以本地乐观值展示 */ });
  };
  const [selectedCardIds, setSelectedCardIds] = useState<string[]>([]);
  const [newTitle, setNewTitle] = useState('');
  const [newContent, setNewContent] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);

  // 辩论对垒频道状态
  const [debateMessages, setDebateMessages] = useState<Array<{ role: 'lan' | 'yu' | 'user', text: string }>>([
    { role: 'lan', text: '【岚】: 从源文献的 Level 2 light OCR 来看，使用 PaddleOCR 结合 ONNX Node 封装完全替代了 Python，在桌面端打包极其轻量且避开了显存崩溃！' },
    { role: 'yu', text: '【隅】: 等等，ONNX 确实轻量，但在密集公式和单元格合并的大型学术 PDF 下，Level 2 会产生版面解析漂移。这里必须通过 MinerU 的独立微服务作为高级兜底，不然引用链就会死锁！' }
  ]);
  const [userSpeech, setUserSpeech] = useState('');
  
  // 播客声音研习会状态
  const [isPlayingPodcast, setIsPlayingPodcast] = useState(false);
  const [podcastText, setPodcastText] = useState('欢迎来到 LearnOS 声音研习会。今天岚老师与隅老师将为您拆解多模态 RAG 以及本地 OCR 的最佳工程实践...');
  const [speechEngine, setSpeechEngine] = useState<'spark' | 'local'>('local');

  const synthRef = useRef<SpeechSynthesis | null>(null);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      synthRef.current = window.speechSynthesis;
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void educationApi.listNotes('self')
      .then((res) => {
        if (cancelled) return;
        setNotes(res.notes ?? []);
        setNoteFolders(res.folders ?? []);
      })
      .catch((error) => {
        if (!cancelled) {
          addToast(`笔记装载失败：${error instanceof Error ? error.message : String(error)}`, 'error');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [setNotes, setNoteFolders, addToast]);

  const handleToggleCardSelection = (id: string) => {
    if (selectedCardIds.includes(id)) {
      setSelectedCardIds(selectedCardIds.filter(cid => cid !== id));
    } else {
      setSelectedCardIds([...selectedCardIds, id]);
    }
  };

  const persistNoteCard = async (card: Omit<NoteCard, 'id'>) => {
    const optimistic = createOptimisticNote(card);
    upsertNote(optimistic);
    try {
      const res = await educationApi.createNote({
        studentId: 'self',
        title: card.title,
        content: card.content,
        type: card.type,
        ...(card.tag ? { tag: card.tag } : {}),
        ...(card.mermaid ? { mermaid: card.mermaid } : {}),
      });
      removeNote(optimistic.noteId);
      upsertNote(res.note);
      return res.note;
    } catch (error) {
      removeNote(optimistic.noteId);
      addToast(`笔记保存失败：${error instanceof Error ? error.message : String(error)}`, 'error');
      return null;
    }
  };

  const handleAddCard = (e: React.FormEvent) => {
    e.preventDefault();
    if (newTitle.trim() && newContent.trim()) {
      void persistNoteCard({
        title: newTitle.trim(),
        content: newContent.trim(),
        type: 'general'
      }).then((note) => {
        if (!note) return;
        setNewTitle('');
        setNewContent('');
        setShowAddForm(false);
        onTriggerAssessment('concept', 85);
      });
    }
  };

  const handleDeleteCard = (id: string) => {
    const note = notes.find((item) => item.noteId === id);
    if (!note) return;
    removeNote(id);
    setSelectedCardIds((current) => current.filter((cardId) => cardId !== id));
    void educationApi.deleteNote(id, 'self')
      .then((res) => {
        if (!res.deleted) upsertNote(note);
      })
      .catch((error) => {
        upsertNote(note);
        addToast(`笔记删除失败：${error instanceof Error ? error.message : String(error)}`, 'error');
      });
  };

  // 触发研学工坊的卡片转换逻辑
  const handleWorkshopAction = (action: 'quiz' | 'analogy' | 'practical') => {
    if (selectedCardIds.length === 0) return;
    
    if (action === 'quiz') {
      const quizCard: Omit<NoteCard, 'id'> = {
        title: '🧩 自测卡: 多模态架构测评',
        content: `【Socratic Quiz】\n问题：如果本地 PDF 中既包含矢量文本，又掺杂了扫描插图，LearnOS 会如何调度 Ingestion 解析？\n\n答案：Level 1 原生提取矢量文本；识别出字符密度不足后，自动将插图图片分流至 Level 2 的 ONNX OCR 引擎。`,
        type: 'quiz'
      };
      void persistNoteCard(quizCard).then((note) => { if (note) onTriggerAssessment('quiz', 88); });
    } else if (action === 'analogy') {
      const analogyCard: Omit<NoteCard, 'id'> = {
        title: '📊 类比图: Layout-Aware 切片管道',
        content: '通过图解展示 Ingestion -> Chunking -> Vector -> Grounding 的完整引用回溯。',
        type: 'analogy',
        mermaid: `graph TD\n    A[Ingest Document] --> B{Vector PDF?}\n    B -->|Yes| C[Level 1 Text Extract]\n    B -->|No| D[Level 2 ONNX OCR]\n    C & D --> E[Layout-Aware Chunking]\n    E --> F[LanceDB Vector Embed]`
      };
      void persistNoteCard(analogyCard).then((note) => { if (note) onTriggerAssessment('analogy', 82); });
    } else {
      const practicalCard: Omit<NoteCard, 'id'> = {
        title: '💻 实操沙盒: Web Audio API 流播放',
        content: '以下是 Float32Array 泵入 AudioContext 音频队列的跨平台无崩溃播放逻辑：',
        type: 'practical',
        tag: '0-Native Node'
      };
      void persistNoteCard(practicalCard).then((note) => { if (note) onTriggerAssessment('practical', 70); });
    }
    setSelectedCardIds([]);
  };

  // 模拟 Socratic 论战插话
  const handleDebateSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (userSpeech.trim()) {
      const nextMessages = [
        ...debateMessages,
        { role: 'user' as const, text: `【我】: ${userSpeech.trim()}` }
      ];
      setDebateMessages(nextMessages);
      setUserSpeech('');
      onTriggerAssessment('debate', 92);

      // 模拟老师对我的插话的回应
      setTimeout(() => {
        setDebateMessages(prev => [
          ...prev,
          { role: 'lan', text: '【岚】: 问得好！用户插话触发了我们的一次性策略注入，砚老师正在 Sidecar 审计你问题的难度与掌握度画像适配。' },
          { role: 'yu', text: '【隅】: 没错，但从对抗审查的角度出发，我们依旧需要确认，你刚才输入的问题是否严格依托勾选的源材料，否则会触发置信度拦截！' }
        ]);
        onTriggerAssessment('reflection', 95);
      }, 1200);
    }
  };

  // 声音研习会播客播放逻辑 (0-Key 本地降级 Web Speech API)
  const togglePodcast = () => {
    if (isPlayingPodcast) {
      if (synthRef.current) {
        synthRef.current.cancel();
      }
      setIsPlayingPodcast(false);
    } else {
      setIsPlayingPodcast(true);
      if (synthRef.current) {
        synthRef.current.cancel();
        
        // 分割剧本以实现老师交替对话的拟真感
        utteranceRef.current = new SpeechSynthesisUtterance(podcastText);
        utteranceRef.current.rate = 1.0;
        utteranceRef.current.onend = () => {
          setIsPlayingPodcast(false);
        };
        utteranceRef.current.onerror = () => {
          setIsPlayingPodcast(false);
        };
        synthRef.current.speak(utteranceRef.current);
      } else {
        // 纯模拟播放
        setTimeout(() => {
          setIsPlayingPodcast(false);
        }, 5000);
      }
    }
  };

  useEffect(() => {
    return () => {
      if (synthRef.current) {
        synthRef.current.cancel();
      }
    };
  }, []);

  return (
    <div className="learnos-studio-panel">
      {/* ── 研学工坊顶部 ── */}
      <div className="panel-section header-section">
        <h2>🛠️ 研学工坊 Noteboard</h2>
        <p className="section-subtitle">笔记与卡片综合看板 · {selectedSourceIds.length} 份材料参与 Grounding</p>
        <div className="answer-style-chips">
          {ANSWER_STYLES.map((style) => (
            <button
              key={style.key}
              className={`style-chip ${answerStyle === style.key ? 'active' : ''}`}
              onClick={() => setAnswerStyle(style.key)}
              title={`研学回答风格：${style.label}`}
            >
              {style.label}
            </button>
          ))}
        </div>
      </div>

      {/* ── 笔记卡片网格 ── */}
      <div className="panel-section noteboard-grid-section">
        <div className="noteboard-toolbar">
          <button className="add-note-btn" onClick={() => setShowAddForm(!showAddForm)}>
            ➕ 新建笔记卡片
          </button>

          {selectedCardIds.length > 0 && (
            <div className="workshop-action-bar">
              <span className="selected-count">已选 {selectedCardIds.length} 张:</span>
              <button onClick={() => handleWorkshopAction('quiz')}>自测 Quiz</button>
              <button onClick={() => handleWorkshopAction('analogy')}>类比图</button>
              <button onClick={() => handleWorkshopAction('practical')}>实操 Sandbox</button>
            </div>
          )}
        </div>

        {showAddForm && (
          <form onSubmit={handleAddCard} className="new-note-card-form">
            <input
              type="text"
              placeholder="卡片标题..."
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              required
            />
            <textarea
              placeholder="卡片笔记内容..."
              value={newContent}
              onChange={(e) => setNewContent(e.target.value)}
              required
            />
            <div className="form-btns">
              <button type="submit">保存卡片</button>
              <button type="button" onClick={() => setShowAddForm(false)}>取消</button>
            </div>
          </form>
        )}

        <div className="notes-card-grid">
          {cards.map((card) => {
            const isSelected = selectedCardIds.includes(card.id);
            return (
              <div 
                key={card.id} 
                className={`note-card-item type-${card.type} ${isSelected ? 'selected' : ''}`}
                onClick={() => handleToggleCardSelection(card.id)}
              >
                <div className="card-select-badge">{isSelected ? '✓' : ''}</div>
                <button
                  type="button"
                  className="crystal-card-delete"
                  aria-label={`delete ${card.title}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDeleteCard(card.id);
                  }}
                >
                  ×
                </button>
                <h4>{card.title}</h4>
                <p>{card.content}</p>
                {card.tag && <span className="card-tag">{card.tag}</span>}
                {card.mermaid && (
                  <div className="card-mermaid-block">
                    <pre className="mermaid-code-text">{card.mermaid}</pre>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* ── Socratic 辩论对垒频道 ── */}
      <div className="panel-section debate-channel-section">
        <h3>👥 “看老师吵架” Socratic 辩论频道</h3>
        <p className="debate-meta">双角色气泡多重叠印效果 (mix-blend-mode: multiply)</p>
        
        <div className="debate-dialogues-flow">
          {debateMessages.map((msg, i) => (
            <div key={i} className={`debate-bubble role-${msg.role}`}>
              <div className="bubble-body">{msg.text}</div>
            </div>
          ))}
        </div>

        <form onSubmit={handleDebateSend} className="debate-input-form">
          <input
            type="text"
            placeholder="随时插话打断论战，表达你的观点..."
            value={userSpeech}
            onChange={(e) => setUserSpeech(e.target.value)}
          />
          <button type="submit">插话</button>
        </form>
      </div>

      {/* ── 声音研习会 Podcast ── */}
      <div className="panel-section podcast-section">
        <h3>🎙️ 声音研习会 (Audio Overview)</h3>
        <div className="podcast-player-card">
          <div className={`podcast-vinyl-disc ${isPlayingPodcast ? 'spinning' : ''}`}>
            <div className="disc-inner-label">LearnOS</div>
          </div>
          
          <div className="podcast-controls">
            <p className="podcast-desc">
              点击下方按钮，将上述勾选的文献与卡片内容，一键生成 AI 双人播客对话。
            </p>
            <div className="audio-engine-toggle">
              <button 
                className={`engine-btn ${speechEngine === 'spark' ? 'active' : ''}`}
                onClick={() => setSpeechEngine('spark')}
                title="已配置接口时流式回传PCM"
              >
                星火超拟真语音
              </button>
              <button 
                className={`engine-btn ${speechEngine === 'local' ? 'active' : ''}`}
                onClick={() => setSpeechEngine('local')}
                title="无接口时无缝降级到本地合成"
              >
                0-Key 离线本地降级
              </button>
            </div>
            
            <button 
              className={`podcast-play-btn ${isPlayingPodcast ? 'playing' : ''}`}
              onClick={togglePodcast}
            >
              {isPlayingPodcast ? '⏹️ 停止研习播客' : '▶️ 播放声音研习会'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
