// Type-level tests for `Lazy`. Checked by `pnpm run typecheck` with and without
// `exactOptionalPropertyTypes`.
import type { Capability } from "../src/capabilities.ts";
import { Capabilities } from "../src/capabilities.ts";
import { Lazy } from "../src/lazy.ts";

type Engine = { run(): string };
type G2p = { speak(text: string): string };
type EngineCapability = Capability<"getEngine", () => Promise<Engine>>;
type G2pCapability = Capability<"getG2p", () => Promise<G2p>>;
type TaggerCapability = Capability<"getTagger", (lang: string) => Promise<number>>;
type TexCapability = Capability<"getTex", () => string>;
type AppCapability = EngineCapability | G2pCapability | TaggerCapability | TexCapability;

declare function loadEngine(): Promise<Engine>;
declare function g2pClient(engine: Engine): G2p;

// The README form: lazies are plain functions, and one lazy may call another.
export async function run(): Promise<string> {
	await using lazies = Lazy.scope();
	const getEngine = lazies.async(() => loadEngine());
	const getG2p = lazies.async(async () => g2pClient(await getEngine()));
	const getTagger = lazies.keyed(async (lang: string) => lang.length);
	const getTex = lazies.sync(() => "tex");
	const capabilities = Capabilities.create<AppCapability>({ getEngine, getG2p, getTagger, getTex });
	const override = Capabilities.override(capabilities, { getTex: () => "fake" });
	await capabilities.getTagger("en");
	(await capabilities.getEngine()).run();
	return (await override.getG2p()).speak(override.getTex());
}

// @ts-expect-error -- a lazy key is a string, a number or a symbol.
Lazy.scope().keyed(async (key: { id: string }) => key.id);

// @ts-expect-error -- `async` takes a function that gives a promise.
Lazy.scope().async(() => "value");
