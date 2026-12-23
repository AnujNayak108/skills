import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Template } from '@accordproject/cicero-core';
import { Factory, ModelManager, Serializer } from '@accordproject/concerto-core';
import { Parser } from '@accordproject/concerto-cto';
import { TemplateMarkTransformer } from '@accordproject/markdown-template';
import { TemplateArchiveProcessor } from '@accordproject/template-engine';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES_DIR = path.resolve(__dirname, '../fixtures');
const BUNDLED_MODELS_DIR = path.join(FIXTURES_DIR, 'bundled-models');
const CICERO_RANGE = '^3.1.0';

export type ValidationStage = 'model' | 'data' | 'template' | 'logic-compile' | 'logic-runtime';

export interface TemplateArtifacts {
  name?: string;
  kind?: 'contract' | 'clause';
  modelCto: string;
  templateMarkdown?: string;
  sampleJson: unknown;
  requestJson?: unknown;
  logicTs?: string;
}

export interface ValidationResult {
  ok: boolean;
  failedStage?: ValidationStage;
  error?: string;
  renderedMarkdown?: string;
  initResult?: unknown;
  triggerResult?: unknown;
}

export interface ConformanceFixture {
  id: string;
  prompt: string;
  requires: { grammar: boolean; request: boolean; logic: boolean };
  artifacts: TemplateArtifacts;
  expected: {
    renderedContains: string[];
    triggerResultContains?: Record<string, unknown>;
  };
}

const FIXTURE_SPECS: Record<string, Omit<ConformanceFixture, 'id' | 'requires' | 'artifacts'>> = {
  'hello-world': {
    prompt: 'Author a Hello World Concerto model, TemplateMark grammar, and JSON sample with a required `name` field.',
    expected: { renderedContains: ['Hello John Doe!'] },
  },
  'optional-and-clauses': {
    prompt: 'Author a ContractSummary template with guarded `{{#optional}}...{{else}}...{{/optional}}`, `{{#clause}}`, `{{#olist}}`/`{{#ulist}}` (no `this`), and single-line `{{% ... %}}`.',
    expected: {
      renderedContains: [
        'Summary for John Doe (8 chars)',
        'Loyalty status: Gold.',
        'Address: 1 Main Street, Boston, MA, USA',
        'WIDGET-A (2)',
        'WIDGET-B (5)',
      ],
    },
  },
  'counter-logic': {
    prompt: 'Author a stateful CounterContract with `init()` and `trigger()`, `import type` from `./generated/<namespace>`, and deterministic `DateTime` timestamps.',
    expected: {
      renderedContains: ['Alice', '10'],
      triggerResultContains: { newCount: 2 },
    },
  },
  'late-payment-logic': {
    prompt: 'Author a LatePaymentContract importing Accord Project `Duration` and `MonetaryAmount`, using `import type` for `CurrencyCode` and deterministic `DateTime` math.',
    expected: {
      renderedContains: ['Late Payment Penalty', '10.5%', 'Penalty period: 2 days', '55.0%'],
      triggerResultContains: {
        penalty: {
          $class: 'org.accordproject.money@0.3.0.MonetaryAmount',
          doubleValue: 525,
          currencyCode: 'USD',
        },
      },
    },
  },
};

/** Loads checked-in conformance fixtures with prompts, artifact requirements, and expectations for `#11`. */
export function loadConformanceFixtures(): ConformanceFixture[] {
  return Object.entries(FIXTURE_SPECS).map(([id, spec]) => {
    const dir = path.join(FIXTURES_DIR, id);
    const read = (file: string) => fs.readFileSync(path.join(dir, file), 'utf8');
    const exists = (file: string) => fs.existsSync(path.join(dir, file));
    const hasGrammar = exists('grammar.tem.md');
    const hasRequest = exists('request.json');
    const hasLogic = exists('logic.ts');
    return {
      id,
      prompt: spec.prompt,
      requires: { grammar: hasGrammar, request: hasRequest, logic: hasLogic },
      artifacts: {
        name: id,
        kind: 'contract',
        modelCto: read('model.cto'),
        templateMarkdown: hasGrammar ? read('grammar.tem.md') : undefined,
        sampleJson: JSON.parse(read('sample.json')) as unknown,
        requestJson: hasRequest ? (JSON.parse(read('request.json')) as unknown) : undefined,
        logicTs: hasLogic ? read('logic.ts') : undefined,
      },
      expected: spec.expected,
    };
  });
}

const errorMessage = (err: unknown): string => {
  if (err instanceof Error) return err.message;
  if (err && typeof err === 'object' && 'message' in err && typeof err.message === 'string') {
    return err.message;
  }
  return String(err);
};

const loadBundledModels = (modelManager: ModelManager): void => {
  for (const file of fs.readdirSync(BUNDLED_MODELS_DIR).filter((f) => f.endsWith('.cto')).sort()) {
    modelManager.addCTOModel(fs.readFileSync(path.join(BUNDLED_MODELS_DIR, file), 'utf8'), file, true);
  }
};

