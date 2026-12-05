import type { z } from 'zod';

import type { Meta } from './meta.js';
import type { ApiOptions } from './options.js';
import type { Answered, Call, Transport } from './transport.js';

/** A call to one API, which its `ApiTransport` makes at the API's address. */
export type ApiCall = Omit<Call, 'baseUrl'>;

/** Makes one API's calls through the shared transport, at the API's address. */
export class ApiTransport {
	private readonly transport: Transport;
	private readonly baseUrl: string;

	constructor(transport: Transport, defaultBaseUrl: string, options: ApiOptions = {}) {
		this.transport = transport;
		this.baseUrl = (options.baseUrl ?? defaultBaseUrl).replace(/\/+$/, '');
	}

	/** Makes the call and reads its answer's body with schema. */
	async send<Schema extends z.ZodType>(schema: Schema, call: ApiCall): Promise<Answered<z.output<Schema>>> {
		return await this.transport.send(schema, {
			...call,
			baseUrl: this.baseUrl,
		});
	}

	/** Makes a call whose answer has no body. */
	async sendEmpty(call: ApiCall): Promise<Meta> {
		return await this.transport.sendEmpty({
			...call,
			baseUrl: this.baseUrl,
		});
	}
}
