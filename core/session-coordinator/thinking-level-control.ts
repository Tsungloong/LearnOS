import {
  normalizeSessionThinkingLevel,
  normalizeThinkingLevelForModel,
} from "../session-thinking-level.ts";

export interface SessionThinkingLevelPorts {
  getCurrentSessionPath(): string | null;
  getLiveEntry(sessionPath: string): SessionThinkingLevelEntry | null | undefined;
  getHibernatedEntry(sessionPath: string): SessionThinkingLevelEntry | null | undefined;
  getDefaultThinkingLevel(): string;
  getModels(): SessionThinkingLevelModels;
  writeSessionMeta(sessionPath: string, partial: Record<string, unknown>): Promise<unknown>;
  emitMetadataUpdated(sessionPath: string, metadata: Record<string, unknown>): void;
}

export interface SessionThinkingLevelEntry {
  thinkingLevel?: unknown;
  session?: {
    model?: unknown;
    setThinkingLevel?(level: unknown): unknown;
  };
}

export interface SessionThinkingLevelModels {
  resolveThinkingLevel(level: string): unknown;
}

/** Controls per-session thinking state without sharing coordinator context. */
export class SessionThinkingLevelService {
  private readonly ports: SessionThinkingLevelPorts;

  constructor(ports: SessionThinkingLevelPorts) {
    this.ports = ports;
  }

  getSessionThinkingLevel(sessionPath = this.ports.getCurrentSessionPath()) {
    const fallback = this.ports.getDefaultThinkingLevel();
    if (!sessionPath) return fallback;
    const entry = this.ports.getLiveEntry(sessionPath)
      || this.ports.getHibernatedEntry(sessionPath);
    return normalizeSessionThinkingLevel(entry?.thinkingLevel || fallback);
  }

  async setSessionThinkingLevel(sessionPath: string, level: unknown) {
    if (!sessionPath) {
      return { ok: false, error: "session thinking level requires sessionPath" };
    }
    const liveEntry = this.ports.getLiveEntry(sessionPath);
    if (liveEntry?.session) {
      const models = this.ports.getModels();
      const nextLevel = normalizeThinkingLevelForModel(level, liveEntry.session.model);
      await this.ports.writeSessionMeta(sessionPath, { thinkingLevel: nextLevel });
      liveEntry.thinkingLevel = nextLevel;
      liveEntry.session.setThinkingLevel?.(models.resolveThinkingLevel(nextLevel));
      this.ports.emitMetadataUpdated(sessionPath, { thinkingLevel: nextLevel });
      return { ok: true, thinkingLevel: nextLevel };
    }

    const hibernatedEntry = this.ports.getHibernatedEntry(sessionPath);
    if (hibernatedEntry) {
      const nextLevel = normalizeSessionThinkingLevel(level);
      await this.ports.writeSessionMeta(sessionPath, { thinkingLevel: nextLevel });
      hibernatedEntry.thinkingLevel = nextLevel;
      this.ports.emitMetadataUpdated(sessionPath, { thinkingLevel: nextLevel });
      return { ok: true, thinkingLevel: nextLevel };
    }

    return {
      ok: false,
      error: "session not found",
      thinkingLevel: this.getSessionThinkingLevel(sessionPath),
    };
  }
}
