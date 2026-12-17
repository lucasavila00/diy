declare const capabilityId: unique symbol;
declare const serviceType: unique symbol;

/**
 * Define one dependency your code can ask for.
 *
 * @example
 * ```ts
 * import type { Capability } from "@beff/diy";
 *
 * type ClockCapability = Capability<"clock", { now(): Date }>;
 * ```
 *
 * The name `"clock"` becomes `capabilities.clock` when a function receives
 * `Capabilities<ClockCapability>`.
 */
export interface Capability<Id extends string, Service> {
	readonly [capabilityId]: Id;
	readonly [serviceType]: Service;
}

/**
 * Use `Capabilities<...>` as the first parameter of functions that need
 * services.
 *
 * @example
 * ```ts
 * import type { Capabilities, Capability } from "@beff/diy";
 * import type { PathLike } from "node:fs";
 *
 * type ClockCapability = Capability<"clock", { now(): Date }>;
 * type FsCapability = Capability<"fs", { readFile(path: PathLike, encoding: "utf8"): Promise<string> }>;
 *
 * async function readConfig(
 * 	capabilities: Capabilities<ClockCapability | FsCapability>,
 * 	path: PathLike,
 * ): Promise<string> {
 * 	const config = await capabilities.fs.readFile(path, "utf8");
 *
 * 	return `[${capabilities.clock.now().toISOString()}]\n${config}`;
 * }
 * ```
 */
export type Capabilities<in Allowed extends Capability<string, unknown>> = {
	readonly [Single in Allowed as Single[typeof capabilityId]]: Single[typeof serviceType];
};

function create<Allowed extends Capability<string, unknown> = never>(
	serviceMap: Capabilities<Allowed>,
): Capabilities<Allowed> {
	return serviceMap;
}

// TypeScript cannot infer capability IDs from a plain object literal such as `{ clock }`.
// It falls back to `Capability<string, unknown>`, which would let the result pass as any
// `Capabilities<...>`. Requiring concrete IDs turns that into an error at the call.
type TypedCapabilities<Bag extends Capability<string, unknown>> =
	string extends Bag[typeof capabilityId]
		? "Give the services a capability type: Capabilities.create<YourCapability>({ ... })"
		: Capabilities<Bag>;

function extend<
	Allowed extends Capability<string, unknown>,
	First extends Capability<string, unknown>,
>(
	capabilities: Capabilities<Allowed>,
	first: TypedCapabilities<First>,
): Capabilities<Allowed | First>;
function extend<
	Allowed extends Capability<string, unknown>,
	First extends Capability<string, unknown>,
	Second extends Capability<string, unknown>,
>(
	capabilities: Capabilities<Allowed>,
	first: TypedCapabilities<First>,
	second: TypedCapabilities<Second>,
): Capabilities<Allowed | First | Second>;
function extend<
	Allowed extends Capability<string, unknown>,
	First extends Capability<string, unknown>,
	Second extends Capability<string, unknown>,
	Third extends Capability<string, unknown>,
>(
	capabilities: Capabilities<Allowed>,
	first: TypedCapabilities<First>,
	second: TypedCapabilities<Second>,
	third: TypedCapabilities<Third>,
): Capabilities<Allowed | First | Second | Third>;
function extend<
	Allowed extends Capability<string, unknown>,
	First extends Capability<string, unknown>,
	Second extends Capability<string, unknown>,
	Third extends Capability<string, unknown>,
	Fourth extends Capability<string, unknown>,
>(
	capabilities: Capabilities<Allowed>,
	first: TypedCapabilities<First>,
	second: TypedCapabilities<Second>,
	third: TypedCapabilities<Third>,
	fourth: TypedCapabilities<Fourth>,
): Capabilities<Allowed | First | Second | Third | Fourth>;
function extend<
	Allowed extends Capability<string, unknown>,
	First extends Capability<string, unknown>,
	Second extends Capability<string, unknown>,
	Third extends Capability<string, unknown>,
	Fourth extends Capability<string, unknown>,
	Fifth extends Capability<string, unknown>,
>(
	capabilities: Capabilities<Allowed>,
	first: TypedCapabilities<First>,
	second: TypedCapabilities<Second>,
	third: TypedCapabilities<Third>,
	fourth: TypedCapabilities<Fourth>,
	fifth: TypedCapabilities<Fifth>,
): Capabilities<Allowed | First | Second | Third | Fourth | Fifth>;
function extend<
	Allowed extends Capability<string, unknown>,
	First extends Capability<string, unknown>,
	Second extends Capability<string, unknown>,
	Third extends Capability<string, unknown>,
	Fourth extends Capability<string, unknown>,
	Fifth extends Capability<string, unknown>,
	Sixth extends Capability<string, unknown>,
