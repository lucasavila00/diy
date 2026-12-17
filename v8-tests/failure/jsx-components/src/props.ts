import type { Capabilities } from "@beff/diy";

import type { ClockCapability } from "./caps.ts";

export function load({ capabilities }: { capabilities: Capabilities<ClockCapability> }): number {
	return capabilities.clock.now();
}
