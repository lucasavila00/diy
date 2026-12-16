import { Capabilities, type Capability, Lazy } from "@beff/diy";

type Engine = { run(text: string): string };
type EngineCapability = Capability<"getEngine", () => Promise<Engine>>;

async function loadEngine(): Promise<Engine & AsyncDisposable> {
	return {
		run: (text) => text.toUpperCase(),
		async [Symbol.asyncDispose]() {},
	};
}

export async function speak(
	capabilities: Capabilities<EngineCapability>,
	text: string,
): Promise<string> {
	const engine = await capabilities.getEngine();
	return engine.run(text);
}

export async function main(): Promise<string> {
	await using lazies = Lazy.scope();
	const capabilities = Capabilities.create<EngineCapability>({
		getEngine: lazies.async(loadEngine),
	});
	return speak(capabilities, "hello");
}
