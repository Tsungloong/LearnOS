

/* eslint-disable @typescript-eslint/no-explicit-any -- server adapters expose runtime-shaped contexts */

export async function bindServerTransportOwnership(
  server: any,
  { host, port, listenHost, networkMode }: any,
  { log, exit = (code: number) => process.exit(code) }: any,
) {
    try {
      await new Promise<void>((resolve, reject) => {
        const cleanup = () => {
          server.off("listening", onListening);
          server.off("error", onError);
        };
        const onListening = () => {
          cleanup();
          resolve();
        };
        const onError = (err) => {
          cleanup();
          reject(err);
        };
        server.once("listening", onListening);
        server.once("error", onError);
        server.listen(port, host);
      });
    } catch (err: any) {
      const startupError: any = isAddressInUseError(err)
        ? createPortInUseStartupError(err, { host, port, listenHost, networkMode })
        : isListenPermissionError(err)
        ? createListenPermissionStartupError(err, { host, port, listenHost, networkMode })
        : err;
      if (startupError.startupPayload) {
        log.error(`startup-error ${JSON.stringify(startupError.startupPayload)}`);
      }
      log.error(`启动失败: ${startupError.message}`);
      process.exit(1);
    }
}

function isAddressInUseError(err: any) {
  return err?.code === "EADDRINUSE";
}

function isListenPermissionError(err: any) {
  return err?.code === "EACCES" || err?.code === "EPERM";
}

function createPortInUseStartupError(cause: any, { host, port, listenHost, networkMode }: any) {
  const payload = {
    code: "PORT_IN_USE",
    host,
    port,
    listenHost,
    networkMode,
    suggestions: [
      `Close the process already listening on ${host}:${port}.`,
      "If this is another Hana server, restart that instance or quit it cleanly.",
      "To use a different port, change the port in Access & Devices and restart.",
    ],
  };
  const err: any = new Error(
    `PORT_IN_USE: ${host}:${port} is already in use (network mode: ${networkMode}, configured host: ${listenHost}).`
  );
  err.code = "PORT_IN_USE";
  err.startupPayload = payload;
  err.cause = cause;
  return err;
}

function createListenPermissionStartupError(cause: any, { host, port, listenHost, networkMode }: any) {
  const payload = {
    code: "LISTEN_PERMISSION_DENIED",
    host,
    port,
    listenHost,
    networkMode,
    suggestions: [
      `Check whether Windows reserved port policy or security software blocks listening on ${host}:${port}.`,
      "Use loopback mode for local-only access, or enable LAN from Access & Devices and restart.",
      "To use a different port, change the port in Access & Devices and restart.",
    ],
  };
  const err: any = new Error(
    `LISTEN_PERMISSION_DENIED: ${host}:${port} cannot be listened on (network mode: ${networkMode}, configured host: ${listenHost}).`
  );
  err.code = "LISTEN_PERMISSION_DENIED";
  err.startupPayload = payload;
  err.cause = cause;
  return err;
}
