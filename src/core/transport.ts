import { z } from 'zod';

import { errorBodySchema } from '../contract.gen.js';
import { RidekError } from './error.js';
import { metaOf, retryAfterMsOf } from './meta.js';
import type { Meta } from './meta.js';
import type { CallOptions, TransportOptions } from './options.js';

// the environment variable that holds the API key when the options give none.
const apiKeyVariable = 'RIDEK_API_KEY';

const defaultTimeoutMs = 60_000;
const defaultMaxRetries = 2;

// the longest Retry-After a retry waits; a call told to wait longer fails with its RidekError.
const maxRetryAfterMs = 60_000;

// bound the wait before retrying a call that could not be sent.
const firstBackoffMs = 500;
const maxBackoffMs = 8000;

// the codes Node's fetch gives a connection that could not be opened, so nothing of the call was sent.
const unsentCodes = new Set([
	'ECONNREFUSED',
	'ENOTFOUND',
	'EAI_AGAIN',
	'ENETUNREACH',
	'EHOSTUNREACH',
	'UND_ERR_CONNECT_TIMEOUT',
]);

const codedCauseSchema = z.object({
	code: z.string(),
});

/** One API call to make: `baseUrl` is where the API answers, and `path` the call's path under it. */
export type Call = CallOptions & {
	baseUrl: string;
	method: 'GET' | 'POST' | 'DELETE';
	path: string;
	query?: URLSearchParams;

	/** Sent as the call's JSON body; undefined sends none. */
	body?: unknown;

	/** Whether the call may be tried again: only a call that changes nothing noticeable twice and cannot be charged. */
	isRetryable: boolean;
};

/** A successful answer, its body read. */
export type Answered<Data> = {
	data: Data;
	meta: Meta;
};

/** One try's answer, its body as text. */
type Answer = {
	status: number;
	headers: Headers;
	text: string;
	meta: Meta;
};

/** Sends calls to the APIs: their key, deadlines, retries, and answers. */
export class Transport {
	private readonly apiKey: string;
	private readonly fetch: typeof fetch;
	private readonly timeoutMs: number;
	private readonly maxRetries: number;

	constructor(options: TransportOptions) {
		this.apiKey = apiKeyOf(options);
		this.fetch = options.fetch ?? globalThis.fetch.bind(globalThis);
		this.timeoutMs = options.timeoutMs ?? defaultTimeoutMs;
		this.maxRetries = Math.max(options.maxRetries ?? defaultMaxRetries, 0);
	}

	/** Makes the call and reads its answer's body with schema. */
	async send<Schema extends z.ZodType>(schema: Schema, call: Call): Promise<Answered<z.output<Schema>>> {
		const answer = await this.call(call);
		const parsed = schema.safeParse(parseJson(answer.text));

		if (!parsed.success) {
			throw new RidekError({
				kind: 'response',
				message: `the answer to ${call.method} ${call.path} could not be read`,
				status: answer.status,
				requestId: answer.meta.requestId,
				cause: parsed.error,
			});
		}

		return {
			data: parsed.data,
			meta: answer.meta,
		};
	}

	/** Makes a call whose answer has no body. */
	async sendEmpty(call: Call): Promise<Meta> {
		const answer = await this.call(call);

		return answer.meta;
	}

	// makes the call, retrying it as its retry policy allows, and returns its successful answer.
	private async call(call: Call): Promise<Answer> {
		const body = call.body === undefined ? undefined : JSON.stringify(call.body);

		for (let retry = 0; ; retry += 1) {
			try {
				return await this.try(call, body);
			} catch (error) {
				const waitMs = this.retryWaitMs(call, retry, error);

				if (waitMs === undefined) {
					throw error;
				}

				await sleep(waitMs, call.signal);
			}
		}
	}

	// sends the call once, within the client's timeout. An answer that is not a success throws its RidekError.
	private async try(call: Call, body: string | undefined): Promise<Answer> {
		call.signal?.throwIfAborted();

		const deadline = AbortSignal.timeout(this.timeoutMs);
		const signal = call.signal ? AbortSignal.any([call.signal, deadline]) : deadline;

		try {
			const response = await this.fetch(this.urlOf(call), {
				method: call.method,
				headers: this.headersOf(body),
				body,
				signal,
			});

			const answer = {
				status: response.status,
				headers: response.headers,
				text: await response.text(),
				meta: metaOf(response.headers),
			};

			if (!response.ok) {
				throw errorOf(answer);
			}

			return answer;
		} catch (error) {
			throw failureOf(call, error, deadline);
		}
	}

