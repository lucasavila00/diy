// The state of each `Lazy` value, shared by `Lazy` and by the bag of `Capabilities.create`.
// Not exported from the package.
type Made = {
	readonly order: number;
	readonly value: unknown;
};

export type LazyState = {
	disposed: boolean;
	readonly made: Made[];
	readonly making: Promise<void>[];
};

// One counter for every lazy, so that a bag closes its values last made first.
let madeCount = 0;

const states = new WeakMap<object, LazyState>();

export function usedAfterDisposal(): Error {
	return new Error("Lazy value used after disposal");
}

export function newState(): LazyState {
	return { disposed: false, made: [], making: [] };
}

export function keep(state: LazyState, value: unknown): void {
	madeCount += 1;
	state.made.push({ order: madeCount, value });
}

async function keepWhenMade(state: LazyState, promise: Promise<unknown>): Promise<void> {
	try {
		keep(state, await promise);
	} catch {
		// The caller keeps the rejection; a rejection closes nothing.
	}
}

export function makeOnce<T>(state: LazyState, make: () => Promise<T>): Promise<T> {
	const promise = (async () => await make())();
	state.making.push(keepWhenMade(state, promise));
	return promise;
}

async function close(value: unknown): Promise<void> {
	if ((typeof value !== "object" && typeof value !== "function") || value == null) {
		return;
	}
	const closable: Partial<AsyncDisposable & Disposable> = value;
	const asyncDispose = closable[Symbol.asyncDispose];
	const dispose = closable[Symbol.dispose];
	if (typeof asyncDispose === "function") {
		await asyncDispose.call(value);
	} else if (typeof dispose === "function") {
		dispose.call(value);
	}
}

/**
 * Close the values of each lazy in `owned` that is not yet disposed, in one pass,
 * last made first. Used by `Lazy` values and by `Capabilities.create`.
 */
export async function disposeLazies(owned: Iterable<unknown>): Promise<void> {
	const open: LazyState[] = [];
	for (const service of owned) {
		const state = typeof service === "function" ? states.get(service) : undefined;
		if (state != null && !state.disposed) {
			state.disposed = true;
			open.push(state);
		}
	}
	await Promise.all(open.flatMap((state) => state.making));
	const made = open.flatMap((state) => state.made).sort((a, b) => b.order - a.order);
	const errors: unknown[] = [];
	for (const { value } of made) {
		try {
			await close(value);
		} catch (error) {
			errors.push(error);
		}
	}
	const [first] = errors;
	if (errors.length === 1) {
		throw first;
	}
	if (errors.length > 1) {
		throw new AggregateError(errors, "Many lazy values failed to close");
	}
}

export function register<Fn extends (...args: never[]) => unknown>(
	state: LazyState,
	fn: Fn,
): Fn & AsyncDisposable {
	const lazy = Object.assign(fn, {
		[Symbol.asyncDispose]: () => disposeLazies([lazy]),
	});
	states.set(lazy, state);
	return lazy;
}
