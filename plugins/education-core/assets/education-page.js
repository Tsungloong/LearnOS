(function () {
  const INTERNAL_STUDENT_ID = "self";
  const ACTION_LABELS = {
    bootstrap: "一键更新",
    profile: "更新画像",
    path: "生成路径",
    assessment: "记录评估",
    "resource-pack": "生成资源建议",
  };
  const TEACHER_CARDS = [
    ["yan", "砚", "审题拆题", "把复杂问题拆成可执行步骤，适合大题、项目和长链路。"],
    ["heng", "衡", "评估纠错", "指出掌握差异、易错点和证据不足处。"],
    ["lan", "岚", "类比图解", "把抽象概念转成图像化解释和类比。"],
    ["qi", "启", "微练习", "生成小题、即时反馈和下一轮检查。"],
    ["zhou", "舟", "项目实操", "把知识点落到代码、项目和真实任务里。"],
    ["deng", "灯", "复盘日志", "引导阶段总结、自我反思和学习记录。"],
    ["yu", "隅", "对抗审查", "提出反例、边界和容易忽略的问题。"],
  ];

  function byId(id) {
    return document.getElementById(id);
  }

  function pluginBasePath() {
    const pathname = window.location.pathname;
    if (pathname.endsWith("/page/")) return pathname.slice(0, -6);
    if (pathname.endsWith("/page")) return pathname.slice(0, -5);
    return pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
  }

  function apiUrl(base, path, params) {
    const url = new URL(base + path, window.location.origin);
    const searchParams = new URLSearchParams(window.location.search);
    const token = searchParams.get("token");
    const surfaceSession = searchParams.get("pluginSurfaceSession");
    const sessionPath = searchParams.get("sessionPath");
    if (token) url.searchParams.set("token", token);
    if (surfaceSession) url.searchParams.set("pluginSurfaceSession", surfaceSession);
    if (sessionPath) url.searchParams.set("sessionPath", sessionPath);
    Object.entries(params || {}).forEach(([key, value]) => {
      if (value !== undefined && value !== null) {
        url.searchParams.set(key, String(value));
      }
    });
    return url.pathname + url.search;
  }

  function surfaceHeaders(extra) {
    const surfaceSession = new URLSearchParams(window.location.search).get("pluginSurfaceSession");
    return {
      ...(surfaceSession ? { "X-Hana-Plugin-Surface-Session": surfaceSession } : {}),
      ...(extra || {}),
    };
  }

  async function fetchJson(url) {
    const response = await fetch(url, {
      credentials: "include",
      headers: surfaceHeaders(),
    });
    if (!response.ok) throw new Error("HTTP " + response.status);
    return response.json();
  }

  async function postJson(url, payload) {
    const response = await fetch(url, {
      method: "POST",
      credentials: "include",
      headers: surfaceHeaders({ "content-type": "application/json" }),
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      let detail = "";
      try {
        const body = await response.json();
        detail = body && body.error ? ": " + body.error : "";
      } catch {}
      throw new Error("HTTP " + response.status + detail);
    }
    return response.json();
  }

  function compact(value, fallback) {
    const text = String(value || "").replace(/\s+/g, " ").trim();
    return text || fallback;
  }

  const PLACEHOLDER_TEXTS = new Set([
    "当前学习目标",
    "当前主题",
    "当前学习主题",
    "一次学习反思",
    "个人学习建议",
    "学习资源建议",
    "继续当前学习进度",
  ]);

  function meaningfulText(value) {
    const text = compact(value, "");
    if (!text || PLACEHOLDER_TEXTS.has(text)) return "";
    if (/^(current|default|placeholder)$/i.test(text)) return "";
    return text;
  }

  function payloadEvidenceText(payload) {
    return Array.isArray(payload.evidence)
      ? payload.evidence.map((entry) => meaningfulText(entry && (entry.note || entry.topic || entry.summary))).filter(Boolean).join(" ")
      : "";
  }

  function statusClass(value) {
    if (value === "ready" || value === "loaded" || value === "completed" || value === "resource_pack_orchestrated") {
      return "education-status education-status--ready";
    }
    if (value === "failed" || value === "error" || value === "aborted") {
      return "education-status education-status--failed";
    }
    return "education-status education-status--pending";
  }

  function statusText(value) {
    const map = {
      ready: "可使用",
      loaded: "已加载",
      completed: "已完成",
      planned: "已规划",
      failed: "失败",
      error: "出错",
      aborted: "已中止",
      pending: "等待中",
      pending_artifacts: "等待建议",
      profile_analyzed: "画像已更新",
      path_planned: "路径已生成",
      learning_assessed: "评估已记录",
      resource_pack_orchestrated: "资源建议已生成",
    };
    return map[value] || value || "等待中";
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function renderEmpty(message, action) {
    return [
      '<div class="education-empty">',
      '<strong>' + escapeHtml(message) + "</strong>",
      action ? '<span>' + escapeHtml(action) + "</span>" : "",
      "</div>",
    ].join("");
  }

  function renderNeedsSessionSync(moduleName) {
    return renderEmpty(
      moduleName + "未从当前对话同步",
      "点击“同步当前对话”读取当前对话；未命中学习信号时不会写入画像。",
    );
  }

  function renderHistory(items, title, renderItem) {
    const history = Array.isArray(items) ? items.slice(1) : [];
    if (history.length === 0) return "";
    return [
      '<details class="education-history">',
      '<summary>' + escapeHtml(title + "（" + history.length + "）") + "</summary>",
      '<div class="education-history__body">',
      history.map(renderItem).join(""),
      "</div>",
      "</details>",
    ].join("");
  }

  function renderProfile(data) {
    const current = data && data.profile ? data.profile.current : null;
    const versions = Array.isArray(data && data.profile && data.profile.items) ? data.profile.items : [];
    const dimensions = Array.isArray(current && current.dimensions) ? current.dimensions : [];
    if (dimensions.length === 0) {
      return renderNeedsSessionSync("学习画像");
    }

    return [
      current && current.updatedAt ? '<div class="education-current-note">当前有效画像更新于 ' + escapeHtml(current.updatedAt) + "</div>" : "",
      '<div class="education-grid">',
      dimensions.map((dimension) => {
      const values = Array.isArray(dimension && dimension.values) ? dimension.values : [];
      const evidence = Array.isArray(dimension && dimension.evidence) ? dimension.evidence : [];
      return [
        '<article class="education-item">',
        '<div class="education-item__title">' + escapeHtml(dimension && dimension.key ? dimension.key : "dimension") + "</div>",
        values.length
          ? '<div class="education-chip-list">' + values.map((value) => '<span class="education-chip">' + escapeHtml(value) + "</span>").join("") + "</div>"
          : '<div class="education-empty education-empty--inline"><strong>暂无记录值</strong></div>',
        evidence.length
          ? '<ul class="education-copy-list">' + evidence.map((item) => "<li>" + escapeHtml(item) + "</li>").join("") + "</ul>"
          : "",
        "</article>",
      ].join("");
      }).join(""),
      "</div>",
      renderHistory(versions, "折叠历史画像", (item) => {
        const snapshot = item && item.current ? item.current : item;
        return '<div class="education-history__row">' + escapeHtml(snapshot && snapshot.updatedAt ? snapshot.updatedAt : "历史记录") + "</div>";
      }),
    ].join("");
  }

  function renderPaths(data) {
    const items = Array.isArray(data && data.items) ? data.items : [];
    if (items.length === 0) {
      return renderNeedsSessionSync("学习路径");
    }

    const renderPath = (item, isCurrent) => {
      const current = item && item.current ? item.current : {};
      const steps = Array.isArray(current.steps) ? current.steps : [];
      return [
        '<article class="education-item">',
        '<div class="education-item__meta">',
        isCurrent ? '<span class="education-status education-status--ready">当前有效</span>' : '<span class="education-badge">历史</span>',
        '<span class="' + statusClass(current.status) + '">' + escapeHtml(statusText(current.status || "pending")) + "</span>",
        current.pathId ? '<span class="education-badge">Path ' + escapeHtml(current.pathId) + "</span>" : "",
        "</div>",
        '<div class="education-item__title">' + escapeHtml(current.courseGoal || current.goal || "未命名路径") + "</div>",
        steps.length
          ? '<div class="education-steps">' + steps.map((step) => [
              '<div class="education-step">',
              '<div class="education-step__topic">' + escapeHtml(step && (step.title || step.topic || "下一步")) + "</div>",
              '<div class="education-step__status">' + escapeHtml(statusText(step && step.status ? step.status : "pending")) + "</div>",
              "</div>",
            ].join("")).join("") + "</div>"
          : renderEmpty("这条路径还没有步骤。", "重新生成路径即可补齐。"),
        "</article>",
      ].join("");
    };
    return renderPath(items[0], true) + renderHistory(items, "折叠历史路径", (item) => renderPath(item, false));
  }

  function renderAssessments(data) {
    const items = Array.isArray(data && data.items) ? data.items : [];
    if (items.length === 0) {
      return renderNeedsSessionSync("学习评估");
    }

    const renderAssessment = (item, isCurrent) => {
      const current = item && item.current ? item.current : {};
      const masteryUpdates = Array.isArray(current.masteryUpdates) ? current.masteryUpdates : [];
      const errorPatterns = Array.isArray(current.errorPatterns) ? current.errorPatterns : [];
      return [
        '<article class="education-item">',
        '<div class="education-item__meta">',
        isCurrent ? '<span class="education-status education-status--ready">当前评估</span>' : '<span class="education-badge">历史噪声</span>',
        current.assessmentId ? '<span class="education-badge">' + escapeHtml(current.assessmentId) + "</span>" : "",
        current.createdAt ? '<span class="education-badge">' + escapeHtml(current.createdAt) + "</span>" : "",
        "</div>",
        '<div class="education-item__title">' + escapeHtml(current.topic || "学习评估") + "</div>",
        masteryUpdates.length
          ? '<div class="education-chip-list">' + masteryUpdates.map((entry) => '<span class="education-chip">' + escapeHtml(entry.topic) + ": " + escapeHtml(entry.mastery) + "</span>").join("") + "</div>"
          : "",
        errorPatterns.length
          ? '<ul class="education-copy-list">' + errorPatterns.map((item) => "<li>" + escapeHtml(item) + "</li>").join("") + "</ul>"
          : "",
        "</article>",
      ].join("");
    };
    return renderAssessment(items[0], true) + renderHistory(items, "折叠历史评估", (item) => renderAssessment(item, false));
  }

  function renderResourcePacks(data) {
    const items = Array.isArray(data && data.items) ? data.items : [];
    if (items.length === 0) {
      return renderNeedsSessionSync("资源建议");
    }

    const renderPack = (item, isCurrent) => {
      const current = item && item.current ? item.current : {};
      const delivery = current.delivery || {};
      const stageFiles = Array.isArray(delivery.stageFiles) ? delivery.stageFiles : [];
      const subtasks = Array.isArray(current.orchestration && current.orchestration.subtasks)
        ? current.orchestration.subtasks
        : [];
      return [
        '<article class="education-item">',
        '<div class="education-item__meta">',
        isCurrent ? '<span class="education-status education-status--ready">当前建议</span>' : '<span class="education-badge">历史建议</span>',
        '<span class="' + statusClass(current.status) + '">' + escapeHtml(statusText(current.status || "pending_artifacts")) + "</span>",
        current.packId ? '<span class="education-badge">' + escapeHtml(current.packId) + "</span>" : "",
        delivery.protocol ? '<span class="education-badge">' + escapeHtml(delivery.protocol) + "</span>" : "",
        "</div>",
        '<div class="education-item__title">' + escapeHtml(current.title || "学习建议") + "</div>",
        '<div class="education-kv">',
        '<strong>建议状态</strong><span>' + escapeHtml(delivery.ready === true ? "可挂接到下一步" : "等待材料") + "</span>",
        '<strong>暂存材料</strong><span>' + escapeHtml(String(stageFiles.length)) + "</span>",
        '<strong>协作线索</strong><span>' + escapeHtml(String(subtasks.length)) + "</span>",
        "</div>",
        stageFiles.length
          ? '<ul class="education-copy-list">' + stageFiles.map((file) => '<li>' + escapeHtml(file.label || file.fileId || file.filePath || "artifact") + "</li>").join("") + "</ul>"
          : '<div class="education-empty education-empty--inline"><strong>暂时没有可挂接材料</strong></div>',
        "</article>",
      ].join("");
    };
    return renderPack(items[0], true) + renderHistory(items, "折叠历史资源建议", (item) => renderPack(item, false));
  }

  function renderEvents(sidecar) {
    const events = Array.isArray(sidecar && sidecar.state && sidecar.state.events) ? sidecar.state.events : [];
    const isValuableEvent = (event) => {
      if (!event || typeof event !== "object") return false;
      const threshold = event.threshold || {};
      const reasons = Array.isArray(event.reasons) ? event.reasons : [];
      const text = [event.summary, event.triggerSource, event.type, ...reasons].join(" ");
      if (event.type === "observation_created" && /session_sync|profile|learning|学习|画像|薄弱|目标|证据|会话/i.test(text)) return true;
      if (event.type === "teacher_suggested" && threshold.level === "ask_to_apply") return true;
      if (event.type === "strategy_consumed") return true;
      if (threshold.testMode === true) return true;
      return false;
    };
    const valuableEvents = events.filter(isValuableEvent);
    if (valuableEvents.length === 0) {
      return renderEmpty("暂无有价值教育事件。", "普通按钮流水不再展示；只有画像变化、会话同步、采纳策略等有效变化会出现在这里。");
    }
    const visibleEvents = valuableEvents.slice(0, 5);
    events.length = 0;
    events.push(...valuableEvents);
    const renderEvent = (event, isHistory) => {
      const threshold = event.threshold || {};
      const badges = [
        isHistory ? '<span class="education-badge">历史噪声</span>' : "",
        event.triggerSource ? '<span class="education-badge">' + escapeHtml(event.triggerSource) + "</span>" : "",
        threshold.level ? '<span class="education-badge">' + escapeHtml(threshold.level) + "</span>" : "",
        threshold.testMode ? '<span class="education-status education-status--pending">测试模式</span>' : "",
      ].join("");
      const reasons = Array.isArray(event.reasons) ? event.reasons : [];
      return [
        '<article class="education-event">',
        '<div class="education-event__head">',
        '<span class="education-event__type">' + escapeHtml(event.type || "education_event") + "</span>",
        badges,
        "</div>",
        '<p class="education-event__summary">' + escapeHtml(event.summary || "教育侧车记录了一次状态变化。") + "</p>",
        reasons.length ? '<ul class="education-copy-list">' + reasons.map((reason) => "<li>" + escapeHtml(reason) + "</li>").join("") + "</ul>" : "",
        "</article>",
      ].join("");
    };
    return [
      '<div class="education-event-list">',
      visibleEvents.map((event) => renderEvent(event, false)).join(""),
      "</div>",
      renderHistory(events.slice(4), "折叠更早事件", (event) => renderEvent(event, true)),
    ].join("");
  }

  function renderMemory(data) {
    const hasLayeredMemory = data && (data.temporary || data.projection || data.hana);
    if (hasLayeredMemory) {
      const sidecar = data.temporary && data.temporary.sidecar ? data.temporary.sidecar : null;
      const projection = data.projection || {};
      const hana = data.hana || {};
      const facts = Array.isArray(hana.recentFacts) ? hana.recentFacts : [];
      const counts = projection.counts || {};
      const sidecarEvents = sidecar && Array.isArray(sidecar.events) ? sidecar.events : [];
      const activeStrategy = sidecar && sidecar.activeStrategy ? sidecar.activeStrategy : null;
      const memoryStatus = hana.memory && hana.memory.available ? "long-term memory readable" : hana.reason || "long-term memory unavailable";
      const factList = facts.length
        ? '<ul class="education-copy-list">' + facts.slice(0, 5).map((fact) => {
          const text = fact && (fact.fact || fact.text || fact.summary || fact.content || fact.id);
          const tags = Array.isArray(fact && fact.tags) && fact.tags.length ? " [" + fact.tags.join(", ") + "]" : "";
          return "<li>" + escapeHtml(String(text || JSON.stringify(fact)) + tags) + "</li>";
        }).join("") + "</ul>"
        : '<p class="education-panel__hint">' + escapeHtml(hana.reason || "No learning facts returned by the long-term memory store yet.") + "</p>";
      return [
        '<div class="education-kv education-kv--wide">',
        "<strong>interface</strong><span>/memory</span>",
        "<strong>status</strong><span>" + escapeHtml(memoryStatus) + "</span>",
        "</div>",
        '<div class="education-grid education-grid--three">',
        '<article class="education-item">',
        '<div class="education-item__title">临时建议</div>',
        '<p class="education-panel__hint">' + escapeHtml(activeStrategy ? activeStrategy.title || activeStrategy.id || "active strategy" : "No accepted sidecar strategy yet.") + "</p>",
        '<div class="education-chip-list"><span class="education-chip">events: ' + sidecarEvents.length + "</span></div>",
        "</article>",
        '<article class="education-item">',
        '<div class="education-item__title">教育画像投影</div>',
        '<div class="education-kv education-kv--wide">',
        "<strong>dimensions</strong><span>" + escapeHtml(counts.profileDimensions || 0) + "</span>",
        "<strong>paths</strong><span>" + escapeHtml(counts.paths || 0) + "</span>",
        "<strong>assessments</strong><span>" + escapeHtml(counts.assessments || 0) + "</span>",
        "<strong>resources</strong><span>" + escapeHtml(counts.resourcePacks || 0) + "</span>",
        "</div>",
        "</article>",
        '<article class="education-item">',
        '<div class="education-item__title">长期记忆</div>',
        '<div class="education-chip-list">',
        '<span class="education-chip">' + escapeHtml(hana.memory && hana.memory.enabled ? "memory on" : "memory off") + "</span>",
        '<span class="education-chip">' + escapeHtml(hana.memory && hana.memory.readOnly ? "read only" : "unknown mode") + "</span>",
        "</div>",
        factList,
        "</article>",
        "</div>",
      ].join("");
    }
    const items = Array.isArray(data && data.items)
      ? data.items
      : Array.isArray(data && data.memories)
        ? data.memories
        : [];
    const policy = data && (data.policy || data.memoryPolicy || data.status);
    const header = [
      '<div class="education-kv education-kv--wide">',
      "<strong>接口</strong><span>/memory</span>",
      "<strong>状态</strong><span>" + escapeHtml(policy || "已读取") + "</span>",
      "</div>",
    ].join("");
    if (items.length === 0) {
      return header + renderEmpty("记忆接口已返回，但没有可展示条目。", "这里不生成示例记忆，只显示 /memory 的真实返回。");
    }
    const renderItem = (item, isCurrent) => [
      '<article class="education-item">',
      '<div class="education-item__meta">',
      isCurrent ? '<span class="education-status education-status--ready">当前记忆</span>' : '<span class="education-badge">历史记忆</span>',
      item && item.kind ? '<span class="education-badge">' + escapeHtml(item.kind) + "</span>" : "",
      item && item.updatedAt ? '<span class="education-badge">' + escapeHtml(item.updatedAt) + "</span>" : "",
      "</div>",
      '<div class="education-item__title">' + escapeHtml(item && (item.title || item.id || item.key || "记忆条目")) + "</div>",
      '<p class="education-panel__hint">' + escapeHtml(item && (item.text || item.fact || item.summary || item.content || JSON.stringify(item))) + "</p>",
      "</article>",
    ].join("");
    return header + renderItem(items[0], true) + renderHistory(items, "折叠历史记忆", (item) => renderItem(item, false));
  }

  function renderMemoryError(error) {
    const message = error && error.message ? error.message : String(error);
    return renderEmpty("记忆接口读取失败。", "/memory 返回真实错误：" + message);
  }

  function reflectionStatusText(value) {
    const map = {
      observing: "观察中",
      emerging: "正在形成",
      stable: "较稳定",
    };
    return map[value] || value || "观察中";
  }

  function renderReflection(data) {
    const reflection = data && data.reflection ? data.reflection : null;
    if (!reflection) {
      return renderNeedsSessionSync("学习反思");
    }
    const bubble = reflection.bubble || {};
    const abilities = Array.isArray(reflection.abilities) ? reflection.abilities : [];
    const reasonChain = Array.isArray(reflection.reasonChain) ? reflection.reasonChain : [];
    const boundary = reflection.boundary || {};
    return [
      '<div class="education-reflection-layout">',
      '<div class="education-reflection-bubble">',
      '<span class="education-reflection-bubble__label">旁观提示</span>',
      '<p>' + escapeHtml(bubble.text || "仍在观察这次学习。") + "</p>",
      "</div>",
      '<div class="education-ability-board" aria-label="能力观察">',
      abilities.map((item) => [
        '<div class="education-ability">',
        '<div class="education-ability__head">',
        '<strong>' + escapeHtml(item.label || item.key || "能力") + "</strong>",
        '<span>' + escapeHtml(reflectionStatusText(item.status)) + "</span>",
        "</div>",
        '<div class="education-ability__track" aria-hidden="true"><span style="width: ' + Math.max(0, Math.min(100, Number(item.level) || 0)) + '%"></span></div>',
        '<p>' + escapeHtml(item.hint || "") + "</p>",
        Array.isArray(item.evidence) && item.evidence.length
          ? '<div class="education-chip-list">' + item.evidence.map((entry) => '<span class="education-chip">' + escapeHtml(entry) + "</span>").join("") + "</div>"
          : "",
        "</div>",
      ].join("")).join(""),
      "</div>",
      '<div class="education-reason-chain">',
      reasonChain.map((item) => [
        '<div class="education-reason-chain__item">',
        '<span>' + escapeHtml(item.label || "") + "</span>",
        '<strong>' + escapeHtml(item.value || "待观察") + "</strong>",
        "</div>",
      ].join("")).join(""),
      "</div>",
      '<div class="education-reflection-boundary">',
      '<strong>边界</strong>',
      '<p>' + escapeHtml(boundary.text || "学习反思镜只作为建议系统。") + "</p>",
      '<div class="education-chip-list">',
      '<span class="education-chip">' + escapeHtml(boundary.memoryText || boundary.memoryPolicy || "记忆策略待确认") + "</span>",
      '<span class="education-chip">' + escapeHtml(boundary.resourceText || boundary.resourceGateMode || "资源机关待确认") + "</span>",
      '<span class="education-chip">下一轮影响：' + escapeHtml(boundary.nextTurnAffects || "none") + "</span>",
      "</div>",
      "</div>",
      "</div>",
    ].join("");
  }

  function renderActiveStrategy(sidecar) {
    const strategy = sidecar && sidecar.state ? sidecar.state.activeStrategy : null;
    if (!strategy || !strategy.text || strategy.status !== "active") return "";
    return [
      '<div class="education-active-strategy" id="education-active-strategy">',
      '<div class="education-active-strategy__meta">',
      '<span class="education-badge">strategy: ' + escapeHtml(strategy.status) + "</span>",
      '<span class="education-badge">' + escapeHtml(strategy.teacher || "teacher") + "</span>",
      "</div>",
      '<pre id="education-active-strategy-text">' + escapeHtml(strategy.text) + "</pre>",
      '<div class="education-suggestion-card__actions">',
      '<button type="button" class="education-button" data-education-strategy="copy">copy</button>',
      '<button type="button" class="education-button" data-education-strategy="consume">used once</button>',
      "</div>",
      "</div>",
    ].join("");
  }

  let teacherTemplateRoot = "";
  let initialSessionSyncDone = false;
  let latestCourseSourceRefs = [];

  function renderTeacherTemplateCards(templatesData) {
    const templates = Array.isArray(templatesData && templatesData.templates) ? templatesData.templates : [];
    return TEACHER_CARDS.map(([templateId, name, role]) => {
      const match = templates.find((item) => item && item.id === templateId) || null;
      const pathText = match && match.path ? match.path : (teacherTemplateRoot ? teacherTemplateRoot + "/" + templateId : templateId);
      const status = match && match.compatible ? "原版角色规格完整" : "模板文件待检查";
      return [
        '<article class="education-teacher-card">',
        '<div class="education-teacher-card__name">' + escapeHtml(name) + "</div>",
        '<div class="education-teacher-card__role">subagent: ' + escapeHtml(role) + "</div>",
        '<div class="education-teacher-card__files">' + escapeHtml(status) + "</div>",
        '<code class="education-teacher-card__path">' + escapeHtml(pathText) + "</code>",
        "</article>",
      ].join("");
    }).join("");
  }

  function renderTeachers(templatesData) {
    return renderTeacherTemplateCards(templatesData);
    const templates = Array.isArray(templatesData && templatesData.templates) ? templatesData.templates : [];
    return TEACHER_CARDS.map(([templateId, name, role, copy]) => {
      const match = templateId ? templates.find((item) => item && item.id === templateId) : null;
      return [
      '<article class="education-teacher-card">',
      '<div class="education-teacher-card__name">' + escapeHtml(name) + "</div>",
      '<div class="education-teacher-card__role">' + escapeHtml(role) + "</div>",
      "<p>" + escapeHtml(copy) + "</p>",
      '<div class="education-teacher-card__files">config.yaml · identity.md · ishiki.md · public-ishiki.md · description.md · pinned.md</div>',
      match ? '<div class="education-teacher-card__files">' + escapeHtml(match.id) + (match.compatible ? " · 原版规格完整" : " · 文件待补齐") + "</div>" : "",
      "</article>",
    ].join("");
    }).join("");
  }

  function controlValue(id, fallback) {
    const node = byId(id);
    return node && "value" in node ? node.value : fallback;
  }

  function currentControlPayload() {
    return {
      thinkingIntensity: controlValue("education-thinking-intensity", "normal"),
        resourceGateMode: controlValue("education-resource-gate-mode", "manual"),
      memoryPolicy: controlValue("education-memory-policy", "profile_projection"),
      suggestedTeacher: controlValue("education-suggested-teacher", "衡"),
    };
  }

  function applySidecarState(sidecar) {
    const state = sidecar && sidecar.state ? sidecar.state : {};
    const values = {
      "education-thinking-intensity": state.thinkingIntensity || "normal",
      "education-resource-gate-mode": state.resourceGateMode || "manual",
      "education-memory-policy": state.memoryPolicy || "profile_projection",
      "education-suggested-teacher": state.suggestedTeacher || "衡",
    };
    Object.entries(values).forEach(([id, value]) => {
      const node = byId(id);
      if (node && "value" in node) node.value = value;
    });
    const controls = byId("education-controls-title")?.closest(".education-controls");
    if (controls) controls.dataset.testMode = values["education-resource-gate-mode"] === "test_mode" ? "true" : "false";
    const reasons = Array.isArray(state.lastTriggerReasons) ? state.lastTriggerReasons : [];
    setSection(
      "education-suggestion-audit",
      [
        renderActiveStrategy(sidecar),
        '<div class="education-kv">',
        "<strong>触发源</strong><span>" + escapeHtml(state.lastTriggerSource || "initial") + "</span>",
        "<strong>资源机关</strong><span>" + escapeHtml(values["education-resource-gate-mode"]) + "</span>",
        "<strong>记忆策略</strong><span>" + escapeHtml(values["education-memory-policy"]) + "</span>",
        "<strong>建议角色</strong><span>" + escapeHtml(values["education-suggested-teacher"]) + "</span>",
        "</div>",
        reasons.length ? '<ul class="education-copy-list">' + reasons.map((reason) => "<li>" + escapeHtml(reason) + "</li>").join("") + "</ul>" : "",
      ].join(""),
    );
  }

  function setMetric(id, value) {
    const node = byId(id);
    if (node) node.textContent = String(value);
  }

  function setSection(id, html) {
    const node = byId(id);
    if (node) node.innerHTML = html;
  }

  function setText(id, value) {
    const node = byId(id);
    if (node) node.textContent = compact(value, node.textContent || "");
  }

  function setStatus(id, value) {
    const node = byId(id);
    if (!node) return;
    node.className = statusClass(value);
    node.textContent = statusText(value);
  }

  function setActionStatus(message, kind) {
    const node = byId("education-action-status");
    if (!node) return;
    node.textContent = message;
    node.dataset.kind = kind || "neutral";
  }

  function setStatusLine(message) {
    const node = byId("education-status-line");
    if (node) node.textContent = message;
  }

  function setActionBusy(isBusy, activeAction) {
    document.querySelectorAll("[data-education-action]").forEach((button) => {
      button.disabled = isBusy;
      if (isBusy && button.getAttribute("data-education-action") === activeAction) {
        button.dataset.loading = "true";
        button.textContent = "处理中...";
      } else {
        button.dataset.loading = "false";
        const action = button.getAttribute("data-education-action");
        button.textContent = ACTION_LABELS[action] || "执行";
      }
    });
  }

  function textFromDimension(profile, keys, fallback) {
    const current = profile && profile.profile ? profile.profile.current : null;
    const dimensions = Array.isArray(current && current.dimensions) ? current.dimensions : [];
    const wanted = new Set(keys);
    for (const dimension of dimensions) {
      if (!dimension || !wanted.has(dimension.key)) continue;
      const values = Array.isArray(dimension.values) ? dimension.values : [];
      const evidence = Array.isArray(dimension.evidence) ? dimension.evidence : [];
      const text = compact(values[0] || evidence[0], "");
      if (text) return text;
    }
    return fallback;
  }

  function latestCurrent(collection) {
    const items = Array.isArray(collection && collection.items) ? collection.items : [];
    return items[0] && items[0].current ? items[0].current : null;
  }

  function firstPendingStep(path) {
    const steps = Array.isArray(path && path.steps) ? path.steps : [];
    return steps.find((step) => step && step.status !== "completed") || steps[0] || null;
  }

  function updateLearningQuestions(profile, paths, assessments, resourcePacks) {
    const currentPath = latestCurrent(paths);
    const currentPack = latestCurrent(resourcePacks);
    const currentAssessment = latestCurrent(assessments);
    const step = firstPendingStep(currentPath);

    setText(
      "education-question-now",
      currentPath && (currentPath.courseGoal || currentPath.goal)
        || textFromDimension(profile, ["goals", "subjects"], "等待学习信号"),
    );
    setText(
      "education-question-weak",
      textFromDimension(profile, ["weaknesses", "error_patterns"], currentAssessment && currentAssessment.topic ? currentAssessment.topic : "仍在观察"),
    );
    setText(
      "education-question-next",
      step && (step.title || step.topic)
        || currentPack && currentPack.title
        || "生成路径后显示",
    );
    setText(
      "education-question-coach",
      textFromDimension(profile, ["cognitive_style", "preferences"], "小步解释，不过度介入"),
    );
  }

  function updateSuggestionCard(profile, paths, assessments, resourcePacks) {
    const card = byId("education-suggestion-card");
    if (!card) return;
    const currentPath = latestCurrent(paths);
    const currentPack = latestCurrent(resourcePacks);
    const currentAssessment = latestCurrent(assessments);
    const step = firstPendingStep(currentPath);
    const weakness = textFromDimension(profile, ["weaknesses", "error_patterns"], "");
    const topic = step && (step.title || step.topic)
      || currentAssessment && currentAssessment.topic
      || currentPack && currentPack.title
      || textFromDimension(profile, ["goals", "subjects"], "当前学习主题");

    let title = "先把卡点变成下一步";
    let reason = "LearnOS 会先观察学习信号，只在你采纳后，把短暂的辅导策略交给下一轮对话参考。";
    let action = "建议下一步：写下当前主题、卡住的位置和一个练习证据。";

    if (currentPack && currentPack.status === "ready") {
      title = "可以把学习建议挂到下一步";
      reason = compact(currentPack.title, "新的学习建议已准备好，可以作为下一轮对话的参考。");
      action = "采纳后：下一轮会按讲解、练习、阅读和实操的顺序辅导。";
    } else if (step) {
      title = "沿着路径继续一小步";
      reason = "当前路径的下一步是：" + compact(step.title || step.topic, topic) + "。";
      action = "采纳后：下一轮先给短例子，再解释规则，最后给一道微练习。";
    } else if (weakness) {
      title = "先澄清薄弱点";
      reason = "画像里出现了可跟进的薄弱信号：" + weakness + "。";
      action = "采纳后：下一轮会先补前置概念，再进入练习。";
    }

    setText("education-suggestion-title", title);
    setText("education-suggestion-reason", reason);
    setText("education-suggestion-action", action);
  }

  function payloadFromForm() {
    const form = byId("education-action-form");
    const data = form ? new FormData(form) : new FormData();
    const learningSignal = compact(data.get("learningSignal"), "");
    const courseGoal = compact(data.get("courseGoal"), "");
    const topic = compact(data.get("topic"), "");
    const evidenceText = compact(data.get("evidence"), "");
    const resourceTitle = compact(data.get("resourceTitle"), "");
    const requestedArtifacts = data.getAll("requestedArtifacts").map(String).filter(Boolean);
    const sessionPath = new URLSearchParams(window.location.search).get("sessionPath") || "";
    return {
      studentId: INTERNAL_STUDENT_ID,
      ...(sessionPath ? { sessionPath } : {}),
      ...(learningSignal ? { learningSignal } : {}),
      ...(courseGoal ? { courseGoal } : {}),
      ...(topic ? { topic } : {}),
      ...(evidenceText ? {
        evidence: [{
          topic: topic || courseGoal || learningSignal,
          score: 0,
          maxScore: 1,
          note: evidenceText,
        }],
      } : {}),
      ...(resourceTitle ? { resourceTitle } : {}),
      ...(requestedArtifacts.length ? { requestedArtifacts } : {}),
      ...currentControlPayload(),
    };
  }

  function validateActionPayload(action, payload) {
    const missing = [];
    const signal = meaningfulText(payload.learningSignal || payload.conversationText || payload.summary);
    const goal = meaningfulText(payload.courseGoal || payload.goal);
    const topic = meaningfulText(payload.topic);
    const evidence = payloadEvidenceText(payload);
    const resourceTitle = meaningfulText(payload.resourceTitle || payload.title);
    if (!signal && !goal && !topic && !evidence) {
      missing.push("学习信号、目标、主题或证据");
    }
    if (action === "bootstrap" && !(signal && (goal || topic || evidence))) {
      missing.push("real learning signal + goal/topic/evidence");
    }
    if (action === "path" && !goal && !topic) {
      missing.push("当前学习目标或主题");
    }
    if (action === "assessment" && !evidence) {
      missing.push("证据");
    }
    if (action === "resource-pack" && !(resourceTitle && (topic || goal || signal || evidence))) {
      missing.push("资源标题、主题或目标");
    }
    return Array.from(new Set(missing));
  }

  function bindNavigation() {
    const navButtons = document.querySelectorAll("[data-education-nav]");
    navButtons.forEach((button) => {
      if (button.dataset.bound === "true") return;
      button.dataset.bound = "true";
      button.addEventListener("click", function () {
        const target = this.getAttribute("data-education-nav");
        navButtons.forEach((entry) => entry.setAttribute("aria-current", "false"));
        this.setAttribute("aria-current", "true");
        const element = document.getElementById(target || "");
        if (element) {
          element.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      });
    });
  }

  function bindActions(base) {
    document.querySelectorAll("[data-education-action]").forEach((button) => {
      if (button.dataset.bound === "true") return;
      button.dataset.bound = "true";
      button.addEventListener("click", async function () {
        const action = this.getAttribute("data-education-action") || "bootstrap";
        const label = ACTION_LABELS[action] || "执行";
        const payload = payloadFromForm();
        const missing = validateActionPayload(action, payload);
        if (missing.length) {
          setActionStatus("请先填写：" + missing.join("、"), "error");
          setStatusLine("空输入不会写入教育工作台；请补充真实学习信号后再执行。");
          const firstField = byId("education-learning-signal");
          if (firstField && typeof firstField.focus === "function") firstField.focus();
          return;
        }
        setActionBusy(true, action);
        setActionStatus(label + "中", "loading");
        setStatusLine("LearnOS 正在把学习信号整理成工作区数据。");
        try {
          await postJson(apiUrl(base, "/actions/" + action), payload);
          setActionStatus(label + "完成", "success");
          setStatusLine("已更新学习工作区，可以继续查看下一步。");
          await refreshData(base);
          await refreshLearnOSProjection(base, { repeatedConfusionCount: action === "assessment" ? 1 : 0 });
        } catch (error) {
          const message = error && error.message ? error.message : String(error);
          setActionStatus(label + "失败：" + message, "error");
          setStatusLine("动作没有完成，保留当前已加载的数据。");
        } finally {
          setActionBusy(false, action);
        }
      });
    });
  }

  async function syncCurrentSession(base, options) {
    const sessionPath = new URLSearchParams(window.location.search).get("sessionPath") || "";
    if (!sessionPath) {
      if (!options || !options.silent) {
        setActionStatus("\u5f53\u524d\u5de5\u4f5c\u53f0\u6ca1\u6709\u7ed1\u5b9a\u4f1a\u8bdd\uff0c\u4e0d\u80fd\u540c\u6b65\u5bf9\u8bdd\u3002", "error");
      }
      return { ok: false, skipped: true, reason: "missing_session_path" };
    }
    return postJson(apiUrl(base, "/session-sync"), {
      studentId: INTERNAL_STUDENT_ID,
      sessionPath,
      limit: options && options.limit ? options.limit : 16,
      recordThresholdMiss: Boolean(options && options.recordThresholdMiss),
      memoryPolicy: controlValue("education-memory-policy", "profile_projection"),
      resourceGateMode: controlValue("education-resource-gate-mode", "strict_review"),
    });
  }

  function bindSessionSync(base) {
    document.querySelectorAll("[data-education-sync]").forEach((button) => {
      if (button.dataset.bound === "true") return;
      button.dataset.bound = "true";
      button.classList.add("education-button--primary", "education-button--sync");
      const actions = button.closest(".education-actions");
      if (actions && actions.firstElementChild !== button) actions.insertBefore(button, actions.firstElementChild);
      if (actions && !actions.querySelector(".education-actions__manual-label")) {
        const label = document.createElement("span");
        label.className = "education-actions__manual-label";
        label.textContent = "手动修正";
        actions.insertBefore(label, button.nextElementSibling);
      }
      button.addEventListener("click", async function () {
        const sessionPath = new URLSearchParams(window.location.search).get("sessionPath") || "";
        if (!sessionPath) {
          setActionStatus("当前工作台没有绑定会话，不能同步对话。", "error");
          return;
        }
        button.disabled = true;
        setActionStatus("正在读取当前对话并同步教育画像...", "loading");
        try {
          const result = await postJson(apiUrl(base, "/session-sync"), {
            studentId: INTERNAL_STUDENT_ID,
            sessionPath,
            limit: 16,
            memoryPolicy: controlValue("education-memory-policy", "profile_projection"),
            resourceGateMode: controlValue("education-resource-gate-mode", "strict_review"),
          });
          if (result && result.synced === false) {
            setActionStatus("未同步：当前会话没有达到教育画像阈值。", "neutral");
          } else {
            setActionStatus("已从当前对话同步教育画像。", "success");
          }
          await refreshData(base);
        } catch (error) {
          const message = error && error.message ? error.message : String(error);
          setActionStatus("同步当前对话失败：" + message, "error");
        } finally {
          button.disabled = false;
        }
      });
    });
  }

  function bindControlActions(base) {
    const save = byId("education-save-controls");
    if (save && save.dataset.bound !== "true") {
      save.dataset.bound = "true";
      save.addEventListener("click", async function () {
        setActionStatus("正在保存教育策略", "loading");
        try {
          const state = await postJson(apiUrl(base, "/sidecar/state"), {
            studentId: INTERNAL_STUDENT_ID,
            ...payloadFromForm(),
            triggerReasons: ["用户显式保存教育工作台控制项。"],
          });
          applySidecarState(state);
          setSection("education-events-section", renderEvents(state));
          await refreshData(base);
          setActionStatus("教育策略已保存", "success");
          setStatusLine("教育侧车会按当前策略观察，不直接改写底层助手设定。");
        } catch (error) {
          const message = error && error.message ? error.message : String(error);
          setActionStatus("保存策略失败：" + message, "error");
        }
      });
    }
    ["education-thinking-intensity", "education-resource-gate-mode", "education-memory-policy", "education-suggested-teacher"].forEach((id) => {
      const node = byId(id);
      if (node && node.dataset.bound !== "true") {
        node.dataset.bound = "true";
        node.addEventListener("change", function () {
          const controls = byId("education-controls-title")?.closest(".education-controls");
          if (controls) controls.dataset.testMode = controlValue("education-resource-gate-mode", "manual") === "test_mode" ? "true" : "false";
        });
      }
    });
  }

  function bindTeacherActions() {
    const button = byId("education-open-teacher-folder");
    if (!button || button.dataset.bound === "true") return;
    button.dataset.bound = "true";
    button.addEventListener("click", function () {
      let opener = window.platform || window.hana;
      try {
        opener = opener || (window.parent && (window.parent.platform || window.parent.hana));
      } catch {
        opener = opener || null;
      }
      if (teacherTemplateRoot && opener && typeof opener.openFolder === "function") {
        Promise.resolve(opener.openFolder(teacherTemplateRoot)).then(() => {
          setActionStatus("已请求打开角色模板目录", "success");
        }).catch((error) => {
          setActionStatus("无法直接打开目录：" + (error && error.message ? error.message : String(error)), "error");
          setStatusLine("角色模板目录：" + teacherTemplateRoot);
        });
        return;
      }
      setActionStatus("当前环境不能直接打开目录，已显示模板路径", "neutral");
      setStatusLine("角色模板目录：" + (teacherTemplateRoot || "plugins/education-core/agent-templates"));
    });
  }

  function bindMemoryActions(base) {
    const refresh = byId("education-refresh-memory");
    if (!refresh || refresh.dataset.bound === "true") return;
    refresh.dataset.bound = "true";
    refresh.addEventListener("click", async function () {
      refresh.disabled = true;
      setSection("education-memory-section", '<div class="education-loading">正在读取 /memory...</div>');
      try {
        const memory = await fetchJson(apiUrl(base, "/memory", { studentId: INTERNAL_STUDENT_ID }));
        setSection("education-memory-section", renderMemory(memory));
        setActionStatus("记忆管理已刷新", "success");
      } catch (error) {
        setSection("education-memory-section", renderMemoryError(error));
        setActionStatus("记忆读取失败：" + (error && error.message ? error.message : String(error)), "error");
      } finally {
        refresh.disabled = false;
      }
    });
  }

  function bindSuggestionActions(base) {
    const card = byId("education-suggestion-card");
    const buttons = card ? card.querySelectorAll("[data-education-suggestion]") : document.querySelectorAll("[data-education-suggestion]");
    buttons.forEach((button) => {
      if (button.dataset.bound === "true") return;
      button.dataset.bound = "true";
      button.addEventListener("click", async function () {
        const action = this.getAttribute("data-education-suggestion");
        if (action === "accept") {
          if (card) card.dataset.state = "accepted";
          setActionStatus("已采纳：下一轮只加入一条短暂学习策略", "success");
          setStatusLine("建议已采纳，只影响下一轮辅导策略，不写入底层助手设定。");
          setText("education-suggestion-action", "已采纳：下一轮小步解释、给短例子，并以一道微练习收束。");
        } else {
          if (card) card.dataset.state = "dismissed";
          setActionStatus("已暂不使用：保留当前画像和路径", "neutral");
          setStatusLine("这条建议先放下，学习工作台仍会继续观察后续信号。");
        }
        try {
          const state = await postJson(apiUrl(base, "/sidecar/suggestion"), {
            studentId: INTERNAL_STUDENT_ID,
            action,
            ...payloadFromForm(),
          });
          applySidecarState(state);
          setSection("education-events-section", renderEvents(state));
          await refreshData(base);
          bindStrategyActions(base);
        } catch (error) {
          const message = error && error.message ? error.message : String(error);
          setActionStatus("建议状态保存失败：" + message, "error");
        }
      });
    });
  }

  function bindStrategyActions(base) {
    document.querySelectorAll("[data-education-strategy]").forEach((button) => {
      if (button.dataset.bound === "true") return;
      button.dataset.bound = "true";
      button.addEventListener("click", async function () {
        const action = this.getAttribute("data-education-strategy");
        const textNode = byId("education-active-strategy-text");
        const text = textNode ? textNode.textContent || "" : "";
        if (action === "copy") {
          try {
            await navigator.clipboard.writeText(text);
            setActionStatus("strategy copied", "success");
          } catch {
            setActionStatus("copy unavailable; strategy remains visible", "neutral");
          }
          return;
        }
        try {
          const state = await postJson(apiUrl(base, "/sidecar/strategy"), {
            studentId: INTERNAL_STUDENT_ID,
            action: "consume",
          });
          applySidecarState(state);
          setSection("education-events-section", renderEvents(state));
          await refreshData(base);
          bindStrategyActions(base);
          setActionStatus("strategy marked as used once", "success");
          setStatusLine("The education strategy was consumed once and will stay visible in the audit event stream.");
        } catch (error) {
          const message = error && error.message ? error.message : String(error);
          setActionStatus("strategy update failed: " + message, "error");
        }
      });
    });
  }

  async function refreshData(base) {
    if (!initialSessionSyncDone) {
      initialSessionSyncDone = true;
      try {
        await syncCurrentSession(base, { silent: true, recordThresholdMiss: false, limit: 16 });
      } catch (error) {
        console.warn("education session sync skipped", error);
      }
    }
    const results = await Promise.all([
      fetchJson(apiUrl(base, "/profile", { studentId: INTERNAL_STUDENT_ID })),
      fetchJson(apiUrl(base, "/paths", { studentId: INTERNAL_STUDENT_ID })),
      fetchJson(apiUrl(base, "/assessments", { studentId: INTERNAL_STUDENT_ID })),
      fetchJson(apiUrl(base, "/resource-packs", { studentId: INTERNAL_STUDENT_ID })),
      fetchJson(apiUrl(base, "/sidecar", { studentId: INTERNAL_STUDENT_ID })),
      fetchJson(apiUrl(base, "/reflection", { studentId: INTERNAL_STUDENT_ID })),
      fetchJson(apiUrl(base, "/teacher-templates")),
    ]);
    const memoryResult = await fetchJson(apiUrl(base, "/memory", { studentId: INTERNAL_STUDENT_ID }))
      .then((data) => ({ ok: true, data }))
      .catch((error) => ({ ok: false, error }));

    const profile = results[0];
    const paths = results[1];
    const assessments = results[2];
    const resourcePacks = results[3];
    const sidecar = results[4];
    const reflection = results[5];
    const teacherTemplates = results[6];
    teacherTemplateRoot = teacherTemplates && teacherTemplates.root ? teacherTemplates.root : "";

    setMetric("education-stat-profile", Array.isArray(profile && profile.profile && profile.profile.current && profile.profile.current.dimensions) ? profile.profile.current.dimensions.length : 0);
    setMetric("education-stat-paths", Array.isArray(paths && paths.items) ? paths.items.length : 0);
    setMetric("education-stat-assessments", Array.isArray(assessments && assessments.items) ? assessments.items.length : 0);
    setMetric("education-stat-packs", Array.isArray(resourcePacks && resourcePacks.items) ? resourcePacks.items.length : 0);
    setMetric("education-summary-updated", profile && profile.profile && profile.profile.current && profile.profile.current.updatedAt ? profile.profile.current.updatedAt : "暂无");

    const latestPack = resourcePacks && Array.isArray(resourcePacks.items) ? resourcePacks.items[0] && resourcePacks.items[0].current : null;
    setStatus("education-pack-state", latestPack && latestPack.status ? latestPack.status : "pending_artifacts");

    setSection("education-profile-section", renderProfile(profile));
    setSection("education-paths-section", renderPaths(paths));
    setSection("education-assessments-section", renderAssessments(assessments));
    setSection("education-resource-packs-section", renderResourcePacks(resourcePacks));
    setSection("education-events-section", renderEvents(sidecar));
    setSection("education-reflection-section", renderReflection(reflection));
    setSection("education-teachers-section", renderTeachers(teacherTemplates));
    setSection("education-memory-section", memoryResult.ok ? renderMemory(memoryResult.data) : renderMemoryError(memoryResult.error));
    applySidecarState(sidecar);
    bindStrategyActions(base);
    updateLearningQuestions(profile, paths, assessments, resourcePacks);
    updateSuggestionCard(profile, paths, assessments, resourcePacks);
    setStatusLine("我的学习工作区已同步。");
  }

  function renderLearnOSProjection(projection) {
    const observation = byId("learnos-turn-observation");
    const offer = byId("learnos-resource-offer");
    const collaboration = byId("learnos-collaboration-summary");
    const drawer = byId("learnos-review-drawer");
    if (observation) {
      observation.innerHTML = [
        '<div class="learnos-kicker">教学观察</div>',
        '<p class="learnos-observation">' + escapeHtml(projection && projection.bubble && projection.bubble.text || "继续观察学习状态。") + "</p>",
      ].join("");
    }
    if (offer) {
      const resourceOffer = projection && projection.resourceOffer ? projection.resourceOffer : {};
      const choices = Array.isArray(resourceOffer.choices) ? resourceOffer.choices : [];
      offer.innerHTML = [
        '<div class="learnos-kicker">资源建议</div>',
        '<h3>' + escapeHtml(resourceOffer.title || "继续当前对话") + "</h3>",
        '<p>' + escapeHtml(resourceOffer.summary || "当前不打断学习过程。") + "</p>",
        '<div class="learnos-offer-choices">',
        choices.map((choice) => '<button type="button" class="learnos-choice" data-learnos-choice="' + escapeHtml(choice.id) + '"><strong>' + escapeHtml(choice.label) + '</strong><span>' + escapeHtml(choice.description) + "</span></button>").join(""),
        "</div>",
      ].join("");
      bindLearnOSResourceChoices(pluginBasePath());
    }
    if (collaboration) {
      collaboration.innerHTML = [
        '<div class="learnos-kicker">协作摘要</div>',
        '<p>' + escapeHtml(projection && projection.collaboration && projection.collaboration.text || "本轮暂未调用多智能体。") + "</p>",
      ].join("");
    }
    if (drawer) {
      drawer.innerHTML = [
        '<div class="learnos-kicker">审查抽屉</div>',
        '<p>资源生成后将在这里展示课程依据、画像适配、难度和写入边界。</p>',
      ].join("");
    }
  }

  async function loadLearnOSTestProjection() {
    const base = pluginBasePath();
    const data = await postJson(apiUrl(base, "/learnos/turn"), {
      studentId: INTERNAL_STUDENT_ID,
      message: "我还是不懂 Q、K、V。",
      topic: "Transformer QKV",
      resourceGateMode: "strict_review",
      repeatedConfusionCount: 2,
      recentOfferCount: 0,
      evidenceCount: 2,
    });
    renderLearnOSProjection(data.result && data.result.projection);
  }

  async function refreshLearnOSProjection(base, options) {
    const payload = payloadFromForm();
    const message = compact(payload.learningSignal || payload.courseGoal || payload.topic || "", "");
    const topic = compact(payload.topic || payload.courseGoal || "", "");
    try {
      const data = await postJson(apiUrl(base, "/learnos/turn"), {
        studentId: INTERNAL_STUDENT_ID,
        message,
        topic,
        resourceGateMode: "strict_review",
        repeatedConfusionCount: options && options.repeatedConfusionCount ? options.repeatedConfusionCount : 0,
        recentOfferCount: 0,
        evidenceCount: message || topic ? 1 : 0,
      });
      renderLearnOSProjection(data.result && data.result.projection);
    } catch (error) {
      renderLearnOSProjection({
        bubble: { text: "LearnOS 暂时无法读取旁路教学观察。", confidence: 0 },
        resourceOffer: { visible: false, title: "继续当前对话", summary: "当前不生成资源建议。", choices: [] },
        collaboration: { text: "本轮暂未调用多智能体。" },
      });
    }
  }

  function displayCourseFileKind(kind) {
    if (kind === "note") return "\u7b14\u8bb0";
    if (kind === "lecture") return "\u8bb2\u4e49";
    if (kind === "exercise") return "\u7ec3\u4e60";
    if (kind === "case") return "\u6848\u4f8b";
    if (kind === "reading") return "\u9605\u8bfb";
    if (kind === "syllabus") return "\u5927\u7eb2";
    return "\u8d44\u6599";
  }

  function visibleCourseFileTitle(file) {
    if (!file) return "";
    if (file.kind === "note") return "\u7b14\u8bb0";
    return compact(file.title, displayCourseFileKind(file.kind));
  }

  function sourceListFileTitle(file) {
    const kind = displayCourseFileKind(file && file.kind);
    const title = visibleCourseFileTitle(file);
    if (title && title !== kind) return title;
    const path = compact(file && file.path);
    const basename = path.split("/").pop() || "";
    if (/^jian\.md$/i.test(basename)) return "\u8bfe\u7a0b\u7b14\u8bb0";
    return basename ? basename.replace(/\.[^.]+$/, "") : kind;
  }

  function sourceRefFromCourseFile(file) {
    if (!file) return null;
    const path = compact(file.filePath || file.path, "");
    return {
      sourceId: compact(file.sourceId || file.id || path, path || "course-source"),
      filePath: path,
      title: visibleCourseFileTitle(file),
      chapterId: file.chapterId || null,
      kind: file.kind || "reference",
      grounding: file.grounding || (file.kind === "note" ? "note" : "course"),
      excerpt: compact(file.excerpt || file.noteSummary || file.title, ""),
      confidence: Math.max(0, Math.min(1, Number(file.confidence || 0.82))),
    };
  }

  function courseSourceRefsFromIndex(index) {
    const explicitRefs = Array.isArray(index && index.sourceRefs) ? index.sourceRefs : [];
    if (explicitRefs.length) return explicitRefs.slice(0, 3);
    const chapters = Array.isArray(index && index.chapters) ? index.chapters : [];
    const refs = [];
    chapters.some((chapter) => {
      const files = Array.isArray(chapter.files) ? chapter.files : [];
      files.some((file) => {
        const ref = sourceRefFromCourseFile(file);
        if (ref && ref.filePath) refs.push(ref);
        return refs.length >= 3;
      });
      return refs.length >= 3;
    });
    return refs;
  }

  function renderLearnOSChoiceResult(result) {
    const drawer = byId("learnos-review-drawer");
    if (!drawer) return;
    const review = result && result.review ? result.review : {};
    const resource = result && result.resource ? result.resource : null;
    const reasons = Array.isArray(review.reasons) ? review.reasons : [];
    const refs = Array.isArray(resource && resource.sourceRefs) ? resource.sourceRefs : latestCourseSourceRefs;
    drawer.innerHTML = [
      '<div class="learnos-kicker">审查抽屉</div>',
      '<h3>' + escapeHtml(resource && resource.title || "资源生成结果") + "</h3>",
      '<p>' + escapeHtml(review.decision ? "审查结果：" + review.decision : "已完成资源选择审查。") + "</p>",
      reasons.length ? '<ul class="learnos-review-reasons">' + reasons.map((reason) => '<li>' + escapeHtml(reason) + "</li>").join("") + "</ul>" : "",
      refs.length ? '<div class="learnos-course-source-strip">' + refs.map((ref) => '<span>' + escapeHtml(displayCourseFileKind(ref.kind)) + " · " + escapeHtml(ref.kind === "note" ? "课程笔记" : compact(ref.title, "课程来源")) + "</span>").join("") + "</div>" : "",
    ].join("");
  }

  function bindLearnOSResourceChoices(base) {
    document.querySelectorAll("[data-learnos-choice]").forEach((button) => {
      if (button.dataset.learnosBound === "true") return;
      button.dataset.learnosBound = "true";
      button.addEventListener("click", async () => {
        const choiceId = button.dataset.learnosChoice;
        if (!choiceId || choiceId === "continue_dialogue") return;
        button.disabled = true;
        try {
          const payload = payloadFromForm();
          const data = await postJson(apiUrl(base, "/learnos/resource-choice"), {
            studentId: INTERNAL_STUDENT_ID,
            topic: compact(payload.topic || payload.courseGoal || "", "当前学习主题"),
            choiceId,
            resourceGateMode: "strict_review",
            repeatedConfusionCount: 2,
            evidenceCount: 2,
            sourceRefs: latestCourseSourceRefs,
          });
          renderLearnOSChoiceResult(data.result || {});
        } catch (error) {
          const drawer = byId("learnos-review-drawer");
          if (drawer) {
            const message = error && error.message ? error.message : String(error);
            drawer.innerHTML = '<div class="learnos-kicker">审查抽屉</div><p>资源选择失败：' + escapeHtml(message) + "</p>";
          }
        } finally {
          button.disabled = false;
        }
      });
    });
  }

  function renderLearnOSCourseKnowledge(payload) {
    const root = byId("learnos-course-workspace");
    if (!root) return;
    const index = payload && payload.index ? payload.index : {};
    latestCourseSourceRefs = courseSourceRefsFromIndex({
      ...index,
      sourceRefs: payload && payload.sourceRefs,
    });
    const course = index.course || {};
    const coverage = index.coverage || {};
    const chapters = Array.isArray(index.chapters) ? index.chapters : [];
    root.innerHTML = [
      '<div class="learnos-kicker">\u8bfe\u7a0b\u77e5\u8bc6\u7a7a\u95f4</div>',
      '<div class="learnos-course-head">',
      '<h2>' + escapeHtml(course.title || "\u672a\u9009\u62e9\u8bfe\u7a0b") + "</h2>",
      '<span>' + escapeHtml(String(coverage.fileCount || 0)) + ' \u4efd\u8d44\u6599</span>',
      '<span>' + escapeHtml(String(coverage.noteCount || 0)) + ' \u6761\u7b14\u8bb0</span>',
      '<span>\u6765\u6e90\u5f15\u7528</span>',
      "</div>",
      '<div class="learnos-course-chapters">',
      chapters.map((chapter) => {
        const files = Array.isArray(chapter.files) ? chapter.files : [];
        const topics = Array.isArray(chapter.topics) ? chapter.topics : [];
        return [
          '<article class="learnos-course-chapter">',
          '<h3>' + escapeHtml(chapter.chapter && chapter.chapter.title || "\u672a\u547d\u540d\u7ae0\u8282") + "</h3>",
          '<p>' + escapeHtml(chapter.noteSummary || "\u672c\u7ae0\u8fd8\u6ca1\u6709\u7b14\u8bb0\u6458\u8981\u3002") + "</p>",
          '<div class="learnos-topic-row">',
          topics.slice(0, 5).map((topic) => '<span>' + escapeHtml(topic) + "</span>").join(""),
          "</div>",
          '<ul class="learnos-source-list">',
          files.slice(0, 6).map((file) => [
            "<li>",
            '<strong class="learnos-source-kind">' + escapeHtml(displayCourseFileKind(file.kind)) + "</strong>",
            '<span class="learnos-source-title">' + escapeHtml(sourceListFileTitle(file)) + "</span>",
            "</li>",
          ].join("")).join(""),
          "</ul>",
          "</article>",
        ].join("");
      }).join(""),
      "</div>",
    ].join("");
  }

  function renderLearnOSCourseWorkspace() {
    renderLearnOSCourseKnowledge({
      index: {
        course: { title: "\u8bfe\u7a0b\u5de5\u4f5c\u53f0\uff1a\u8bfe\u7a0b\u8d44\u6599\u4e0e\u7b14\u8bb0" },
        coverage: { fileCount: 0, noteCount: 0 },
        chapters: [],
      },
    });
  }

  async function loadLearnOSCourseKnowledge() {
    const base = pluginBasePath();
    const data = await postJson(apiUrl(base, "/course-workspace/index"), {
      manifest: {
        courseId: "ai-intro",
        title: "\u4eba\u5de5\u667a\u80fd\u5bfc\u8bba",
        discipline: "\u8ba1\u7b97\u673a\u4e0e\u4eba\u5de5\u667a\u80fd",
        chapters: [
          { id: "01-foundations", title: "\u667a\u80fd\u4f53\u57fa\u7840", objectives: [], prerequisites: [] },
        ],
      },
      files: [
        { path: "chapters/01-foundations/jian.md", content: "# \u7b14\u8bb0\n\u5b66\u751f\u5bb9\u6613\u6df7\u6dc6\u667a\u80fd\u4f53\u3001\u73af\u5883\u548c\u4efb\u52a1\u8fb9\u754c\u3002" },
        { path: "chapters/01-foundations/lecture.md", content: "# \u667a\u80fd\u4f53\u8bb2\u4e49\n\u667a\u80fd\u4f53\u9700\u8981\u611f\u77e5\u73af\u5883\u5e76\u9009\u62e9\u52a8\u4f5c\u3002" },
      ],
    });
    renderLearnOSCourseKnowledge(data);
  }

  async function refreshLearnOSCourseKnowledge() {
    if (!byId("learnos-course-workspace")) return;
    try {
      await loadLearnOSCourseKnowledge();
    } catch (error) {
      console.warn("LearnOS course knowledge render failed", error);
      renderLearnOSCourseKnowledge({
        index: {
          course: { title: "\u8bfe\u7a0b\u77e5\u8bc6\u7a7a\u95f4" },
          coverage: { fileCount: 0, noteCount: 0 },
          chapters: [],
        },
      });
    }
  }

  if (window.__LEARNOS_TEST_HOOKS__ === true) {
    window.addEventListener("learnos:test-render", () => {
      loadLearnOSTestProjection().catch((error) => {
        console.warn("LearnOS test projection failed", error);
      });
    });

    window.addEventListener("learnos:test-course-workspace", () => {
      renderLearnOSCourseWorkspace();
    });

    window.addEventListener("learnos:test-course-knowledge", () => {
      loadLearnOSCourseKnowledge().catch((error) => {
        console.warn("LearnOS course knowledge render failed", error);
      });
    });
  }

  async function main() {
    const base = pluginBasePath();
    bindNavigation();
    bindActions(base);
    bindSessionSync(base);
    bindControlActions(base);
    bindSuggestionActions(base);
    bindTeacherActions();
    bindMemoryActions(base);

    try {
      await refreshData(base);
      await refreshLearnOSProjection(base);
      await refreshLearnOSCourseKnowledge();
      setActionStatus("准备接收信号", "neutral");
    } catch (error) {
      const message = error && error.message ? error.message : String(error);
      const fallback = renderEmpty("页面数据加载失败。", message);
      setSection("education-profile-section", fallback);
      setSection("education-paths-section", fallback);
      setSection("education-assessments-section", fallback);
      setSection("education-resource-packs-section", fallback);
      setSection("education-reflection-section", fallback);
      setSection("education-memory-section", fallback);
      setActionStatus("读取失败：" + message, "error");
      setStatusLine("暂时无法读取学习工作区数据。");
    }

    window.parent.postMessage({
      protocol: "hana.plugin.ui",
      version: 1,
      kind: "event",
      type: "hana.ready",
    }, "*");
    window.parent.postMessage({ type: "ready" }, "*");
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function onReady() {
      document.removeEventListener("DOMContentLoaded", onReady);
      void main();
    });
  } else {
    void main();
  }
})();

