/** prompt-cache operations for SessionCoordinator. */
import fsp from "fs/promises";
import path from "path";
import { findModel } from "../../shared/model-ref.ts";
import { buildLlmContextCachePrefixContract, diffCachePrefixContracts, summarizeCachePrefixContract } from "../../lib/llm/cache-prefix-contract.ts";
import { normalizeSessionPromptSnapshot } from ".././session-prompt-snapshot.ts";
import { log, SESSION_META_INDEX_MAX_BYTES, cacheContractDebugEnabled } from "./helpers.ts";
export async function _loadSessionTitlesFor(this: any, sessionDir: any) {
    const cached = this._titlesCache.get(sessionDir);
    if (cached && Date.now() - cached.ts < this.constructor._TITLES_TTL) {
      return { ...cached.titles };
    }
    try {
      const raw = await fsp.readFile(path.join(sessionDir, "session-titles.json"), "utf-8");
      const titles = JSON.parse(raw);
      this._titlesCache.set(sessionDir, { titles, ts: Date.now() });
      return { ...titles };
    } catch {
      this._titlesCache.set(sessionDir, { titles: {}, ts: Date.now() });
      return {};
    }
  }

  /** 异步读取 session-meta.json，带 TTL 缓存 */
  export async function _readMetaCached(this: any, metaPath: any) {
    const cached = this._metaCache.get(metaPath);
    if (cached && Date.now() - cached.ts < this.constructor._TITLES_TTL) {
      return cached.data;
    }
    try {
      const stat = await fsp.stat(metaPath);
      if (stat.size > SESSION_META_INDEX_MAX_BYTES) {
        log.warn(`session-meta is too large to parse safely (${stat.size} bytes): ${metaPath}`);
        return {};
      }
      const raw = await fsp.readFile(metaPath, "utf-8");
      const data = await this._hydrateSessionMetaPayloads(metaPath, JSON.parse(raw));
      this._metaCache.set(metaPath, { data, ts: Date.now() });
      return data;
    } catch {
      return {};
    }
  }

  export async function _readSessionPromptSnapshot(this: any, agent: any, sessionPath: any) {
    try {
      const metaPath = path.join(agent.sessionDir, "session-meta.json");
      const meta = await this._readMetaCached(metaPath);
      return normalizeSessionPromptSnapshot(meta[path.basename(sessionPath)]?.promptSnapshot);
    } catch {
      return null;
    }
  }

  export function _resolvePromptModelFromSessionManager(this: any, sessionMgr: any, models: any) {
    try {
      const ref = sessionMgr?.buildSessionContext?.()?.model;
      if (!ref?.provider || !ref?.modelId) return null;
      return findModel(models.availableModels, ref.modelId, ref.provider);
    } catch (err) {
      log.warn(`restore prompt patch model resolve failed: ${err.message}`);
      return null;
    }
  }

  export function _getFinalSystemPrompt(this: any, session: any) {
    if (typeof session?._baseSystemPrompt === "string") {
      return session._baseSystemPrompt;
    }
    if (typeof session?.agent?.state?.systemPrompt === "string") {
      return session.agent.state.systemPrompt;
    }
    return null;
  }

  export function _buildCachePrefixContract(this: any, entry: any, { model = null, context = null }: any = {}) {
    const session = entry?.session;
    const state = session?.agent?.state;
    const hasContextPrompt = context && Object.prototype.hasOwnProperty.call(context, "systemPrompt");
    return buildLlmContextCachePrefixContract({
      model: model || session?.model || state?.model || null,
      systemPrompt: hasContextPrompt ? context.systemPrompt : (this._getFinalSystemPrompt(session) ?? ""),
      tools: Array.isArray(context?.tools) ? context.tools : (Array.isArray(state?.tools) ? state.tools : []),
    });
  }

  export function _renewCachePrefixContract(this: any, sessionPath: any, entry: any, reason: any, options: any = {}) {
    if (!entry?.session) return null;
    const contract = this._buildCachePrefixContract(entry, options);
    entry.cachePrefixContract = contract;
    entry.cachePrefixContractRenewReason = reason;
    entry.cachePrefixContractRenewedAt = Date.now();
    entry.cachePrefixContractRequestCount = 0;

    if (cacheContractDebugEnabled()) {
      log.log(`cache_contract_renew ${JSON.stringify({
        session: sessionPath ? path.basename(sessionPath) : null,
        reason,
        contract: summarizeCachePrefixContract(contract),
      })}`);
    }
    return contract;
  }

  export function _assertCachePrefixContract(this: any, sessionPath: any, entry: any, { model = null, context = null }: any = {}) {
    if (!entry?.session) return null;
    const expected = entry.cachePrefixContract
      || this._renewCachePrefixContract(sessionPath, entry, "late_init", { model, context });
    const actual = this._buildCachePrefixContract(entry, { model, context });
    const diffs = diffCachePrefixContracts(expected, actual);
    if (diffs.length > 0) {
      const record = {
        session: sessionPath ? path.basename(sessionPath) : null,
        renewReason: entry.cachePrefixContractRenewReason || null,
        requestCount: entry.cachePrefixContractRequestCount || 0,
        diffs,
        expected: summarizeCachePrefixContract(expected),
        actual: summarizeCachePrefixContract(actual),
      };
      log.error(`cache_contract_violation ${JSON.stringify(record)}`);
      try {
        this._d.emitEvent?.({
          type: "cache_contract_violation",
          sessionPath,
          diffs,
          expected: summarizeCachePrefixContract(expected),
          actual: summarizeCachePrefixContract(actual),
        }, sessionPath);
      } catch {
        // The provider request must still fail even if UI event delivery fails.
      }
      throw new Error(`Cache prefix contract violated: ${diffs.map((d) => d.field).join(", ")}`);
    }

    entry.cachePrefixContractRequestCount = (entry.cachePrefixContractRequestCount || 0) + 1;
    if (cacheContractDebugEnabled()) {
      log.log(`cache_contract_check ${JSON.stringify({
        session: sessionPath ? path.basename(sessionPath) : null,
        requestCount: entry.cachePrefixContractRequestCount,
        contract: summarizeCachePrefixContract(actual),
      })}`);
    }
    return actual;
  }

  export function _installCachePrefixGuard(this: any, sessionPath: any, entry: any) {
    const agent = entry?.session?.agent;
    if (!agent || typeof agent.streamFn !== "function" || entry.cachePrefixGuardInstalled) return;
    const originalStreamFn = agent.streamFn;
    entry.cachePrefixGuardInstalled = true;
    entry.cachePrefixOriginalStreamFn = originalStreamFn;
    agent.streamFn = async (model, context, options) => {
      this._assertCachePrefixContract(sessionPath, entry, { model, context });
      return originalStreamFn.call(agent, model, context, options);
    };
  }

  export function _applyFinalPromptSnapshot(this: any, session: any, finalSystemPrompt: any) {
    if (typeof finalSystemPrompt !== "string") return;
    try {
      session._baseSystemPrompt = finalSystemPrompt;
    } catch {
      // session 对象理论上可能 frozen 或 _baseSystemPrompt 带抛错 setter；
      // 容错即可，下面 agent.state.systemPrompt 仍独立尝试写入。
    }
    if (session?.agent?.state && typeof session.agent.state === "object") {
      session.agent.state.systemPrompt = finalSystemPrompt;
    }
  }

  /** session-meta 写入后清除对应缓存 */
  export function invalidateMetaCache(this: any, metaPath: any) {
    this._metaCache.delete(metaPath);
  }
