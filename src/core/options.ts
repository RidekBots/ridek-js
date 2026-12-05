/** How the client calls the APIs. */
export type TransportOptions = {
	/** The API key every call is made with; read from `RIDEK_API_KEY` when left out. */
	apiKey?: string;

	/** The fetch every call is sent with; the global fetch by default. */
	fetch?: typeof fetch;

	/** The longest one try of a call may take, from sending it to reading its answer. Default: 60000. */
	timeoutMs?: number;

	/** How many times a call that may be retried is tried again; 0 turns retries off. Default: 2. */
	maxRetries?: number;
};

/** How one API is called. */
export type ApiOptions = {
	/** Where the API answers, when not at its default address. */
	baseUrl?: string;
};

/** What every call also takes. */
export type CallOptions = {
	/** Cancels the call, its retries included. */
	signal?: AbortSignal;
};
