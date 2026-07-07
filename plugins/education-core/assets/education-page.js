(function () {
  const INTERNAL_STUDENT_ID = "self";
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
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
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
      renderHistory(valuableEvents.slice(4), "折叠更早事件", (event) => renderEvent(event, true)),
    ].join("");
  }

  const TEACHING_SPEC_LABELS = {
    turn_observation: "教学观察",
    profile_candidate: "画像候选",
    resource_offer: "资源建议",
    resource_generation: "资源生成",
    adversarial_review: "对抗审查",
    assessment_update: "学习评估",
    path_adjustment: "路径调整",
    misconception_probe: "错因探测",
  };

  const HANDOFF_NODE_LABELS = {
    profile: "学习画像",
    profile_candidate: "画像候选",
    path: "学习路径",
    assessment: "学习评估",
    resource_offer: "资源建议",
    resource_generation: "资源生成",
    adversarial_review: "对抗审查",
    misconception_probe: "错因探测",
  };

  function handoffNodeLabel(value) {
    const text = compact(value, "");
    return HANDOFF_NODE_LABELS[text] || TEACHING_SPEC_LABELS[text] || text || "环节";
  }

  const TRACE_LEVEL_LABELS = {
    observe: "旁路观察",
    suggest: "资源建议",
    review: "审查",
  };

  const TRACE_REASON_CODE_LABELS = {
    explicit_request: "学生明确索要",
    repeated_confusion: "反复困惑",
    practice_failed: "练习失败",
    path_requires_resource: "路径需要资源",
    insufficient_signal: "信号不足",
    cooldown_active: "建议冷却中",
    resource_gate_off: "资源机关关闭",
  };

  const TRACE_EVENT_TYPE_LABELS = {
    observation_created: "生成教学观察",
    resource_gate_suggested: "给出资源建议",
    review_completed: "完成审查",
  };

  const TRACE_PROFILE_STATUS_LABELS = {
    candidate: "候选",
    confirmed: "已确认",
    stable: "稳定",
  };

  const TRACE_DRIFT_FIELD_LABELS = {
    "offer.allowed": "是否给出资源建议",
    "offer.reasonCode": "触发原因",
    "profileWrite.status": "画像写入状态",
    "stateEvent.type": "决策动作",
    "stateEvent.level": "决策层级",
    primarySpecId: "教学决策类型",
  };

  function traceValueLabel(field, value) {
    if (value === true) return "是";
    if (value === false) return "否";
    const text = compact(value, "");
    if (!text) return "-";
    if (field === "offer.reasonCode") return TRACE_REASON_CODE_LABELS[text] || text;
    if (field === "profileWrite.status") return TRACE_PROFILE_STATUS_LABELS[text] || text;
    if (field === "stateEvent.type") return TRACE_EVENT_TYPE_LABELS[text] || text;
    if (field === "stateEvent.level") return TRACE_LEVEL_LABELS[text] || text;
    if (field === "primarySpecId") return TEACHING_SPEC_LABELS[text] || text;
    return text;
  }

  function traceReasonText(reason) {
    const text = compact(reason, "");
    const match = /^([a-zA-Z.]+)=(.*)$/.exec(text);
    if (!match) return text;
    const key = match[1];
    const value = match[2];
    if (key === "stateEvent.reason") return value;
    if (key === "offer.reasonCode") return "触发原因：" + traceValueLabel("offer.reasonCode", value);
    if (key === "profileWrite.status") return "画像写入状态：" + traceValueLabel("profileWrite.status", value);
    if (key === "profileWrite.reason") return "画像写入依据：" + value;
    if (key === "stateEvent.type") return "决策动作：" + traceValueLabel("stateEvent.type", value);
    if (key === "stateEvent.level") return "决策层级：" + traceValueLabel("stateEvent.level", value);
    if (key === "review.status") return "审查结果：" + value;
    if (key === "writeBoundary") return "写入边界：" + value;
    return text;
  }

  function traceTimeText(value) {
    const text = compact(value, "");
    if (!text) return "";
    const date = new Date(text);
    if (Number.isNaN(date.getTime())) return text;
    return date.toLocaleString("zh-CN", { hour12: false });
  }

  function traceDriftDetail(round) {
    const fields = Array.isArray(round && round.diff && round.diff.fields) ? round.diff.fields : [];
    const rows = fields.map((field) => {
      if (field && typeof field === "object") {
        const key = compact(field.field || field.name, "");
        const name = TRACE_DRIFT_FIELD_LABELS[key] || key || "决策字段";
        return "<li>" + escapeHtml(name) + "：录制时「" + escapeHtml(traceValueLabel(key, field.recorded)) + "」→ 当前策略「" + escapeHtml(traceValueLabel(key, field.replayed)) + "」</li>";
      }
      const text = compact(field, "");
      return "<li>" + escapeHtml(TRACE_DRIFT_FIELD_LABELS[text] || text) + "</li>";
    });
    if (!rows.length && round) {
      rows.push("<li>录制决策：" + escapeHtml(JSON.stringify(round.recorded || {})) + "</li>");
      rows.push("<li>当前策略：" + escapeHtml(JSON.stringify(round.replayed || {})) + "</li>");
    }
    return '<ul class="education-copy-list">' + rows.join("") + "</ul>";
  }

  function renderTeachingTrace(payload, replay) {
    const entries = Array.isArray(payload && payload.entries) ? payload.entries : [];
    if (!entries.length) {
      return renderEmpty("暂无教学轨迹。", "每一轮教学观察与资源建议的决策依据会记录在这里，供回看与重放检查。");
    }
    const driftByTraceId = {};
    const rounds = Array.isArray(replay && replay.rounds) ? replay.rounds : [];
    rounds.forEach((round) => {
      if (round && round.traceId && round.diff && round.diff.changed === true) {
        driftByTraceId[round.traceId] = round;
      }
    });
    const renderEntry = (entry) => {
      const decision = entry && entry.decisionSnapshot ? entry.decisionSnapshot : {};
      const stateEvent = decision.stateEvent || {};
      const level = compact(stateEvent.level, "observe");
      const specLabel = TEACHING_SPEC_LABELS[entry && entry.primarySpecId] || "教学决策";
      const drifted = entry && entry.traceId ? driftByTraceId[entry.traceId] : null;
      const reasons = Array.isArray(entry && entry.reasonChain) ? entry.reasonChain : [];
      const probePrompt = decision.probe ? compact(decision.probe.prompt, "") : "";
      const handoffEdges = Array.isArray(entry && entry.handoff) ? entry.handoff : [];
      const handoffChips = handoffEdges
        .map((edge) => {
          if (!edge || typeof edge !== "object") return "";
          const fromLabel = handoffNodeLabel(edge.from);
          const toLabel = handoffNodeLabel(edge.to);
          const reason = compact(edge.reason, "");
          return '<span class="education-chip" data-trace-handoff="true">' + escapeHtml(fromLabel) + " → " + escapeHtml(toLabel) + (reason ? "（" + escapeHtml(reason) + "）" : "") + "</span>";
        })
        .filter(Boolean)
        .join("");
      return [
        '<article class="education-event learnos-trace-entry" data-trace-drifted="' + (drifted ? "true" : "false") + '">',
        '<div class="education-event__head">',
        '<span class="education-event__type">' + escapeHtml(specLabel) + "</span>",
        '<span class="education-badge">' + escapeHtml(TRACE_LEVEL_LABELS[level] || level) + "</span>",
        entry && entry.createdAt ? '<span class="education-badge">' + escapeHtml(traceTimeText(entry.createdAt)) + "</span>" : "",
        drifted ? '<span class="education-status education-status--failed">与当前策略不同</span>' : "",
        "</div>",
        '<p class="education-event__summary">' + escapeHtml(compact(stateEvent.summary, "记录了一次教学决策。")) + "</p>",
        probePrompt ? '<p class="education-event__summary" data-trace-probe="true"><span class="education-badge">错因探测</span> ' + escapeHtml(probePrompt) + "</p>" : "",
        handoffChips ? '<div class="education-chip-list" data-trace-handoff-list="true">' + handoffChips + "</div>" : "",
        reasons.length
          ? '<details class="education-audit"><summary>查看决策依据</summary><div class="education-audit__body"><ul class="education-copy-list">' + reasons.map((reason) => "<li>" + escapeHtml(traceReasonText(reason)) + "</li>").join("") + "</ul></div></details>"
          : "",
        drifted ? '<details class="education-audit" open><summary>重放对照</summary><div class="education-audit__body">' + traceDriftDetail(drifted) + "</div></details>" : "",
        "</article>",
      ].join("");
    };
    const ordered = entries.slice().reverse();
    const visible = ordered.slice(0, 5);
    return [
      '<div class="education-event-list">',
      visible.map(renderEntry).join(""),
      "</div>",
      renderHistory(ordered.slice(4), "折叠更早轨迹", renderEntry),
    ].join("");
  }

  function renderReplaySummary(replay) {
    const summary = replay && replay.summary ? replay.summary : null;
    if (!summary) return "";
    const drifted = Number(summary.drifted || 0);
    const total = Number(summary.total || 0);
    const rate = Math.round(Number(summary.driftRate || 0) * 100);
    const rounds = Array.isArray(replay && replay.rounds) ? replay.rounds : [];
    const skipped = rounds.filter((round) => round && round.skipped === true).length;
    const checked = Math.max(0, total - skipped);
    const gates = summary.gateDistribution && typeof summary.gateDistribution === "object" ? summary.gateDistribution : {};
    const gateChips = Object.entries(gates)
      .map(([key, count]) => '<span class="education-chip">' + escapeHtml(TRACE_REASON_CODE_LABELS[key] || key) + " × " + escapeHtml(String(count)) + "</span>")
      .join("");
    let resultBadge;
    if (checked === 0) {
      resultBadge = '<span class="education-status education-status--pending">没有可检查的轨迹</span>';
    } else if (drifted === 0) {
      resultBadge = '<span class="education-status education-status--ready">与录制时一致</span>';
    } else {
      resultBadge = '<span class="education-status education-status--failed">' + escapeHtml(String(drifted)) + " 轮与当前策略不同（" + escapeHtml(String(rate)) + "%）</span>";
    }
    return [
      '<div class="education-kv education-kv--wide">',
      "<strong>检查轮次</strong><span>" + escapeHtml(String(checked)) + (skipped > 0 ? "（另有 " + escapeHtml(String(skipped)) + " 轮记录格式过旧，未参与检查）" : "") + "</span>",
      "<strong>结果</strong><span>" + resultBadge + "</span>",
      "</div>",
      gateChips ? '<div class="education-chip-list">' + gateChips + "</div>" : "",
    ].join("");
  }

  let latestTracePayload = null;
  let latestTraceReplay = null;

  async function loadTeachingTrace(base) {
    if (!byId("learnos-teaching-trace-section")) return;
    const result = await fetchJson(apiUrl(base, "/learnos/trace", { studentId: INTERNAL_STUDENT_ID, limit: 50 }))
      .then((data) => ({ ok: true, data }))
      .catch((error) => ({ ok: false, error }));
    if (result.ok) {
      latestTracePayload = result.data;
      setSection("learnos-teaching-trace-section", renderTeachingTrace(latestTracePayload, latestTraceReplay));
    } else {
      setSection("learnos-teaching-trace-section", renderEmpty("教学轨迹暂时不可用。", "轨迹接口返回错误：" + (result.error && result.error.message ? result.error.message : String(result.error))));
    }
  }

  function bindTraceActions(base) {
    const button = byId("learnos-replay-trace");
    if (!button || button.dataset.bound === "true") return;
    button.dataset.bound = "true";
    button.addEventListener("click", async function () {
      button.disabled = true;
      setSection("learnos-replay-summary", '<div class="education-loading">正在用当前策略重放教学轨迹...</div>');
      try {
        const replay = await postJson(apiUrl(base, "/learnos/replay"), {
          studentId: INTERNAL_STUDENT_ID,
          limit: 50,
        });
        latestTraceReplay = replay;
        setSection("learnos-replay-summary", renderReplaySummary(replay));
        setSection("learnos-teaching-trace-section", renderTeachingTrace(latestTracePayload, latestTraceReplay));
        setActionStatus("教学轨迹重放检查完成", "success");
      } catch (error) {
        const message = error && error.message ? error.message : String(error);
        setSection("learnos-replay-summary", renderEmpty("重放检查失败。", message));
        setActionStatus("重放检查失败：" + message, "error");
      } finally {
        button.disabled = false;
      }
    });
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
      const memoryStatus = hana.memory && hana.memory.available ? "长期记忆可读取" : hana.reason || "长期记忆暂不可用";
      const factList = facts.length
        ? '<ul class="education-copy-list">' + facts.slice(0, 5).map((fact) => {
          const text = fact && (fact.fact || fact.text || fact.summary || fact.content || fact.id);
          const tags = Array.isArray(fact && fact.tags) && fact.tags.length ? " [" + fact.tags.join(", ") + "]" : "";
          return "<li>" + escapeHtml(String(text || JSON.stringify(fact)) + tags) + "</li>";
        }).join("") + "</ul>"
        : '<p class="education-panel__hint">' + escapeHtml(hana.reason || "长期记忆存储还没有返回学习相关的记忆条目。") + "</p>";
      return [
        '<div class="education-kv education-kv--wide">',
        "<strong>接口</strong><span>/memory</span>",
        "<strong>状态</strong><span>" + escapeHtml(memoryStatus) + "</span>",
        "</div>",
        '<div class="education-grid education-grid--three">',
        '<article class="education-item">',
        '<div class="education-item__title">临时建议</div>',
        '<p class="education-panel__hint">' + escapeHtml(activeStrategy ? activeStrategy.title || activeStrategy.id || "当前生效策略" : "还没有被采纳的临时辅导策略。") + "</p>",
        '<div class="education-chip-list"><span class="education-chip">事件：' + sidecarEvents.length + "</span></div>",
        "</article>",
        '<article class="education-item">',
        '<div class="education-item__title">教育画像投影</div>',
        '<div class="education-kv education-kv--wide">',
        "<strong>画像维度</strong><span>" + escapeHtml(counts.profileDimensions || 0) + "</span>",
        "<strong>学习路径</strong><span>" + escapeHtml(counts.paths || 0) + "</span>",
        "<strong>评估记录</strong><span>" + escapeHtml(counts.assessments || 0) + "</span>",
        "<strong>资源建议</strong><span>" + escapeHtml(counts.resourcePacks || 0) + "</span>",
        "</div>",
        "</article>",
        '<article class="education-item">',
        '<div class="education-item__title">长期记忆</div>',
        '<div class="education-chip-list">',
        '<span class="education-chip">' + escapeHtml(hana.memory && hana.memory.enabled ? "记忆已开启" : "记忆已关闭") + "</span>",
        '<span class="education-chip">' + escapeHtml(hana.memory && hana.memory.readOnly ? "只读" : "读写模式未知") + "</span>",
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
      '<span class="education-badge">策略生效中</span>',
      '<span class="education-badge">' + escapeHtml(strategy.teacher || "建议角色") + "</span>",
      "</div>",
      '<pre id="education-active-strategy-text">' + escapeHtml(strategy.text) + "</pre>",
      '<div class="education-suggestion-card__actions">',
      '<button type="button" class="education-button" data-education-strategy="copy">复制策略</button>',
      '<button type="button" class="education-button" data-education-strategy="consume">标记已用一次</button>',
      "</div>",
      "</div>",
    ].join("");
  }

  let initialSessionSyncDone = false;
  let latestCourseSourceRefs = [];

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
    if (card) {
      card.querySelectorAll("[data-education-suggestion]").forEach((button) => {
        button.disabled = false;
      });
    }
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
        } catch (error) {
          const message = error && error.message ? error.message : String(error);
          setActionStatus(label + "失败：" + message, "error");
          setStatusLine("动作没有完成，保留当前已加载的数据。");
          setActionBusy(false, action);
          return;
        }
        setActionStatus(label + "完成", "success");
        setStatusLine("已更新学习工作区，可以继续查看下一步。");
        try {
          await refreshData(base);
          await refreshLearnOSProjection(base, { repeatedConfusionCount: action === "assessment" ? 1 : 0 });
        } catch {
          setActionStatus(label + "已完成，但页面数据刷新失败，可稍后手动刷新。", "neutral");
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
      resourceGateMode: controlValue("education-resource-gate-mode", "manual"),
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
            resourceGateMode: controlValue("education-resource-gate-mode", "manual"),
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
        const previousState = card ? card.dataset.state : "";
        buttons.forEach((entry) => { entry.disabled = true; });
        try {
          const state = await postJson(apiUrl(base, "/sidecar/suggestion"), {
            studentId: INTERNAL_STUDENT_ID,
            action,
            ...payloadFromForm(),
          });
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
          applySidecarState(state);
          setSection("education-events-section", renderEvents(state));
          try {
            await refreshData(base);
            bindStrategyActions(base);
          } catch {
            setActionStatus("建议已保存，但页面数据刷新失败，可稍后手动刷新。", "neutral");
          }
        } catch (error) {
          if (card) card.dataset.state = previousState || "ready";
          const message = error && error.message ? error.message : String(error);
          setActionStatus("建议状态保存失败：" + message, "error");
        } finally {
          buttons.forEach((entry) => { entry.disabled = false; });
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
            setActionStatus("策略已复制", "success");
          } catch {
            setActionStatus("无法访问剪贴板，策略仍显示在面板中。", "neutral");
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
          setActionStatus("策略已标记为用过一次", "success");
          setStatusLine("这条教育策略已消费一次，仍会保留在审计事件流中。");
        } catch (error) {
          const message = error && error.message ? error.message : String(error);
          setActionStatus("策略更新失败：" + message, "error");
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
    const settled = await Promise.allSettled([
      fetchJson(apiUrl(base, "/profile", { studentId: INTERNAL_STUDENT_ID })),
      fetchJson(apiUrl(base, "/paths", { studentId: INTERNAL_STUDENT_ID })),
      fetchJson(apiUrl(base, "/assessments", { studentId: INTERNAL_STUDENT_ID })),
      fetchJson(apiUrl(base, "/resource-packs", { studentId: INTERNAL_STUDENT_ID })),
      fetchJson(apiUrl(base, "/sidecar", { studentId: INTERNAL_STUDENT_ID })),
      fetchJson(apiUrl(base, "/reflection", { studentId: INTERNAL_STUDENT_ID })),
    ]);
    const memoryResult = await fetchJson(apiUrl(base, "/memory", { studentId: INTERNAL_STUDENT_ID }))
      .then((data) => ({ ok: true, data }))
      .catch((error) => ({ ok: false, error }));
    await loadTeachingTrace(base);

    const valueOf = (result) => (result && result.status === "fulfilled" ? result.value : null);
    const errorText = (result) => {
      const reason = result && result.reason;
      return reason && reason.message ? reason.message : String(reason || "未知错误");
    };
    const profile = valueOf(settled[0]);
    const paths = valueOf(settled[1]);
    const assessments = valueOf(settled[2]);
    const resourcePacks = valueOf(settled[3]);
    const sidecar = valueOf(settled[4]);
    const reflection = valueOf(settled[5]);
    const panelError = (result) => renderEmpty("这部分数据暂时读取失败。", "接口返回错误：" + errorText(result) + "。其余面板不受影响，可稍后重试。");

    setMetric("education-stat-profile", Array.isArray(profile && profile.profile && profile.profile.current && profile.profile.current.dimensions) ? profile.profile.current.dimensions.length : 0);
    setMetric("education-stat-paths", Array.isArray(paths && paths.items) ? paths.items.length : 0);
    setMetric("education-stat-assessments", Array.isArray(assessments && assessments.items) ? assessments.items.length : 0);
    setMetric("education-stat-packs", Array.isArray(resourcePacks && resourcePacks.items) ? resourcePacks.items.length : 0);
    setMetric("education-summary-updated", profile && profile.profile && profile.profile.current && profile.profile.current.updatedAt ? profile.profile.current.updatedAt : "暂无");

    const latestPack = resourcePacks && Array.isArray(resourcePacks.items) ? resourcePacks.items[0] && resourcePacks.items[0].current : null;
    setStatus("education-pack-state", latestPack && latestPack.status ? latestPack.status : "pending_artifacts");

    setSection("education-profile-section", profile ? renderProfile(profile) : panelError(settled[0]));
    setSection("education-paths-section", paths ? renderPaths(paths) : panelError(settled[1]));
    setSection("education-assessments-section", assessments ? renderAssessments(assessments) : panelError(settled[2]));
    setSection("education-resource-packs-section", resourcePacks ? renderResourcePacks(resourcePacks) : panelError(settled[3]));
    setSection("education-events-section", sidecar ? renderEvents(sidecar) : panelError(settled[4]));
    setSection("education-reflection-section", reflection ? renderReflection(reflection) : panelError(settled[5]));
    setSection("education-memory-section", memoryResult.ok ? renderMemory(memoryResult.data) : renderMemoryError(memoryResult.error));
    if (sidecar) applySidecarState(sidecar);
    bindStrategyActions(base);
    updateLearningQuestions(profile, paths, assessments, resourcePacks);
    updateSuggestionCard(profile, paths, assessments, resourcePacks);
    const failedCount = settled.filter((result) => result.status !== "fulfilled").length;
    setStatusLine(failedCount === 0 ? "我的学习工作区已同步。" : "部分数据读取失败（" + failedCount + " 项），其余面板已正常展示。");
  }

  function renderLearnOSProjection(projection) {
    const observation = byId("learnos-turn-observation");
    const offer = byId("learnos-resource-offer");
    const collaboration = byId("learnos-collaboration-summary");
    const drawer = byId("learnos-review-drawer");
    if (observation) {
      const probe = projection && projection.probe && projection.probe.visible === true ? compact(projection.probe.text, "") : "";
      observation.innerHTML = [
        '<div class="learnos-kicker">教学观察</div>',
        '<p class="learnos-observation">' + escapeHtml(projection && projection.bubble && projection.bubble.text || "继续观察学习状态。") + "</p>",
        probe ? '<div class="learnos-probe" data-learnos-probe="true"><span class="education-badge">错因探测</span><p>' + escapeHtml(probe) + "</p></div>" : "",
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
        resourceGateMode: controlValue("education-resource-gate-mode", "manual"),
        repeatedConfusionCount: options && options.repeatedConfusionCount ? options.repeatedConfusionCount : 0,
        recentOfferCount: 0,
        evidenceCount: payloadEvidenceText(payload) ? 1 : 0,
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

  function normalizeCourseFile(file) {
    if (!file) return null;
    const path = compact(file.filePath || file.path, "");
    if (!path) return null;
    return {
      id: compact(file.id || file.sourceId || path, path),
      path,
      title: visibleCourseFileTitle(file),
      kind: file.kind || "reference",
      chapterId: file.chapterId || null,
      topics: Array.isArray(file.topics) ? file.topics : [],
      noteSummary: file.noteSummary || null,
      excerpt: compact(file.excerpt || file.noteSummary || file.title, ""),
      grounding: file.grounding || null,
      confidence: file.confidence,
    };
  }

  function sourceRefFromCourseFile(file) {
    const normalized = normalizeCourseFile(file);
    if (!normalized) return null;
    const path = normalized.path;
    return {
      sourceId: normalized.id,
      filePath: path,
      title: normalized.title,
      chapterId: normalized.chapterId,
      kind: normalized.kind,
      grounding: normalized.grounding || (normalized.kind === "note" ? "note" : "course"),
      excerpt: normalized.excerpt,
      confidence: Math.max(0, Math.min(1, Number(normalized.confidence || 0.82))),
    };
  }

  function scoreCourseFile(file, topic) {
    const query = compact(topic, "").toLowerCase();
    if (!query) return 0.1;
    const haystack = [
      file.title,
      file.chapterId,
      file.excerpt,
      ...(Array.isArray(file.topics) ? file.topics : []),
    ].join(" ").toLowerCase();
    if (haystack.includes(query)) return file.kind === "note" ? 1 : 0.85;
    const tokens = query.split(/[\s,，、；;:：\-]+/).filter((token) => token.length >= 2);
    const matched = tokens.filter((token) => haystack.includes(token)).length;
    return matched > 0 ? Math.min(0.7, matched / Math.max(tokens.length, 1)) : 0;
  }

  function generalSupplementSourceRef(topic) {
    const label = compact(topic, "当前主题");
    return {
      sourceId: "general-supplement",
      filePath: "",
      title: label + " 通用补充",
      chapterId: null,
      kind: "reference",
      grounding: "general_supplement",
      excerpt: "未在当前课程材料中找到足够强的匹配，只能作为通用补充材料，不能假装来自课程资料。",
      confidence: 0.25,
    };
  }

  function courseSourceRefsFromIndex(index, topic) {
    const explicitRefs = Array.isArray(index && index.sourceRefs) ? index.sourceRefs : [];
    if (explicitRefs.length) return explicitRefs.slice(0, 3);
    const sourcePolicy = index && index.course && index.course.sourcePolicy ? index.course.sourcePolicy : {};
    const maxRefs = Math.max(1, Math.min(5, Number(sourcePolicy.maxSourceRefsPerResource || 3)));
    const allowGeneralSupplement = sourcePolicy.allowGeneralSupplement !== false;
    const normalizedFiles = [];
    const chapters = Array.isArray(index && index.chapters) ? index.chapters : [];
    chapters.forEach((chapter) => {
      const chapterFiles = Array.isArray(chapter.files) ? chapter.files : [];
      chapterFiles.forEach((file) => {
        const normalized = normalizeCourseFile({
          ...file,
          chapterId: file && file.chapterId || chapter && chapter.chapter && chapter.chapter.id || null,
          topics: Array.isArray(file && file.topics) && file.topics.length ? file.topics : chapter && chapter.topics,
          noteSummary: file && file.noteSummary || chapter && chapter.noteSummary,
        });
        if (normalized) normalizedFiles.push(normalized);
      });
    });
    const scored = normalizedFiles
      .map((file) => ({ file, score: scoreCourseFile(file, topic) }))
      .filter((item) => item.score >= 0.5)
      .sort((a, b) => {
        const noteDelta = Number(b.file.kind === "note") - Number(a.file.kind === "note");
        return noteDelta || b.score - a.score || a.file.path.localeCompare(b.file.path);
      });
    if (scored.length === 0) return allowGeneralSupplement ? [generalSupplementSourceRef(topic)] : [];
    return scored.slice(0, maxRefs).map((item) => ({
      ...sourceRefFromCourseFile(item.file),
      confidence: item.score,
      verified: true,
    }));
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
            resourceGateMode: controlValue("education-resource-gate-mode", "manual"),
            repeatedConfusionCount: 0,
            evidenceCount: payloadEvidenceText(payload) ? 1 : 0,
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
    const payloadFromControls = payloadFromForm();
    latestCourseSourceRefs = courseSourceRefsFromIndex({
      ...index,
      sourceRefs: (payload && payload.sourceRefs) || index.sourceRefs,
    }, payloadFromControls.topic || payloadFromControls.courseGoal || "");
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
    const listing = await fetchJson(apiUrl(base, "/course-workspace/courses"));
    const courses = Array.isArray(listing && listing.courses) ? listing.courses : [];
    if (!courses.length) {
      latestCourseSourceRefs = [];
      renderLearnOSCourseKnowledge({
        index: {
          course: { title: "\u8fd8\u6ca1\u6709\u8bfe\u7a0b" },
          coverage: { fileCount: 0, noteCount: 0 },
          chapters: [],
        },
      });
      return;
    }
    const courseId = compact(courses[0].courseId, "");
    const detail = await fetchJson(apiUrl(base, "/course-workspace/courses/" + encodeURIComponent(courseId)));
    renderLearnOSCourseKnowledge({ index: detail && detail.index ? detail.index : {} });
  }

  async function refreshLearnOSCourseKnowledge() {
    const root = byId("learnos-course-workspace");
    if (!root) return;
    try {
      await loadLearnOSCourseKnowledge();
    } catch (error) {
      const message = error && error.message ? error.message : String(error);
      root.innerHTML = [
        '<div class="learnos-kicker">\u8bfe\u7a0b\u77e5\u8bc6\u7a7a\u95f4</div>',
        renderEmpty("\u8bfe\u7a0b\u77e5\u8bc6\u7a7a\u95f4\u6682\u65f6\u8bfb\u53d6\u5931\u8d25\u3002", "\u8bfe\u7a0b\u63a5\u53e3\u8fd4\u56de\u9519\u8bef\uff1a" + message),
      ].join("");
    }
  }

  const COURSE_STATUS_LABELS = {
    draft: "草稿",
    in_review: "审查中",
    published: "已发布",
  };

  function courseStatusChip(status) {
    const key = compact(status, "draft");
    const label = COURSE_STATUS_LABELS[key] || COURSE_STATUS_LABELS.draft;
    if (key === "published") {
      return '<span class="education-status education-status--ready" data-course-status="true">' + escapeHtml(label) + "</span>";
    }
    if (key === "in_review") {
      return '<span class="education-status education-status--pending" data-course-status="true">' + escapeHtml(label) + "</span>";
    }
    return '<span class="education-badge" data-course-status="true">' + escapeHtml(label) + "</span>";
  }

  const COURSE_BUILDER_DEMO_SEED = {
    manifest: {
      courseId: "ai-intro-builder-demo",
      title: "人工智能导论（示例）",
      discipline: "计算机与人工智能",
      chapters: [
        { id: "01-foundations", title: "智能体基础", objectives: ["理解智能体与环境的边界"], prerequisites: [] },
        { id: "02-representation", title: "知识表示与特征", objectives: ["比较不同知识表示方式"], prerequisites: [] },
      ],
    },
    files: [
      { path: "chapters/01-foundations/jian.md", content: "# 笔记\n学生容易混淆智能体、环境和任务边界。" },
      { path: "chapters/01-foundations/lecture.md", content: "# 智能体讲义\n智能体需要感知环境并选择动作。" },
      { path: "chapters/02-representation/jian.md", content: "# 笔记\n知识表示会影响推理和学习效果。" },
      { path: "chapters/02-representation/lecture.md", content: "# 知识表示讲义\n符号、向量和特征工程都是常见表示方式。" },
      { path: "chapters/02-representation/exercises.md", content: "# 表示练习\n比较两种知识表示对推理任务的影响。" },
    ],
  };

  let courseBuilderView = { mode: "list", courseId: null };
  let latestCourseList = [];

  function renderCourseCreateForm() {
    return [
      '<form class="learnos-controls__form" data-course-create-form="true">',
      '<label>课程标题<input type="text" name="courseTitle" placeholder="例如：人工智能导论" /></label>',
      '<label>学科<input type="text" name="courseDiscipline" placeholder="例如：计算机与人工智能" /></label>',
      '<div class="learnos-controls__actions">',
      '<button type="submit" class="education-button">创建课程</button>',
      '<button type="button" class="education-button" data-course-action="create-demo">用示例课程快速创建</button>',
      "</div>",
      "</form>",
    ].join("");
  }

  function renderCourseBuilderList(payload) {
    const courses = Array.isArray(payload && payload.courses) ? payload.courses : [];
    const stored = payload && payload.stored === true;
    const cards = courses.map((course) => {
      const courseId = compact(course && course.courseId, "");
      return [
        '<article class="education-event" data-course-card="true">',
        '<div class="education-event__head">',
        '<span class="education-event__type">' + escapeHtml(compact(course && course.title, "未命名课程")) + "</span>",
        courseStatusChip(course && course.status),
        '<span class="education-badge">' + escapeHtml(String(Number(course && course.fileCount) || 0)) + " 份资料</span>",
        "</div>",
        '<div class="learnos-controls__actions">',
        '<button type="button" class="education-button" data-course-action="detail" data-course-id="' + escapeHtml(courseId) + '">查看详情</button>',
        "</div>",
        "</article>",
      ].join("");
    }).join("");
    return [
      stored ? "" : '<p class="education-panel__hint">当前环境没有可写的数据目录，课程不会被保存。</p>',
      renderCourseCreateForm(),
      courses.length
        ? '<div class="education-event-list">' + cards + "</div>"
        : renderEmpty("还没有课程。", "先创建课程，再生成构建草稿并逐项审查。"),
    ].join("");
  }

  const COURSE_QUALITY_LABELS = {
    pass: "通过",
    partial: "部分达标",
    revise: "需修改",
  };

  const COURSE_TEACHER_DECISION_LABELS = {
    pending: "待审查",
    approve: "已通过",
    revise: "已退回",
  };

  const COURSE_ACTION_ERROR_LABELS = {
    course_exists: "同名课程已存在，请换一个标题，或先删除原课程。",
    course_store_unavailable: "课程存储暂时不可用，稍后重试。",
    course_published: "课程已发布，不能再修改。",
    build_not_ready: "还有未通过的草稿项，暂时不能发布。",
    stale_build: "这份草稿已被更新的构建取代，请刷新后重试。",
    invalid_course_state: "请先生成构建草稿，再进行发布。",
    invalid_decision: "无效的审查决定。",
    build_not_found: "找不到对应的构建草稿。",
    item_not_found: "找不到对应的草稿项。",
    course_not_found: "找不到对应的课程。",
  };

  function courseActionErrorText(error) {
    const message = error && error.message ? error.message : String(error);
    const codes = Object.keys(COURSE_ACTION_ERROR_LABELS);
    for (let i = 0; i < codes.length; i += 1) {
      if (message.indexOf(codes[i]) !== -1) return COURSE_ACTION_ERROR_LABELS[codes[i]];
    }
    return message;
  }

  function courseQualityChip(status) {
    const key = compact(status, "");
    const label = COURSE_QUALITY_LABELS[key];
    if (!label) return "";
    const tone = key === "pass" ? "ready" : key === "revise" ? "failed" : "pending";
    return '<span class="education-status education-status--' + tone + '" data-course-quality="true">' + escapeHtml(label) + "</span>";
  }

  function courseTeacherDecisionChip(decision) {
    const key = compact(decision, "pending");
    const label = COURSE_TEACHER_DECISION_LABELS[key] || COURSE_TEACHER_DECISION_LABELS.pending;
    if (key === "approve") {
      return '<span class="education-status education-status--ready" data-course-decision="true">' + escapeHtml(label) + "</span>";
    }
    if (key === "revise") {
      return '<span class="education-status education-status--failed" data-course-decision="true">' + escapeHtml(label) + "</span>";
    }
    return '<span class="education-badge" data-course-decision="true">' + escapeHtml(label) + "</span>";
  }

  const COURSE_DRAFT_SECTION_LABELS = {
    goal: "学习目标",
    sourceExcerpts: "来源摘录",
    teachingMoves: "教学动作",
    checkQuestion: "检查题",
  };

  function renderCourseDraftMaterial(material) {
    if (!material) return "";
    if (typeof material === "string") {
      return '<p class="education-event__summary">' + escapeHtml(material) + "</p>";
    }
    if (typeof material !== "object") return "";
    const parts = [];
    Object.keys(COURSE_DRAFT_SECTION_LABELS).forEach((key) => {
      const value = material[key];
      if (!value) return;
      const label = COURSE_DRAFT_SECTION_LABELS[key];
      if (Array.isArray(value)) {
        const rows = value.map((entry) => "<li>" + escapeHtml(compact(entry, "")) + "</li>").filter((row) => row !== "<li></li>").join("");
        if (rows) parts.push("<details class=\"education-audit\"><summary>" + escapeHtml(label) + "</summary><div class=\"education-audit__body\"><ul class=\"education-copy-list\">" + rows + "</ul></div></details>");
        return;
      }
      const text = compact(value, "");
      if (text) parts.push('<p class="education-event__summary"><span class="education-badge">' + escapeHtml(label) + "</span> " + escapeHtml(text) + "</p>");
    });
    return parts.join("");
  }

  function renderCourseBuildItems(course, build, chapterTitles) {
    const items = Array.isArray(build && build.items) ? build.items : [];
    if (!items.length) {
      return renderEmpty("这次构建没有生成草稿项。", "课程材料不足时，构建可能没有可展示的内容。");
    }
    const published = course && course.status === "published";
    const groups = {};
    const order = [];
    items.forEach((item) => {
      const chapterId = compact(item && item.chapterId, "");
      if (!groups[chapterId]) {
        groups[chapterId] = [];
        order.push(chapterId);
      }
      groups[chapterId].push(item);
    });
    return order.map((chapterId) => {
      const rows = groups[chapterId].map((item) => {
        const quality = item && item.qualityReview ? item.qualityReview : {};
        const teacher = item && item.teacherReview ? item.teacherReview : {};
        const reasons = Array.isArray(quality.reasons) ? quality.reasons : [];
        const refs = Array.isArray(item && item.sourceRefs) ? item.sourceRefs : [];
        const decision = compact(teacher.decision, "pending");
        return [
          '<article class="education-event" data-course-build-item="true">',
          '<div class="education-event__head">',
          '<span class="education-event__type">' + escapeHtml(compact(item && item.title, "未命名草稿")) + "</span>",
          courseQualityChip(quality.status),
          courseTeacherDecisionChip(decision),
          "</div>",
          item && item.objective ? '<p class="education-event__summary">' + escapeHtml(compact(item.objective, "")) + "</p>" : "",
          renderCourseDraftMaterial(item && item.draftMaterial),
          refs.length
            ? '<div class="learnos-course-source-strip">' + refs.map((ref) => "<span>" + escapeHtml(displayCourseFileKind(ref && ref.kind)) + " · " + escapeHtml(ref && ref.kind === "note" ? "课程笔记" : compact(ref && ref.title, "课程来源")) + "</span>").join("") + "</div>"
            : "",
          reasons.length
            ? '<details class="education-audit"><summary>查看质量审查依据</summary><div class="education-audit__body"><ul class="education-copy-list">' + reasons.map((reason) => "<li>" + escapeHtml(compact(reason, "")) + "</li>").join("") + "</ul></div></details>"
            : "",
          !published
            ? [
              '<div class="learnos-controls__actions">',
              '<button type="button" class="education-button" data-course-action="review-approve" data-item-id="' + escapeHtml(compact(item && item.itemId, "")) + '"' + (decision === "approve" ? " disabled" : "") + ">通过</button>",
              '<button type="button" class="education-button" data-course-action="review-revise" data-item-id="' + escapeHtml(compact(item && item.itemId, "")) + '"' + (decision === "revise" ? " disabled" : "") + ">退回</button>",
              "</div>",
            ].join("")
            : "",
          "</article>",
        ].join("");
      }).join("");
      const chapterTitle = chapterTitles[chapterId] || "未分组章节";
      return '<section class="learnos-course-chapter" data-course-build-chapter="true"><h3>' + escapeHtml(chapterTitle) + "</h3>" + rows + "</section>";
    }).join("");
  }

  function renderCourseBuilderDetail(payload, build) {
    const course = payload && payload.course ? payload.course : {};
    const index = payload && payload.index ? payload.index : {};
    const coverage = index && index.coverage ? index.coverage : {};
    const chapters = Array.isArray(index && index.chapters) ? index.chapters : [];
    const manifest = course && course.manifest ? course.manifest : {};
    const published = course && course.status === "published";
    const chapterTitles = {};
    chapters.forEach((chapter) => {
      const id = compact(chapter && chapter.chapter && chapter.chapter.id, "");
      if (id) chapterTitles[id] = compact(chapter.chapter.title, "未命名章节");
    });
    const items = Array.isArray(build && build.items) ? build.items : [];
    const approved = items.filter((item) => item && item.teacherReview && item.teacherReview.decision === "approve").length;
    const publishReady = items.length > 0 && approved === items.length;
    return [
      '<div class="learnos-controls__actions">',
      '<button type="button" class="education-button" data-course-action="back">返回课程列表</button>',
      !published ? '<button type="button" class="education-button" data-course-action="build">' + (build ? "重新生成构建草稿" : "生成构建草稿") + "</button>" : "",
      build && !published
        ? '<button type="button" class="education-button" data-course-action="publish"' + (publishReady ? "" : " disabled") + ">发布课程</button>"
        : "",
      "</div>",
      '<div class="education-event__head">',
      '<span class="education-event__type">' + escapeHtml(compact(manifest.title, "未命名课程")) + "</span>",
      courseStatusChip(course && course.status),
      "</div>",
      '<div class="education-kv education-kv--wide">',
      "<strong>资料</strong><span>" + escapeHtml(String(Number(coverage.fileCount) || 0)) + " 份，其中笔记 " + escapeHtml(String(Number(coverage.noteCount) || 0)) + " 条</span>",
      "<strong>章节</strong><span>" + escapeHtml(String(Number(coverage.chapterCount) || chapters.length || 0)) + " 章</span>",
      build
        ? "<strong>草稿审查</strong><span>" + escapeHtml(String(approved)) + " / " + escapeHtml(String(items.length)) + " 项已通过" + (published ? "，课程已发布" : publishReady ? "，可以发布" : "") + "</span>"
        : "",
      "</div>",
      build
        ? renderCourseBuildItems(course, build, chapterTitles)
        : [
          '<div class="learnos-course-chapters">',
          chapters.map((chapter) => [
            '<article class="learnos-course-chapter">',
            '<h3>' + escapeHtml(compact(chapter && chapter.chapter && chapter.chapter.title, "未命名章节")) + "</h3>",
            '<p>' + escapeHtml(compact(chapter && chapter.noteSummary, "本章还没有笔记摘要。")) + "</p>",
            "</article>",
          ].join("")).join(""),
          "</div>",
        ].join(""),
    ].join("");
  }

  let courseBuilderLoadSeq = 0;

  async function loadCourseBuilder(base) {
    const section = byId("learnos-course-builder-section");
    if (!section) return;
    const seq = ++courseBuilderLoadSeq;
    const isStale = () => seq !== courseBuilderLoadSeq;
    try {
      if (courseBuilderView.mode === "detail" && courseBuilderView.courseId) {
        const encodedCourseId = encodeURIComponent(courseBuilderView.courseId);
        const detail = await fetchJson(apiUrl(base, "/course-workspace/courses/" + encodedCourseId));
        const currentBuildId = detail && detail.course ? compact(detail.course.currentBuildId, "") : "";
        let build = null;
        if (currentBuildId) {
          build = await fetchJson(apiUrl(base, "/course-workspace/courses/" + encodedCourseId + "/builds/" + encodeURIComponent(currentBuildId)))
            .then((data) => (data && data.build ? data.build : null))
            .catch(() => null);
        }
        if (isStale()) return;
        courseBuilderView.buildId = build ? currentBuildId : "";
        setSection("learnos-course-builder-section", renderCourseBuilderDetail(detail, build));
        return;
      }
      const data = await fetchJson(apiUrl(base, "/course-workspace/courses"));
      if (isStale()) return;
      latestCourseList = Array.isArray(data && data.courses) ? data.courses : [];
      setSection("learnos-course-builder-section", renderCourseBuilderList(data));
    } catch (error) {
      if (isStale()) return;
      const message = error && error.message ? error.message : String(error);
      setSection("learnos-course-builder-section", renderEmpty("课程列表暂时不可用。", "课程接口返回错误：" + message));
    }
  }

  async function createCourseFromPayload(base, payload) {
    const data = await postJson(apiUrl(base, "/course-workspace/courses"), payload);
    courseBuilderView = { mode: "list", courseId: null };
    await loadCourseBuilder(base);
    return data;
  }

  function bindCourseBuilderActions(base) {
    const panel = byId("education-panel-course-builder");
    if (!panel || panel.dataset.learnosBound === "true") return;
    panel.dataset.learnosBound = "true";
    const refreshButton = byId("learnos-course-builder-refresh");
    if (refreshButton) {
      refreshButton.addEventListener("click", () => {
        courseBuilderView = { mode: "list", courseId: null };
        loadCourseBuilder(base).catch((error) => {
          console.warn("LearnOS course builder refresh failed", error);
        });
      });
    }
    panel.addEventListener("submit", async (event) => {
      const form = event.target && event.target.closest ? event.target.closest("[data-course-create-form]") : null;
      if (!form) return;
      event.preventDefault();
      if (form.dataset.submitting === "true") return;
      form.dataset.submitting = "true";
      const submitButton = form.querySelector('button[type="submit"]');
      if (submitButton) submitButton.disabled = true;
      const data = new FormData(form);
      const title = compact(data.get("courseTitle"), "");
      const discipline = compact(data.get("courseDiscipline"), "");
      try {
        await createCourseFromPayload(base, {
          manifest: {
            title: title || "未命名课程",
            ...(discipline ? { discipline } : {}),
            chapters: [],
          },
          files: [],
        });
        setActionStatus("课程已创建", "success");
      } catch (error) {
        setActionStatus("课程创建失败：" + courseActionErrorText(error), "error");
      } finally {
        form.dataset.submitting = "false";
        if (submitButton) submitButton.disabled = false;
      }
    });
    panel.addEventListener("click", async (event) => {
      const button = event.target && event.target.closest ? event.target.closest("[data-course-action]") : null;
      if (!button) return;
      const action = button.dataset.courseAction;
      button.disabled = true;
      try {
        if (action === "create-demo") {
          await createCourseFromPayload(base, COURSE_BUILDER_DEMO_SEED);
          setActionStatus("示例课程已创建", "success");
        } else if (action === "detail" && button.dataset.courseId) {
          courseBuilderView = { mode: "detail", courseId: button.dataset.courseId };
          await loadCourseBuilder(base);
        } else if (action === "back") {
          courseBuilderView = { mode: "list", courseId: null };
          await loadCourseBuilder(base);
        } else if (action === "build" && courseBuilderView.courseId) {
          await postJson(apiUrl(base, "/course-workspace/courses/" + encodeURIComponent(courseBuilderView.courseId) + "/build"), {});
          await loadCourseBuilder(base);
          setActionStatus("构建草稿已生成，请逐项审查", "success");
        } else if ((action === "review-approve" || action === "review-revise") && courseBuilderView.courseId && button.dataset.itemId) {
          const buildId = compact(courseBuilderView.buildId, "");
          if (!buildId) return;
          await postJson(
            apiUrl(base, "/course-workspace/courses/" + encodeURIComponent(courseBuilderView.courseId) + "/builds/" + encodeURIComponent(buildId) + "/items/" + encodeURIComponent(button.dataset.itemId) + "/review"),
            { decision: action === "review-approve" ? "approve" : "revise" },
          );
          await loadCourseBuilder(base);
          setActionStatus(action === "review-approve" ? "草稿项已通过" : "草稿项已退回", "success");
        } else if (action === "publish" && courseBuilderView.courseId) {
          await postJson(apiUrl(base, "/course-workspace/courses/" + encodeURIComponent(courseBuilderView.courseId) + "/publish"), {});
          await loadCourseBuilder(base);
          setActionStatus("课程已发布", "success");
        }
      } catch (error) {
        setActionStatus("课程操作失败：" + courseActionErrorText(error), "error");
      } finally {
        button.disabled = false;
      }
    });
  }

  async function refreshCourseBuilder(base) {
    if (!byId("learnos-course-builder-section")) return;
    await loadCourseBuilder(base);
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

    window.addEventListener("learnos:test-teaching-trace", () => {
      const base = pluginBasePath();
      bindTraceActions(base);
      loadTeachingTrace(base).catch((error) => {
        console.warn("LearnOS teaching trace render failed", error);
      });
    });

    window.addEventListener("learnos:test-course-knowledge", () => {
      loadLearnOSCourseKnowledge().catch((error) => {
        console.warn("LearnOS course knowledge render failed", error);
      });
    });

    window.addEventListener("learnos:test-course-builder", () => {
      const base = pluginBasePath();
      bindCourseBuilderActions(base);
      loadCourseBuilder(base).catch((error) => {
        console.warn("LearnOS course builder render failed", error);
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
    bindMemoryActions(base);
    bindTraceActions(base);
    bindCourseBuilderActions(base);

    try {
      await refreshData(base);
      // 页面加载不主动 POST /learnos/turn 写教学轨迹；投影面板保持旁观默认态，等真实动作触发。
      renderLearnOSProjection(null);
      await refreshLearnOSCourseKnowledge();
      await refreshCourseBuilder(base);
      setActionStatus("准备接收信号", "neutral");
    } catch (error) {
      const message = error && error.message ? error.message : String(error);
      const fallback = renderEmpty("页面数据加载失败。", message);
      setSection("education-profile-section", fallback);
      setSection("education-paths-section", fallback);
      setSection("education-assessments-section", fallback);
      setSection("education-resource-packs-section", fallback);
      setSection("education-events-section", fallback);
      setSection("education-reflection-section", fallback);
      setSection("education-memory-section", fallback);
      setSection("learnos-teaching-trace-section", fallback);
      setSection("learnos-course-builder-section", fallback);
      const workspace = byId("learnos-course-workspace");
      if (workspace) workspace.innerHTML = '<div class="learnos-kicker">课程知识空间</div>' + fallback;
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

  if (window.__LEARNOS_TEST_HOOKS__ === true) {
    return;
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

