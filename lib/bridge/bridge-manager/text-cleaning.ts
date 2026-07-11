/** Outbound text sanitization and incremental stream cleaning. */
import { splitMediaFromOutput, isExtractableReplyMediaSource } from ".././media-utils.ts";
/* ── 内部标签清洗：单一源 ───────────────────────────────────
 * Bridge 出站三处清洗（StreamCleaner / _cleanReplyForPlatform /
 * _cleanStreamSnapshot）共用同一套标签定义与裸闭合处理。
 *
 * 设计纪律（绝不吃正文）：
 *   - 成对内省标签（mood/pulse/reflect/tool_code/think/thinking）连内容一起删
 *   - 裸闭合标签（无开标签的 </think> 等）只删 token 本身，前后正文保留
 *   - 工具协议标签（tool_calls/function_calls/invoke/parameter，含 antml: 命名空间）：
 *       成对块整段删；未闭合的从开标签起删到该 prose 段末尾（是工具调用尝试，非正文）；
 *       孤立闭合标签 token-only 删
 *   - <t>MM-DD HH:mm</t> 时间戳（timeTag parrot 回来的）连内容删
 *   - <|...|> channel marker token-only 删
 *   - code fence / 行内 backtick code 内的字面标签一律原样保留
 *
 * 桌面 ThinkTagParser（core/events.js）是「保留并渲染」语义，与此处「删除」相反，
 * 故只在 Bridge 侧共享，不并入桌面。
 */
export const STRIP_TAGS = ["mood", "pulse", "reflect", "tool_code", "think", "thinking"];

// 工具协议标签名（含 antml: 命名空间形态）。
export const TOOL_TAGS = ["tool_calls", "function_calls", "tool_call", "function_call", "invoke", "parameter"];

export const NS = "(?:[a-z][\\w.-]*:)?"; // 可选 antml:/dsml: 等命名空间前缀

// 成对内省标签：<think>…</think> 等，连内容 + 尾随空白一起删。
export const PAIRED_INTERNAL_RE = new RegExp(
  `<(${STRIP_TAGS.join("|")})>[\\s\\S]*?<\\/\\1>\\s*`,
  "gi",
);
// 裸闭合内省标签：</think> 等，token-only（不吃相邻空白）。
export const BARE_CLOSE_INTERNAL_RE = new RegExp(
  `<\\/(?:${STRIP_TAGS.join("|")})>`,
  "gi",
);
// 成对工具协议块：<tool_calls>…</tool_calls> 等（含 antml:），整段删。
export const PAIRED_TOOL_RE = new RegExp(
  `<${NS}(${TOOL_TAGS.join("|")})\\b[^>]*>[\\s\\S]*?<\\/${NS}\\1>\\s*`,
  "gi",
);
// 工具协议开标签。全局 flag 以便遍历 prose 段内所有出现位置（区分真碎片与
// 被正文包夹的字面提及）。
export const TOOL_OPEN_RE = new RegExp(
  `<${NS}(?:${TOOL_TAGS.join("|")})\\b[^>]*>`,
  "gi",
);
// 工具开标签自带 name= 属性 → 是真工具调用结构（流式中断的 <invoke name="bash">），
// 非正文字面提及。形态：<invoke name="…"> / <invoke name = "…">。
export const TOOL_OPEN_WITH_NAME_RE = new RegExp(
  `^<${NS}(?:${TOOL_TAGS.join("|")})\\b[^>]*\\bname\\s*=`,
  "i",
);
// 工具开标签后（去空白）紧跟另一个工具协议标签（开或闭）→ 协议结构，是真碎片。
// 形态：<tool_calls><invoke …> / <tool_calls></tool_calls>。
export const TOOL_TAG_NEXT_RE = new RegExp(
  `^\\s*<\\/?${NS}(?:${TOOL_TAGS.join("|")})\\b`,
  "i",
);
// 孤立工具协议闭合标签：</invoke> 等，token-only 删。
export const TOOL_CLOSE_RE = new RegExp(
  `<\\/${NS}(?:${TOOL_TAGS.join("|")})>`,
  "gi",
);
// <t>MM-DD HH:mm</t> 时间戳：连内容删（内容是内部时间戳，非正文）。
// 只匹配 timeTag 真实产物的 MM-DD HH:mm 形态，避免吃掉正文字面 <t>foo</t>。
export const TIME_TAG_RE = /<t>\s*\d{1,2}-\d{1,2}\s+\d{1,2}:\d{2}\s*<\/t>/gi;
// channel marker <|...|>：token-only 删。
export const CHANNEL_MARKER_RE = /<\|[^|]*\|>/g;
// backtick 形态的内省块：```mood … ```。
export const BACKTICK_INTERNAL_RE = /```(?:mood|pulse|reflect)[\s\S]*?```\n*/gi;

