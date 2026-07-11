import fs from 'fs';
import path from 'path';
import { WebSocketServer } from 'ws';
import { BrowserManager } from '../../lib/browser/browser-manager.ts';
import { inferHttpConnectionKind } from '../http/transport-context.ts';
import { authorizeHttpRoute } from '../http/route-security.ts';
import { startCLI } from '../cli.ts';
import { isLegacySurfaceHidden } from '../../core/legacy-surfaces.ts';

/* eslint-disable @typescript-eslint/no-explicit-any -- server adapters expose runtime-shaped contexts */

export async function publishBoundServer({
  server,
  injectWebSocket,
  serverRuntimeState,
  serverAuthService,
  hanakoHome,
  host,
  serverToken,
  appVersion,
  engine,
  log,
  dlog,
  startBridgeManager,
}: any): Promise<number> {
  try {
    // ── Internal browser control WS (raw ws) ──
    // WsTransport requires raw ws .on()/.off() event methods that Hono's WSContext
    // doesn't expose, so we handle /internal/browser via a standalone WebSocketServer.
    //
    // To avoid both handlers firing on the same upgrade request (which would corrupt
    // the socket), we pass injectWebSocket a proxy that filters out /internal/browser
    // upgrades before they reach Hono's handler.
    const browserWss = new WebSocketServer({ noServer: true });
  
    server.on("upgrade", (req, socket, head) => {
      const url = new URL(req.url ?? "/", `http://${req.headers.host}`);
      if (url.pathname !== "/internal/browser") return; // let Hono handle it
  
      const transport = inferHttpConnectionKind({
        hostHeader: req.headers.host,
        remoteAddress: req.socket?.remoteAddress,
        networkMode: serverRuntimeState.mode,
      } as any);
      if (!transport.connectionKind) {
        socket.destroy();
        return;
      }
  
      const authPrincipal = serverAuthService.authenticateRequest({
        authorization: req.headers.authorization,
        queryToken: url.searchParams.get("token"),
        allowQueryToken: true,
        connectionKind: transport.connectionKind,
      });
      const authz = authPrincipal
        ? authorizeHttpRoute({ method: "GET", path: url.pathname, principal: authPrincipal })
        : null;
      if (!authPrincipal || !authz?.allowed) {
        socket.destroy();
        return;
      }
      browserWss.handleUpgrade(req, socket, head, (ws) => {
        browserWss.emit("connection", ws, req);
      });
    });
  
    browserWss.on("connection", (ws) => {
      const bm = BrowserManager.instance();
      bm.setWsTransport(ws);
  
      // 调试：记录浏览器 WS 消息往返（异步写入 + 缓冲，仅 HANA_DEBUG=1 时启用）
      const _bwsEnabled = process.env.HANA_DEBUG === "1";
      let _bwsBuf = "";
      let _bwsFlushTimer = null;
      const _bwsLogPath = path.join(hanakoHome, "browser-ws.log");
      let _bwsFlushChain = Promise.resolve();
      const _bwsFlush = () => {
        if (!_bwsBuf) return;
        const chunk = _bwsBuf;
        _bwsBuf = "";
        _bwsFlushTimer = null;
        _bwsFlushChain = _bwsFlushChain.then(() =>
          fs.promises.appendFile(_bwsLogPath, chunk)
        ).catch(() => {});
      };
      const _bwsLog = (line: any) => {
        if (!_bwsEnabled) return;
        _bwsBuf += `${new Date().toISOString()} ${line}\n`;
        if (!_bwsFlushTimer) _bwsFlushTimer = setTimeout(_bwsFlush, 500);
      };
      _bwsLog("browser WS connected");
      const origSend = ws.send.bind(ws);
      ws.send = function(data: any, ...args: any[]) {
        try { const m = JSON.parse(data); _bwsLog(`→ cmd=${m.cmd || m.type} id=${m.id || "?"}`); } catch {}
        return origSend(data, ...args);
      };
      ws.on("message", (data) => {
        try { const m = JSON.parse(data); _bwsLog(`← type=${m.type} id=${m.id || "?"} error=${m.error || "none"}`); } catch {}
      });
  
      ws.on("close", () => {
        if (bm._transport?._ws === ws) bm.setWsTransport(null);
        log.log("Electron browser control WS disconnected");
      });
      ws.on("error", (err) => {
        log.error(`Electron browser control WS error: ${err.message}`);
        if (bm._transport?._ws === ws) bm.setWsTransport(null);
      });
      log.log("Electron browser control WS connected");
    });
  
    // Inject Hono WS for chat and other WS routes, but skip /internal/browser
    // to prevent double-handling the same upgrade request
    injectWebSocket({
      on(event: any, handler: any) {
        if (event === "upgrade") {
          server.on("upgrade", (req: any, socket: any, head: any) => {
            const url = new URL(req.url ?? "/", `http://${req.headers.host}`);
            if (url.pathname === "/internal/browser") return; // already handled above
            handler(req, socket, head);
          });
        } else {
          server.on(event, handler);
        }
      },
    } as any);
  
    const address: any = server.address();
    const actualPort = address.port;
    serverRuntimeState.actualPort = actualPort;
  
    log.log(`LearnOS Server 运行在 http://${host}:${actualPort}`);
    dlog.log("server", `listening on :${actualPort}`);
  
    // 写 server-info 文件，供 Electron 检测复用或外部工具查询。
    // 文件含 128-bit loopback serverToken (本机最高权限凭据)，
    // 必须 owner-only 可读 (0o600)，否则共享主机上的另一 UID / 沙箱外的
    // 非授权进程能读到 token 后冒充 owner 调任意 LOCAL_ONLY 路由。
    const serverInfoPath = path.join(hanakoHome, "server-info.json");
    try {
      const runtimeContext = engine.getRuntimeContext?.() || {};
      fs.writeFileSync(serverInfoPath, JSON.stringify({
        pid: process.pid,
        port: actualPort,
        host,
        configuredHost: serverRuntimeState.listenHost,
        networkMode: serverRuntimeState.mode,
        token: serverToken,
        version: appVersion,
        ownerKind: process.env.HANA_SERVER_OWNER === "desktop" ? "desktop" : "standalone",
        ownerPid: Number.parseInt(process.env.HANA_SERVER_OWNER_PID || "", 10) || null,
        serverId: runtimeContext.serverId || null,
        serverNodeId: runtimeContext.serverNodeId || runtimeContext.serverId || null,
        studioId: runtimeContext.studioId || null,
        userId: runtimeContext.userId || null,
      }), { mode: 0o600 });
      // mode-on-create 在某些 fs 上不可靠（已有文件不会重置 mode），显式 chmod 兜底
      try { fs.chmodSync(serverInfoPath, 0o600); } catch {}
    } catch (e) {
      log.error(`写入 server-info.json 失败: ${e.message}`);
    }
  
    // 通知就绪（server-info.json 已在上方写入，无需额外动作）
    log.log(`ready: port=${actualPort}`);
  
    // Bridge 平台依赖不属于 HTTP readiness 的前置条件。先让桌面端拿到
    // server-info，再在后台加载外部平台 adapter，避免 Windows 上依赖加载
    // 或杀毒扫描拖垮主启动握手。
    if (!isLegacySurfaceHidden("bridge")) {
      startBridgeManager({ autoStart: true });
    }
  
    // Legacy explicit attach mode. Normal headless server runs stay quiet.
    if (process.stdin.isTTY && (process.argv.includes("--cli") || process.argv.includes("--chat"))) {
      startCLI({
        port: actualPort,
        token: serverToken,
        agentName: engine.agentName,
        userName: engine.userName,
      });
    }
  
    return actualPort;
  } catch (err: any) {
    log.error('启动失败: ' + err.message);
    process.exit(1);
  }
}
