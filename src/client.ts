import type { ApiOptions, TransportOptions } from './core/options.js';
import { Transport } from './core/transport.js';
import { Ssx } from './ssx/client.js';

/** How the client calls the APIs: its key and settings, and where each API answers. */
export type RidekOptions = TransportOptions & {
	ssx?: ApiOptions;
};

/** Ridek's APIs, called with one API key. Create one and reuse it. */
export class Ridek {
	/** The SSX API: sessions on a page, and each request the page sends, ready to send. */
	readonly ssx: Ssx;

	constructor(options: RidekOptions = {}) {
		const transport = new Transport(options);

		this.ssx = new Ssx(transport, options.ssx);
	}
}
