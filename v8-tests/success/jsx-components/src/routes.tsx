import type { Capabilities } from "@beff/diy";

import { Branch } from "./branch.tsx";
import type { ClockCapability, LoggerCapability } from "./caps.ts";
import { Layout } from "./layout.tsx";
import { Page } from "./page.tsx";

export function routes(capabilities: Capabilities<ClockCapability | LoggerCapability>) {
	return [
		{ path: "/", render: () => <Layout capabilities={capabilities} /> },
		{ path: "/about", render: () => <Page capabilities={capabilities} title="about" /> },
		{ path: "/branch", render: () => <Branch capabilities={capabilities} repository="diy" /> },
	];
}
