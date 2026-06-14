import { type ReactNode, useEffect, useState } from "react"
import {
  ChevronLeft,
  LayoutList,
  Mic,
  Minus,
  PanelLeft,
  Paperclip,
  Plus,
  Send,
  Settings,
  Square,
  Workflow,
  X,
} from "lucide-react"

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip"

type ThemeId =
  | "warm-paper"
  | "new-warm-paper"
  | "midnight"
  | "midnight-contrast"
  | "high-contrast"
  | "grass-aroma"
  | "contemplation"
  | "deep-think"
  | "delve"
  | "absolutely"

const themes: Array<{ id: ThemeId; label: string; note: string }> = [
  { id: "warm-paper", label: "暖纸", note: "原版温润纸面" },
  { id: "new-warm-paper", label: "新暖纸", note: "原版新版默认" },
  { id: "midnight", label: "午夜", note: "深色沉浸" },
  { id: "midnight-contrast", label: "青夜高对比", note: "深色高辨识" },
  { id: "high-contrast", label: "高对比", note: "强阅读对比" },
  { id: "grass-aroma", label: "草木香", note: "浅绿纸面" },
  { id: "contemplation", label: "静思", note: "低刺激长读" },
  { id: "deep-think", label: "深思", note: "深色推理态" },
  { id: "delve", label: "Delve", note: "资料研究态" },
  { id: "absolutely", label: "Absolutely", note: "实验强风格" },
]

const sessions = [
  {
    title: "Gap note 读取与回应",
    meta: "今天 15:26 · workflow",
    active: true,
  },
  {
    title: "写作自省复盘",
    meta: "昨天 · workflow",
    active: false,
  },
  {
    title: "PDF 标记处理记录",
    meta: "周三 · workflow",
    active: false,
  },
]

const workflowItems = [
  {
    phase: "输入理解",
    nodes: [
      { label: "读取 gap note", kind: "pipeline", status: "done", tokens: "0.6k" },
      { label: "提取今天的关注点", kind: "log", status: "done", tokens: "0.9k" },
    ],
  },
  {
    phase: "回应生成",
    nodes: [
      { label: "形成回应框架", kind: "pipeline", status: "done", tokens: "1.1k" },
      { label: "写出 Hanako 回复", kind: "agent", status: "running", tokens: "1.4k" },
    ],
  },
  {
    phase: "沉淀",
    nodes: [
      { label: "整理可复用经验", kind: "log", status: "done", tokens: "0.4k" },
    ],
  },
]

const resolutionRows = [
  ["1K", "1024×1024", "1536×1024", "1024×1536"],
  ["2K", "2048×2048", "2560×1440", "1440×2560"],
  ["4K", "2880×2880", "3840×2160", "2160×3840"],
]

function App() {
  const [theme, setTheme] = useState<ThemeId>("warm-paper")
  const [settingsOpen, setSettingsOpen] = useState(false)

  useEffect(() => {
    const html = document.documentElement
    const body = document.body
    const previousTheme = html.dataset.theme
    const previousPlatform = html.dataset.platform
    const hadPaperTexture = body.classList.contains("paper-texture")

    html.dataset.theme = theme
    html.dataset.platform = "win32"
    body.classList.add("paper-texture")

    return () => {
      if (previousTheme) {
        html.dataset.theme = previousTheme
      } else {
        delete html.dataset.theme
      }

      if (previousPlatform) {
        html.dataset.platform = previousPlatform
      } else {
        delete html.dataset.platform
      }

      if (!hadPaperTexture) {
        body.classList.remove("paper-texture")
      }
    }
  }, [theme])

  return (
    <TooltipProvider>
      <div className="app-shell prototype-desktop-root" data-theme={theme}>
        <AppTitlebar onOpenSettings={() => setSettingsOpen(true)} />
        <div className="app">
          <ChatSidebar onOpenSettings={() => setSettingsOpen(true)} />
          <main className="main-content">
            <ChatPage />
            <Composer />
          </main>
          <WorkspaceRail />
        </div>
        <SettingsPanel
          open={settingsOpen}
          theme={theme}
          onOpenChange={setSettingsOpen}
          onThemeChange={setTheme}
        />
      </div>
    </TooltipProvider>
  )
}

