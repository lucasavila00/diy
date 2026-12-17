import type { Capability } from "@beff/diy";

export type ClockCapability = Capability<"clock", { now(): number }>;
export type LoggerCapability = Capability<"logger", { log(message: string): void }>;
