/* eslint-disable @n8n/community-nodes/no-restricted-imports, @n8n/community-nodes/require-node-api-error -- test-only harness, never built or published */
import { existsSync, readFileSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
	IBinaryData,
	IDataObject,
	IExecuteFunctions,
	IHttpRequestOptions,
	ILoadOptionsFunctions,
	INodeExecutionData,
	INodeProperties,
	INodeType,
	IPollFunctions,
} from 'n8n-workflow';

const BASE_URL = 'https://cloud.example.com';
const USERNAME = 'admin';
const APP_PASSWORD = 'test-app-password';

const REPLIES_ROOT = fileURLToPath(new URL('../../../test/fixtures/replies/', import.meta.url));

export type FakeReply = unknown | Error;

export interface HarnessInput {
	items: Array<{
		params: Record<string, unknown>;
		binary?: Record<string, IBinaryData>;
	}>;
	replies: FakeReply[];
	staticData?: IDataObject;
	mode?: 'manual' | 'trigger';
	continueOnFail?: boolean;
}

export interface RecordedRequest {
	credentialName: string;
	method: string;
	url: string;
	headers: Record<string, unknown> | undefined;
	body: unknown;
	options: IHttpRequestOptions;
}

export interface RecordedBinaryCall {
	fileName?: string;
	mimeType?: string;
	buffer: Buffer;
}

interface QueueState {
	next: number;
	violations: Error[];
}

/** Remembered as well as thrown: a node with `continueOnFail` would swallow the throw. */
function violation(state: QueueState, message: string): Error {
	const error = new Error(message);
	state.violations.push(error);
	return error;
}

function createRequestHandler(
	replies: FakeReply[],
	requests: RecordedRequest[],
	state: QueueState,
) {
	return async function httpRequestWithAuthentication(
		this: unknown,
		credentialName: string,
		options: IHttpRequestOptions,
	): Promise<unknown> {
		if (state.next >= replies.length) {
			throw violation(
				state,
				`Unexpected HTTP request ${String(options.method)} ${String(options.url)}: ` +
					`no queued reply left (queued ${replies.length}).`,
			);
		}
		const reply = replies[state.next++];
		requests.push({
			credentialName,
			method: String(options.method),
			url: String(options.url),
			headers: options.headers as Record<string, unknown> | undefined,
			body: options.body,
			options,
		});
		if (reply instanceof Error) {
			throw reply;
		}
		return reply;
	};
}

function assertStrictRun(replies: FakeReply[], state: QueueState): void {
	if (state.violations.length > 0) {
		throw state.violations[0];
	}
	if (state.next < replies.length) {
		throw new Error(`Unconsumed HTTP replies: queued ${replies.length}, used ${state.next}.`);
	}
}

/** `displayOptions` gating, on `resource` and `operation` only: tests may set other hidden params. */
function isShown(property: INodeProperties, params: Record<string, unknown>): boolean {
	return ['resource', 'operation'].every((key) => {
		const allowed: unknown[] | undefined = property.displayOptions?.show?.[key];
		return !allowed || allowed.includes(params[key]);
	});
}

function isStaticOption(property: INodeProperties, value: unknown): boolean {
	if (property.type !== 'options' || property.typeOptions?.loadOptionsMethod) return true;
	return (property.options ?? []).some((option) => 'value' in option && option.value === value);
}

/**
 * Test params are hand-written, so tie them to the node description: renaming a property or an
 * option value breaks the node in n8n and has to break its tests too.
 */
function assertDeclaredParams(node: INodeType, params: Record<string, unknown>): void {
	const properties = node.description?.properties;
	if (!properties) return;
	for (const [name, value] of Object.entries(params)) {
		const shown = properties.filter(
			(property) => property.name === name && isShown(property, params),
		);
		if (shown.length === 0) {
			throw new Error(`Parameter "${name}" is not declared for this resource and operation`);
		}
		if (!shown.some((property) => isStaticOption(property, value))) {
			throw new Error(`Parameter "${name}" has no option "${String(value)}"`);
		}
		if (shown[0].type === 'collection') {
			const declared = (shown[0].options ?? []).map((option) => option.name);
			for (const field of Object.keys(value as Record<string, unknown>)) {
				if (!declared.includes(field)) {
					throw new Error(`Collection "${name}" declares no field "${field}"`);
				}
			}
		}
	}
}

/** A node that rewraps or scrubs a harness violation must not hide it from the test. */
async function runStrict<Result>(
	replies: FakeReply[],
	state: QueueState,
	run: () => Promise<Result>,
): Promise<Result> {
	let result: Result;
	try {
		result = await run();
	} catch (error) {
		throw state.violations[0] ?? error;
	}
	assertStrictRun(replies, state);
	return result;
}