export const FULLWIDTH_TOOL_TAG_RE = new RegExp(
  `＜(／?)(?:[a-z][\\w.-]*：)?(${TOOL_TAGS.join("|")})\\b([^＞]*)＞`,
  "gi",
);

export function normalizeFullwidthToolProtocolTags(text) {
  return text.replace(FULLWIDTH_TOOL_TAG_RE, (_match, slash, tag, attrs) => {
    const normalizedAttrs = String(attrs || "")
      .replace(/＝/g, "=")
      .replace(/[＂“”]/g, '"')
      .replace(/[＇‘’]/g, "'");
    return `<${slash ? "/" : ""}${tag}${normalizedAttrs}>`;
  });
}

/**
 * 处理 prose 段内的工具协议【开】标签。调用方已先剥掉成对工具块与孤立闭合标签，
 * 这里剩下的开标签要么是真碎片（流式中断的工具调用），要么是正文字面提及。
 *
 * 判定一个开标签是否为「真碎片起点」，只看「协议结构特征」（位置无关）：
 *   - 标签自带 name= 属性（流式中断的 <invoke name="bash">），或
 *   - 其后（去空白）紧跟另一个工具协议标签（<tool_calls><invoke …>）。
 * 命中真碎片 → 从该标签起整段后续都是工具调用数据，截断丢弃。
 * 否则（孤立、被正文包夹或仅出现一次的开标签，即正文字面提及）→ token-only 删，
 * 绝不吃后续正文（与孤立闭合标签 </invoke> 的 token-only 处理对称）。
 *
 * 为什么不看「段首起手」位置：本函数同时服务两条路径——edit_message 整段一次
 * 清洗，block 模式逐行清洗。位置类判据（如「以工具开标签起手」）在两条路径下
 * 含义不同（整段段首 ≠ 某一行行首），会让同一输入产生不一致结果且让块模式误吃
 * 行首正文。协议结构判据是位置无关的，两条路径恒等。真碎片
 * `<tool_calls><invoke name="bash">…` 必然满足结构判据，无需依赖位置。
 *
 * @param {string} text - 单个 prose 片段
 * @returns {string}
 */
export function stripToolOpenTags(text) {
  TOOL_OPEN_RE.lastIndex = 0;
  let result = "";
  let cursor = 0; // 已写入 result 的原文位置
  let match;
  while ((match = TOOL_OPEN_RE.exec(text)) !== null) {
    const tag = match[0];
    const after = text.slice(match.index + tag.length);
    const hasName = TOOL_OPEN_WITH_NAME_RE.test(tag); // 自带 name= 属性
    const nextIsToolTag = TOOL_TAG_NEXT_RE.test(after); // 后紧跟工具协议标签

    if (hasName || nextIsToolTag) {
      // 真碎片：从该开标签起整段后续都是工具调用数据，截断。
      result += text.slice(cursor, match.index);
      return result;
    }
    // 孤立开标签（正文字面提及）：token-only 删，保留前后正文。
    result += text.slice(cursor, match.index);
    cursor = match.index + tag.length;
  }
  result += text.slice(cursor);
  return result;
}

