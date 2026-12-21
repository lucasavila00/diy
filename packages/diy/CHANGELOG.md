# @beff/diy

## 0.0.39

No changes in this release.

## 0.0.38

### Patch Changes

- 4a93cb1: `Capabilities.extend` takes up to nine added bags in one call, so you no longer need to nest helper calls.

## 0.0.37

No changes in this release.

## 0.0.36

### Patch Changes

- Breaking changes:
  
  - `Capabilities.override` rejects `undefined` and `Partial<...>` values as replacements. Every key that you give must be a real service.
  - `Capabilities.extend` and `Capabilities.merge` reject plain object literals without a capability type, such as `{ clock }`. Use `Capabilities.create<ClockCapability>({ clock })`.

## 0.0.35

### Patch Changes

- No code changes; released alongside `@beff/diy-cli` 0.0.35.

## 0.0.34

### Patch Changes

- Publish with npm Trusted Publishing (provenance) and build with TypeScript 7; the published output is unchanged.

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
