# Conformance Suite & Fixtures

Deterministic, offline validation suite and fixture snapshot for Accord Project Agent Skills (`accordproject/skills#10`), designed for reuse by the downstream evaluation runner (`accordproject/skills#11`).

## Layout

```text
conformance/
  fixtures/
    bundled-models/       # Checked-in Accord Project standard .cto models (offline)
    hello-world/          # Basic @template concept and TemplateMark interpolation
    optional-and-clauses/ # Guarded {{#optional}}, {{#clause}}, {{#olist}}/{{#ulist}}, {{% ... %}}
    counter-logic/        # Stateful TemplateLogic (init + trigger + events + ISO DateTime)
    late-payment-logic/   # Bundled Duration/MonetaryAmount imports + type-only enum import
  src/
    validators.ts         # Exported deterministic validation helpers
  tests/
    conformance.test.ts   # Vitest suite (positive fixtures + inline negative cases)
```

## Running

```bash
npm install
npm run typecheck
npm test
```

## Reusing in `#11`

Import `loadConformanceFixtures`, `validateTemplateArtifacts`, `validateModel`, `validateInstance`, and `ConformanceFixture` / `TemplateArtifacts` / `ValidationResult` from `@accordproject/skills-conformance` (`./conformance/src/validators.ts`).