function nodeMetadata(node: INodeType) {
	const name = node.description?.name ?? 'testNode';
	return {
		name,
		type: name,
		typeVersion: 1,
		position: [0, 0],
		parameters: {},
	};
}

function createHelpers(
	replies: FakeReply[],
	requests: RecordedRequest[],
	binaryCalls: RecordedBinaryCall[],
	state: QueueState,
	input: HarnessInput,
) {
	const httpRequestWithAuthentication = createRequestHandler(replies, requests, state);

	return {
		httpRequestWithAuthentication,
		prepareBinaryData: async (
			buffer: Buffer | string,
			fileName?: string,
			mimeType?: string,
		): Promise<IBinaryData> => {
			const binary = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
			binaryCalls.push({ fileName, mimeType, buffer: binary });
			return {
				data: binary.toString('base64'),
				fileName,
				mimeType: mimeType ?? 'application/octet-stream',
				fileSize: String(binary.length),
				bytes: binary.length,
			};
		},
		getBinaryDataBuffer: async (itemIndex: number, propertyName: string): Promise<Buffer> => {
			const item = input.items[itemIndex];
			if (!item) {
				throw new Error(`Item index out of range: ${itemIndex}`);
			}
			const binary = item.binary?.[propertyName];
			if (!binary) {
				throw new Error(`Item ${itemIndex} has no binary property "${propertyName}"`);
			}
			return Buffer.from(binary.data, 'base64');
		},
		returnJsonArray: (items: IDataObject[] | IDataObject): INodeExecutionData[] => {
			const list = Array.isArray(items) ? items : [items];
			return list.map((item) =>
				item.json ? { ...item, json: item.json as IDataObject } : { json: item },
			);
		},
	};
}

function unwrapExtractedValue(value: unknown, options: unknown): unknown {
	if (
		options &&
		typeof options === 'object' &&
		'extractValue' in options &&
		(options as { extractValue?: unknown }).extractValue
	) {
		if (value && typeof value === 'object' && 'value' in value) {
			return (value as { value: unknown }).value;
		}
	}
	return value;
}

function createExecuteContext(
	node: INodeType,
	input: HarnessInput,
	requests: RecordedRequest[],
	binaryCalls: RecordedBinaryCall[],
	state: QueueState,
) {
	const helpers = createHelpers(input.replies, requests, binaryCalls, state, input);

	function getNodeParameter(
		name: string,
		itemIndex: number,
		defaultValue?: unknown,
		options?: unknown,
	): unknown {
		const item = input.items[itemIndex];
		if (!item) {
			throw new Error(`Item index out of range: ${itemIndex}`);
		}
		if (!(name in item.params)) {
			if (name === 'authentication') {
				return defaultValue ?? 'basicAuth';
			}
			if (arguments.length >= 3) {
				return defaultValue;
			}
			throw violation(state, `Unknown parameter "${name}" for item ${itemIndex}`);
		}
		return unwrapExtractedValue(item.params[name], options);
	}

	return {
		getInputData: (): INodeExecutionData[] =>
			input.items.map((item) => ({
				json: {},
				...(item.binary ? { binary: item.binary } : {}),
			})),
		getNodeParameter,
		getCredentials: async () => ({
			baseUrl: BASE_URL,
			username: USERNAME,
			appPassword: APP_PASSWORD,
		}),
		continueOnFail: () => Boolean(input.continueOnFail),
		getNode: () => nodeMetadata(node),
		helpers,
	};
}

function createPollContext(
	node: INodeType,
	input: HarnessInput,
	requests: RecordedRequest[],
	binaryCalls: RecordedBinaryCall[],
	state: QueueState,
) {
	const helpers = createHelpers(input.replies, requests, binaryCalls, state, input);
	const staticData = input.staticData ?? {};
	const params = input.items[0]?.params ?? {};

	function getNodeParameter(name: string, fallback?: unknown, options?: unknown): unknown {
		if (name in params) {
			return unwrapExtractedValue(params[name], options);
		}
		if (name === 'authentication') {
			return 'basicAuth';
		}
		if (fallback !== undefined) {
			return fallback;
		}
		throw violation(state, `Unknown parameter "${name}" for poll`);
	}

	return {
		getMode: () => input.mode ?? 'trigger',
		getNodeParameter,
		getCredentials: async () => ({
			baseUrl: BASE_URL,
			username: USERNAME,
			appPassword: APP_PASSWORD,
		}),
		getWorkflowStaticData: () => staticData,
		getNode: () => nodeMetadata(node),
		helpers,
		logger: { debug: () => {} },
	};
}

