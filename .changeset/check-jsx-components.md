---
"@beff/diy-cli": patch
---

Check JSX code. `.tsx` files are found through relative imports. In a `.tsx` file, a component written as `function Page({ capabilities }: { capabilities: Capabilities<...> })` is a capability function, and `<Page capabilities={capabilities} />` forwards the bag like a call argument. A props object with `capabilities` in a `.ts` file, or in another shape, is an `invalid capabilities parameter`. Without a tsconfig.json, the analyzer now sets `jsx: "preserve"`.