function AppTitlebar({ onOpenSettings }: { onOpenSettings: () => void }) {
  return (
    <header className="titlebar">
      <div className="tb-left-group">
        <ToolbarIcon label="切换会话栏">
          <button className="tb-toggle tb-toggle-left active" type="button">
            <PanelLeft aria-hidden />
          </button>
        </ToolbarIcon>
        <ToolbarIcon label="新会话">
          <button className="tb-new-session" type="button">
            <Plus aria-hidden />
          </button>
        </ToolbarIcon>
      </div>

      <div className="tb-center-title">
        <span>HanaAgent</span>
        <span className="tb-center-divider">/</span>
        <span>Gap note 读取</span>
      </div>

      <div className="tb-right-group">
        <ToolbarIcon label="设置">
          <button className="tb-toggle tb-toggle-preview" type="button" onClick={onOpenSettings}>
            <Settings aria-hidden />
          </button>
        </ToolbarIcon>
        <ToolbarIcon label="切换工作栏">
          <button className="tb-toggle tb-toggle-right" type="button">
            <LayoutList aria-hidden />
          </button>
        </ToolbarIcon>
      </div>

      <div className="window-controls" aria-label="窗口控制">
        <button className="wc-btn" type="button" aria-label="最小化">
          <Minus aria-hidden />
        </button>
        <button className="wc-btn" type="button" aria-label="最大化">
          <Square aria-hidden />
        </button>
        <button className="wc-btn wc-close" type="button" aria-label="关闭">
          <X aria-hidden />
        </button>
      </div>
    </header>
  )
}

