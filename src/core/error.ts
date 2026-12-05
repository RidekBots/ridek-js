import type { Code } from '../contract.gen.js';

/**
 * Where a call failed: `request` is a request that was invalid, so nothing was sent, `api` an error answer,
 * `connection` a call that got no answer, `timeout` a try that ran past `timeoutMs`, and `response` an answer
 * that could not be read.
 */
export type RidekErrorKind = 'request' | 'api' | 'connection' | 'timeout' | 'response';

type RidekErrorOptions = {
	kind: RidekErrorKind;
	message: string;
	status?: number;
	code?: Code;
	requestId?: string;
	retryAfterMs?: number;
	cause?: unknown;
};

/**
 * Every failure of a call but its own cancellation. Match an error answer by its code, one every API shares or
 * the API's own: `error instanceof RidekError && error.code === Code.CREDITS_EXHAUSTED`, or
 * `error.code === ssx.Code.SESSION_NOT_FOUND`.
 */
export class RidekError extends Error {
	readonly kind: RidekErrorKind;

	/** The HTTP status of an error answer; 0 without an answer. */
	readonly status: number;

	/** The case of an error answer; undefined without the API's error body. */
	readonly code: Code | undefined;

	/** The call's request ID, to quote when asking about it. */
	readonly requestId: string | undefined;

	/** How long to wait before trying the call again, when the answer says. */
	readonly retryAfterMs: number | undefined;

	constructor(options: RidekErrorOptions) {
		super(options.message, {
			cause: options.cause,
		});

		this.name = 'RidekError';
		this.kind = options.kind;
		this.status = options.status ?? 0;
		this.code = options.code;
		this.requestId = options.requestId;
		this.retryAfterMs = options.retryAfterMs;
	}
}
