import {
  EDUCATION_BROWSER_CONTRACT,
  EDUCATION_BROWSER_CONTRACT_ELEMENT_ID,
} from "../../../shared/education-contract.ts";

const EDUCATION_PAGE_ASSET_REVISION = "education-contract-v1-20260710";

function escapeAttr(value: unknown) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;");
}

function serializeJsonForHtml(value: unknown) {
  const json = JSON.stringify(value);
  if (typeof json !== "string") throw new Error("Education browser contract must be JSON serializable");
  return json.replace(/[<>&\u2028\u2029]/g, (character) => {
    const escapes: Record<string, string> = {
      "<": "\\u003c",
      ">": "\\u003e",
      "&": "\\u0026",
      "\u2028": "\\u2028",
      "\u2029": "\\u2029",
    };
    return escapes[character] || character;
  });
}

function withQueryParams(url: string, params: Record<string, string>) {
  const entries = Object.entries(params).filter(([, value]) => value);
  if (entries.length === 0) return url;
  const query = entries
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join("&");
  const separator = url.includes("?") ? "&" : "?";
  return `${url}${separator}${query}`;
}

function requestSessionPath(c: any) {
  const queryValue = c.req.query("sessionPath") || "";
  if (queryValue) return queryValue;
  try {
    return c.get("sessionPath") || "";
  } catch {
    return "";
  }
}

