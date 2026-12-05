# ridek

The TypeScript client of Ridek's APIs. One client and one API key call every API; each API is a part of it, such as `ridek.ssx`. It uses the runtime's `fetch`, and checks every answer with Zod.

| API | Part        | Does                                                             |
| --- | ----------- | ---------------------------------------------------------------- |
| SSX | `ridek.ssx` | Starts sessions on a page and returns each request ready to send |

## Install

```sh
pnpm add ridek
```

It is an ES module for Node.js 22 or later, and any runtime with `fetch` and `AbortSignal.any`.

## SSX

### Quickstart

Make a client with your API key. Get a device, start a session on the page you loaded as it, send the request it makes ready, and end the session. The device's seed is drawn for you, and `device.device` carries it: pass it to `startSession` to run the session on that device.

```ts
import { Ridek } from 'ridek';

const ridek = new Ridek({
	apiKey: process.env.RIDEK_API_KEY,
});

const device = await ridek.ssx.getDevice({
	kind: 'mobile',
	region: 'US',
});

// Load the page with device.identity: its connection and headers.

const session = await ridek.ssx.startSession({
	device: device.device,
	loader,
	page: {
		url: pageUrl,
	},
	request: {
		method: 'POST',
		url: requestUrl,
	},
});

const ready = session.outcome.request?.ready;

// Wait ready.sendAfterMs, then send ready.fetch: its method, URL, and headers in order, with your body and cookies.

await session.end();
```

`ready.fetch.headers` is every header you set, in the browser's order when `ready.fetch.orderKnown`. `ready.fetch.headerOrder` names every field in that order, your connection's included. `ready.fetch.cookies` says whether to send your cookies for the URL.

### Profiles and regions

`listProfiles` lists the device choices a session may make: every profile, with its kind and the regions it serves, and the kinds and regions of them all.

```ts
const choices = await ridek.ssx.listProfiles();

for (const profile of choices.profiles) {
	console.log(`${profile.profile} is ${profile.kind}, in ${profile.regions.join(', ')}`);
}

console.log(choices.kinds, choices.regions);
```

A region is a two-letter country code, such as `US`. You may write it in either case: every call sends it in upper case, and refuses anything but two letters before sending. A region the chosen profile or kind does not serve fails with the code `not_supported`. `ssx.Kind.MOBILE` and `ssx.Kind.DESKTOP` are the kinds known to this version; the API may offer others, which `listProfiles` names, so an `ssx.Kind` is any string.

### Reproduce a device

The same seed and choices always give the same device. Give `getDevice` a seed, such as one a device carried earlier, to get that device again:

```ts
const again = await ridek.ssx.getDevice({
	seed: device.device.seed,
	kind: 'mobile',
	region: 'US',
});
```

Answers give a seed as a `bigint`, exact to all 64 bits. A request takes a `bigint`, or a safe integer from 1, such as `42`; every call sends it as a decimal string, and refuses any other number before sending. Store a seed as text with `seed.toString()`, and read it back with `BigInt(text)`. A session's own seed, `session.outcome.session.seed`, works the same way: send it as `startSession`'s `seed` to get the same headers again from the same device and actions.

### Continue a session

`continue` reports what happened on the page since the last call, such as the beacon's answer, and returns the next request ready to send. It also replaces `session.outcome` and `session.meta`.

```ts
const outcome = await session.continue({
	actions: [
		{
			type: 'beacon',
			status: 200,
			response: beaconAnswer,
		},
	],
	request: {
		method: 'POST',
		url: requestUrl,
	},
});

const next = outcome.request?.ready;
```

A session takes one call at a time. A call that races another on the same session fails with the code `session_conflict`.

### Inspect a loader

`inspectLoader` tells whether sessions on a loader start at once, without starting one.

```ts
const loader = await ridek.ssx.inspectLoader({
	loader: loaderText,
});

if (!loader.fetchesSeeded) {
	// Load loader.seededUrl and send it as startSession's seeded.
}
```