/**
 * 在单个 prose 片段（已确保不在 code fence / 行内 code 内）上清洗内部标签。
 * 只接受纯正文片段，绝不传 code 片段进来。
 */
export function stripInternalTagsFromProse(text) {
  let out = normalizeFullwidthToolProtocolTags(text);

  // 1) 成对内省标签（连内容）。
  out = out.replace(PAIRED_INTERNAL_RE, "");

  // 2) 成对工具协议块（连内容，含 antml:）。多轮以处理嵌套被外层吃掉后的残留。
  let prev;
  do {
    prev = out;
    out = out.replace(PAIRED_TOOL_RE, "");
  } while (out !== prev);

  // 3) 孤立工具协议闭合标签 token-only（必须在「未闭合开标签丢到段末」之前，
  //    否则前置的孤立闭合标签会被误当作碎片起点）。
  out = out.replace(TOOL_CLOSE_RE, "");

  // 4) 工具协议开标签。区分两种形态，绝不误删正文（详见 stripToolOpenTags）：
  //    - 真碎片（流式中断的工具调用 <tool_calls><invoke name="bash">…）：开标签
  //      自带 name= 属性 / 后紧跟另一个工具协议标签 → 从该标签起截断丢弃。
  //    - 孤立的、被正文包夹的工具开标签（正文字面提到 <invoke>/<parameter>/
  //      <tool_calls>/<function_calls>）：token-only 删（与孤立闭合标签对称）。
  //    只看协议结构、不看位置，使 edit_message 整段清洗与 block 逐行清洗结果一致。
  //    与 stream-guard 的「保住正文字面提及」哲学一致。
  out = stripToolOpenTags(out);

  // 5) 裸闭合内省标签 token-only。
  out = out.replace(BARE_CLOSE_INTERNAL_RE, "");

  // 6) <t> 时间戳（连内容）。
  out = out.replace(TIME_TAG_RE, "");

  // 7) channel marker token-only。
  out = out.replace(CHANNEL_MARKER_RE, "");

  return out;
}

/**
 * 把文本按 code fence（```）与行内 backtick（`…`）切成片段，
 * code 片段保护、prose 片段清洗。
 *
 * 返回 [{ code: boolean, text: string }]。
 * fence 以行首（trim 后）``` 切换；行内 backtick 在非 fence 行内成对保护。
 */
export function splitCodeAndProse(text) {
  const segments = [];
  let proseBuf = "";
  const pushProse = (s) => { if (s) proseBuf += s; };
  const flushProse = () => {
    if (proseBuf) { segments.push({ code: false, text: proseBuf }); proseBuf = ""; }
  };
  const pushCode = (s) => {
    flushProse();
    segments.push({ code: true, text: s });
  };

  const lines = text.split("\n");
  let inFence = false;
  for (let li = 0; li < lines.length; li++) {
    const line = lines[li];
    const isLast = li === lines.length - 1;
    const nl = isLast ? "" : "\n";
    const isFenceMarker = line.trim().startsWith("```");

    if (isFenceMarker) {
      // fence 标记行整行受保护（无论开/闭）。
      pushCode(line + nl);
      inFence = !inFence;
      continue;
    }
    if (inFence) {
      pushCode(line + nl);
      continue;
    }

    // 非 fence 行：逐字符处理行内 backtick 成对保护。
    let i = 0;
    while (i < line.length) {
      const ch = line[i];
      if (ch === "`") {
        // 寻找同一行内的下一个 ` 作为闭合。
        const close = line.indexOf("`", i + 1);
        if (close !== -1) {
          pushCode(line.slice(i, close + 1));
          i = close + 1;
          continue;
        }
        // 没有闭合：剩余作为 prose（含这个孤立 `）。
        pushProse(line.slice(i));
        i = line.length;
        continue;
      }
      // 累积到下一个 ` 之前的 prose。
      const nextTick = line.indexOf("`", i);
      if (nextTick === -1) {
        pushProse(line.slice(i));
        i = line.length;
      } else {
        pushProse(line.slice(i, nextTick));
        i = nextTick;
      }
    }
    pushProse(nl);
  }
  flushProse();
  return segments;
}

