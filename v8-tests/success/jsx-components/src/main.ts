import type { Capabilities } from "@beff/diy";

import type { ClockCapability, LoggerCapability } from "./caps.ts";
import { routes } from "./routes.tsx";

export function start(capabilities: Capabilities<ClockCapability | LoggerCapability>) {
	return routes(capabilities);
}
