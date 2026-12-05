import type { z } from 'zod';

import { ApiTransport } from '../core/api.js';
import type { Meta } from '../core/meta.js';
import type { ApiOptions, CallOptions } from '../core/options.js';
import { encodeRequest } from '../core/transport.js';
import type { Transport } from '../core/transport.js';
import {
	deviceIdentitySchema,
	getDeviceSchema,
	inspectLoaderSchema,
	loaderSchema,
	outcomeSchema,
	profileListSchema,
	startSessionSchema,
} from './contract.gen.js';
import type { DeviceIdentity, GetDevice, InspectLoader, Loader, ProfileList, StartSession } from './contract.gen.js';
import { Session } from './session.js';

/** Where the SSX API answers. */
export const DEFAULT_BASE_URL = 'https://api.ssx.but.sh';

/** The device a session with the asked choices runs on, who it presents itself as, and what the answer's headers say. */
export type DeviceResult = DeviceIdentity & {
	meta: Meta;
};

/** Every device choice a session may make, and what the answer's headers say. */
export type ProfileListResult = ProfileList & {
	meta: Meta;
};

/** What a loader names, whether sessions on it start at once, and what the answer's headers say. */
export type LoaderResult = Loader & {
	meta: Meta;
};

/** A device's choices as getDevice sends them. */
type DeviceChoices = z.output<typeof getDeviceSchema>;

/** The SSX API, as `ridek.ssx`. */
export class Ssx {
	private readonly api: ApiTransport;

	constructor(transport: Transport, options: ApiOptions = {}) {
		this.api = new ApiTransport(transport, DEFAULT_BASE_URL, options);
	}

	/**
	 * Returns the device a session with these choices runs on, so the client can load the page as it before the
	 * session starts. With a `seed`, it is the device that seed gives; without one, the server draws a seed, which
	 * `result.device.seed` carries. Pass its `device` to `startSession`. It is free, and retried.
	 */
	async getDevice(request: GetDevice = {}, options: CallOptions = {}): Promise<DeviceResult> {
		const choices = encodeRequest(getDeviceSchema, request);

		const answered = await this.api.send(deviceIdentitySchema, {
			...options,
			method: 'GET',
			path: devicePath(choices.seed),
			query: deviceQuery(choices),
			isRetryable: true,
		});

		return {
			...answered.data,
			meta: answered.meta,
		};
	}

	/**
	 * Returns the device choices a session may make: every profile offered, with its kind and the regions it
	 * serves, and the kinds and regions of them all. It is free, and retried.
	 */
	async listProfiles(options: CallOptions = {}): Promise<ProfileListResult> {
		const answered = await this.api.send(profileListSchema, {
			...options,
			method: 'GET',
			path: '/v1/profiles',
			isRetryable: true,
		});

		return {
			...answered.data,
			meta: answered.meta,
		};
	}

	/**
	 * Starts a session on a page. With a `request`, the answer holds that request ready to send, at
	 * `session.outcome.request.ready`, and costs one unit, so the call is never retried; without one, it only
	 * loads the page, is free, and is retried.
	 */
	async startSession(request: StartSession, options: CallOptions = {}): Promise<Session> {
		const answered = await this.api.send(outcomeSchema, {
			...options,
			method: 'POST',
			path: '/v1/sessions',
			body: encodeRequest(startSessionSchema, request),
			isRetryable: request.request === undefined,
		});

		return new Session(this.api, answered.data, answered.meta);
	}

	/** Tells whether sessions on a loader start at once, without starting one. It is free, and retried. */
	async inspectLoader(request: InspectLoader, options: CallOptions = {}): Promise<LoaderResult> {
		const answered = await this.api.send(loaderSchema, {
			...options,
			method: 'POST',
			path: '/v1/loaders',
			body: encodeRequest(inspectLoaderSchema, request),
			isRetryable: true,
		});

		return {
			...answered.data,
			meta: answered.meta,
		};
	}
}

// the path getDevice calls: the device a seed gives, or, without a seed, a device whose seed the server draws.
function devicePath(seed: string | undefined): string {
	return seed === undefined ? '/v1/devices' : `/v1/devices/${seed}`;
}

// writes a device's choices as the query getDevice sends.
function deviceQuery(choices: DeviceChoices): URLSearchParams {
	const query = new URLSearchParams();

	const named = {
		profile: choices.profile,
		kind: choices.kind,
		region: choices.region,
		guestLocation: choices.guestLocation,
	};

	for (const [name, choice] of Object.entries(named)) {
		if (choice) {
			query.set(name, choice);
		}
	}

	if (choices.allowModeled) {
		query.set('allowModeled', 'true');
	}

	return query;
}