function ChatSidebar({ onOpenSettings }: { onOpenSettings: () => void }) {
  return (
    <aside className="sidebar" id="sidebar">
      <div className="sidebar-inner">
        <div className="sidebar-chat-content">
          <div className="sidebar-header">
            <div className="sidebar-title">HANA</div>
            <div className="sidebar-header-actions">
              <ToolbarIcon label="新建">
                <button className="sidebar-action-btn" type="button">
                  <Plus aria-hidden />
                </button>
              </ToolbarIcon>
              <ToolbarIcon label="设置">
                <button className="sidebar-action-btn" type="button" onClick={onOpenSettings}>
                  <Settings aria-hidden />
                </button>
              </ToolbarIcon>
              <ToolbarIcon label="收起">
                <button className="sidebar-action-btn" type="button">
                  <ChevronLeft aria-hidden />
                </button>
              </ToolbarIcon>
            </div>
          </div>

          <button className="sidebar-activity-bar sidebar-bridge-card" type="button">
            <Workflow aria-hidden />
            <span>Workflow</span>
            <span className="sidebar-bridge-dot connected" />
          </button>

          <div className="session-list">
            <div className="session-date-label">最近会话</div>
            <div className="prototype-session-list">
              {sessions.map((session) => (
                <button
                  className={`session-item${session.active ? " active" : ""}`}
                  key={session.title}
                  type="button"
                >
                  <span className="session-item-title">{session.title}</span>
                  <span className="session-item-meta">{session.meta}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </aside>
  )
}

function ChatPage() {
  return (
    <section className="chat-area" data-selectable="true">
      <div className="prototype-chat-column">
        <div className="messageGroup messageGroupUser">
          <div className="message messageUser">
            你读取一下我今天 gap note 的笔记，不需要写进虎鲸笔记啥的，我需要你读取一下，看一下我今天在想什么。
          </div>
        </div>

        <div className="messageGroup messageGroupAssistant">
          <div className="avatarRow">
            <Avatar size="sm">
              <AvatarImage src="/hana/Hanako.png" alt="Hanako" />
              <AvatarFallback>H</AvatarFallback>
            </Avatar>
            <span>Hanako</span>
          </div>

          <button className="processFoldSummary" type="button">
            <span>›</span>
            <span>思考完成</span>
          </button>

          <WorkflowInlinePreview />

          <article className="message messageAssistant md-content">
            <p>我读到了。</p>
            <p>
              你今天记了四段，其实是从一个轻快的起点落到了很深的自我审视里。
            </p>
            <p>
              “做了去标记的 pdf 技能”像是顺手的记号，一件事情完成了，简简单单记一笔。
              然后你开始问自己一个锋利的问题：过去说自己那么喜欢写作，但这几年既没写也没发，
              那你过去享受到底是写作本身，还是被关注的感觉？
            </p>
            <p>
              你最后用了一个很绝对的判断收尾：“在聊天中寻求对方的认可或欣赏，其实是一种幻觉”。
              这不像在告别什么，更像是在描述一个已经完成的变化。
            </p>

            <section className="prototype-inline-note" aria-label="改动汇总">
              <h3>改动汇总</h3>
              <p>三个文件：</p>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>文件</TableHead>
                    <TableHead>改了什么</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  <TableRow>
                    <TableCell>
                      <code>added-models.yaml</code>
                    </TableCell>
                    <TableCell>
                      Agnes 加了 <code>media.image_generation</code> 段
                    </TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell>
                      <code>image-gen/config.json</code>
                    </TableCell>
                    <TableCell>更新了三个供应商的默认分辨率和参数</TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell>
                      <code>resolution-tiers.ts</code>
                    </TableCell>
                    <TableCell>新增自定义尺寸映射表，按你的规格精确匹配</TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </section>

            <section className="prototype-inline-note" aria-label="分辨率映射">
              <h3>现在的分辨率映射</h3>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>档位</TableHead>
                    <TableHead>正方形</TableHead>
                    <TableHead>横版</TableHead>
                    <TableHead>竖版</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {resolutionRows.map((row) => (
                    <TableRow key={row[0]}>
                      {row.map((cell, index) => (
                        <TableCell key={cell}>
                          {index === 0 ? <strong>{cell}</strong> : cell}
                        </TableCell>
                      ))}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <p>
                选择对应的比例就能拿到精确尺寸：1K 选 3:2 或 2:3，2K/4K 选 16:9 或 9:16。
              </p>
            </section>
          </article>
        </div>
      </div>
    </section>
  )
}

function Composer() {
  return (
    <div className="input-area">
      <div className="input-wrapper prototype-input-wrapper">
        <textarea
          aria-label="输入消息"
          className="prototype-composer-textarea"
          placeholder="给 Hana 发送消息..."
          rows={2}
        />
        <div className="prototype-composer-toolbar">
          <div className="prototype-composer-tools">
            <button className="sidebar-action-btn" type="button" aria-label="添加附件">
              <Paperclip aria-hidden />
            </button>
            <button className="sidebar-action-btn" type="button" aria-label="语音输入">
              <Mic aria-hidden />
            </button>
          </div>
          <button className="prototype-send-btn" type="button">
            <Send aria-hidden />
            <span>发送</span>
          </button>
        </div>
      </div>
    </div>
  )
}

function WorkspaceRail() {
  return (
    <aside className="jian-sidebar" id="jianSidebar">
      <div className="resize-handle resize-handle-left" />
      <div className="jian-sidebar-inner">
        <div className="prototype-right-shell">
          <WorkflowPanel />
        </div>
      </div>
    </aside>
  )
}

function WorkflowInlinePreview() {
  return (
    <div className="prototype-workflow-inline" role="status" aria-label="Workflow 状态">
      <span className="prototype-workflow-inline-icon">
        <Workflow aria-hidden />
      </span>
      <span className="prototype-workflow-inline-main">
        <b>Gap note 读取复盘</b>
        <small>4 个节点 · 3.4k tokens</small>
      </span>
      <span className="prototype-workflow-dots" aria-hidden>
        <i data-kind="pipeline" />
        <i data-kind="log" />
        <i data-kind="pipeline" />
        <i data-kind="agent" data-status="running" />
      </span>
      <span className="prototype-workflow-inline-status">运行中</span>
    </div>
  )
}

function WorkflowPanel() {
  return (
    <section className="prototype-workflow-card" aria-label="Workflow">
      <button className="prototype-workflow-card-header" type="button" aria-expanded="true">
        <span className="prototype-workflow-chevron">⌄</span>
        <span className="prototype-workflow-title">Workflow</span>
        <span className="prototype-workflow-count">1</span>
      </button>

      <div className="prototype-workflow-list">
        <div className="prototype-workflow-item-card">
          <button className="prototype-workflow-row" type="button" data-status="running" aria-expanded="true">
            <span className="prototype-status-icon prototype-status-running" aria-hidden>
              ◌
            </span>
            <span className="prototype-workflow-name">Gap note 读取复盘</span>
            <span className="prototype-agent-count">4 个节点</span>
            <span className="prototype-token-sum">3.4k</span>
            <span className="prototype-duration">18s</span>
          </button>

          <div className="prototype-node-list">
            {workflowItems.map((phase) => (
              <div className="prototype-phase-section" key={phase.phase}>
                <button className="prototype-phase-header" type="button" aria-expanded="true">
                  <span className="prototype-workflow-chevron">⌄</span>
                  <span className="prototype-phase-name">{phase.phase}</span>
                  <span className="prototype-header-dots">
                    {phase.nodes.map((node) => (
                      <i data-kind={node.kind} data-status={node.status} key={node.label} />
                    ))}
                  </span>
                  <span className="prototype-phase-count">
                    {phase.nodes.filter((node) => node.status === "done").length}/{phase.nodes.length}
                  </span>
                </button>

                <div className="prototype-phase-nodes">
                  {phase.nodes.map((node) => (
                    <button
                      className="prototype-node-row"
                      data-status={node.status}
                      key={node.label}
                      type="button"
                    >
                      <span
                        className={`prototype-status-icon prototype-status-${node.status}`}
                        aria-hidden
                      >
                        {node.status === "done" ? "✓" : "◌"}
                      </span>
                      <span className="prototype-step-icon" data-kind={node.kind} />
                      <span className="prototype-node-name">{node.label}</span>
                      <span className="prototype-node-tokens">{node.tokens}</span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}

function SettingsPanel({
  open,
  theme,
  onOpenChange,
  onThemeChange,
}: {
  open: boolean
  theme: ThemeId
  onOpenChange: (open: boolean) => void
  onThemeChange: (theme: ThemeId) => void
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent className="prototype-settings-sheet" data-theme={theme}>
        <SheetHeader>
          <SheetTitle>设置</SheetTitle>
          <SheetDescription>主题收在这里，主页面保持原版对话壳层与 workflow 侧栏。</SheetDescription>
        </SheetHeader>

        <div className="prototype-settings-body">
          <section className="prototype-settings-section">
            <div className="prototype-settings-heading">
              <h3>主题</h3>
              <Badge variant="outline">{themes.length} 套原版风格</Badge>
            </div>
            <div className="prototype-theme-list">
              {themes.map((item) => (
                <button
                  className={`prototype-theme-option${theme === item.id ? " active" : ""}`}
                  key={item.id}
                  type="button"
                  onClick={() => onThemeChange(item.id)}
                >
                  <span className="prototype-theme-swatch" data-theme={item.id} />
                  <span>
                    <b>{item.label}</b>
                    <small>{item.note}</small>
                  </span>
                </button>
              ))}
            </div>
          </section>
        </div>

        <SheetFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            关闭
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}

function ToolbarIcon({ children, label }: { children: ReactNode; label: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}

export default App
