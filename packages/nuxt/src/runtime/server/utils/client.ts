import { MinecraftManagementClient } from "@libmsmp/core";

/**
 * Per-Nitro-instance singleton MSMP client. Created by the server plugin,
 * consumed by the route handlers. Holds the secret; never crosses to the
 * client bundle.
 */
let instance: MinecraftManagementClient | null = null;

export function setMsmpClient(client: MinecraftManagementClient): void {
  instance = client;
}

export function getMsmpClient(): MinecraftManagementClient {
  if (!instance) {
    throw new Error(
      "[msmp] client not initialized. Set `msmp.secret` (and port) in your Nuxt config.",
    );
  }
  return instance;
}

export function hasMsmpClient(): boolean {
  return instance !== null;
}
