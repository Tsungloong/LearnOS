/** permissions operations for SessionCoordinator. */
import { DEFAULT_SESSION_PERMISSION_MODE, SESSION_PERMISSION_MODES, isReadOnlyPermissionMode, legacyAccessModeFromPermissionMode, normalizeSessionPermissionMode } from ".././session-permission-mode.ts";
import { normalizeSessionThinkingLevel, normalizeThinkingLevelForModel } from ".././session-thinking-level.ts";
/** Get plan mode for the current (focused) session */
  export function getPlanMode(this: any) {
    return isReadOnlyPermissionMode(this.getPermissionMode());
  }

  export function _readStoredPermissionModeDefault(this: any) {
    const prefs = this._d.getPrefs?.();
    if (typeof prefs?.getSessionPermissionModeDefault !== "function") {
      return DEFAULT_SESSION_PERMISSION_MODE;
    }
    return normalizeSessionPermissionMode(prefs.getSessionPermissionModeDefault());
  }

  export function _getDefaultPermissionMode(this: any) {
    return normalizeSessionPermissionMode(
      this._runtimePermissionModeDefault ?? this._readStoredPermissionModeDefault(),
    );
  }

  export function _setDefaultPermissionMode(this: any, mode: any, { persist = true }: any = {}) {
    let normalized = normalizeSessionPermissionMode(mode);
    this._runtimePermissionModeDefault = normalized;
    if (!persist) return normalized;

    const prefs = this._d.getPrefs?.();
    if (typeof prefs?.setSessionPermissionModeDefault === "function") {
      normalized = normalizeSessionPermissionMode(prefs.setSessionPermissionModeDefault(normalized));
      this._runtimePermissionModeDefault = normalized;
    }
    return normalized;
  }

  export function getPermissionModeDefault(this: any) {
    return this._getDefaultPermissionMode();
  }

  export function getPermissionMode(this: any, sessionPath = this.currentSessionPath) {
    if (!sessionPath) return this._pendingPermissionMode || this._getDefaultPermissionMode();
    const entry = this._sessions.get(sessionPath) || this._hibernatedSessionMeta.get(sessionPath);
    return normalizeSessionPermissionMode(entry || { permissionMode: this._getDefaultPermissionMode() });
  }

  export function getSessionThinkingLevel(this: any, sessionPath = this.currentSessionPath) {
    const fallback = this.getDefaultThinkingLevel();
    if (!sessionPath) return fallback;
    const entry = this._sessions.get(sessionPath) || this._hibernatedSessionMeta.get(sessionPath);
    return normalizeSessionThinkingLevel(entry?.thinkingLevel || fallback);
  }

  export async function setSessionThinkingLevel(this: any, sessionPath: any, level: any) {
    if (!sessionPath) {
      return { ok: false, error: "session thinking level requires sessionPath" };
    }
    const entry = this._sessions.get(sessionPath);
    if (!entry?.session) {
      const meta = this._hibernatedSessionMeta.get(sessionPath);
      if (meta) {
        const nextLevel = normalizeSessionThinkingLevel(level);
        meta.thinkingLevel = nextLevel;
        await this.writeSessionMeta(sessionPath, { thinkingLevel: nextLevel });
        this._emitSessionMetadataUpdated(sessionPath, { thinkingLevel: nextLevel });
        return { ok: true, thinkingLevel: nextLevel };
      }
      return { ok: false, error: "session not found", thinkingLevel: this.getSessionThinkingLevel(sessionPath) };
    }
    const models = this._d.getModels();
    const nextLevel = normalizeThinkingLevelForModel(level, entry.session.model);
    entry.thinkingLevel = nextLevel;
    entry.session.setThinkingLevel?.(models.resolveThinkingLevel(nextLevel));
    await this.writeSessionMeta(sessionPath, { thinkingLevel: nextLevel });
    this._emitSessionMetadataUpdated(sessionPath, { thinkingLevel: nextLevel });
    return { ok: true, thinkingLevel: nextLevel };
  }

  export function getAccessMode(this: any, sessionPath = this.currentSessionPath) {
    return legacyAccessModeFromPermissionMode(this.getPermissionMode(sessionPath));
  }

  export function setPendingAccessMode(this: any, mode: any) {
    return this.setPendingPermissionMode(mode);
  }

  export function setPendingPermissionMode(this: any, mode: any) {
    const nextMode = normalizeSessionPermissionMode(mode);
    this._setDefaultPermissionMode(nextMode);
    this._pendingPermissionMode = nextMode;
    this._emitPermissionModeChanged(nextMode, null);
    return { ok: true, mode: nextMode, enabled: isReadOnlyPermissionMode(nextMode) };
  }

  export function _applyPermissionModeToEntry(this: any, sessionPath: any, entry: any, nextMode: any) {
    entry.permissionMode = nextMode;
    entry.accessMode = legacyAccessModeFromPermissionMode(nextMode);
    entry.planMode = isReadOnlyPermissionMode(nextMode);
    this.writeSessionMeta(sessionPath, {
      permissionMode: entry.permissionMode,
      accessMode: entry.accessMode,
      planMode: entry.planMode,
    });
    this._emitPermissionModeChanged(nextMode, sessionPath);
    return { ok: true, mode: nextMode, enabled: entry.planMode };
  }

  export function setCurrentSessionPermissionMode(this: any, mode: any) {
    const nextMode = normalizeSessionPermissionMode(mode);
    const sp = this.currentSessionPath;
    if (!sp) {
      return {
        ok: false,
        error: "current session permission mode requires an active session",
        mode: this._getDefaultPermissionMode(),
      };
    }
    const entry = this._sessions.get(sp);
    if (!entry) {
      const meta = this._hibernatedSessionMeta.get(sp);
      if (meta) return this._applyPermissionModeToEntry(sp, meta, nextMode);
      return {
        ok: false,
        error: "current session not found",
        mode: this.getPermissionMode(sp),
      };
    }
    return this._applyPermissionModeToEntry(sp, entry, nextMode);
  }

  export function setSessionPermissionMode(this: any, sessionPath: any, mode: any, _options: any = {}) {
    const nextMode = normalizeSessionPermissionMode(mode);
    if (!sessionPath) {
      return {
        ok: false,
        error: "session permission mode requires sessionPath",
        mode: this._getDefaultPermissionMode(),
      };
    }
    const entry = this._sessions.get(sessionPath);
    if (!entry) {
      const meta = this._hibernatedSessionMeta.get(sessionPath);
      if (meta) {
        return this._applyPermissionModeToEntry(sessionPath, meta, nextMode);
      }
      return {
        ok: false,
        error: "session not found",
        mode: this.getPermissionMode(sessionPath),
      };
    }
    return this._applyPermissionModeToEntry(sessionPath, entry, nextMode);
  }

  export function setPermissionMode(this: any, mode: any) {
    const nextMode = normalizeSessionPermissionMode(mode);
    const sp = this.currentSessionPath;
    if (sp) {
      const entry = this._sessions.get(sp);
      if (!entry) {
        const meta = this._hibernatedSessionMeta.get(sp);
        if (meta) return this._applyPermissionModeToEntry(sp, meta, nextMode);
      }
      if (!entry) return { ok: false, mode: this.getPermissionMode(sp) };
      return this._applyPermissionModeToEntry(sp, entry, nextMode);
    }

    return this.setPendingPermissionMode(nextMode);
  }

  export function setAccessMode(this: any, mode: any) {
    return this.setPermissionMode(mode);
  }

  /** Backward-compatible route for the old Plan Mode API. */
  export function setPlanMode(this: any, enabled: any) {
    return this.setPermissionMode(enabled ? SESSION_PERMISSION_MODES.READ_ONLY : SESSION_PERMISSION_MODES.OPERATE);
  }

  export function _emitPermissionModeChanged(this: any, mode: any, sessionPath: any) {
    const normalized = normalizeSessionPermissionMode(mode);
    const readOnly = isReadOnlyPermissionMode(normalized);
    const accessMode = legacyAccessModeFromPermissionMode(normalized);
    this._d.emitEvent({ type: "permission_mode", mode: normalized, readOnly }, sessionPath);
    this._d.emitEvent({ type: "access_mode", mode: accessMode, permissionMode: normalized, readOnly }, sessionPath);
    this._d.emitEvent({ type: "plan_mode", enabled: readOnly, mode: normalized }, sessionPath);
    const label = normalized === SESSION_PERMISSION_MODES.READ_ONLY
      ? "只读"
      : (normalized === SESSION_PERMISSION_MODES.ASK
        ? "先问"
        : (normalized === SESSION_PERMISSION_MODES.AUTO ? "自动审核" : "操作"));
    this._d.emitDevLog(`Permission Mode: ${label}`, "info");
  }

  export function _emitSessionMetadataUpdated(this: any, sessionPath: any, metadata: any) {
    if (!sessionPath || !metadata || typeof metadata !== "object") return;
    this._d.emitEvent({
      type: "session_metadata_updated",
      metadata: { ...metadata },
    }, sessionPath);
  }
