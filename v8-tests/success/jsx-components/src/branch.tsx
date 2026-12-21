import type { Capabilities } from "@beff/diy";

import type { ClockCapability, LoggerCapability } from "./caps.ts";
import { Page } from "./page.tsx";
import type { BranchProps } from "./props.ts";

type Bag = Capabilities<ClockCapability | LoggerCapability>;

export function Branch({ capabilities, repository }: BranchProps & { capabilities: Bag }) {
	capabilities.logger.log(repository);
	return <Page capabilities={capabilities} title={repository} />;
}
