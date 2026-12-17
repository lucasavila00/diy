import type { Capabilities } from "@beff/diy";

import type { ClockCapability, LoggerCapability } from "./caps.ts";
import { Page } from "./page.tsx";

export function Layout({
	capabilities,
}: {
	capabilities: Capabilities<ClockCapability | LoggerCapability>;
}) {
	capabilities.logger.log("layout");
	return <Page capabilities={capabilities} title={"home"} />;
}
