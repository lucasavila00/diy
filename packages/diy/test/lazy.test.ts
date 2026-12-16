import { describe, expect, test } from "vitest";

import { Capabilities } from "../src/capabilities.ts";
import type { Capability } from "../src/capabilities.ts";
import { Lazy } from "../src/lazy.ts";

type Closed = string[];

function asyncValue(closed: Closed, name: string): AsyncDisposable & { readonly name: string } {
	return {
		name,
		async [Symbol.asyncDispose]() {
			closed.push(name);
		},
	};
}

function syncValue(closed: Closed, name: string): Disposable & { readonly name: string } {
	return {
		name,
		[Symbol.dispose]() {
			closed.push(name);
		},
	};
}

function counting<Args extends unknown[], T>(
	make: (...args: Args) => T,
): { readonly calls: () => number; readonly make: (...args: Args) => T } {
	let calls = 0;
	return {
		calls: () => calls,
		make: (...args) => {
			calls += 1;
			return make(...args);
		},
	};
}

function ignore(): void {}

function deferred<T>(): { readonly promise: Promise<T>; readonly resolve: (value: T) => void } {
	let resolve: (value: T) => void = ignore;
	const promise = new Promise<T>((done) => {
		resolve = done;
	});
	return { promise, resolve };
}

describe("Lazy.async", () => {
	test("runs make once and gives the same promise", async () => {
		const counter = counting(async () => "value");
		const lazy = Lazy.async(counter.make);
		expect(counter.calls()).toBe(0);
		const first = lazy();
		const second = lazy();
		expect(second).toBe(first);
		expect(counter.calls()).toBe(1);
		expect(await first).toBe("value");
		expect(lazy()).toBe(first);
		expect(counter.calls()).toBe(1);
	});

	test("keeps a rejection and does not run make again", async () => {
		const counter = counting(async () => {
			throw new Error("load failed");
		});
		const lazy = Lazy.async(counter.make);
		const first = lazy();
		await expect(first).rejects.toThrow("load failed");
		expect(lazy()).toBe(first);
		expect(counter.calls()).toBe(1);
	});

	test("disposal closes the made value", async () => {
		const closed: Closed = [];
		const lazy = Lazy.async(async () => asyncValue(closed, "engine"));
		await lazy();
		await lazy[Symbol.asyncDispose]();
		expect(closed).toEqual(["engine"]);
	});

	test("disposal makes nothing", async () => {
		const counter = counting(async () => asyncValue([], "engine"));
		const lazy = Lazy.async(counter.make);
		await lazy[Symbol.asyncDispose]();
		expect(counter.calls()).toBe(0);
	});

	test("disposal closes nothing after a rejection and does not throw it", async () => {
		const lazy = Lazy.async(async () => {
			throw new Error("load failed");
		});
		await expect(lazy()).rejects.toThrow("load failed");
		await expect(lazy[Symbol.asyncDispose]()).resolves.toBeUndefined();
	});

	test("disposal waits for a pending make", async () => {
		const closed: Closed = [];
		const gate = deferred<void>();
		const lazy = Lazy.async(async () => {
			await gate.promise;
			return asyncValue(closed, "engine");
		});
		const value = lazy();
		const disposal = lazy[Symbol.asyncDispose]();
		gate.resolve();
		await disposal;
		expect((await value).name).toBe("engine");
		expect(closed).toEqual(["engine"]);
	});

	test("a call after disposal rejects, and a second disposal does nothing", async () => {
		const closed: Closed = [];
		const lazy = Lazy.async(async () => asyncValue(closed, "engine"));
		await lazy();
		await lazy[Symbol.asyncDispose]();
		await expect(lazy()).rejects.toThrow("Lazy value used after disposal");
		await lazy[Symbol.asyncDispose]();
		expect(closed).toEqual(["engine"]);
	});
});

describe("Lazy.keyed", () => {
	test("runs make once for each key", async () => {
		const counter = counting(async (key: string | number) => `value ${String(key)}`);
		const lazy = Lazy.keyed(counter.make);
		expect(lazy("a")).toBe(lazy("a"));
		expect(await lazy("a")).toBe("value a");
		expect(counter.calls()).toBe(1);
		expect(lazy(1)).not.toBe(lazy("1"));
		expect(counter.calls()).toBe(3);
	});

	test("disposal closes the value of each key, last made first", async () => {
		const closed: Closed = [];
		const lazy = Lazy.keyed(async (key: string) => asyncValue(closed, key));
		await lazy("a");
		await lazy("b");
		await lazy[Symbol.asyncDispose]();
		expect(closed).toEqual(["b", "a"]);
		await expect(lazy("a")).rejects.toThrow("Lazy value used after disposal");
	});
});

