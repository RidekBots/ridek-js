import type { ApiTransport } from '../core/api.js';
import type { Meta } from '../core/meta.js';
import type { CallOptions } from '../core/options.js';
import { encodeRequest } from '../core/transport.js';
import { continueSchema, outcomeSchema } from './contract.gen.js';
import type { Continue, Outcome } from './contract.gen.js';

/**
 * A session on a page. `outcome` and `meta` are the latest call's, which `continue` replaces. Make one call
 * at a time: the API answers a call that races another on the same session with `session_conflict`.
 */
export class Session {
	readonly id: string;

	private latestOutcome: Outcome;
	private latestMeta: Meta;
	private readonly api: ApiTransport;

	constructor(api: ApiTransport, outcome: Outcome, meta: Meta) {
		this.api = api;
		this.id = outcome.session.id;
		this.latestOutcome = outcome;
		this.latestMeta = meta;
	}

	/** The latest call's outcome. */
	get outcome(): Outcome {
		return this.latestOutcome;
	}

	/** What the latest call's answer headers said. */
	get meta(): Meta {
		return this.latestMeta;
	}

	/**
	 * Applies what happened on the page since the last call, and returns the new outcome. With a `request`, the
	 * outcome holds that request ready to send, and the call costs one unit. It is never retried.
	 */
	async continue(request: Continue = {}, options: CallOptions = {}): Promise<Outcome> {
		const answered = await this.api.send(outcomeSchema, {
			...options,
			method: 'POST',
			path: `${this.path()}/requests`,
			body: encodeRequest(continueSchema, request),
			isRetryable: false,
		});

		this.latestOutcome = answered.data;
		this.latestMeta = answered.meta;

		return answered.data;
	}

	/** Ends the session. A session also ends on its own after 30 minutes without a call. It is free, and retried. */
	async end(options: CallOptions = {}): Promise<void> {
		this.latestMeta = await this.api.sendEmpty({
			...options,
			method: 'DELETE',
			path: this.path(),
			isRetryable: true,
		});
	}

	private path(): string {
		return `/v1/sessions/${encodeURIComponent(this.id)}`;
	}
}
