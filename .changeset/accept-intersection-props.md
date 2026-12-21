---
"@beff/diy-cli": patch
---

Accept a component whose destructured props parameter has an intersection type, like `({ capabilities, title }: PageProps & { capabilities: Capabilities<...> })`. The `capabilities` property must be written once, inline in the intersection. The same intersection type on a parameter that is not destructured, or in a `.ts` file, is now an `invalid capabilities parameter`, as it already was for a plain object type.