export default function registerEducationPage(app: any, ctx: any) {
  app.get("/page", (c: any) => {
    const hanaCss = c.req.query("hana-css") || "";
    const theme = c.req.query("hana-theme") || "inherit";
    const token = c.req.query("token") || "";
    const pluginSurfaceSession = c.req.query("pluginSurfaceSession") || "";
    const sessionPath = requestSessionPath(c);
    const base = `/api/plugins/${ctx.pluginId}`;
    const assetQuery = {
      token,
      pluginSurfaceSession,
      sessionPath,
      revision: EDUCATION_PAGE_ASSET_REVISION,
    };
    const cssUrl = withQueryParams(`${base}/assets/education-page.css`, assetQuery);
    const contractBrowserUrl = withQueryParams(`${base}/assets/education-contract-browser.js`, assetQuery);
    const jsUrl = withQueryParams(`${base}/assets/education-page.js`, assetQuery);
    const browserContractJson = serializeJsonForHtml(EDUCATION_BROWSER_CONTRACT);

    return c.html(`<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>LearnOS</title>
  <link rel="icon" href="data:,">
  ${hanaCss ? `<link rel="stylesheet" href="${escapeAttr(hanaCss)}">` : ""}
  <link rel="stylesheet" href="${escapeAttr(cssUrl)}">
</head>
<body data-hana-theme="${escapeAttr(theme)}">
  <main class="education-app">
    <header class="education-header">
      <div class="education-header__copy">
        <div class="education-kicker">LearnOS P0</div>
        <h1 class="education-title">个性化学习闭环</h1>
        <p class="education-status-line" id="education-status-line">正在整理学习画像、路径、评估、资源建议和审查记录。</p>
      </div>
      <div class="education-header__meta" aria-label="当前学习状态">
        <div class="education-meta-item">
          <span class="education-meta-item__label">最近更新</span>
          <strong id="education-summary-updated">-</strong>
        </div>
        <div class="education-meta-item">
          <span class="education-meta-item__label">资源建议</span>
          <span id="education-pack-state" class="education-status education-status--pending">等待建议</span>
        </div>
      </div>
    </header>

    <section class="education-sidecar" aria-label="对话旁学习建议">
      <article class="education-suggestion-card" id="education-suggestion-card" data-state="ready" aria-labelledby="education-suggestion-title">
        <div class="education-suggestion-card__signal" aria-hidden="true">
          <span></span>
          <span></span>
          <span></span>
        </div>
        <div class="education-suggestion-card__body">
          <div class="education-kicker">对话旁建议</div>
          <h2 id="education-suggestion-title">先把卡点变成下一步</h2>
          <p id="education-suggestion-reason">LearnOS 会先观察学习信号，只在你采纳后，把短暂的辅导策略交给下一轮对话参考。</p>
          <div class="education-suggestion-card__note" id="education-suggestion-action">建议下一步：写下当前主题、卡住的位置和一个练习证据。</div>
          <details class="education-audit">
            <summary>查看触发依据</summary>
            <div id="education-suggestion-audit" class="education-audit__body">当前没有强触发，只保留旁路观察。</div>
          </details>
        </div>
        <div class="education-suggestion-card__actions" aria-label="建议卡操作">
          <button type="button" class="education-button education-button--primary" data-education-suggestion="accept" disabled>采纳建议</button>
          <button type="button" class="education-button" data-education-suggestion="dismiss" disabled>先不使用</button>
        </div>
      </article>

      <aside class="education-questions" aria-label="学习工作台关注的问题">
        <div class="education-question">
          <span>我现在在学什么</span>
          <strong id="education-question-now">等待学习信号</strong>
        </div>
        <div class="education-question">
          <span>我哪里薄弱</span>
          <strong id="education-question-weak">仍在观察</strong>
        </div>
        <div class="education-question">
          <span>下一步怎么学</span>
          <strong id="education-question-next">生成路径后显示</strong>
        </div>
        <div class="education-question">
          <span>系统怎样更好地辅导我</span>
          <strong id="education-question-coach">小步解释，不过度介入</strong>
        </div>
      </aside>
    </section>

    <section class="education-reflection" aria-labelledby="education-reflection-title">
      <div class="education-reflection__header">
        <div>
          <div class="education-kicker">学习反思镜</div>
          <h2 id="education-reflection-title">当前学习状态</h2>
        </div>
      </div>
      <div id="education-reflection-section" class="education-loading">正在整理画像、路径、评估和 LearnOS 事件...</div>
    </section>

    <section class="education-controls" aria-labelledby="education-controls-title">
      <div>
        <div class="education-kicker">LearnOS 控制</div>
        <h2 id="education-controls-title">让建议保持可审查</h2>
      </div>
      <label class="education-control-field">
        <span>思考强度</span>
        <select id="education-thinking-intensity" name="thinkingIntensity">
          <option value="light">轻量</option>
          <option value="normal" selected>正常</option>
          <option value="deep">深入</option>
        </select>
      </label>
      <label class="education-control-field">
        <span>资源机关</span>
        <select id="education-resource-gate-mode" name="resourceGateMode">
          <option value="off">关闭</option>
          <option value="manual" selected>手动</option>
          <option value="strict_review">严格审查</option>
          <option value="test_mode">测试模式</option>
        </select>
      </label>
      <label class="education-control-field">
        <span>记忆策略</span>
        <select id="education-memory-policy" name="memoryPolicy">
          <option value="temporary_only">只保留临时建议</option>
          <option value="profile_projection" selected>写入教育画像</option>
          <option value="confirm_long_term">长期记忆需确认</option>
        </select>
      </label>
      <label class="education-control-field">
        <span>建议角色</span>
        <select id="education-suggested-teacher" name="suggestedTeacher">
          <option value="衡" selected>衡 - 评估纠错</option>
          <option value="砚">砚 - 审题拆题</option>
          <option value="岚">岚 - 类比图解</option>
          <option value="启">启 - 微练习</option>
          <option value="舟">舟 - 项目实操</option>
          <option value="灯">灯 - 复盘日志</option>
          <option value="隅">隅 - 对抗审查</option>
        </select>
      </label>
      <button type="button" class="education-button" id="education-save-controls">保存策略</button>
    </section>

    <section class="education-action-strip" aria-labelledby="education-action-title">
      <div class="education-action-strip__header">
        <div>
          <h2 id="education-action-title">学习信号</h2>
          <p>填写真实学习信号后再写入；空输入会在前端拦截。</p>
        </div>
        <div class="education-action-status" id="education-action-status" role="status" aria-live="polite">准备接收信号</div>
      </div>

      <form id="education-action-form" class="education-action-form">
        <label class="education-field education-field--wide" for="education-learning-signal">
          <span>学习信号</span>
          <textarea id="education-learning-signal" name="learningSignal" rows="3" placeholder="例如：今天我在 TypeScript 类型收窄上卡住了，想用小项目练习。"></textarea>
        </label>
        <label class="education-field" for="education-course-goal">
          <span>当前学习目标</span>
          <input id="education-course-goal" name="courseGoal" type="text" placeholder="TypeScript 入门">
        </label>
        <label class="education-field" for="education-topic">
          <span>当前主题</span>
          <input id="education-topic" name="topic" type="text" placeholder="类型收窄">
        </label>
        <label class="education-field" for="education-evidence">
          <span>证据</span>
          <input id="education-evidence" name="evidence" type="text" placeholder="练习、错题、笔记或一句观察">
        </label>
        <div class="education-actions" aria-label="学习工作台动作">
          <button type="button" class="education-button" data-education-action="profile">更新画像</button>
          <button type="button" class="education-button" data-education-action="path">生成路径</button>
          <button type="button" class="education-button" data-education-action="assessment">记录评估</button>
          <button type="button" class="education-button" data-education-sync="session">同步当前对话</button>
        </div>
      </form>
    </section>

    <section class="education-learnos-projection" aria-label="LearnOS 旁路教学投影">
      <article id="learnos-turn-observation" class="education-panel education-panel--compact">
        <div class="learnos-kicker">教学观察</div>
        <p class="learnos-observation">等待当前对话中的学习信号。</p>
      </article>
      <article id="learnos-resource-offer" class="education-panel education-panel--compact">
        <div class="learnos-kicker">资源建议</div>
        <p>只有反复卡住、练习失败或明确请求时才给出轻量选择。</p>
      </article>
      <article id="learnos-collaboration-summary" class="education-panel education-panel--compact">
        <div class="learnos-kicker">协作摘要</div>
        <p>本轮暂未调用多智能体资源生成。</p>
      </article>
      <aside id="learnos-review-drawer" class="education-panel education-panel--compact">
        <div class="learnos-kicker">审查抽屉</div>
        <p>资源生成后展示课程依据、画像适配、难度和写入边界。</p>
      </aside>
    </section>

    <section id="learnos-course-workspace" class="education-panel learnos-course-workspace" aria-label="课程知识空间">
      <div class="learnos-kicker">课程知识空间</div>
      <div class="education-loading">正在索引课程资料与笔记...</div>
    </section>

    <section class="education-metrics" aria-label="学习工作台摘要">
      <div class="education-metric">
        <span>画像维度</span>
        <strong id="education-stat-profile">-</strong>
      </div>
      <div class="education-metric">
        <span>学习路径</span>
        <strong id="education-stat-paths">-</strong>
      </div>
      <div class="education-metric">
        <span>评估记录</span>
        <strong id="education-stat-assessments">-</strong>
      </div>
      <div class="education-metric">
        <span>资源建议</span>
        <strong id="education-stat-packs">-</strong>
      </div>
    </section>

    <div class="education-workspace">
      <nav class="education-tabs" aria-label="学习工作区">
        <button class="education-tab" data-education-nav="education-panel-profile" aria-current="true">我的学习画像</button>
        <button class="education-tab" data-education-nav="education-panel-paths" aria-current="false">我的路径</button>
        <button class="education-tab" data-education-nav="education-panel-assessments" aria-current="false">学习评估</button>
        <button class="education-tab" data-education-nav="education-panel-resource-packs" aria-current="false">资源建议</button>
        <button class="education-tab" data-education-nav="education-panel-events" aria-current="false">事件流</button>
        <button class="education-tab" data-education-nav="education-panel-trace" aria-current="false">教学轨迹</button>
        <button class="education-tab" data-education-nav="education-panel-course-builder" aria-current="false">课程构建</button>
        <button class="education-tab" data-education-nav="education-panel-memory" aria-current="false">记忆管理</button>
      </nav>

      <section class="education-panels">
        <article id="education-panel-profile" class="education-panel" data-education-endpoint="${escapeAttr(base + "/profile")}">
          <div class="education-panel__header">
            <div>
              <h2 class="education-panel__title">我的学习画像</h2>
              <p class="education-panel__hint">显示当前有效画像，历史记录折叠。</p>
            </div>
          </div>
          <div id="education-profile-section" class="education-loading">正在加载学习画像...</div>
        </article>

        <article id="education-panel-paths" class="education-panel" data-education-endpoint="${escapeAttr(base + "/paths")}">
          <div class="education-panel__header">
            <div>
              <h2 class="education-panel__title">我的路径</h2>
              <p class="education-panel__hint">优先显示当前路径和可执行下一步。</p>
            </div>
          </div>
          <div id="education-paths-section" class="education-loading">正在加载学习路径...</div>
        </article>

        <article id="education-panel-assessments" class="education-panel" data-education-endpoint="${escapeAttr(base + "/assessments")}">
          <div class="education-panel__header">
            <div>
              <h2 class="education-panel__title">评估与反思</h2>
              <p class="education-panel__hint">当前评估优先，旧评估作为噪声折叠。</p>
            </div>
          </div>
          <div id="education-assessments-section" class="education-loading">正在加载评估记录...</div>
        </article>

        <article id="education-panel-resource-packs" class="education-panel" data-education-endpoint="${escapeAttr(base + "/resource-packs")}">
          <div class="education-panel__header">
            <div>
              <h2 class="education-panel__title">资源建议</h2>
              <p class="education-panel__hint">当前可用资源建议优先。</p>
            </div>
          </div>
          <div id="education-resource-packs-section" class="education-loading">正在加载资源建议...</div>
        </article>

        <article id="education-panel-events" class="education-panel" data-education-endpoint="${escapeAttr(base + "/sidecar")}">
          <div class="education-panel__header">
            <div>
              <h2 class="education-panel__title">教育事件流</h2>
              <p class="education-panel__hint">最新事件优先，更早事件折叠。</p>
            </div>
          </div>
          <div id="education-events-section" class="education-loading">正在加载教育事件...</div>
        </article>

        <article id="education-panel-trace" class="education-panel" data-education-endpoint="${escapeAttr(base + "/learnos/trace")}">
          <div class="education-panel__header">
            <div>
              <h2 class="education-panel__title">教学轨迹</h2>
              <p class="education-panel__hint">回看每一轮教学决策的依据；重放检查会用当前策略重新推演，标出与录制时不同的轮次。</p>
            </div>
            <button type="button" class="education-button" id="learnos-replay-trace">重放检查</button>
          </div>
          <div id="learnos-replay-summary"></div>
          <div id="learnos-teaching-trace-section" class="education-loading">正在加载教学轨迹...</div>
        </article>

        <article id="education-panel-course-builder" class="education-panel" data-education-endpoint="${escapeAttr(base + "/course-workspace/courses")}">
          <div class="education-panel__header">
            <div>
              <h2 class="education-panel__title">课程构建</h2>
              <p class="education-panel__hint">创建课程、生成构建草稿、逐项审查后发布。</p>
            </div>
            <button type="button" class="education-button" id="learnos-course-builder-refresh">刷新课程</button>
          </div>
          <div id="learnos-course-builder-section" class="education-loading">正在加载课程列表...</div>
        </article>

        <article id="education-panel-memory" class="education-panel" data-education-endpoint="${escapeAttr(base + "/memory")}">
          <div class="education-panel__header">
            <div>
              <h2 class="education-panel__title">记忆管理</h2>
              <p class="education-panel__hint">读取记忆服务的真实返回；服务不可用时显示明确状态。</p>
            </div>
            <button type="button" class="education-button" id="education-refresh-memory">刷新记忆</button>
          </div>
          <div id="education-memory-section" class="education-loading">正在读取记忆服务...</div>
        </article>

      </section>
    </div>
  </main>
  <script id="${escapeAttr(EDUCATION_BROWSER_CONTRACT_ELEMENT_ID)}" type="application/json">${browserContractJson}</script>
  <script src="${escapeAttr(contractBrowserUrl)}"></script>
  <script type="module" src="${escapeAttr(jsUrl)}"></script>
</body>
</html>`);
  });
}