describe("Lazy.sync", () => {
	test("runs make once and gives the same value", () => {
		const counter = counting(() => ({ name: "value" }));
		const lazy = Lazy.sync(counter.make);
		expect(counter.calls()).toBe(0);
		expect(lazy()).toBe(lazy());
		expect(counter.calls()).toBe(1);
	});

	test("keeps a thrown error", () => {
		const error = new Error("load failed");
		const counter = counting((): string => {
			throw error;
		});
		const lazy = Lazy.sync(counter.make);
		expect(() => lazy()).toThrow(error);
		expect(() => lazy()).toThrow(error);
		expect(counter.calls()).toBe(1);
	});

	test("disposal closes a value that has only Symbol.dispose", async () => {
		const closed: Closed = [];
		const lazy = Lazy.sync(() => syncValue(closed, "table"));
		lazy();
		await lazy[Symbol.asyncDispose]();
		expect(closed).toEqual(["table"]);
		expect(() => lazy()).toThrow("Lazy value used after disposal");
	});
});

describe("disposal errors", () => {
	test("one throwing close does not stop the others, and its error is thrown", async () => {
		const closed: Closed = [];
		const error = new Error("close failed");
		const lazy = Lazy.keyed(async (key: string) =>
			key === "bad"
				? {
						async [Symbol.asyncDispose]() {
							throw error;
						},
					}
				: asyncValue(closed, key),
		);
		await lazy("a");
		await lazy("bad");
		await lazy("b");
		await expect(lazy[Symbol.asyncDispose]()).rejects.toBe(error);
		expect(closed).toEqual(["b", "a"]);
	});

	test("many close errors throw an AggregateError", async () => {
		const lazy = Lazy.keyed(async (key: string) => ({
			[Symbol.dispose]() {
				throw new Error(`close ${key} failed`);
			},
		}));
		await lazy("a");
		await lazy("b");
		let thrown: unknown;
		try {
			await lazy[Symbol.asyncDispose]();
		} catch (error) {
			thrown = error;
		}
		expect(thrown).toBeInstanceOf(AggregateError);
		expect(thrown instanceof AggregateError ? thrown.errors.map(String) : []).toEqual([
			"Error: close b failed",
			"Error: close a failed",
		]);
	});
});

type EngineCapability = Capability<"getEngine", () => Promise<{ readonly name: string }>>;
type G2pCapability = Capability<"getG2p", () => Promise<{ readonly name: string }>>;
type TableCapability = Capability<"table", Disposable & { readonly name: string }>;

describe("Capabilities.create", () => {
	test("closes only the made values, last made first, across lazies", async () => {
		const closed: Closed = [];
		const getEngine = Lazy.async(async () => asyncValue(closed, "engine"));
		const unused = counting(async () => asyncValue(closed, "unused"));
		{
			await using capabilities = Capabilities.create<
				EngineCapability | G2pCapability | Capability<"getUnused", () => Promise<unknown>>
			>({
				// The key order is the opposite of the order the values are made in.
				getG2p: Lazy.async(async () => {
					await getEngine();
					return asyncValue(closed, "g2p");
				}),
				getEngine,
				getUnused: Lazy.async(unused.make),
			});
			await capabilities.getG2p();
		}
		expect(closed).toEqual(["g2p", "engine"]);
		expect(unused.calls()).toBe(0);
		await expect(getEngine()).rejects.toThrow("Lazy value used after disposal");
	});

	test("gives a copy whose dispose key is not enumerable, and does not close other services", async () => {
		const closed: Closed = [];
		const table = syncValue(closed, "table");
		const services = { table };
		const capabilities = Capabilities.create<TableCapability>(services);
		expect(capabilities).not.toBe(services);
		expect(capabilities).toEqual(services);
		expect(Object.getOwnPropertySymbols({ ...capabilities })).toEqual([]);
		await capabilities[Symbol.asyncDispose]();
		expect(closed).toEqual([]);
	});

	test("a bag from override closes nothing; the first bag still owns its lazy", async () => {
		const closed: Closed = [];
		const loads = counting(async () => asyncValue(closed, "engine"));
		await using capabilities = Capabilities.create<EngineCapability>({
			getEngine: Lazy.async(loads.make),
		});
		const forTest = Capabilities.override(capabilities, {
			getEngine: async () => ({ name: "fake" }),
		});
		expect((await forTest.getEngine()).name).toBe("fake");
		expect(Symbol.asyncDispose in forTest).toBe(false);
		expect(loads.calls()).toBe(0);
	});
});
