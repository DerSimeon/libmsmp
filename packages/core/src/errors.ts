/** JSON-RPC 2.0 error object. */
export interface JsonRpcErrorObject {
  code: number;
  message: string;
  data?: unknown;
}

/** Standard JSON-RPC 2.0 error codes. */
export const RpcErrorCode = {
  ParseError: -32700,
  InvalidRequest: -32600,
  MethodNotFound: -32601,
  InvalidParams: -32602,
  InternalError: -32603,
} as const;

/** Error raised when the server returns a JSON-RPC `error` response. */
export class RpcError extends Error {
  readonly code: number;
  readonly data: unknown;

  constructor(err: JsonRpcErrorObject) {
    super(err.message);
    this.name = "RpcError";
    this.code = err.code;
    this.data = err.data;
  }

  /** True for the standard "Method not found" (-32601) error. */
  get isMethodNotFound(): boolean {
    return this.code === RpcErrorCode.MethodNotFound;
  }
}

/** Raised when the WebSocket handshake is rejected for auth reasons (401). */
export class AuthError extends Error {
  readonly statusCode: number | undefined;

  constructor(message: string, statusCode?: number) {
    super(message);
    this.name = "AuthError";
    this.statusCode = statusCode;
  }
}

/** Raised for transport-level failures (socket errors, timeouts, closed). */
export class TransportError extends Error {
  override readonly cause: unknown;

  constructor(message: string, cause?: unknown) {
    super(message);
    this.name = "TransportError";
    this.cause = cause;
  }
}
