import type { Capabilities } from "@beff/diy";

import type { ClockCapability, LoggerCapability } from "./caps.ts";

type PageProps = { capabilities: Capabilities<ClockCapability> };

export function Unused({
	capabilities,
}: {
	capabilities: Capabilities<ClockCapability | LoggerCapability>;
}) {
	return capabilities.clock.now();
}

function Time(props: { clock: { now(): number } }) {
	return props.clock.now();
}

export function Spread({ capabilities }: { capabilities: Capabilities<ClockCapability> }) {
	return <Time {...capabilities} />;
}

export function NotDestructured(props: { capabilities: Capabilities<ClockCapability> }) {
	return props.capabilities.clock.now();
}

export function AliasedProps({ capabilities }: PageProps) {
	return capabilities.clock.now();
}

export function UnusedIntersection({
	capabilities,
	title,
}: { title: string } & { capabilities: Capabilities<ClockCapability | LoggerCapability> }) {
	return `${title} ${capabilities.clock.now()}`;
}

export function NotDestructuredIntersection(
	props: { title: string } & { capabilities: Capabilities<ClockCapability> },
) {
	return props.capabilities.clock.now();
}

export function TwoBags({
	capabilities,
}: { capabilities: Capabilities<ClockCapability> } & {
	capabilities: Capabilities<LoggerCapability>;
}) {
	return capabilities.clock.now();
}
