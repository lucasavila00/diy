import type { Capabilities } from "@beff/diy";

import type { ClockCapability } from "./caps.ts";

export function Page({
	capabilities,
	title,
}: {
	capabilities: Capabilities<ClockCapability>;
	title: string;
}) {
	return `${title} ${capabilities.clock.now()}`;
}
