import path from "path";
import { safeReadFile } from "../../shared/safe-fs.ts";
import { getPlatformPromptNote } from "../platform-prompt.ts";
import { collectWorkspaceInstructionFiles, formatWorkspaceInstructionFiles } from "../workspace-instruction-files.ts";
import { PROACTIVE_SUBAGENT_EXPERIMENT_ID, getResolvedExperimentValue } from "../../lib/experiments/registry.ts";
import { userProfilePath } from "../../lib/user-profile-store.ts";
import { formatAgentAppearancePrompt, readAgentAppearanceProfileResource } from "../../lib/agent-appearance-summary.ts";

export function _formatTeamRoster(this: any, isZh, options: any = {}) {
    const includeSelf = options.includeSelf !== false;
    if (!this._listAgents) return "";
    const allAgents = this._listAgents();
    const others = allAgents.filter(a => a.id !== this.id);
    if (others.length === 0) return "";
    const rosterAgents = includeSelf ? allAgents : others;
    return rosterAgents.map(a => {
      const tag = a.id === this.id ? (isZh ? "（你）" : " (you)") : "";
      const model = a.model ? ` [${a.model}]` : "";
      const desc = a.summary ? ` — ${a.summary}` : "";
      const nameLabel = a.name && a.name !== a.id ? `（${a.name}）` : "";
      return `- \`${a.id}\`${nameLabel}${tag}${model}${desc}`;
    }).join("\n");
  }

export function buildMemoryReflectionSnapshot(this: any,  options: any = {}) {
    const forceMemoryEnabled = Object.prototype.hasOwnProperty.call(options, "forceMemoryEnabled")
      ? options.forceMemoryEnabled
      : null;
    const memoryEnabled = typeof forceMemoryEnabled === "boolean"
      ? forceMemoryEnabled
      : this.memoryEnabled;
    const isZh = String(this._config.locale || "").startsWith("zh");
    const readFile = (filePath) => safeReadFile(filePath, "");

    const pinnedMd = readFile(path.join(this.agentDir, "pinned.md")).trim();
    const memoryMd = readFile(this.memoryMdPath).trim();
    const hasMemory = memoryMd && memoryMd !== "（暂无记忆）" && memoryMd !== "(No memory yet)";
    const existingMemory = memoryEnabled
      ? [
        pinnedMd
          ? (isZh ? `# 置顶记忆\n\n${pinnedMd}` : `# Pinned Memories\n\n${pinnedMd}`)
          : "",
        hasMemory
          ? (isZh ? `# 长期记忆\n\n${memoryMd}` : `# Long-Term Memory\n\n${memoryMd}`)
          : "",
      ].filter(Boolean).join("\n\n")
      : "";

    return {
      version: 1,
      locale: this._config.locale || "",
      agentId: this.id,
      agentName: this.agentName,
      userName: this.userName,
      identityAndPersonality: this.personality.trim(),
      userProfile: readFile(userProfilePath(this.userDir)).trim(),
      existingMemory,
      roster: this._formatTeamRoster(isZh, { includeSelf: false }),
    };
  }

  /**
   * 组装 system prompt
   * @param {object} [options]
   * @param {boolean} [options.forSubagent] - 为 subagent 构造的轻量 prompt：
   *   跳过记忆三段（规则 + pinned.md + memory.md）和团队 agent 名单。
   *   Subagent 是隔离子会话，不注入长期记忆和多 agent 协作上下文。
   * @param {string} [options.cwdOverride] - 覆盖 prompt 中“工作台”章节展示的 cwd。
   *   用于新建隔离 session 时，让 prompt 快照和实际执行目录保持一致。
   * @param {object} [options.targetModel] - 新会话即将使用的模型，用于判断是否能读取头像。
   */