>(
	capabilities: Capabilities<Allowed>,
	first: TypedCapabilities<First>,
	second: TypedCapabilities<Second>,
	third: TypedCapabilities<Third>,
	fourth: TypedCapabilities<Fourth>,
	fifth: TypedCapabilities<Fifth>,
	sixth: TypedCapabilities<Sixth>,
): Capabilities<Allowed | First | Second | Third | Fourth | Fifth | Sixth>;
function extend<
	Allowed extends Capability<string, unknown>,
	First extends Capability<string, unknown>,
	Second extends Capability<string, unknown>,
	Third extends Capability<string, unknown>,
	Fourth extends Capability<string, unknown>,
	Fifth extends Capability<string, unknown>,
	Sixth extends Capability<string, unknown>,
	Seventh extends Capability<string, unknown>,
>(
	capabilities: Capabilities<Allowed>,
	first: TypedCapabilities<First>,
	second: TypedCapabilities<Second>,
	third: TypedCapabilities<Third>,
	fourth: TypedCapabilities<Fourth>,
	fifth: TypedCapabilities<Fifth>,
	sixth: TypedCapabilities<Sixth>,
	seventh: TypedCapabilities<Seventh>,
): Capabilities<Allowed | First | Second | Third | Fourth | Fifth | Sixth | Seventh>;
function extend<
	Allowed extends Capability<string, unknown>,
	First extends Capability<string, unknown>,
	Second extends Capability<string, unknown>,
	Third extends Capability<string, unknown>,
	Fourth extends Capability<string, unknown>,
	Fifth extends Capability<string, unknown>,
	Sixth extends Capability<string, unknown>,
	Seventh extends Capability<string, unknown>,
	Eighth extends Capability<string, unknown>,
>(
	capabilities: Capabilities<Allowed>,
	first: TypedCapabilities<First>,
	second: TypedCapabilities<Second>,
	third: TypedCapabilities<Third>,
	fourth: TypedCapabilities<Fourth>,
	fifth: TypedCapabilities<Fifth>,
	sixth: TypedCapabilities<Sixth>,
	seventh: TypedCapabilities<Seventh>,
	eighth: TypedCapabilities<Eighth>,
): Capabilities<Allowed | First | Second | Third | Fourth | Fifth | Sixth | Seventh | Eighth>;
function extend<
	Allowed extends Capability<string, unknown>,
	First extends Capability<string, unknown>,
	Second extends Capability<string, unknown>,
	Third extends Capability<string, unknown>,
	Fourth extends Capability<string, unknown>,
	Fifth extends Capability<string, unknown>,
	Sixth extends Capability<string, unknown>,
	Seventh extends Capability<string, unknown>,
	Eighth extends Capability<string, unknown>,
	Ninth extends Capability<string, unknown>,
>(
	capabilities: Capabilities<Allowed>,
	first: TypedCapabilities<First>,
	second: TypedCapabilities<Second>,
	third: TypedCapabilities<Third>,
	fourth: TypedCapabilities<Fourth>,
	fifth: TypedCapabilities<Fifth>,
	sixth: TypedCapabilities<Sixth>,
	seventh: TypedCapabilities<Seventh>,
	eighth: TypedCapabilities<Eighth>,
	ninth: TypedCapabilities<Ninth>,
): Capabilities<
	Allowed | First | Second | Third | Fourth | Fifth | Sixth | Seventh | Eighth | Ninth
>;
function extend(
	capabilities: Capabilities<never>,
	...extras: readonly Capabilities<never>[]
): Capabilities<Capability<string, unknown>> {
	// oxlint-disable-next-line local/no-type-assertion
	return Object.assign({}, capabilities, ...extras) as Capabilities<Capability<string, unknown>>;
}

// `Pick` keeps every replaced service required, so `{ clock: undefined }` is rejected
// whether or not `exactOptionalPropertyTypes` is enabled. `Partial` would allow it.
function override<
	Allowed extends Capability<string, unknown>,
	Replaced extends keyof Capabilities<Allowed>,
>(
	capabilities: Capabilities<Allowed>,
	replacement: Pick<Capabilities<Allowed>, Replaced>,
): Capabilities<Allowed> {
	return { ...capabilities, ...replacement };
}