/** 对一组 splitCodeAndProse 片段清洗（code 保护、prose 清洗），拼回字符串。 */
export function cleanSegments(segments) {
  return segments
    .map((seg) => (seg.code ? seg.text : stripInternalTagsFromProse(seg.text)))
    .join("");
}

/**
 * 出站清洗单一源：剥离全部 Bridge 内部标签，保护 code fence / 行内 code，
 * 绝不吃正文。详见上方设计纪律。
 *
 * @param {string} text
 * @returns {string}
 */
export function stripInternalTags(text) {
  if (!text) return "";

  // backtick 形态的内省块必须先删（否则会被当作受保护 code fence）。
  const work = text.replace(BACKTICK_INTERNAL_RE, "");

  return cleanSegments(splitCodeAndProse(work)).trim();
}

/**
 * 单行清洗（StreamCleaner 行级用）：调用方已保证该行不是 fence 标记行、
 * 也不在 fence 内。保护行内 backtick code，清洗 prose，**不 trim**（保留行内空白）。
 *
 * @param {string} line - 单行（不含换行符）
 * @returns {string}
 */
export function stripInternalTagsLine(line) {
  if (!line) return line;
  return cleanSegments(splitCodeAndProse(line));
}

/**
 * 流式快照清洗（draft / edit_message 增量预览用）：在 stripInternalTags 之上，
 * 额外截断停在半个标签处的尾部（开标签未闭合 / 不完整 <...），避免预览闪现碎片。
 *
 * @param {string} text
 * @returns {{ text: string, mediaUrls: string[] }}
 */
export function cleanStreamSnapshot(text) {
  let cleaned = stripInternalTags(text || "");
  // 流式可能停在「开标签 + 内容」但还没等到闭合：截掉这截不完整内省块。
  for (const tag of STRIP_TAGS) {
    const open = new RegExp(`<${tag}>[\\s\\S]*$`, "i");
    cleaned = cleaned.replace(open, "");
  }
  // 停在半个标签起手（如 "<thi"）：截掉。
  cleaned = cleaned.replace(/<[^>\s]*$/g, "");
  const { text: textOnly, mediaUrls } = splitMediaFromOutput(cleaned);
  return { text: textOnly, mediaUrls };
}

export class StreamCleaner {
  declare _buf: any;
  declare _inCodeFence: any;
  declare _inTag: any;
  declare _lineBuf: any;
  declare _tagName: any;
  declare cleaned: any;
  declare extractedMedia: any;
  constructor() {
    this._buf = "";
    this._inTag = false;
    this._tagName = null;
    this.cleaned = "";
    /** 流式过程中提取到的媒体 URL */
    this.extractedMedia = [];
    this._inCodeFence = false;
    /** 媒体拦截的行缓冲（处理 delta 分片边界） */
    this._lineBuf = "";
  }

