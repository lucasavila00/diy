// Type-level tests for `Lazy` and the `[Symbol.asyncDispose]` of `Capabilities.create`.
// Checked by `pnpm run typecheck` with and without `exactOptionalPropertyTypes`.
import type { Capability } from "../src/capabilities.ts";
import { Capabilities } from "../src/capabilities.ts";
import { Lazy } from "../src/lazy.ts";

type Engine = { run(): string };
type EngineCapability = Capability<"getEngine", () => Promise<Engine>>;
type TableCapability = Capability<"getTable", (key: string) => Promise<number>>;
type ClockCapability = Capability<"clock", { now(): Date }>;

declare const engine: Engine;
const clock = { now: () => new Date(0) };

export async function run(): Promise<void> {
	// A lazy value is a service like any other.
	await using capabilities = Capabilities.create<EngineCapability | TableCapability>({
		getEngine: Lazy.async(async () => engine),
		getTable: Lazy.keyed(async (key: string) => key.length),
	});
	const sync: () => Engine = Lazy.sync(() => engine);
	await using lazy = Lazy.async(async () => engine);
	(await lazy()).run();
	sync().run();

	// The helpers infer the capability type of a bag from `create`.
	const clocking = Capabilities.create<ClockCapability>({ clock });
	const extended = Capabilities.extend(capabilities, clocking);
	const merged = Capabilities.merge(capabilities, clocking);
	const overridden = Capabilities.override(capabilities, { getEngine: async () => engine });
	(await extended.getEngine()).run();
	merged.clock.now();
	await overridden.getTable("a");

	// @ts-expect-error -- `extend` copies no `[Symbol.asyncDispose]`.
	await using fromExtend = extended;
	// @ts-expect-error -- `merge` copies no `[Symbol.asyncDispose]`.
	await using fromMerge = merged;
	// @ts-expect-error -- `override` copies no `[Symbol.asyncDispose]`.
	await using fromOverride = overridden;
	// @ts-expect-error -- a lazy key is a string, a number or a symbol.
	Lazy.keyed(async (key: { id: string }) => key.id);
	void [fromExtend, fromMerge, fromOverride];
}
