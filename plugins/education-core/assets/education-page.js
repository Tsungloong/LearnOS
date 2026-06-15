(function () {
  const INTERNAL_STUDENT_ID = "self";
  const DEFAULTS = {
    learningSignal: "我想把最近的学习状态整理成可以继续前进的一步。",
    courseGoal: "当前学习目标",
    topic: "当前主题",
    evidence: "一次学习反思",
    resourceTitle: "个人学习建议",
    requestedArtifacts: ["lesson_doc", "concept_map", "exercise_set", "reading_list", "coding_case"],
  };
  const ACTION_LABELS = {
    bootstrap: "一键更新",
    profile: "更新画像",
    path: "生成路径",
    assessment: "记录评估",
    "resource-pack": "生成资源建议",
  };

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
    if (token) url.searchParams.set("token", token);
    if (surfaceSession) url.searchParams.set("pluginSurfaceSession", surfaceSession);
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

  function renderProfile(data) {
    const current = data && data.profile ? data.profile.current : null;
    const dimensions = Array.isArray(current && current.dimensions) ? current.dimensions : [];
    if (dimensions.length === 0) {
      return renderEmpty("还没有学习画像。", "记录一个学习信号，Hana 会整理可持续的自我理解。");
    }

    return '<div class="education-grid">' + dimensions.map((dimension) => {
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
    }).join("") + "</div>";
  }

  function renderPaths(data) {
    const items = Array.isArray(data && data.items) ? data.items : [];
    if (items.length === 0) {
      return renderEmpty("还没有学习路径。", "生成路径后，这里会显示可以马上执行的下一步。");
    }

    return '<div class="education-grid">' + items.map((item) => {
      const current = item && item.current ? item.current : {};
      const steps = Array.isArray(current.steps) ? current.steps : [];
      return [
        '<article class="education-item">',
        '<div class="education-item__meta">',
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
    }).join("") + "</div>";
  }

  function renderAssessments(data) {
    const items = Array.isArray(data && data.items) ? data.items : [];
    if (items.length === 0) {
      return renderEmpty("还没有评估记录。", "记录一次评估，把练习结果变成反思和调整。");
    }

    return '<div class="education-grid">' + items.map((item) => {
      const current = item && item.current ? item.current : {};
      const masteryUpdates = Array.isArray(current.masteryUpdates) ? current.masteryUpdates : [];
      const errorPatterns = Array.isArray(current.errorPatterns) ? current.errorPatterns : [];
      return [
        '<article class="education-item">',
        '<div class="education-item__meta">',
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
    }).join("") + "</div>";
  }

  function renderResourcePacks(data) {
    const items = Array.isArray(data && data.items) ? data.items : [];
    if (items.length === 0) {
      return renderEmpty("还没有学习建议。", "生成建议后，这里会显示讲解、练习、阅读和实操如何挂到下一步。");
    }

    return '<div class="education-grid">' + items.map((item) => {
      const current = item && item.current ? item.current : {};
      const delivery = current.delivery || {};
      const stageFiles = Array.isArray(delivery.stageFiles) ? delivery.stageFiles : [];
      const subtasks = Array.isArray(current.orchestration && current.orchestration.subtasks)
        ? current.orchestration.subtasks
        : [];
      return [
        '<article class="education-item">',
        '<div class="education-item__meta">',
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
    }).join("") + "</div>";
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
      textFromDimension(profile, ["cognitive_style", "preferences"], "小步解释，不改人格"),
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
    let reason = "Hana 会先观察学习信号，只在你采纳后，把短暂的辅导策略交给下一轮对话参考。";
    let action = "建议下一步：写下当前主题、卡住的位置和一个练习证据。";

    if (currentPack && currentPack.status === "ready") {
      title = "可以把学习建议挂到下一步";
      reason = compact(currentPack.title, "新的学习建议已准备好，可以作为下一轮对话的参考。");
      action = "采纳后：Hana 下一轮会按讲解、练习、阅读和实操的顺序辅导。";
    } else if (step) {
      title = "沿着路径继续一小步";
      reason = "当前路径的下一步是：" + compact(step.title || step.topic, topic) + "。";
      action = "采纳后：Hana 先给短例子，再解释规则，最后给一道微练习。";
    } else if (weakness) {
      title = "先澄清薄弱点";
      reason = "画像里出现了可跟进的薄弱信号：" + weakness + "。";
      action = "采纳后：Hana 下一轮会先补前置概念，再进入练习。";
    }

    setText("education-suggestion-title", title);
    setText("education-suggestion-reason", reason);
    setText("education-suggestion-action", action);
  }

  function payloadFromForm() {
    const form = byId("education-action-form");
    const data = form ? new FormData(form) : new FormData();
    const learningSignal = compact(data.get("learningSignal"), DEFAULTS.learningSignal);
    const courseGoal = compact(data.get("courseGoal"), DEFAULTS.courseGoal);
    const topic = compact(data.get("topic"), courseGoal || DEFAULTS.topic);
    const evidenceText = compact(data.get("evidence"), DEFAULTS.evidence);
    const resourceTitle = compact(data.get("resourceTitle"), DEFAULTS.resourceTitle);
    const requestedArtifacts = data.getAll("requestedArtifacts").map(String).filter(Boolean);
    return {
      studentId: INTERNAL_STUDENT_ID,
      learningSignal,
      courseGoal,
      topic,
      evidence: [{
        topic,
        score: 0,
        maxScore: 1,
        note: evidenceText,
      }],
      resourceTitle,
      requestedArtifacts: requestedArtifacts.length ? requestedArtifacts : DEFAULTS.requestedArtifacts,
    };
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
        setActionBusy(true, action);
        setActionStatus(label + "中", "loading");
        setStatusLine("Hana 正在把学习信号整理成工作区数据。");
        try {
          await postJson(apiUrl(base, "/actions/" + action), payloadFromForm());
          setActionStatus(label + "完成", "success");
          setStatusLine("已更新学习工作区，可以继续查看下一步。");
          await refreshData(base);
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

  function bindSuggestionActions() {
    const card = byId("education-suggestion-card");
    const buttons = card ? card.querySelectorAll("[data-education-suggestion]") : document.querySelectorAll("[data-education-suggestion]");
    buttons.forEach((button) => {
      if (button.dataset.bound === "true") return;
      button.dataset.bound = "true";
      button.addEventListener("click", function () {
        const action = this.getAttribute("data-education-suggestion");
        if (action === "accept") {
          if (card) card.dataset.state = "accepted";
          setActionStatus("已采纳：下一轮只加入一条短暂学习策略", "success");
          setStatusLine("建议已采纳，只影响下一轮辅导策略，不写入 Hana 人格。");
          setText("education-suggestion-action", "已采纳：下一轮请 Hana 小步解释、给短例子，并以一道微练习收束。");
          return;
        }
        if (card) card.dataset.state = "dismissed";
        setActionStatus("已暂不使用：保留当前画像和路径", "neutral");
        setStatusLine("这条建议先放下，学习工作台仍会继续观察后续信号。");
      });
    });
  }

  async function refreshData(base) {
    const results = await Promise.all([
      fetchJson(apiUrl(base, "/profile", { studentId: INTERNAL_STUDENT_ID })),
      fetchJson(apiUrl(base, "/paths", { studentId: INTERNAL_STUDENT_ID })),
      fetchJson(apiUrl(base, "/assessments", { studentId: INTERNAL_STUDENT_ID })),
      fetchJson(apiUrl(base, "/resource-packs", { studentId: INTERNAL_STUDENT_ID })),
    ]);

    const profile = results[0];
    const paths = results[1];
    const assessments = results[2];
    const resourcePacks = results[3];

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
    updateLearningQuestions(profile, paths, assessments, resourcePacks);
    updateSuggestionCard(profile, paths, assessments, resourcePacks);
    setStatusLine("我的学习工作区已同步。");
  }

  async function main() {
    const base = pluginBasePath();
    bindNavigation();
    bindActions(base);
    bindSuggestionActions();

    try {
      await refreshData(base);
      setActionStatus("准备接收信号", "neutral");
    } catch (error) {
      const message = error && error.message ? error.message : String(error);
      const fallback = renderEmpty("页面数据加载失败。", message);
      setSection("education-profile-section", fallback);
      setSection("education-paths-section", fallback);
      setSection("education-assessments-section", fallback);
      setSection("education-resource-packs-section", fallback);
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
