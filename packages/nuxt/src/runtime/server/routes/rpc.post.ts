import { createError, defineEventHandler, readBody } from "h3";
import { useRuntimeConfig } from "#imports";
import { RpcError } from "@libmsmp/core";
import { getMsmpClient } from "../utils/client.js";
import { isAllowed } from "../utils/guard.js";

interface RpcBody {
  method?: unknown;
  params?: unknown;
}

/**
 * Command endpoint. Body: `{ method, params }`. Guards against methods outside
 * the configured allowlist (and the deny list, which blocks `server/stop` by
 * default) before forwarding to the MSMP client.
 */
export default defineEventHandler(async (event) => {
  const cfg = useRuntimeConfig().msmp as unknown as {
    allowedMethods: string[] | "*";
    denyMethods: string[];
  };
  const body = (await readBody<RpcBody>(event)) ?? {};
  const method = body.method;
  const params = Array.isArray(body.params) ? body.params : [];

  if (typeof method !== "string") {
    throw createError({ statusCode: 400, statusMessage: "Missing `method`" });
  }
  if (!isAllowed(method, cfg.allowedMethods, cfg.denyMethods)) {
    throw createError({
      statusCode: 403,
      statusMessage: `Method not allowed: ${method}`,
    });
  }

  const client = getMsmpClient();
  try {
    const result = await client.call(method, params);
    return { result };
  } catch (err) {
    if (err instanceof RpcError) {
      throw createError({
        statusCode: 400,
        statusMessage: err.message,
        data: { code: err.code, data: err.data },
      });
    }
    throw createError({
      statusCode: 502,
      statusMessage: (err as Error).message,
    });
  }
});
