---
name: template-author
description: Scaffold and edit Accord Project smart legal contract templates — the directory layout, grammar.tem.md (TemplateMark), model files, TypeScript logic, sample JSON data, and package.json metadata. Use when creating a new template, adding clauses, editing template grammar/model/logic, or aligning a template with modern Accord Project TypeScript template conventions.
license: Apache-2.0
metadata:
  version: 0.1.0
  author: accordproject
---

# template-author

Author and edit [Accord Project](https://accordproject.org) smart legal contract templates.

## When to use

- Creating a new TypeScript-runtime template from scratch
- Editing an existing template's grammar (`grammar.tem.md`), model (`model.cto`), or logic (`logic.ts`)
- Adding a new clause or optional/list/formula block to a template
- Bringing a template in line with modern [template-engine](https://github.com/accordproject/template-engine) and [template-library](https://github.com/accordproject/cicero-template-library) conventions

## Template anatomy

```
my-template/
  package.json          # name, version, accordproject.template & accordproject.runtime ("typescript")
  README.md
  sample.json           # sample JSON instance conforming to the @template model
  request.json          # sample trigger request payload (when logic is present)
  text/
    grammar.tem.md      # TemplateMark grammar
  model/
    model.cto           # Concerto data model (@template root concept/asset)
  logic/
    generated/          # TypeScript types from `concerto compile`
    logic.ts            # TemplateLogic subclass (optional)
    logic.test.ts       # Vitest unit tests (optional)
```

## Approach

1. **Decide the template kind and runtime:** Set `accordproject.template` (`"clause"` or `"contract"`) and `accordproject.runtime` (`"typescript"`) in `package.json`.
2. **Author the model first** (`model/model.cto`) — use a versioned namespace, decorate the root `concept` or `asset` with `@template`, and use lowercase `optional` for optional properties.
3. **Write the grammar** (`text/grammar.tem.md`) — author TemplateMark prose tied to the model following the *TemplateMark rules* below.
4. **Create sample JSON data** (`sample.json`, plus `request.json` when logic is present) — use versioned `$class` values and ISO-8601 `string` values for `DateTime` fields.
5. **Author TypeScript logic (optional)** (`logic/logic.ts`) — extend `TemplateLogic`, use type-only `import type` from `./generated/<namespace>`, and add Vitest unit tests (`logic/logic.test.ts` or `test/*.test.ts`).
6. **Verify drafting and logic:** draft `sample.json` against `text/grammar.tem.md` with `@accordproject/template-engine` (`TemplateArchiveProcessor.draft`) and run Vitest unit tests.
7. **Follow template-library naming:** kebab-case, semantic versioning, populated `keywords` and `description` in `package.json`.

## TemplateMark rules

- **Optional fields must be guarded:** `@accordproject/template-engine` (5.3) rejects unguarded optional properties (`{{optionalField}}` fails). Use `{{#optional field}}…{{else}}…{{/optional}}` as the recommended guard (the `{{else}}` branch is optional); `{{#if field}}…{{/if}}` guards are also accepted by the engine.
- **Clause blocks:** Use `{{#clause fieldName}}…{{/clause}}` to scope variables to a nested clause or complex property.
- **Lists:** Use `{{#olist items}}…{{/olist}}` for ordered lists and `{{#ulist items}}…{{/ulist}}` for unordered lists. Do **not** use `this` inside list scope — reference item properties directly by field name.
- **Formulas:** Inline expressions `{{% ... %}}` must be single-line; multi-line formula blocks are not supported.

## TypeScript logic rules (`logic/logic.ts`)

- **Extend `TemplateLogic`:** Subclass the runtime-injected `TemplateLogic<TModel>` (or `TemplateLogic<TModel, TState>` for stateful templates) and export it as `export default`.
- **Use `import type` only for generated types:** Import interfaces from `./generated/<namespace>` with `import type { ... } from './generated/<namespace>'`. Runtime enum or value imports from `./generated/...` fail during sandboxed `new Function` execution.
- **Use ISO-8601 strings for `DateTime`:** Represent `DateTime` values (including timestamps) with `new Date().toISOString()`, matching the `string` type produced by Concerto TypeScript codegen.

## Reference

- [TemplateMark](https://docs.accordproject.org/docs/markup-templatemark.html)
- [template-engine](https://github.com/accordproject/template-engine)
- [template-archive](https://github.com/accordproject/template-archive)
- [cicero-template-library](https://github.com/accordproject/cicero-template-library)
- Tracking issue: [accordproject/template-archive#912](https://github.com/accordproject/template-archive/issues/912)

## Related skills

- Authoring the model → use `concerto-author` for the `.cto` work
- Validating sample data → use `concerto-validate`
- Migrating legacy 0.22 templates → use `template-migrate`
