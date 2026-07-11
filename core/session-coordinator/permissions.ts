import {
  DEFAULT_SESSION_PERMISSION_MODE,
  SESSION_PERMISSION_MODES,
  isReadOnlyPermissionMode,
  legacyAccessModeFromPermissionMode,
  normalizeSessionPermissionMode,
} from "../session-permission-mode.ts";

export interface SessionPermissionControlPorts {
  getCurrentSessionPath(): string | null;
  getLiveEntry(sessionPath: string): SessionPermissionEntry | null | undefined;
  getHibernatedEntry(sessionPath: string): SessionPermissionEntry | null | undefined;
  getPreferences(): SessionPermissionPreferences | null | undefined;
  writeSessionMeta(sessionPath: string, partial: Record<string, unknown>): void | Promise<unknown>;
  emitEvent(event: Record<string, unknown>, sessionPath: string | null): void;
  emitDevLog(message: string, level: string): void;
}

export interface SessionPermissionEntry {
  permissionMode?: unknown;
  accessMode?: string;
  planMode?: boolean;
}

export interface SessionPermissionPreferences {
  getSessionPermissionModeDefault?(): unknown;
  setSessionPermissionModeDefault?(mode: string): unknown;
}

/**
 * Owns session permission policy state.
 *
 * The coordinator owns session lifecycle entries; this service owns the
 * runtime default and the one-shot pending override. All cross-boundary work
 * is expressed through ports so permission changes cannot reach unrelated
 * coordinator state.
 */
export class SessionPermissionControlService {
  private pendingMode: string | null = null;
  private runtimeDefaultMode: string | null = null;
  private readonly ports: SessionPermissionControlPorts;

  constructor(ports: SessionPermissionControlPorts) {
    this.ports = ports;
  }

  getPlanMode() {
    return isReadOnlyPermissionMode(this.getPermissionMode());
  }

  readStoredDefault() {
    const prefs = this.ports.getPreferences?.();
    if (typeof prefs?.getSessionPermissionModeDefault !== "function") {
      return DEFAULT_SESSION_PERMISSION_MODE;
    }
    return normalizeSessionPermissionMode(prefs.getSessionPermissionModeDefault());
  }

  getDefaultMode() {
    return normalizeSessionPermissionMode(this.runtimeDefaultMode ?? this.readStoredDefault());
  }

  setDefaultMode(mode: unknown, { persist = true }: { persist?: boolean } = {}) {
    let normalized = normalizeSessionPermissionMode(mode);
    if (persist) {
      const prefs = this.ports.getPreferences?.();
      if (typeof prefs?.setSessionPermissionModeDefault === "function") {
        // Persist first: a failed preference write must not change runtime policy.
        normalized = normalizeSessionPermissionMode(
          prefs.setSessionPermissionModeDefault(normalized),
        );
      }
    }
    this.runtimeDefaultMode = normalized;
    return normalized;
  }

  capturePendingMode() {
    return this.pendingMode;
  }

  replacePendingMode(mode: unknown) {
    this.pendingMode = mode === null || mode === undefined
      ? null
      : normalizeSessionPermissionMode(mode);
    return this.pendingMode;
  }

  resolveInitialMode({
    restore = false,
    restoredMode = null,
  }: { restore?: boolean; restoredMode?: unknown } = {}) {
    const initialMode = restore
      ? normalizeSessionPermissionMode(restoredMode)
      : normalizeSessionPermissionMode(this.pendingMode ?? this.getDefaultMode());
    this.pendingMode = null;
    return initialMode;
  }

  getPermissionMode(sessionPath = this.ports.getCurrentSessionPath()) {
    if (!sessionPath) return this.pendingMode || this.getDefaultMode();
    const entry = this.ports.getLiveEntry(sessionPath)
      || this.ports.getHibernatedEntry(sessionPath);
    return normalizeSessionPermissionMode(entry || { permissionMode: this.getDefaultMode() });
  }

  getAccessMode(sessionPath = this.ports.getCurrentSessionPath()) {
    return legacyAccessModeFromPermissionMode(this.getPermissionMode(sessionPath));
  }

