(function () {
  function byId(id) {
    return document.getElementById(id);
  }

  function qs(name, fallback) {
    const params = new URLSearchParams(window.location.search);
    return params.get(name) || fallback;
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

  async function fetchJson(url) {
    const surfaceSession = new URLSearchParams(window.location.search).get("pluginSurfaceSession");
    const headers = surfaceSession
      ? { "X-Hana-Plugin-Surface-Session": surfaceSession }
      : {};
    const response = await fetch(url, { credentials: "include", headers });
    if (!response.ok) throw new Error("HTTP " + response.status);
    return response.json();
  }

  function statusClass(value) {
    if (value === "ready" || value === "loaded" || value === "completed") {
      return "education-status education-status--ready";
    }
    if (value === "failed" || value === "error" || value === "aborted") {
      return "education-status education-status--failed";
    }
    return "education-status education-status--pending";
  }

  function statusText(value) {
    const map = {
      ready: "已就绪",
      loaded: "已加载",
      completed: "已完成",
      failed: "失败",
      error: "出错",
      aborted: "已中止",
      pending: "等待中",
      pending_artifacts: "等待资源",
      profile_analyzed: "画像已分析",
      path_planned: "路径已生成",
      learning_assessed: "评估已完成",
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

  function renderEmpty(message) {
    return '<div class="education-empty">' + escapeHtml(message) + "</div>";
  }

  function renderProfile(data) {
    const current = data && data.profile ? data.profile.current : null;
    const dimensions = Array.isArray(current && current.dimensions) ? current.dimensions : [];
    if (dimensions.length === 0) {
      return renderEmpty("还没有学习画像数据。先运行画像分析，再回来查看长期信号和稳定薄弱点。");
    }

    return '<div class="education-grid">' + dimensions.map((dimension) => {
      const values = Array.isArray(dimension && dimension.values) ? dimension.values : [];
      const evidence = Array.isArray(dimension && dimension.evidence) ? dimension.evidence : [];
      return [
        '<article class="education-dimension">',
        '<div class="education-dimension__key">' + escapeHtml(dimension && dimension.key ? dimension.key : "dimension") + "</div>",
        values.length
          ? '<div class="education-chip-list">' + values.map((value) => '<span class="education-chip">' + escapeHtml(value) + "</span>").join("") + "</div>"
          : '<div class="education-empty">暂时没有记录值。</div>',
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
      return renderEmpty("还没有学习路径。先生成路径计划，再回来检查可执行步骤。");
    }

    return '<div class="education-grid">' + items.map((item) => {
      const current = item && item.current ? item.current : {};
      const steps = Array.isArray(current.steps) ? current.steps : [];
      return [
        '<article class="education-path">',
        '<div class="education-path__meta">',
        '<span class="' + statusClass(current.status) + '">' + escapeHtml(statusText(current.status || "pending")) + "</span>",
        current.pathId ? '<span class="education-badge">Path ' + escapeHtml(current.pathId) + "</span>" : "",
        "</div>",
        '<div class="education-path__title">' + escapeHtml(current.courseGoal || current.goal || "未命名路径") + "</div>",
        steps.length
          ? '<div class="education-steps">' + steps.map((step) => [
              '<div class="education-step">',
              '<div class="education-step__topic">' + escapeHtml(step && (step.title || step.topic || "步骤")) + "</div>",
              '<div class="education-step__status">' + escapeHtml(statusText(step && step.status ? step.status : "pending")) + "</div>",
              "</div>",
            ].join("")).join("") + "</div>"
          : renderEmpty("这条路径暂时还没有步骤。"),
        "</article>",
      ].join("");
    }).join("") + "</div>";
  }

  function renderAssessments(data) {
    const items = Array.isArray(data && data.items) ? data.items : [];
    if (items.length === 0) {
      return renderEmpty("还没有评估记录。先运行一次学习评估，再回来查看掌握度变化。");
    }

    return '<div class="education-grid">' + items.map((item) => {
      const current = item && item.current ? item.current : {};
      const masteryUpdates = Array.isArray(current.masteryUpdates) ? current.masteryUpdates : [];
      const errorPatterns = Array.isArray(current.errorPatterns) ? current.errorPatterns : [];
      return [
        '<article class="education-assessment">',
        '<div class="education-assessment__meta">',
        current.assessmentId ? '<span class="education-badge">' + escapeHtml(current.assessmentId) + "</span>" : "",
        current.createdAt ? '<span class="education-badge">' + escapeHtml(current.createdAt) + "</span>" : "",
        "</div>",
        '<div class="education-assessment__title">' + escapeHtml(current.topic || "学习评估") + "</div>",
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
      return renderEmpty("还没有资源包记录。编排一次资源包后，这里会显示交付状态、协议和产物信息。");
    }

    return '<div class="education-grid">' + items.map((item) => {
      const current = item && item.current ? item.current : {};
      const delivery = current.delivery || {};
      const stageFiles = Array.isArray(delivery.stageFiles) ? delivery.stageFiles : [];
      const subtasks = Array.isArray(current.orchestration && current.orchestration.subtasks)
        ? current.orchestration.subtasks
        : [];
      return [
        '<article class="education-pack">',
        '<div class="education-pack__meta">',
        '<span class="' + statusClass(current.status) + '">' + escapeHtml(statusText(current.status || "pending_artifacts")) + "</span>",
        current.packId ? '<span class="education-badge">' + escapeHtml(current.packId) + "</span>" : "",
        delivery.protocol ? '<span class="education-badge">' + escapeHtml(delivery.protocol) + "</span>" : "",
        "</div>",
        '<div class="education-pack__title">' + escapeHtml(current.title || "学习资源包") + "</div>",
        '<div class="education-kv">',
        '<strong>学习者</strong><span>' + escapeHtml(current.studentId || "-") + "</span>",
        '<strong>可交付</strong><span>' + escapeHtml(delivery.ready === true ? "是" : "否") + "</span>",
        '<strong>产物</strong><span>' + escapeHtml(String(stageFiles.length)) + "</span>",
        '<strong>子任务</strong><span>' + escapeHtml(String(subtasks.length)) + "</span>",
        "</div>",
        stageFiles.length
          ? '<ul class="education-copy-list">' + stageFiles.map((file) => '<li>' + escapeHtml(file.label || file.fileId || file.filePath || "artifact") + "</li>").join("") + "</ul>"
          : '<div class="education-empty">暂时没有暂存产物。</div>',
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

  function setStatus(id, value) {
    const node = byId(id);
    if (!node) return;
    node.className = statusClass(value);
    node.textContent = statusText(value);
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

  async function main() {
    const base = pluginBasePath();
    const studentId = qs("studentId", "self");
    bindNavigation();

    try {
      const results = await Promise.all([
        fetchJson(apiUrl(base, "/profile", { studentId })),
        fetchJson(apiUrl(base, "/paths", { studentId })),
        fetchJson(apiUrl(base, "/assessments", { studentId })),
        fetchJson(apiUrl(base, "/resource-packs", { studentId })),
      ]);

      const profile = results[0];
      const paths = results[1];
      const assessments = results[2];
      const resourcePacks = results[3];

      setMetric("education-stat-profile", Array.isArray(profile && profile.profile && profile.profile.current && profile.profile.current.dimensions) ? profile.profile.current.dimensions.length : 0);
      setMetric("education-stat-paths", Array.isArray(paths && paths.items) ? paths.items.length : 0);
      setMetric("education-stat-assessments", Array.isArray(assessments && assessments.items) ? assessments.items.length : 0);
      setMetric("education-stat-packs", Array.isArray(resourcePacks && resourcePacks.items) ? resourcePacks.items.length : 0);
      setMetric("education-summary-student", studentId);
      setMetric("education-summary-updated", profile && profile.profile && profile.profile.current && profile.profile.current.updatedAt ? profile.profile.current.updatedAt : "暂无");

      const latestPack = resourcePacks && Array.isArray(resourcePacks.items) ? resourcePacks.items[0] && resourcePacks.items[0].current : null;
      setStatus("education-pack-state", latestPack && latestPack.status ? latestPack.status : "pending_artifacts");

      setSection("education-profile-section", renderProfile(profile));
      setSection("education-paths-section", renderPaths(paths));
      setSection("education-assessments-section", renderAssessments(assessments));
      setSection("education-resource-packs-section", renderResourcePacks(resourcePacks));
    } catch (error) {
      const message = error && error.message ? error.message : String(error);
      const fallback = renderEmpty("页面数据加载失败：" + message);
      setSection("education-profile-section", fallback);
      setSection("education-paths-section", fallback);
      setSection("education-assessments-section", fallback);
      setSection("education-resource-packs-section", fallback);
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
