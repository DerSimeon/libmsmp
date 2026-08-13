import { defineNitroPlugin, useRuntimeConfig } from "#imports";
import { MinecraftManagementClient } from "@libmsmp/core";
import type { TransportTlsOptions } from "@libmsmp/core";
import { setMsmpClient } from "./utils/client.js";

interface MsmpServerConfig {
  host: string;
  port: number;
  secret: string;
  tls: boolean;
  tlsOptions: TransportTlsOptions;
  authMode: "subprotocol" | "bearer";
  requestTimeoutMs: number;
  validate: boolean;
  seedOnConnect: boolean;
}

export default defineNitroPlugin((nitroApp) => {
  const cfg = useRuntimeConfig().msmp as unknown as MsmpServerConfig;
  if (!cfg?.secret || !cfg.port) {
    console.warn(
      "[msmp] `msmp.secret`/`msmp.port` not configured; MSMP client disabled.",
    );
    return;
  }

  const client = new MinecraftManagementClient({
    host: cfg.host,
    port: cfg.port,
    secret: cfg.secret,
    tls: cfg.tls,
    tlsOptions: cfg.tlsOptions,
    authMode: cfg.authMode,
    requestTimeoutMs: cfg.requestTimeoutMs,
    validate: cfg.validate,
    seedOnConnect: cfg.seedOnConnect,
  });
  client.on("error", (err) =>
    console.error("[msmp] client error:", err.message),
  );
  client.on("auth_error", (err) =>
    console.error("[msmp] auth error:", err.message),
  );
  setMsmpClient(client);

  client.connect().catch((err) => {
    console.error("[msmp] initial connect failed:", (err as Error).message);
  });

  nitroApp.hooks.hook("close", () => client.close());
});