  setPendingPermissionMode(mode: unknown) {
    const nextMode = normalizeSessionPermissionMode(mode);
    this.setDefaultMode(nextMode);
    this.pendingMode = nextMode;
    this.emitPermissionModeChanged(nextMode, null);
    return { ok: true, mode: nextMode, enabled: isReadOnlyPermissionMode(nextMode) };
  }

  applyModeToEntry(sessionPath: string, entry: SessionPermissionEntry, mode: unknown) {
    const nextMode = normalizeSessionPermissionMode(mode);
    const accessMode = legacyAccessModeFromPermissionMode(nextMode);
    const planMode = isReadOnlyPermissionMode(nextMode);
    this.ports.writeSessionMeta(sessionPath, {
      permissionMode: nextMode,
      accessMode,
      planMode,
    });
    entry.permissionMode = nextMode;
    entry.accessMode = accessMode;
    entry.planMode = planMode;
    this.emitPermissionModeChanged(nextMode, sessionPath);
    return { ok: true, mode: nextMode, enabled: planMode };
  }

  setCurrentSessionPermissionMode(mode: unknown) {
    const sessionPath = this.ports.getCurrentSessionPath();
    if (!sessionPath) {
      return {
        ok: false,
        error: "current session permission mode requires an active session",
        mode: this.getDefaultMode(),
      };
    }
    const entry = this.ports.getLiveEntry(sessionPath)
      || this.ports.getHibernatedEntry(sessionPath);
    if (!entry) {
      return {
        ok: false,
        error: "current session not found",
        mode: this.getPermissionMode(sessionPath),
      };
    }
    return this.applyModeToEntry(sessionPath, entry, mode);
  }

  setSessionPermissionMode(sessionPath: string, mode: unknown) {
    if (!sessionPath) {
      return {
        ok: false,
        error: "session permission mode requires sessionPath",
        mode: this.getDefaultMode(),
      };
    }
    const entry = this.ports.getLiveEntry(sessionPath)
      || this.ports.getHibernatedEntry(sessionPath);
    if (!entry) {
      return {
        ok: false,
        error: "session not found",
        mode: this.getPermissionMode(sessionPath),
      };
    }
    return this.applyModeToEntry(sessionPath, entry, mode);
  }

  setPermissionMode(mode: unknown) {
    const sessionPath = this.ports.getCurrentSessionPath();
    if (sessionPath) {
      const entry = this.ports.getLiveEntry(sessionPath)
        || this.ports.getHibernatedEntry(sessionPath);
      if (!entry) return { ok: false, mode: this.getPermissionMode(sessionPath) };
      return this.applyModeToEntry(sessionPath, entry, mode);
    }
    return this.setPendingPermissionMode(mode);
  }

  setPlanMode(enabled: unknown) {
    return this.setPermissionMode(
      enabled ? SESSION_PERMISSION_MODES.READ_ONLY : SESSION_PERMISSION_MODES.OPERATE,
    );
  }

  private emitPermissionModeChanged(mode: unknown, sessionPath: string | null) {
    const normalized = normalizeSessionPermissionMode(mode);
    const readOnly = isReadOnlyPermissionMode(normalized);
    const accessMode = legacyAccessModeFromPermissionMode(normalized);
    this.ports.emitEvent({ type: "permission_mode", mode: normalized, readOnly }, sessionPath);
    this.ports.emitEvent({
      type: "access_mode",
      mode: accessMode,
      permissionMode: normalized,
      readOnly,
    }, sessionPath);
    this.ports.emitEvent({ type: "plan_mode", enabled: readOnly, mode: normalized }, sessionPath);
    const label = normalized === SESSION_PERMISSION_MODES.READ_ONLY
      ? "只读"
      : (normalized === SESSION_PERMISSION_MODES.ASK
        ? "先问"
        : (normalized === SESSION_PERMISSION_MODES.AUTO ? "自动审核" : "操作"));
    this.ports.emitDevLog(`Permission Mode: ${label}`, "info");
  }
}
