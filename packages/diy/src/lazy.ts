import { keep, makeOnce, newState, register, usedAfterDisposal } from "./disposal.ts";

function lazyAsync<T>(make: () => Promise<T>): (() => Promise<T>) & AsyncDisposable {
	const state = newState();
	let promise: Promise<T> | undefined;
	return register(state, () => {
		if (state.disposed) {
			return Promise.reject(usedAfterDisposal());
		}
		promise ??= makeOnce(state, make);
		return promise;
	});
}

function lazyKeyed<Key extends PropertyKey, T>(
	make: (key: Key) => Promise<T>,
): ((key: Key) => Promise<T>) & AsyncDisposable {
	const state = newState();
	const promises = new Map<Key, Promise<T>>();
	return register(state, (key: Key) => {
		if (state.disposed) {
			return Promise.reject(usedAfterDisposal());
		}
		let promise = promises.get(key);
		if (promise == null) {
			promise = makeOnce(state, () => make(key));
			promises.set(key, promise);
		}
		return promise;
	});
}

function lazySync<T>(make: () => T): (() => T) & AsyncDisposable {
	const state = newState();
	let result:
		| { readonly ok: true; readonly value: T }
		| { readonly ok: false; readonly error: unknown }
		| undefined;
	return register(state, () => {
		if (state.disposed) {
			throw usedAfterDisposal();
		}
		if (result == null) {
			try {
				const value = make();
				result = { ok: true, value };
				keep(state, value);
			} catch (error) {
				result = { ok: false, error };
			}
		}
		if (!result.ok) {
			throw result.error;
		}
		return result.value;
	});
}

/**
 * Make an expensive service on its first call, and close it with `await using`.
 *
 * A lazy value is a plain function, so it is a service like any other:
 * `Capability<"getEngine", () => Promise<Engine>>`.
 *
 * @example
 * ```ts
 * import { Capabilities, Lazy } from "@beff/diy";
 *
 * await using capabilities = Capabilities.create<EngineCapability>({
 * 	getEngine: Lazy.async(() => loadEngine()),
 * });
 * ```
 */
export const Lazy = {
	/**
	 * Run `make` on the first call; each call gives the same promise. A rejection is
	 * kept: later calls give the same rejection and do not run `make` again.
	 */
	async: lazyAsync,
	/**
	 * Like `async`, with one promise for each key (a `string`, a `number` or a `symbol`).
	 */
	keyed: lazyKeyed,
	/**
	 * Run `make` on the first call; each call gives the same value, or throws the same error.
	 */
	sync: lazySync,
};