  /** 喂入 delta，返回可发送的干净文本增量（可能为空） */
  feed(delta) {
    this._buf += delta;
    let out = "";

    // eslint-disable-next-line no-constant-condition
    while (true) {
      if (this._inTag) {
        const close = `</${this._tagName}>`;
        const ci = this._buf.toLowerCase().indexOf(close);
        if (ci === -1) break; // 等待更多数据
        this._buf = this._buf.slice(ci + close.length).replace(/^\s*/, "");
        this._inTag = false;
        this._tagName = null;
      } else {
        // 寻找最近的开标签（case-insensitive）
        let best = null;
        let bestIdx = Infinity;
        const lower = this._buf.toLowerCase();
        for (const tag of STRIP_TAGS) {
          const open = `<${tag}>`;
          const idx = lower.indexOf(open);
          if (idx !== -1 && idx < bestIdx) { bestIdx = idx; best = tag; }
        }

        if (best) {
          out += this._buf.slice(0, bestIdx);
          this._buf = this._buf.slice(bestIdx + `<${best}>`.length);
          this._inTag = true;
          this._tagName = best;
        } else {
          // 保留可能的不完整开标签（如 "<Moo"）
          let hold = 0;
          const lower = this._buf.toLowerCase();
          for (const tag of STRIP_TAGS) {
            const open = `<${tag}>`;
            for (let len = 1; len < open.length; len++) {
              if (lower.endsWith(open.slice(0, len)) && len > hold) hold = len;
            }
          }
          out += this._buf.slice(0, this._buf.length - hold);
          this._buf = this._buf.slice(this._buf.length - hold);
          break;
        }
      }
    }

    // ── 媒体拦截：从 out 中剥离 MEDIA: 和 ![](url) ──
    out = this._interceptMedia(out);

    this.cleaned += out;
    return out;
  }

  /**
   * 从文本增量中拦截媒体标记，返回剥离后的干净文本。
   * 使用行缓冲处理 delta 分片边界（如 "MED" + "IA:https://..."）。
   * 只有遇到换行时才处理完整行，未完成的行 hold 在 _lineBuf 中。
   */
  _interceptMedia(text) {
    if (!text) return text;

    // 把新文本追加到行缓冲
    this._lineBuf += text;

    // 按换行拆分：最后一段如果没有换行，留在 _lineBuf 等下一个 delta
    const parts = this._lineBuf.split("\n");
    this._lineBuf = parts.pop(); // 最后一段（可能不完整）留着

    const cleaned = [];
    for (const line of parts) {
      const processed = this._processLine(line);
      if (processed !== null) cleaned.push(processed);
    }

    return cleaned.length ? cleaned.join("\n") + "\n" : "";
  }

  /** 处理一行完整文本，返回 null 表示该行被媒体拦截移除 */
  _processLine(line) {
    const trimmed = line.trim();
    // 追踪 code fence 状态
    if (trimmed.startsWith("```")) {
      this._inCodeFence = !this._inCodeFence;
      return line;
    }
    if (this._inCodeFence) return line;

    // MEDIA:<source> 指令行。远程 URL 作为兼容协议保留；本地文件必须
    // 通过 stage_files 注册为 SessionFile，避免绕过 session 文件归属。
    const mediaMatch = /^MEDIA:\s*<?(.+?)>?\s*$/.exec(trimmed);
    if (mediaMatch) {
      const source = mediaMatch[1].trim();
      if (isExtractableReplyMediaSource(source)) {
        this.extractedMedia.push(source);
      }
      return null; // 无论是否有效都从输出中移除（不泄漏路径）
    }

    // ![alt](url) — 整行是图片标记时拦截
    const imgMatch = /^!\[[^\]]*\]\((https?:\/\/[^)\s]+)\)\s*$/.exec(trimmed);
    if (imgMatch) {
      this.extractedMedia.push(imgMatch[1]);
      return null;
    }

    // 行级内部标签清洗（裸闭合 think / 工具协议碎片 / <t> / channel marker）。
    // 走与 _cleanReplyForPlatform 同一套定义；fence 行已在上面提前返回受保护，
    // 行内 backtick 由 stripInternalTagsLine 自身保护。成对内省标签已由
    // feed() 的两态状态机处理，这里只补「单行内可判定」的剩余标签。
    return stripInternalTagsLine(line);
  }

  /** 流结束时 flush 行缓冲中剩余的不完整行 */
  flushLineBuf() {
    if (!this._lineBuf) return "";
    const line = this._lineBuf;
    this._lineBuf = "";
    const processed = this._processLine(line);
    return processed !== null ? processed : "";
  }
}