function merge<First extends Capability<string, unknown>>(
	first: TypedCapabilities<First>,
): Capabilities<First>;
function merge<
	First extends Capability<string, unknown>,
	Second extends Capability<string, unknown>,
>(first: TypedCapabilities<First>, second: TypedCapabilities<Second>): Capabilities<First | Second>;
function merge<
	First extends Capability<string, unknown>,
	Second extends Capability<string, unknown>,
	Third extends Capability<string, unknown>,
>(
	first: TypedCapabilities<First>,
	second: TypedCapabilities<Second>,
	third: TypedCapabilities<Third>,
): Capabilities<First | Second | Third>;
function merge<
	First extends Capability<string, unknown>,
	Second extends Capability<string, unknown>,
	Third extends Capability<string, unknown>,
	Fourth extends Capability<string, unknown>,
>(
	first: TypedCapabilities<First>,
	second: TypedCapabilities<Second>,
	third: TypedCapabilities<Third>,
	fourth: TypedCapabilities<Fourth>,
): Capabilities<First | Second | Third | Fourth>;
function merge<
	First extends Capability<string, unknown>,
	Second extends Capability<string, unknown>,
	Third extends Capability<string, unknown>,
	Fourth extends Capability<string, unknown>,
	Fifth extends Capability<string, unknown>,
>(
	first: TypedCapabilities<First>,
	second: TypedCapabilities<Second>,
	third: TypedCapabilities<Third>,
	fourth: TypedCapabilities<Fourth>,
	fifth: TypedCapabilities<Fifth>,
): Capabilities<First | Second | Third | Fourth | Fifth>;
function merge<
	First extends Capability<string, unknown>,
	Second extends Capability<string, unknown>,
	Third extends Capability<string, unknown>,
	Fourth extends Capability<string, unknown>,
	Fifth extends Capability<string, unknown>,
	Sixth extends Capability<string, unknown>,
>(
	first: TypedCapabilities<First>,
	second: TypedCapabilities<Second>,
	third: TypedCapabilities<Third>,
	fourth: TypedCapabilities<Fourth>,
	fifth: TypedCapabilities<Fifth>,
	sixth: TypedCapabilities<Sixth>,
): Capabilities<First | Second | Third | Fourth | Fifth | Sixth>;
function merge<Allowed extends Capability<string, unknown>>(
	...capabilitiesList: readonly TypedCapabilities<Allowed>[]
): Capabilities<Allowed>;
function merge(
	...capabilitiesList: readonly Capabilities<never>[]
): Capabilities<Capability<string, unknown>> {
	// oxlint-disable-next-line local/no-type-assertion
	return Object.assign({}, ...capabilitiesList) as Capabilities<Capability<string, unknown>>;
}

/**
 * Build and compose DIY capability bags.
 *
 * @example
 * ```ts
 * import { Capabilities, type Capability } from "@beff/diy";
 *
 * type ClockCapability = Capability<"clock", { now(): Date }>;
 * type LoggerCapability = Capability<"logger", { info(message: string): void }>;
 * type AppCapability = ClockCapability | LoggerCapability;
 *
 * const capabilities = Capabilities.create<AppCapability>({
 * 	clock: { now: () => new Date() },
 * 	logger: { info: console.log },
 * });
 * ```
 */
export const Capabilities = {
	/**
	 * Build the app's concrete services.
	 *
	 * @example
	 * ```ts
	 * const capabilities = Capabilities.create<AppCapability>({
	 * 	clock: { now: () => new Date() },
	 * 	fs,
	 * });
	 * ```
	 */
	create,
	/**
	 * Add scoped services around an existing bag. Pass every extra bag (up to
	 * nine) to one call instead of nesting helper calls.
	 *
	 * @example
	 * ```ts
	 * const jobCapabilities = Capabilities.extend(
	 * 	capabilities,
	 * 	Capabilities.create<ProgressCapability>({ progress }),
	 * 	Capabilities.create<LoggerCapability>({ logger }),
	 * );
	 * ```
	 */
	extend,
	/**
	 * Combine capability bags built by separate modules.
	 *
	 * @example
	 * ```ts
	 * const appCapabilities = Capabilities.merge(nodeCapabilities, databaseCapabilities);
	 * ```
	 */
	merge,
	/**
	 * Replace services without changing the capability type.
	 *
	 * @example
	 * ```ts
	 * const quietCapabilities = Capabilities.override(capabilities, {
	 * 	logger: { info: () => undefined },
	 * });
	 * ```
	 */
	override,
};