const createOfflineModelManager = (modelCto: string): ModelManager => {
  const modelManager = new ModelManager({ offline: true });
  loadBundledModels(modelManager);
  modelManager.addCTOModel(modelCto, 'model.cto', true);
  modelManager.validateModelFiles();
  return modelManager;
};

/** Validates Concerto CTO syntax, offline model imports, and `@template` presence. */
export function validateModel(modelCto: string): { ok: boolean; error?: string } {
  try {
    const ast = Parser.parse(modelCto) as { namespace: string };
    const mm = createOfflineModelManager(modelCto);
    const declarations = [...mm.getConceptDeclarations(), ...mm.getAssetDeclarations()];
    const hasTemplate = declarations.some(
      (d) => d.getNamespace() === ast.namespace && Boolean(d.getDecorator('template')),
    );
    if (!hasTemplate) {
      return { ok: false, error: `Model '${ast.namespace}' must mark its root concept or asset with @template.` };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

/** Validates a JSON instance against a Concerto CTO model (`Serializer` with `validate: true`). */
export function validateInstance(modelCto: string, instanceJson: unknown): { ok: boolean; error?: string } {
  try {
    const mm = createOfflineModelManager(modelCto);
    const serializer = new Serializer(new Factory(mm), mm, { validate: true });
    serializer.fromJSON(instanceJson);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

function assembleTemplate(artifacts: TemplateArtifacts): Template {
  const pkg = {
    name: (artifacts.name ?? 'conformance-template').toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    version: '1.0.0',
    accordproject: { template: artifacts.kind ?? 'contract', runtime: 'typescript', cicero: CICERO_RANGE },
  };
  const template = new Template(pkg, null, {}, artifacts.requestJson ?? null, null, { offline: true }, null);
  const mm = template.getModelManager();
  loadBundledModels(mm);
  mm.addCTOModel(artifacts.modelCto, 'model.cto', true);
  mm.validateModelFiles();
  template.setTemplate(artifacts.templateMarkdown ?? '');
  if (artifacts.logicTs?.trim()) {
    template.getLogicManager().addLogicFile(artifacts.logicTs, 'logic/logic.ts');
  }
  if (artifacts.sampleJson) {
    template.getMetadata().setSampleData(artifacts.sampleJson);
  }
  template.validate({ offline: true });
  return template;
}

/**
 * Runs deterministic offline validation across model, data, TemplateMark drafting,
 * TypeScript logic compilation, and sandboxed `init()`/`trigger()` execution.
 */
export async function validateTemplateArtifacts(
  artifacts: TemplateArtifacts,
  options?: { currentTime?: string },
): Promise<ValidationResult> {
  const modelCheck = validateModel(artifacts.modelCto);
  if (!modelCheck.ok) return { ok: false, failedStage: 'model', error: modelCheck.error };

  const sampleCheck = validateInstance(artifacts.modelCto, artifacts.sampleJson);
  if (!sampleCheck.ok) return { ok: false, failedStage: 'data', error: sampleCheck.error };

  if (artifacts.requestJson !== undefined) {
    const reqCheck = validateInstance(artifacts.modelCto, artifacts.requestJson);
    if (!reqCheck.ok) return { ok: false, failedStage: 'data', error: reqCheck.error };
  }

  let template: Template;
  let renderedMarkdown: string | undefined;
  try {
    template = assembleTemplate(artifacts);
    if (artifacts.templateMarkdown !== undefined) {
      new TemplateMarkTransformer().fromMarkdownTemplate(
        { content: artifacts.templateMarkdown },
        template.getModelManager(),
        artifacts.kind ?? 'contract',
      );
      const processor = new TemplateArchiveProcessor(template);
      renderedMarkdown = String(
        await processor.draft(artifacts.sampleJson, 'markdown', {}, options?.currentTime),
      );
    }
  } catch (err) {
    return { ok: false, failedStage: 'template', error: errorMessage(err) };
  }

  if (!artifacts.logicTs?.trim()) {
    return { ok: true, renderedMarkdown };
  }

  const processor = new TemplateArchiveProcessor(template);
  try {
    const compiled = await processor.compileLogic();
    const errors = (compiled['logic/logic.ts']?.errors ?? []).filter((e) => e.category === 1);
    if (errors.length > 0) {
      return { ok: false, failedStage: 'logic-compile', error: errors.map((e) => e.renderedMessage).join('\n') };
    }
  } catch (err) {
    return { ok: false, failedStage: 'logic-compile', error: errorMessage(err) };
  }

  try {
    const initResult = await processor.init(artifacts.sampleJson, options?.currentTime);
    const triggerResult =
      artifacts.requestJson !== undefined
        ? await processor.trigger(artifacts.sampleJson, artifacts.requestJson, initResult.state, options?.currentTime)
        : undefined;
    return { ok: true, renderedMarkdown, initResult, triggerResult };
  } catch (err) {
    return { ok: false, failedStage: 'logic-runtime', error: errorMessage(err) };
  }
}
