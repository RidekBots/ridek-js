import {
	HEADER_CREDITS_CHARGED,
	HEADER_CREDITS_REMAINING,
	HEADER_RATE_LIMIT,
	HEADER_RATE_LIMIT_POLICY,
	HEADER_REQUEST_ID,
	HEADER_RETRY_AFTER,
	POLICY_BURST_PARAMETER,
} from '../contract.gen.js';

/**
 * What an answer's headers say about the call: its request ID, what it cost, and where the key stands against
 * its limits. A number the answer does not give is zero.
 */
export type Meta = {
	requestId: string;
	credits: Credits;
	rateLimit: RateLimit;
};

/** What a call cost and what the account has left, in credits. */
export type Credits = {
	remaining: bigint;
	charged: bigint;
};

/**
 * What is left of the key's tightest limit: `limit` is its size, the burst of a request rate or the units of a
 * daily cap, `remaining` what is left of it, and `resetMs` how long until all of it is back.
 */
export type RateLimit = {
	limit: bigint;
	remaining: bigint;
	resetMs: number;
};

/** One item of a RateLimit field, `"name";key=value`. */
type LimitItem = {
	name: string;
	parameters: Map<string, string>;
};

export function metaOf(headers: Headers): Meta {
	return {
		requestId: headers.get(HEADER_REQUEST_ID) ?? '',
		credits: {
			remaining: integerOf(headers.get(HEADER_CREDITS_REMAINING)),
			charged: integerOf(headers.get(HEADER_CREDITS_CHARGED)),
		},
		rateLimit: rateLimitOf(headers),
	};
}

// reads the RateLimit header, "name";r=<left>;t=<seconds>, and the size of the limit it names from RateLimit-Policy.
function rateLimitOf(headers: Headers): RateLimit {
	const left = parseLimitItem(headers.get(HEADER_RATE_LIMIT) ?? '');

	if (left === undefined) {
		return {
			limit: 0n,
			remaining: 0n,
			resetMs: 0,
		};
	}

	const policy = (headers.get(HEADER_RATE_LIMIT_POLICY) ?? '')
		.split(',')
		.map(parseLimitItem)
		.find(item => item?.name === left.name);

	const size = policy?.parameters.get(POLICY_BURST_PARAMETER) ?? policy?.parameters.get('q');

	return {
		limit: integerOf(size),
		remaining: integerOf(left.parameters.get('r')),
		resetMs: Number(integerOf(left.parameters.get('t'))) * 1000,
	};
}

function parseLimitItem(item: string): LimitItem | undefined {
	const [quoted = '', ...parameters] = item.trim().split(';');

	if (quoted.length < 2 || !quoted.startsWith('"') || !quoted.endsWith('"')) {
		return undefined;
	}

	const pairs = parameters.map(parameter => {
		const [key = '', value = ''] = parameter.trim().split('=');

		return [key, value] as const;
	});

	return {
		name: quoted.slice(1, -1),
		parameters: new Map(pairs),
	};
}

/** Retry-After in milliseconds, or undefined when the answer does not say. */
export function retryAfterMsOf(headers: Headers): number | undefined {
	const seconds = integerOf(headers.get(HEADER_RETRY_AFTER));

	return seconds > 0n ? Number(seconds) * 1000 : undefined;
}

// reads a decimal integer; zero when text is not one.
function integerOf(text: string | null | undefined): bigint {
	const trimmed = text?.trim() ?? '';

	return /^-?\d+$/.test(trimmed) ? BigInt(trimmed) : 0n;
}
