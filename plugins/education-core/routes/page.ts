function escapeAttr(value: unknown) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;");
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

export default function registerEducationPage(app: any, ctx: any) {
  app.get("/page", (c: any) => {
    const hanaCss = c.req.query("hana-css") || "";
    const theme = c.req.query("hana-theme") || "inherit";
    const token = c.req.query("token") || "";
    const pluginSurfaceSession = c.req.query("pluginSurfaceSession") || "";
    const base = `/api/plugins/${ctx.pluginId}`;
    const assetQuery = { token, pluginSurfaceSession };
    const cssUrl = withQueryParams(`${base}/assets/education-page.css`, assetQuery);
    const jsUrl = withQueryParams(`${base}/assets/education-page.js`, assetQuery);

    return c.html(`<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>教育工作台</title>
  ${hanaCss ? `<link rel="stylesheet" href="${escapeAttr(hanaCss)}">` : ""}
  <link rel="stylesheet" href="${escapeAttr(cssUrl)}">
</head>
<body data-hana-theme="${escapeAttr(theme)}">
  <main class="education-app">
    <header class="education-header">
      <div class="education-header__copy">
        <div class="education-kicker">Hana 教育工作台</div>
        <h1 class="education-title">我的学习工作台</h1>
        <p class="education-status-line" id="education-status-line">正在读取我的学习画像、路径、评估和资源建议。</p>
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

    <section class="education-action-strip" aria-labelledby="education-action-title">
      <div class="education-action-strip__header">
        <div>
          <h2 id="education-action-title">学习信号</h2>
          <p>把新的观察、卡点或练习结果整理成自我理解、下一步和资源支持。</p>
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
        <label class="education-field" for="education-resource-title">
          <span>资源建议标题</span>
          <input id="education-resource-title" name="resourceTitle" type="text" placeholder="本周学习建议">
        </label>
        <fieldset class="education-artifacts" aria-label="资源建议产物">
          <legend>资源建议产物</legend>
          <label><input type="checkbox" name="requestedArtifacts" value="lesson_doc" checked> 讲解文档</label>
          <label><input type="checkbox" name="requestedArtifacts" value="concept_map" checked> 概念图</label>
          <label><input type="checkbox" name="requestedArtifacts" value="exercise_set" checked> 练习题</label>
          <label><input type="checkbox" name="requestedArtifacts" value="reading_list" checked> 拓展阅读</label>
          <label><input type="checkbox" name="requestedArtifacts" value="coding_case" checked> 代码实操</label>
        </fieldset>
        <div class="education-actions" aria-label="学习工作台动作">
          <button type="button" class="education-button education-button--primary" data-education-action="bootstrap">一键更新</button>
          <button type="button" class="education-button" data-education-action="profile">更新画像</button>
          <button type="button" class="education-button" data-education-action="path">生成路径</button>
          <button type="button" class="education-button" data-education-action="assessment">记录评估</button>
          <button type="button" class="education-button" data-education-action="resource-pack">生成资源建议</button>
        </div>
      </form>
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
      </nav>

      <section class="education-panels">
        <article id="education-panel-profile" class="education-panel" data-education-endpoint="${escapeAttr(base + "/profile")}">
          <div class="education-panel__header">
            <div>
              <h2 class="education-panel__title">我的学习画像</h2>
              <p class="education-panel__hint">长期信号、优势、薄弱点和学习偏好。</p>
            </div>
          </div>
          <div id="education-profile-section" class="education-loading">正在加载学习画像...</div>
        </article>

        <article id="education-panel-paths" class="education-panel" data-education-endpoint="${escapeAttr(base + "/paths")}">
          <div class="education-panel__header">
            <div>
              <h2 class="education-panel__title">我的路径</h2>
              <p class="education-panel__hint">面向当前学习目标的步骤、状态和下一步动作。</p>
            </div>
          </div>
          <div id="education-paths-section" class="education-loading">正在加载学习路径...</div>
        </article>

        <article id="education-panel-assessments" class="education-panel" data-education-endpoint="${escapeAttr(base + "/assessments")}">
          <div class="education-panel__header">
            <div>
              <h2 class="education-panel__title">评估与反思</h2>
              <p class="education-panel__hint">掌握度变化、错误模式和下一次调整。</p>
            </div>
          </div>
          <div id="education-assessments-section" class="education-loading">正在加载评估记录...</div>
        </article>

        <article id="education-panel-resource-packs" class="education-panel" data-education-endpoint="${escapeAttr(base + "/resource-packs")}">
          <div class="education-panel__header">
            <div>
              <h2 class="education-panel__title">资源建议</h2>
              <p class="education-panel__hint">支持当前目标的讲解、练习、阅读和实操建议。</p>
            </div>
          </div>
          <div id="education-resource-packs-section" class="education-loading">正在加载资源建议...</div>
        </article>
      </section>
    </div>
  </main>
  <script type="module" src="${escapeAttr(jsUrl)}"></script>
</body>
</html>`);
  });
}
