# @beff/diy-cli

## 0.0.39

### Patch Changes

- 3a2d687: Accept a component whose destructured props parameter has an intersection type, like `({ capabilities, title }: PageProps & { capabilities: Capabilities<...> })`. The `capabilities` property must be written once, inline in the intersection. The same intersection type on a parameter that is not destructured, or in a `.ts` file, is now an `invalid capabilities parameter`, as it already was for a plain object type.

## 0.0.38

No changes in this release.

## 0.0.37

### Patch Changes

- Check JSX code. `.tsx` files are found through relative imports. In a `.tsx` file, a component written as `function Page({ capabilities }: { capabilities: Capabilities<...> })` is a capability function, and `<Page capabilities={capabilities} />` forwards the bag like a call argument. A props object with `capabilities` in a `.ts` file, or in another shape, is an `invalid capabilities parameter`. Without a tsconfig.json, the analyzer now sets `jsx: "preserve"`.

## 0.0.36

### Patch Changes

- Breaking changes:
  
  - Remove the `--no-dead-code-analysis` flag. Lint rules always run with the full analysis.
  - `Capabilities` parameters are rejected on constructors and on declarations without a body (overload signatures, `declare function`, abstract methods). Use a function with a body instead.
  - Only two annotation forms are supported: `Capabilities<...>` written directly, or a non-generic alias declared at the top level of the same file. Imported aliases, re-exports, `import("@beff/diy").Capabilities`, generic aliases, and nested aliases are reported. See ADR 0008.
  - Service aliases of the bag are rejected: `const clock = capabilities.clock`, `capabilities["clock"]` bound to a local, and `const { clock } = capabilities`.
  - In `Capabilities.extend`, `merge`, and `override`, the capabilities bag must be the first argument, and a helper call that takes the bag must not be inside another helper call.
  - The capabilities bag passed through `?:`, `??`, `||`, spread, a wrapper object, a `return`, or to a parameter that is not typed `Capabilities<...>` is reported as unsupported analysis instead of a false "unused capability".
  - Included files that the analyzer cannot load are reported as `unanalyzed file`, and only analyzed files are counted.
  
  Fixes:
  
  - Forwarded calls use the signature that TypeScript resolves for the call, so overloaded and generic callees are read correctly.
  - Closure reads of the outer bag inside nested functions count as uses.
  - Reads of services that `extend`/`merge`/`override` give locally do not count as uses of the original capability.
  - Capability IDs that contain `@` are kept.
  - `diy-ignore-next-line` is recognized only in real `//` comments, not in strings or block comments.
  - Function diagnostics point at the function, not inside a leading comment.
  - New `replaced capabilities bag` diagnostic at a `merge`/`override` call whose later arguments replace every service of the bag.
  - Output order does not depend on the system locale.

## 0.0.35

### Patch Changes

- Includes the 0.0.34 changes (0.0.34 was not published to npm).
- Fix: no longer sometimes prints a stray `context canceled` line to stderr; the analyzer now uses the async tsgo API, which shuts tsgo down cleanly.

## 0.0.34

### Patch Changes

- Run the analyzer on TypeScript 7 (`typescript@7.0.2`) instead of `@typescript/native-preview`. Diagnostics are now plain text for coding agents: no code frame; each problem is a `path:line:column rule` header followed by the message and help notes on indented lines. Requires Node.js 22.12+.

## 0.0.33

### Patch Changes

- Fix ignore not ignoring

## 0.0.32

### Patch Changes

- fix resolution

## 0.0.31

### Patch Changes

- fix resolution

## 0.0.30

### Patch Changes

- fix resolution

## 0.0.29

### Patch Changes

- fix bug

## 0.0.28

### Patch Changes

- fix resolution bug

## 0.0.27

### Patch Changes

- Fix private access bug

## 0.0.26

### Patch Changes

- Fixed suppresion bugs

## 0.0.25

### Patch Changes

- Improve errors

## 0.0.24

### Patch Changes

- Better rules

## 0.0.23

### Patch Changes

- simpler rules

## 0.0.22

### Patch Changes

- better performance

## 0.0.21

### Patch Changes

- better reports

## 0.0.20

### Patch Changes

- tsgo impl

## 0.0.19

### Patch Changes

- handle never type

## 0.0.18

### Patch Changes

- fix supression

## 0.0.17

### Patch Changes

- simpler linter

## 0.0.16

### Patch Changes

- further ts performance optimization

## 0.0.15

### Patch Changes

- improve ts performance

## 0.0.14

### Patch Changes

- namespace fixes

## 0.0.13

### Patch Changes

- bug fixes

## 0.0.12

### Patch Changes

- namespace bug

## 0.0.11

### Patch Changes

- more funcs

## 0.0.10

### Patch Changes

- fix namespace bug

## 0.0.9

### Patch Changes

- namespaces support

## 0.0.8

### Patch Changes

- arrows

## 0.0.7

### Patch Changes

- fix module resolution bug

## 0.0.6

### Patch Changes

- suggestions

## 0.0.5

### Patch Changes

- diagnostic supressions

## 0.0.4

### Patch Changes

- new API

## 0.0.3

### Patch Changes

- typeof ID

## 0.0.2

### Patch Changes

- Allow capability ID to be in const

## 0.0.1

### Patch Changes

- Add diy.json config
