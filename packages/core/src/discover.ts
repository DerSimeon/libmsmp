/**
 * `rpc.discover` support: fetch the running server's OpenRPC-style API schema,
 * expose the spec version, and provide opt-in runtime validation of request
 * params. The validator (ajv) is imported lazily and is an optional peer
 * dependency, so the default install stays lean.
 */
import type { Caller } from "./methods.js";

/** A JSON Schema fragment (loosely typed; we only pass it through to ajv). */
export type JsonSchema = Record<string, unknown>;

interface OpenRpcContentDescriptor {
  name?: string;
  required?: boolean;
  schema?: JsonSchema;
}

interface OpenRpcMethod {
  name: string;
  params?: OpenRpcContentDescriptor[];
  result?: OpenRpcContentDescriptor;
}

/** The document returned by `rpc.discover` (subset we rely on). */
export interface DiscoverDocument {
  openrpc?: string;
  info?: { version?: string; title?: string };
  methods?: OpenRpcMethod[];
  [key: string]: unknown;
}

type AjvValidateFn = ((data: unknown) => boolean) & { errors?: unknown };

/** Loads the discovery document and builds param validators on demand. */
export class Discovery {
  #call: Caller;
  #doc: DiscoverDocument | null = null;
  #paramValidators = new Map<string, AjvValidateFn | null>();
  #ajv: unknown = null;
  #ajvLoad: Promise<unknown> | null = null;

  constructor(call: Caller) {
    this.#call = call;
  }

  /** Fetch and cache the discovery document. */
  async load(force = false): Promise<DiscoverDocument> {
    if (this.#doc && !force) return this.#doc;
    const doc = await this.#call<DiscoverDocument>("rpc.discover");
    this.#doc = doc;
    this.#paramValidators.clear();
    return doc;
  }

  get document(): DiscoverDocument | null {
    return this.#doc;
  }

  /** The spec version reported by the server, once {@link load} has run. */
  get version(): string | undefined {
    return this.#doc?.info?.version;
  }

  #findMethod(method: string): OpenRpcMethod | undefined {
    return this.#doc?.methods?.find((m) => m.name === method);
  }

  async #getAjv(): Promise<{ new (opts?: unknown): unknown } | null> {
    if (this.#ajv) return this.#ajv as { new (opts?: unknown): unknown };
    if (!this.#ajvLoad) {
      this.#ajvLoad = import("ajv")
        .then((m) => (m as { default: unknown }).default)
        .catch(() => null);
    }
    this.#ajv = await this.#ajvLoad;
    return this.#ajv as { new (opts?: unknown): unknown } | null;
  }

  /**
   * Validate positional params for a method against the discovered schema.
   * Returns `null` when valid (or when validation cannot be performed), or an
   * array of ajv errors when invalid.
   */
  async validateParams(
    method: string,
    params: unknown[],
  ): Promise<unknown[] | null> {
    if (!this.#doc) return null;
    let validate = this.#paramValidators.get(method);
    if (validate === undefined) {
      validate = await this.#buildParamValidator(method);
      this.#paramValidators.set(method, validate);
    }
    if (!validate) return null;
    return validate(params) ? null : ((validate.errors as unknown[]) ?? []);
  }

  async #buildParamValidator(method: string): Promise<AjvValidateFn | null> {
    const def = this.#findMethod(method);
    if (!def?.params) return null;
    const AjvCtor = await this.#getAjv();
    if (!AjvCtor) return null;
    // Model positional params as a JSON Schema tuple.
    const items = def.params.map((p) => p.schema ?? {});
    const minItems = def.params.filter((p) => p.required).length;
    const schema: JsonSchema = {
      type: "array",
      items,
      minItems,
      additionalItems: true,
    };
    const ajv = new AjvCtor({ strict: false, allErrors: true }) as {
      compile(s: JsonSchema): AjvValidateFn;
    };
    try {
      return ajv.compile(schema);
    } catch {
      return null;
    }
  }
}
