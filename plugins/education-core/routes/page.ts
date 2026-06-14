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
    const sampleStudentId = c.req.query("studentId") || "self";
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
  <div class="education-app">
    <section class="education-hero">
      <article class="education-card education-card--hero">
        <div class="education-meta">教育工作台</div>
        <h1 class="education-title">把学习画像、路径、评估和资源包放在同一个工作流里。</h1>
        <p class="education-copy">
          这里汇总当前学习者的长期画像、可执行路径、评估反馈和资源包交付状态。界面只读取教育插件路由，方便后续替换存储或扩展教学流程。
        </p>
        <div class="education-stats">
          <div class="education-stat">
            <div class="education-stat__label">画像维度</div>
            <div class="education-stat__value" id="education-stat-profile">-</div>
          </div>
          <div class="education-stat">
            <div class="education-stat__label">学习路径</div>
            <div class="education-stat__value" id="education-stat-paths">-</div>
          </div>
          <div class="education-stat">
            <div class="education-stat__label">评估记录</div>
            <div class="education-stat__value" id="education-stat-assessments">-</div>
          </div>
        </div>
      </article>
      <aside class="education-card education-card--summary">
        <div class="education-summary-list">
          <div class="education-summary-item">
            <div class="education-stat__label">学习者</div>
            <div class="education-stat__value" id="education-summary-student">${escapeAttr(sampleStudentId)}</div>
          </div>
          <div class="education-summary-item education-summary-item--warm">
            <div class="education-stat__label">最新资源包状态</div>
            <div id="education-pack-state" class="education-status education-status--pending">等待资源</div>
          </div>
          <div class="education-summary-item">
            <div class="education-stat__label">资源包</div>
            <div class="education-stat__value" id="education-stat-packs">-</div>
          </div>
          <div class="education-summary-item">
            <div class="education-stat__label">画像更新</div>
            <div class="education-stat__value" id="education-summary-updated">-</div>
          </div>
        </div>
      </aside>
    </section>

    <div class="education-layout">
      <nav class="education-card education-nav">
        <div class="education-nav__title">工作区</div>
        <div class="education-nav__list">
          <button class="education-nav__button" data-education-nav="education-panel-profile" aria-current="true">学习画像</button>
          <button class="education-nav__button" data-education-nav="education-panel-paths" aria-current="false">学习路径</button>
          <button class="education-nav__button" data-education-nav="education-panel-assessments" aria-current="false">学习评估</button>
          <button class="education-nav__button" data-education-nav="education-panel-resource-packs" aria-current="false">资源包</button>
        </div>
      </nav>

      <section class="education-panels">
        <article id="education-panel-profile" class="education-card education-panel">
          <div class="education-panel__header">
            <div>
              <h2 class="education-panel__title">学习画像</h2>
              <p class="education-panel__hint">长期信号、稳定薄弱点、学习偏好和掌握度痕迹。</p>
            </div>
            <span class="education-badge">${escapeAttr(base + "/profile?studentId=" + sampleStudentId)}</span>
          </div>
          <div id="education-profile-section" class="education-loading">正在加载学习画像...</div>
        </article>

        <article id="education-panel-paths" class="education-card education-panel">
          <div class="education-panel__header">
            <div>
              <h2 class="education-panel__title">学习路径</h2>
              <p class="education-panel__hint">面向当前学习者的可执行步骤、完成状态和下一步动作。</p>
            </div>
            <span class="education-badge">${escapeAttr(base + "/paths?studentId=" + sampleStudentId)}</span>
          </div>
          <div id="education-paths-section" class="education-loading">正在加载学习路径...</div>
        </article>

        <article id="education-panel-assessments" class="education-card education-panel">
          <div class="education-panel__header">
            <div>
              <h2 class="education-panel__title">学习评估</h2>
              <p class="education-panel__hint">掌握度变化、错误模式和评估历史。</p>
            </div>
            <span class="education-badge">${escapeAttr(base + "/assessments?studentId=" + sampleStudentId)}</span>
          </div>
          <div id="education-assessments-section" class="education-loading">正在加载评估记录...</div>
        </article>

        <article id="education-panel-resource-packs" class="education-card education-panel">
          <div class="education-panel__header">
            <div>
              <h2 class="education-panel__title">资源包编排</h2>
              <p class="education-panel__hint">资源包是否可交付、交付协议、暂存文件数量和最近生成记录。</p>
            </div>
            <span class="education-badge">${escapeAttr(base + "/resource-packs?studentId=" + sampleStudentId)}</span>
          </div>
          <div id="education-resource-packs-section" class="education-loading">正在加载资源包...</div>
        </article>
      </section>
    </div>
  </div>
  <script type="module" src="${escapeAttr(jsUrl)}"></script>
</body>
</html>`);
  });
}