export async function runExecute(
	node: INodeType,
	input: HarnessInput,
): Promise<{
	output: INodeExecutionData[][];
	requests: RecordedRequest[];
	binaryCalls: RecordedBinaryCall[];
}> {
	if (typeof node.execute !== 'function') {
		throw new Error('Node has no execute method');
	}
	const { execute } = node;
	input.items.forEach((item) => assertDeclaredParams(node, item.params));
	const requests: RecordedRequest[] = [];
	const binaryCalls: RecordedBinaryCall[] = [];
	const state: QueueState = { next: 0, violations: [] };
	const context = createExecuteContext(node, input, requests, binaryCalls, state);
	const output = await runStrict(input.replies, state, async () =>
		execute.call(context as unknown as IExecuteFunctions),
	);
	return { output, requests, binaryCalls };
}

export async function runPoll(
	node: INodeType,
	input: HarnessInput,
): Promise<{
	output: INodeExecutionData[][] | null;
	requests: RecordedRequest[];
	staticData: IDataObject;
}> {
	if (typeof node.poll !== 'function') {
		throw new Error('Node has no poll method');
	}
	const { poll } = node;
	input.items.forEach((item) => assertDeclaredParams(node, item.params));
	const requests: RecordedRequest[] = [];
	const binaryCalls: RecordedBinaryCall[] = [];
	const state: QueueState = { next: 0, violations: [] };
	const context = createPollContext(node, input, requests, binaryCalls, state);
	const output = await runStrict(input.replies, state, async () =>
		poll.call(context as unknown as IPollFunctions),
	);
	return { output, requests, staticData: input.staticData ?? context.getWorkflowStaticData() };
}

export async function runListSearch<Result>(
	fn: (this: ILoadOptionsFunctions, filter?: string, paginationToken?: string) => Promise<Result>,
	input: {
		replies: FakeReply[];
		currentParams?: Record<string, unknown>;
		credentials?: Record<string, unknown>;
		paginationToken?: string;
	},
): Promise<{ result: Result; requests: RecordedRequest[] }> {
	const requests: RecordedRequest[] = [];
	const binaryCalls: RecordedBinaryCall[] = [];
	const state: QueueState = { next: 0, violations: [] };
	const currentParams = input.currentParams ?? {};
	const helpers = createHelpers(input.replies, requests, binaryCalls, state, {
		items: [],
		replies: input.replies,
	});

	function getNodeParameter(name: string): unknown {
		if (name in currentParams) {
			return currentParams[name];
		}
		if (name === 'authentication') {
			return 'basicAuth';
		}
		throw violation(state, `Unknown parameter "${name}" in listSearch`);
	}

	const context = {
		getNodeParameter,
		getCurrentNodeParameter: (name: string, fallback?: unknown) =>
			name in currentParams ? currentParams[name] : fallback,
		getCredentials: async () =>
			input.credentials ?? {
				baseUrl: BASE_URL,
				username: USERNAME,
				appPassword: APP_PASSWORD,
			},
		getNode: () => ({
			name: 'listSearch',
			type: 'listSearch',
			typeVersion: 1,
			position: [0, 0],
			parameters: {},
		}),
		helpers,
	};

	const result = await runStrict(input.replies, state, async () =>
		fn.call(context as unknown as ILoadOptionsFunctions, undefined, input.paginationToken),
	);
	return { result, requests };
}

function fixturePath(app: 'deck' | 'news' | 'files' | 'calendar', name: string): string {
	const dir = resolve(REPLIES_ROOT, app);
	const exact = resolve(dir, name);
	if (existsSync(exact)) {
		return exact;
	}
	for (const extension of ['json', 'xml', 'ics', 'bin']) {
		const candidate = resolve(dir, `${name}.${extension}`);
		if (existsSync(candidate)) {
			return candidate;
		}
	}
	throw new Error(`Reply fixture not found: ${app}/${name}`);
}

function stripFixtureHeader(raw: Buffer, path: string): Buffer {
	let offset = 0;
	while (offset < raw.length) {
		const newline = raw.indexOf(0x0a, offset);
		if (newline === -1) {
			throw new Error(`Fixture ${path} has no header terminator`);
		}
		const line = raw.subarray(offset, newline).toString('utf8');
		offset = newline + 1;
		if (line === '# ---') {
			return raw.subarray(offset);
		}
	}
	throw new Error(`Fixture ${path} has no header terminator`);
}

export function loadReply(app: 'deck' | 'news' | 'files' | 'calendar', name: string): unknown {
	const path = fixturePath(app, name);
	const body = stripFixtureHeader(readFileSync(path), path);
	const extension = extname(path).toLowerCase();
	if (extension === '.bin') {
		return Buffer.from(body);
	}
	const text = body.toString('utf8');
	if (extension === '.json') {
		if (!text.trim()) {
			return '';
		}
		try {
			return JSON.parse(text) as unknown;
		} catch (error) {
			throw new Error(`Fixture ${path} is not valid JSON: ${String(error)}`);
		}
	}
	if (extension === '.xml' || extension === '.ics') {
		return text;
	}
	throw new Error(`Unsupported fixture extension: ${extension}`);
}
