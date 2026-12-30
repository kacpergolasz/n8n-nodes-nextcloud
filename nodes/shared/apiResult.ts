/**
 * Suite-wide helpers for API repository results.
 *
 * `Maybe<T>` is the declarative result of every API operation: a call either
 * succeeds with the parsed, schema-validated response or fails with an Error —
 * it never throws. `parseWith` validates a successful client response against
 * a zod schema; `parseEmpty` acknowledges writes whose reply body the node
 * discards (for example Deck card reorder, which answers with the reordered
 * cards).
 */
import { z } from 'zod';

export type Maybe<T> =
	| {
			success: true;
			response: T;
	  }
	| {
			success: false;
			error: Error;
	  };

/**
 * Bodies Nextcloud sends on writes whose reply the node discards. Any JSON
 * value counts as an acknowledgement: Deck card reorder answers with the list
 * of reordered cards, News v1-3 answers rename/move/delete/mark with `[]` or
 * `null`, and an OCS share DELETE carries `data: []` (verified live in
 * test/e2e/action-responses). A string body is not JSON (e.g. a proxy or login
 * page) and is not treated as success.
 */
const discardedReplySchema = z.union([
	z.undefined(),
	z.null(),
	z.boolean(),
	z.number(),
	z.array(z.unknown()),
	z.record(z.unknown()),
]);

const NOT_JSON_REPLY_ERROR =
	"Nextcloud's reply was not JSON, so it could not be read; the action may have been applied.";

export function parseWith<S extends z.ZodTypeAny>(
	result: Maybe<unknown>,
	schema: S,
): Maybe<z.output<S>> {
	if (!result.success) {
		return result;
	}
	try {
		const parsed: z.output<S> = schema.parse(result.response);
		return { success: true, response: parsed };
	} catch (error) {
		return { success: false, error: error instanceof Error ? error : new Error(String(error)) };
	}
}

export function parseEmpty(result: Maybe<unknown>): Maybe<null> {
	if (!result.success) {
		return result;
	}
	if (!discardedReplySchema.safeParse(result.response).success) {
		return { success: false, error: new Error(NOT_JSON_REPLY_ERROR) };
	}
	return { success: true, response: null };
}

/**
 * Unwrap a repository result at the resource layer. Repositories never throw;
 * resources throw the wrapped Error so node-level error handling applies.
 */
export function unwrapResult<T>(result: Maybe<T>): T {
	if (!result.success) {
		throw result.error;
	}
	return result.response;
}