`loader.scriptToken` is the token the loader writes into `loader.seededUrl`.

## Errors

Every failure of a call but its own cancellation is a `RidekError` with its `kind`, `status`, `code`, `message`, `requestId`, and `retryAfterMs`. Match an error answer by its code: `Code` holds the codes every API shares, and each API's part its own, as `ssx.Code`.

```ts
import { Code, RidekError, ssx } from 'ridek';

try {
	await session.continue(request);
} catch (error) {
	if (error instanceof RidekError && error.code === Code.CREDITS_EXHAUSTED) {
		// Add credits.
	}

	if (error instanceof RidekError && error.code === ssx.Code.SESSION_NOT_FOUND) {
		// Start a new session.
	}

	throw error;
}
```

| `kind`       | The call                                    |
| ------------ | ------------------------------------------- |
| `request`    | Was not sent: its request is invalid        |
| `api`        | Was answered with an error; `code` names it |
| `connection` | Got no answer                               |
| `timeout`    | Ran past `timeoutMs` on one try             |
| `response`   | Got an answer that could not be read        |

`Code` holds the codes every API shares, from `INVALID_REQUEST` to `DAILY_CAP_REACHED`, and `ssx.Code` SSX's own: `SESSION_NOT_FOUND`, `SESSION_CONFLICT`, `NOT_SUPPORTED`, `SCRIPT_UNAVAILABLE`, and `PAGE_VERSION_PREPARING`. A call cancelled by its `signal` throws the signal's reason.

## Retries

A call is retried only when trying it again cannot change or charge anything twice:

- SSX, retried: `getDevice`, `listProfiles`, `inspectLoader`, `end`, and `startSession` without a `request`.
- SSX, never retried: `continue`, and `startSession` with a `request`, which may already have been charged.

A call that may be retried is tried again when it is answered `429` or `503` with a `Retry-After` of at most a minute, after that wait, and when its connection could not be opened, after a short backoff. Everything else fails at once. `maxRetries: 0` turns retries off.

## Options

```ts
import { Ridek } from 'ridek';

const ridek = new Ridek({
	apiKey,
	fetch: myFetch,
	timeoutMs: 30_000,
	maxRetries: 2,
	ssx: {
		baseUrl: 'https://api.ssx.but.sh',
	},
});
```

| Option        | Default                  | Does                                                     |
| ------------- | ------------------------ | -------------------------------------------------------- |
| `apiKey`      | `RIDEK_API_KEY`          | The API key every call is made with                      |
| `fetch`       | the global `fetch`       | The fetch every call is sent with                        |
| `timeoutMs`   | `60000`                  | Bounds each try of a call                                |
| `maxRetries`  | `2`                      | How many times a call that may be retried is tried again |
| `ssx.baseUrl` | `https://api.ssx.but.sh` | Where SSX answers                                        |

Every call takes a last argument, `{ signal }`, that cancels it, its retries included:

```ts
const device = await ridek.ssx.getDevice(
	{
		kind: 'mobile',
	},
	{
		signal: AbortSignal.timeout(10_000),
	}
);
```

## Credits and limits

Every result carries the answer's `meta`: in SSX, `result.meta` for `getDevice`, `listProfiles`, and `inspectLoader`, and `session.meta` for the latest call on a session.

```ts
const { meta } = session;

meta.requestId; // quote it when asking about a call
meta.credits.charged; // what the call cost, in credits, as a bigint
meta.credits.remaining; // what the account has left
meta.rateLimit.remaining; // what is left of the key's tightest limit
meta.rateLimit.resetMs; // until all of it is back
```

A number the answer does not give is zero. In SSX, a call that returns a request costs one unit; every other call is free.

## Generated types

The `contract.gen.ts` files hold the APIs' schemas, the types inferred from them, and their codes: `src/contract.gen.ts` what every API shares, and each API's folder its own. They are generated from the APIs' contracts; do not edit them.