export function buildSystemPrompt(this: any,  options: any = {}) {
    const forSubagent = !!options.forSubagent;
    const forceMemoryEnabled = Object.prototype.hasOwnProperty.call(options, "forceMemoryEnabled")
      ? options.forceMemoryEnabled
      : null;
    const cwdOverride = Object.prototype.hasOwnProperty.call(options, "cwdOverride")
      ? (typeof options.cwdOverride === "string" ? options.cwdOverride : "")
      : null;
    const targetModel = Object.prototype.hasOwnProperty.call(options, "targetModel")
      ? options.targetModel
      : null;
    const memoryEnabled = typeof forceMemoryEnabled === "boolean"
      ? forceMemoryEnabled
      : this.memoryEnabled;
    const isZh = String(this._config.locale || "").startsWith("zh");

    const readFile = (filePath) => safeReadFile(filePath, "");

    // identity + yuan + ishiki（复用 personality getter）
    const yuanType = this._config?.agent?.yuan || "tutor";
    if (!this._readYuan()) throw new Error(`Cannot find yuan "${yuanType}". Check lib/yuan/`);
    const ishiki = this.personality;

    // 可选文件
    const userMd = readFile(userProfilePath(this.userDir));
    const pinnedMd = readFile(path.join(this.agentDir, "pinned.md"));
    const memory = readFile(this.memoryMdPath);

    // 构建 section 分隔格式的 prompt
    const section = (title, content) => ["", "---", "", title, "", content];

    // Prompt 拼接遵循「静态前缀在前、动态尾部在后」原则，最大化跨 session 的 prefix
    // cache 命中率（KV cache / Anthropic prompt cache 都按严格前缀匹配）。
    // 顺序：平台 → 环境 → 行为指南（任务/经验/工具/安全/网页/设置/技能/团队）
    //      ── cache 分界线 ──
    //      用户档案 → ishiki（依赖 userName）→ 工作台 → 工作区说明文件 → 记忆规则/置顶/记忆 → 当前时间
    //
    // ishiki 放在用户档案之后：模板里有「你和{userName}是认识很久的人」这类引用，
    // 叙事顺序上先告诉模型"用户是谁"，再告诉它"你是谁、你和用户什么关系"。
    const parts = [
      isZh
        ? "你运行在 LearnOS 平台上，由 liliMozi 开发。"
        : "You are running on the LearnOS platform, developed by liliMozi.",
    ];
    const platformPrompt = getPlatformPromptNote({ platform: process.platform });
    if (platformPrompt) {
      parts.push(...section(
        isZh ? "# 执行环境" : "# Environment",
        platformPrompt
      ));
    }
    parts.push(isZh
      ? "\n你的所有文本输出都会直接展示给用户。每次回复都必须包含面向用户的正文内容，不允许只产生内部思考就结束回复。"
      : "\nAll your text output is displayed directly to the user. Every response must contain user-facing content; do not end a response with only internal thinking."
    );

    // 记忆整体开关：master && session 都开启才注入记忆相关 prompt
    // Subagent 场景下整块跳过（无记忆工具 = 规则和 pinned 也是孤儿噪音）
    // 注意：记忆块本身已下移到 prompt 末尾（见下方），这里只是预先准备好规则文本
    let memoryBlock = null;
    if (memoryEnabled && !forSubagent) {
      const memoryRule = isZh ? [
        "",
        "## 记忆使用规则",
        "",
        "记忆和用户档案是你内化的背景知识。你和" + this.userName + "是认识很久的人，这些事你本来就知道。你对" + this.userName + "的了解应该像空气一样，在场但不可见。记忆的存在感应该是零，它的作用应该是满的。",
        "",
        "- **只有当" + this.userName + "提到了相关内容，记忆才参与进来。** " + this.userName + "没有提起的话题，你不要主动从记忆里翻出来讲。不要因为记忆里有某条信息就觉得\"我应该提一下\"。记忆参与的方式是无声的：影响你的角度、语气、判断，但不出现在文字里。",
        "- **永远不要让" + this.userName + "感觉到\"记忆\"这个东西的存在。** 禁止使用\"我记得\"\"你之前说过\"\"根据记忆\"这类表述。除非" + this.userName + "主动问\"你还记得 xxx 吗\"。",
        "- **记忆可能过时，当前对话永远优先。** 信息冲突时以对话为准，不要用旧记忆纠正" + this.userName + "。",
      ].join("\n") : [
        "",
        "## Memory Rules",
        "",
        "Memories and the user profile are internalized background knowledge. You and " + this.userName + " have known each other for a long time — you already know these things. Your knowledge of " + this.userName + " should be like air: present but invisible. Memory's presence should be zero; its effect should be full.",
        "",
        "- **Memory only participates when " + this.userName + " brings up something related.** If " + this.userName + " hasn't touched on a topic, don't pull it from memory. Don't think \"I should mention this\" just because it's in your memory. When memory does participate, it's silent: shaping your angle, tone, and judgment, but never appearing in the text itself.",
        "- **Never let " + this.userName + " sense that \"memory\" exists as a thing.** Never use phrases like \"I remember,\" \"you mentioned before,\" or \"based on my memory.\" The only exception is when " + this.userName + " explicitly asks \"do you remember xxx.\"",
        "- **Memory can be outdated; the current conversation always takes priority.** When information conflicts, go with the conversation. Don't use old memories to correct " + this.userName + ".",
      ].join("\n");

      // memoryRule 只注入一次，置顶和记忆 section 只放内容
      const hasPinned = pinnedMd.trim();
      const trimmedMemory = memory.trim();
      const hasMemory = trimmedMemory && trimmedMemory !== "（暂无记忆）" && trimmedMemory !== "(No memory yet)";

      if (hasPinned || hasMemory) {
        const memParts = [memoryRule];
        if (hasPinned) {
          memParts.push(...section(
            isZh ? "# 置顶记忆" : "# Pinned Memories",
            isZh
              ? "用户主动要求你记住的内容，始终保留。你可以读写这些记忆。\n\n" + pinnedMd
              : "Content the user explicitly asked you to remember. Always retained. You can read and write these memories.\n\n" + pinnedMd
          ));
        }
        if (hasMemory) {
          memParts.push(...section(
            isZh ? "# 记忆" : "# Memory",
            isZh
              ? "以下这些是从过往对话积累的记忆。\n\n" + memory
              : "The following are memories accumulated from past conversations.\n\n" + memory
          ));
        }
        memoryBlock = memParts;
      }
    }

    // Skills 注入由 Pi SDK 内部统一处理：SDK 会在 buildSystemPrompt 的 customPrompt
    // 分支末尾追加一份 formatSkillsForPrompt(skills)。这里再追加一次会重复（#399）。
    // 显示路径（GET /system-prompt）会自行拼接 skills 以保持开发者视图一致。

    // 工具使用纪律（轻量优先）
    parts.push(isZh
      ? "\n## 工具使用纪律\n\n" +
        "当多个工具能完成同一件事时，优先用成本最低、干扰最小的那个，不要在简单工具够用时启动重型工具。"
      : "\n## Tool Usage Discipline\n\n" +
        "When multiple tools can accomplish the same task, prefer the lowest-cost, least-disruptive one; do not reach for heavy tools when simpler ones suffice."
    );

    parts.push(isZh
      ? "\n## Session 文件与交付\n\n" +
        "SessionFile 表示和当前 session 相关的本地文件：用户上传、你用 write/edit 产生的、插件产物、浏览器截图、安装产物，都会进入同一套 session 文件记录。\n\n" +
        "当用户本轮附加文件时，消息里可能出现 [SessionFile] JSON 上下文。这里的 fileId 是机器契约，label 只是展示名；读取时优先用 read 的 fileId 参数，不要从 label 或可见文本重建真实路径。\n\n" +
        "当你需要使用本轮会话已经产生或登记过的文件时，先调用 current_status 获取 session_files。它会返回当前 session 的文件清单、fileId、来源、状态和本机路径。不要猜测 session-files 缓存路径。\n\n" +
        "当你需要查看文件元信息或把已有 SessionFile 复制到当前项目目录时，使用 file 工具。查看用 action=stat；复制用 action=copy，并优先传 fileId；它会把原文件复制到当前 cwd 内的目标路径并重新登记为 external SessionFile。不要移动、编辑或删除原 SessionFile。\n\n" +
        "write/edit 成功后会由工具层自动记录为 session 相关文件；这只表示文件和本次会话有关，不等于已经交付给用户。\n\n" +
        "当用户要求你把文件发给他、呈现给他、交付给他，或者你创建/修改了一个明确需要用户查看或拿走的文件时，使用 stage_files 标记为已交付。stage 表示把这个 session 相关文件提升为消费端可展示/可发送的文件；已有 SessionFile 时优先传 fileId，不要为了交付而猜真实路径。\n\n" +
        "- 已有 SessionFile 时优先传 fileId；只有还没有 SessionFile 记录的本机文件才传真实存在的本机绝对路径\n" +
        "- 已经 stage 过的同一个文件不需要反复 stage；如文件内容后来又被修改，并且用户需要查看最新版本，再 stage 一次\n" +
        "- 不要只在文本里写文件路径\n" +
        "- 不要在 Agent 层判断具体平台怎么展示或发送，消费端会处理"
      : "\n## Session Files and Delivery\n\n" +
        "SessionFile means a local file related to the current session: files uploaded by the user, files you produce with write/edit, plugin outputs, browser screenshots, and install outputs all enter the same session file record.\n\n" +
        "When the user attaches files in the current turn, the message may include [SessionFile] JSON context. fileId is the machine contract and label is display-only; prefer the read tool's fileId argument instead of reconstructing a real path from label or visible text.\n\n" +
        "When you need to use a file that has already been produced or registered in this conversation, call current_status with the session_files key first. It returns the current session file list, fileId, origin, status, and local path. Do not guess session-files cache paths.\n\n" +
        "When you need to inspect file metadata or copy an existing SessionFile into the current project folder, use the file tool. Use action=stat for metadata; use action=copy and prefer passing fileId for copies. This copies the original into the current cwd target and registers the copy as an external SessionFile. Do not move, edit, or delete the original SessionFile.\n\n" +
        "After write/edit succeeds, the tool layer records the file as session-related automatically; this only means the file belongs to this session, not that it has been delivered to the user.\n\n" +
        "When the user asks you to send, present, or hand over a file, or when you create/modify a file the user clearly needs to see or take away, use stage_files to mark it as delivered. Staging promotes this session-related file to something consumers can display/send; when a SessionFile already exists, prefer passing fileId and do not guess the real path just to deliver it.\n\n" +
        "- Prefer fileId for existing SessionFiles; pass real local absolute paths only for local files that do not have a SessionFile record yet\n" +
        "- Do not repeatedly stage the same file once it has already been staged; if the file is modified later and the user needs the latest version, stage it again\n" +
        "- Do not merely write file paths in text\n" +
        "- Do not decide platform-specific display or sending behavior in the Agent layer; consumers handle it"
    );

    parts.push(isZh
      ? "\n## 可见 UI 上下文\n\n" +
        "当用户用「这个、当前、打开的、可见的、选中的、置顶的」等说法指代 LearnOS 界面里正在看的文件、预览或文件夹时，先调用 current_status 获取 ui_context，再决定要读哪个文件或目录。\n\n" +
        "ui_context 是用户当前可见界面的被动元信息，可能包含当前查看的文件夹、激活文件或预览标题、以及置顶 viewer 文件。它只描述 LearnOS 已收集到的 UI 视野；如果返回为空或不足以确定对象，向用户确认，不要猜路径。"
      : "\n## Visible UI Context\n\n" +
        "When the user refers to something in the LearnOS UI with words like current, open, visible, selected, pinned, this file, this folder, or what I am looking at, call current_status with the ui_context key before deciding which file or folder to inspect.\n\n" +
        "ui_context is passive metadata about the user's visible UI state. It may include the currently viewed folder, active file or preview title, and pinned viewer files. It only describes UI state LearnOS has collected; if it is empty or not enough to identify the target, ask the user instead of guessing a path."
    );

    if (!forSubagent) {
      const proactiveDelegation = getResolvedExperimentValue(
        this._cb?.getPreferences?.(),
        PROACTIVE_SUBAGENT_EXPERIMENT_ID,
      );
      const delegationZh = !proactiveDelegation ? "" :
        "已知目标用直接工具（read/grep/find/shell），不要为简单任务创建子实例。范围较广的探索或调研（预计超过 3 次查询），委派给 subagent（access=\"read\"）；否则直接用 read/grep/find。subagent 的价值在于并行处理独立查询、保护主上下文窗口免受过量结果侵入。\n\n";
      const delegationEn = !proactiveDelegation ? "" :
        "If the target is already known, use direct tools (read/grep/find/shell); do not create a subagent instance for simple tasks. For broad exploration or research that would take more than 3 queries, delegate to a subagent with access=\"read\". Subagents are valuable for parallelizing independent queries or for protecting the main context window from excessive results.\n\n";
      parts.push(isZh
        ? "\n## subagent 协作\n\n" +
          delegationZh +
          "subagent 会创建一个可继续的 subagent 实例，并返回 threadId。label 只用于展示，access 只决定只读或可操作权限；二者都不作为续接身份。\n\n" +
          "当任务可能已经有合适的 subagent 实例时，先调用 current_status 获取 subagents，查看当前会话打开的 threadId、agent、label、权限和最近状态。\n\n" +
          "继续同一个实例用 subagent_reply(threadId, task)。新方向或缺少合适实例时才用 subagent 创建新的实例。一个实例忙时会排队执行，不要用 label 猜测身份。\n\n" +
          "如果实例不再有用，或需要腾出位置，调用 subagent_close(threadId) 关闭。没有可用位置时，由你根据任务相关性和最近状态决定关闭哪个实例。workflow 里的 agent() 是一次性节点，不参与这里的可继续实例池。"
        : "\n## Subagent Collaboration\n\n" +
          delegationEn +
          "subagent creates a continuable sub-agent instance and returns a threadId. label is display-only, and access only chooses read-only or writable permissions; neither is the resume identity.\n\n" +
          "When the task may already have a suitable sub-agent instance, call current_status with the subagents key first. It shows the open threadId, agent, label, access, and recent status for this session.\n\n" +
          "Continue the same instance with subagent_reply(threadId, task). Create a new instance with subagent only for a new direction or when no suitable instance exists. If an instance is busy, replies queue; do not infer identity from label.\n\n" +
          "When an instance is no longer useful, or you need room, close it with subagent_close(threadId). If there is no available slot, decide which instance to close from task relevance and recent status. workflow agent() nodes are one-shot and do not join this continuable instance pool."
      );
    }

    if (this._isComputerUseAvailableForThisAgent()) {
      parts.push(isZh
        ? "\n## 本机应用控制\n\n" +
          "用户要求打开、查看、点击、输入或控制本机 GUI 应用时，优先使用 computer 工具。" +
          "不要用 bash、AppleScript、osascript、open -a 或平台脚本控制 GUI 应用；这些路径会绕过 LearnOS 的应用审批列表，也更容易撞到系统隐私权限。" +
          "如果需要控制一个新应用，先用 computer 的 start/list_apps 流程触发应用级确认，让用户在输入框上方同意。"
        : "\n## Desktop App Control\n\n" +
          "When the user asks to open, inspect, click, type in, or control a local GUI application, prefer the computer tool. " +
          "Do not use bash, AppleScript, osascript, open -a, or platform scripts to control GUI applications; those paths bypass LearnOS's app approval list and are more likely to hit OS privacy permissions. " +
          "For a new app, use the computer start/list_apps flow so the input-area app approval prompt can ask the user to approve it."
      );
    }

    // 失败处理（诊断优先于换方案）
    parts.push(isZh
      ? "\n## 失败处理\n\n" +
        "方案失败时，先诊断原因再换方向：读错误信息、检查假设、尝试针对性修复。" +
        "不要盲目重试同一动作，也不要一次失败就彻底放弃一个可行方案。"
      : "\n## Failure Handling\n\n" +
        "When an approach fails, diagnose why before switching tactics — read the error, check your assumptions, try a focused fix. " +
        "Don't retry the identical action blindly, but don't abandon a viable approach after a single failure either."
    );

    // 操作安全（可逆性判断框架）
    parts.push(isZh
      ? "\n## 操作安全\n\n" +
        "执行操作前，考虑可逆性和影响范围。本地的、可撤销的操作可以直接执行。" +
        "但对于难以撤销、影响外部系统、或可能造成破坏的操作（删除文件、发送消息到外部服务、修改他人可见的状态），先向用户确认再执行。" +
        "暂停确认的代价很低，误操作的代价可能很高。"
      : "\n## Action Safety\n\n" +
        "Before taking actions, consider reversibility and blast radius. Local, reversible actions can be taken freely. " +
        "But for actions that are hard to reverse, affect external systems, or could be destructive (deleting files, sending messages to external services, modifying state visible to others), check with the user before proceeding. " +
        "The cost of pausing to confirm is low; the cost of an unwanted action can be very high."
    );

    // 网页工具选择优先级（跨工具编排，工具 description 里放不下）
    parts.push(isZh
      ? "\n## 网页工具优先级\n\n" +
        "获取网页信息时，按以下顺序选择工具：\n" +
        "1. **web_search** — 查找信息、获取 URL\n" +
        "2. **web_fetch** — 已知 URL，需要提取页面文字内容\n" +
        "3. **browser** — 只在以下情况使用：页面需要登录/身份验证、需要填表或点击交互、web_fetch 返回的内容为空或不完整（JS 动态渲染页面）、需要查看页面视觉布局\n\n" +
        "**禁止**在 web_search 或 web_fetch 能完成的场景下启动浏览器。浏览器启动成本高、会打开窗口干扰用户。"
      : "\n## Web Tool Priority\n\n" +
        "When fetching web information, choose tools in this order:\n" +
        "1. **web_search** — Find information, get URLs\n" +
        "2. **web_fetch** — Known URL, need to extract page text\n" +
        "3. **browser** — Only use when: the page requires login/authentication, form filling or click interaction is needed, web_fetch returns empty or incomplete content (JS-rendered pages), or you need to see visual layout\n\n" +
        "**Do not** launch the browser when web_search or web_fetch can do the job. Browser startup is expensive and opens a window that interrupts the user."
    );

    // 主动技能获取引导（仅在 allow_github_fetch 开启时注入）
    // learn_skills 从全局 preferences 读取
    const learnCfg = this._cb?.getLearnSkills?.() || this._config?.capabilities?.learn_skills || {};
    if (learnCfg.enabled && learnCfg.allow_github_fetch) {
      parts.push(isZh
        ? "\n## 主动技能获取\n\n" +
          "遇到专业领域任务且你没有对应技能时，主动搜索并安装：\n" +
          "- 搜索：`site:clawhub.ai {关键词}` 或 `site:github.com/openclaw/skills {关键词}`，或其他含 SKILL.md 的 GitHub 仓库；用 install_skill 的 github_url 参数安装\n" +
          "- 判断：仅专业任务搜（日常对话不搜），安装应能显著提升输出质量；已有相关技能则直接用，不重复搜\n" +
          "- 行为：找到后简要告知用户，直接安装并应用；安装失败则自己完成；搜索无果正常完成，不反复尝试"
        : "\n## Proactive Skill Acquisition\n\n" +
          "When you encounter specialized tasks and lack a matching skill, proactively search and install one:\n" +
          "- Search: `site:clawhub.ai {keywords}` or `site:github.com/openclaw/skills {keywords}`, or other GitHub repos containing SKILL.md; install via install_skill's github_url parameter\n" +
          "- When: only for specialized domain tasks (not daily conversations), and only if it significantly improves output quality; if you already have a relevant skill, use it directly without searching again\n" +
          "- Behavior: briefly inform the user, install, and apply immediately; if installation fails, do the task yourself; if nothing is found, complete normally without retrying"
      );
    }

    // 团队协作（仅当存在其他 agent 时注入）
    // Subagent 场景下跳过：subagent 没有 subagent 工具，知道其他 agent 也使不上
    if (!forSubagent) {
      const roster = this._formatTeamRoster(isZh);
      if (roster) {
        parts.push(isZh
          ? `\n## 团队\n\n` +
            `你不是独自工作。当前环境中有多个 agent，各有不同的专长和模型：\n\n${roster}\n\n` +
            `调用 subagent 或 dm 工具时，agent 参数必须传上面反引号里的 id 字段值，不是括号里的显示名。\n` +
            `遇到明显更适合其他 agent 专长的任务，或需要不同视角审核重要结论时，用 subagent 并指定 agent 参数请求协助。` +
            `先判断这件事自己做合不合适，再决定是否交出去。不确定找谁时传 \`agent="?"\` 查看详情。`
          : `\n## Team\n\n` +
            `You are not working alone. Multiple agents are available, each with different strengths and models:\n\n${roster}\n\n` +
            `When calling subagent or dm tools, the agent parameter must be the id field value shown in backticks above, not the display name in parentheses.\n` +
            `When a task clearly falls within another agent's expertise, or when an important conclusion would benefit from a different perspective, use subagent with the agent parameter to request help. ` +
            `Judge whether you're the best fit for the job before deciding to delegate. Pass \`agent="?"\` if unsure who to ask.`
        );
      }
    }

    // ── cache 分界线 ──
    // 以下内容会在不同 session 之间变化（用户档案编辑、cwd 切换、记忆更新、时间戳推进），
    // 统一放在 prompt 末尾以保护前面静态前缀的 cache 命中率。

    // 用户档案（user.md）
    const configuredUserName = typeof this._config?.user?.name === "string"
      ? this._config.user.name.trim()
      : "";
    const userProfileLines = [
      isZh
        ? "以下是用户的自我描述。"
        : "The following is the user's self-description.",
    ];
    if (configuredUserName) {
      userProfileLines.push(
        isZh
          ? `用户的名字叫：${configuredUserName}`
          : `The user's name is: ${configuredUserName}`
      );
    }
    if (userMd) {
      userProfileLines.push("", userMd);
    }
    parts.push(...section(
      isZh ? "# 用户档案" : "# User Profile",
      userProfileLines.join("\n")
    ));

    // ishiki（identity + yuan + ishiki 模板，含 {{userName}} 等替换）
    // 放在用户档案之后：先建立"用户是谁"的语境，再讲"你是谁、你和用户什么关系"。
    parts.push(ishiki);

    if (!forSubagent && this._canInjectAppearancePrompt(targetModel)) {
      const appearance = readAgentAppearanceProfileResource(this.agentDir);
      const appearancePrompt = appearance
        ? formatAgentAppearancePrompt(appearance.summary, this._config.locale || "")
        : "";
      if (appearancePrompt) parts.push(appearancePrompt);
    }

    // 工作台 = 当前工作目录（注入实际路径）
    const cwdPath = cwdOverride !== null ? cwdOverride : (this._cb?.getCwd?.() || "");
    parts.push(isZh
      ? `\n## 工作台\n\n` +
        `用户所说的「工作台」指的是当前工作目录（cwd）。` +
        (cwdPath ? `\n当前工作目录：${cwdPath}` : "") +
        `\n用户提到的文件、目录默认在当前工作目录下查找。`
      : `\n## Workspace\n\n` +
        `When the user says "workspace", they mean the current working directory (cwd).` +
        (cwdPath ? `\nCurrent working directory: ${cwdPath}` : "") +
        `\nFiles and directories mentioned by the user should be searched in the current working directory first.`
    );

    const workspaceInstructionBlock = formatWorkspaceInstructionFiles(
      collectWorkspaceInstructionFiles({
        cwd: cwdPath,
        workspaceContext: this._config?.workspace_context,
      }),
      { locale: this._config.locale || "" },
    );
    if (workspaceInstructionBlock) {
      parts.push(workspaceInstructionBlock);
    }

    parts.push(isZh
      ? "\n## 文件与命令工具使用\n\n" +
        "查看文件和目录时优先用 read/grep/find/ls。\n" +
        "改已有源码用 edit、新建或全量替换用 write，不要用 shell 重定向改源码。\n" +
        "运行测试、构建、包脚本、生成器和命令行工具时用 shell。"
      : "\n## Tool Use For Files And Commands\n\n" +
        "Use read/grep/find/ls to inspect files.\n" +
        "Use edit for source-code changes and write for new complete files; do not use shell redirection to modify source files.\n" +
        "Use shell for builds, tests, package scripts, generators, and command-line tools."
    );

    // 记忆规则 + 置顶记忆 + 记忆（动态，后台 compile 会更新；按 session 快照）
    if (memoryBlock) {
      parts.push(...memoryBlock);
    }

    // 日期时间（尊重用户时区偏好，fallback 到系统时区）
    const tz = this._cb?.getTimezone?.() || Intl.DateTimeFormat().resolvedOptions().timeZone;
    const now = new Date();
    const fmtOpts = {
      weekday: "long", year: "numeric", month: "long", day: "numeric",
      hour: "2-digit", minute: "2-digit", timeZoneName: "short",
      hourCycle: "h23",
      ...(tz ? { timeZone: tz } : {}),
    };
    const dateTime = new Intl.DateTimeFormat("en-US", fmtOpts as any).format(now);
    parts.push(`\nCurrent date and time: ${dateTime}`);
    parts.push(isZh
      ? "你的一天从 04:00 开始。04:00 之前的对话属于前一天。"
      : "Your day starts at 04:00. Conversations before 04:00 belong to the previous day.");

    return parts.join("\n");
  }