	private urlOf(call: Call): string {
		const query = call.query?.size ? `?${call.query.toString()}` : '';

		return `${call.baseUrl}${call.path}${query}`;
	}

	private headersOf(body: string | undefined): Headers {
		const headers = new Headers({
			Authorization: `Bearer ${this.apiKey}`,
			Accept: 'application/json',
		});

		if (body !== undefined) {
			headers.set('Content-Type', 'application/json');
		}

		return headers;
	}

	// how long to wait before trying a failed call again, or undefined when it is not: a call that may be retried,
	// while retries are left, refused with 429 or 503 and a Retry-After of at most maxRetryAfterMs, or never sent.
	private retryWaitMs(call: Call, retry: number, error: unknown): number | undefined {
		if (!call.isRetryable || retry >= this.maxRetries || !(error instanceof RidekError)) {
			return undefined;
		}

		if (error.kind === 'connection' && isUnsent(error.cause)) {
			return backoffMs(retry);
		}

		const isBusy = error.status === 429 || error.status === 503;
		const waitMs = error.retryAfterMs;

		if (error.kind !== 'api' || !isBusy || waitMs === undefined || waitMs > maxRetryAfterMs) {
			return undefined;
		}

		return waitMs;
	}
}

/**
 * Writes a request as its call sends it, with its schema. A request the schema refuses throws an `RidekError` of
 * kind `request`, and nothing is sent.
 */
export function encodeRequest<Schema extends z.ZodType>(schema: Schema, request: z.input<Schema>): z.output<Schema> {
	const parsed = schema.safeParse(request);

	if (!parsed.success) {
		throw new RidekError({
			kind: 'request',
			message: `the request is invalid: ${z.prettifyError(parsed.error)}`,
			cause: parsed.error,
		});
	}

	return parsed.data;
}

// the API key of the options, or of the environment where there is one; a client without a key is a mistake.
function apiKeyOf(options: TransportOptions): string {
	const environment = typeof process === 'undefined' ? undefined : process.env[apiKeyVariable];
	const apiKey = options.apiKey ?? environment;

	if (!apiKey) {
		throw new Error(`an API key is required: pass apiKey or set ${apiKeyVariable}`);
	}

	return apiKey;
}

// reads an error answer: its body, when it is the API's error body, and its request ID and Retry-After.
function errorOf(answer: Answer): RidekError {
	const body = errorBodySchema.safeParse(parseJson(answer.text));

	return new RidekError({
		kind: 'api',
		message: body.success ? body.data.error : `the API answered ${answer.status}`,
		status: answer.status,
		code: body.success ? body.data.code : undefined,
		requestId: answer.meta.requestId,
		retryAfterMs: retryAfterMsOf(answer.headers),
	});
}

// turns a try's failure into what the call throws: its own cancellation as it is, and anything else as an RidekError.
function failureOf(call: Call, error: unknown, deadline: AbortSignal): unknown {
	if (error instanceof RidekError || call.signal?.aborted) {
		return error;
	}

	if (deadline.aborted) {
		return new RidekError({
			kind: 'timeout',
			message: `${call.method} ${call.path} timed out`,
			cause: error,
		});
	}

	return new RidekError({
		kind: 'connection',
		message: `${call.method} ${call.path} got no answer`,
		cause: error,
	});
}

// reports whether a fetch failed before any of the call was sent: its connection could not be opened.
function isUnsent(error: unknown): boolean {
	if (!(error instanceof Error)) {
		return false;
	}

	const cause = codedCauseSchema.safeParse(error.cause);

	return cause.success && unsentCodes.has(cause.data.code);
}

function parseJson(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		return undefined;
	}
}

// a random part of a ceiling that doubles with each retry.
function backoffMs(retry: number): number {
	const ceiling = Math.min(firstBackoffMs * 2 ** retry, maxBackoffMs);

	return ceiling / 2 + Math.random() * (ceiling / 2);
}

// waits for waitMs, or until signal aborts, which throws its reason.
async function sleep(waitMs: number, signal: AbortSignal | undefined): Promise<void> {
	signal?.throwIfAborted();

	await new Promise<void>(resolve => {
		const abort = () => {
			clearTimeout(timer);
			resolve();
		};

		const timer = setTimeout(() => {
			signal?.removeEventListener('abort', abort);
			resolve();
		}, waitMs);

		signal?.addEventListener('abort', abort, {
			once: true,
		});
	});

	signal?.throwIfAborted();
}
