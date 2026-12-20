import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  type TemplateArtifacts,
  type ValidationStage,
  validateInstance,
  validateTemplateArtifacts,
} from '../src/validators.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES_DIR = path.resolve(__dirname, '../fixtures');
const FIXED_NOW = '2026-12-20T12:00:00.000Z';

function loadFixture(name: string): TemplateArtifacts {
  const dir = path.join(FIXTURES_DIR, name);
  const read = (file: string) => fs.readFileSync(path.join(dir, file), 'utf8');
  const exists = (file: string) => fs.existsSync(path.join(dir, file));
  return {
    name,
    kind: 'contract',
    modelCto: read('model.cto'),
    templateMarkdown: exists('grammar.tem.md') ? read('grammar.tem.md') : undefined,
    sampleJson: JSON.parse(read('sample.json')) as unknown,
    requestJson: exists('request.json') ? (JSON.parse(read('request.json')) as unknown) : undefined,
    logicTs: exists('logic.ts') ? read('logic.ts') : undefined,
  };
}

const positiveFixtureNames = fs
  .readdirSync(FIXTURES_DIR, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && entry.name !== 'bundled-models')
  .map((entry) => entry.name)
  .sort();

describe('Accord Project Skills Conformance Suite', () => {
  describe('Positive fixtures', () => {
    it.each(positiveFixtureNames)('validates %s end-to-end offline', async (name) => {
      const artifacts = loadFixture(name);
      const result = await validateTemplateArtifacts(artifacts, { currentTime: FIXED_NOW });

      expect(result.error).toBeUndefined();
      expect(result.ok).toBe(true);
      expect(result.renderedMarkdown).toBeTruthy();

      if (name === 'optional-and-clauses') {
        expect(result.renderedMarkdown).toContain('Summary for John Doe (8 chars)');
        expect(result.renderedMarkdown).toContain('Loyalty status: Gold.');
        expect(result.renderedMarkdown).toContain('Address: 1 Main Street, Boston, MA, USA');
        expect(result.renderedMarkdown).toContain('WIDGET-A (2)');
        expect(result.renderedMarkdown).toContain('WIDGET-B (5)');
      }
      if (name === 'counter-logic') {
        const trigger = result.triggerResult as { result?: { newCount?: number } };
        expect(trigger.result?.newCount).toBe(2);
      }
      if (name === 'late-payment-logic') {
        const trigger = result.triggerResult as { result?: { penalty?: { doubleValue?: number; currencyCode?: string } } };
        expect(trigger.result?.penalty?.doubleValue).toBe(525);
        expect(trigger.result?.penalty?.currencyCode).toBe('USD');
      }
    });

    it('renders the {{else}} branch when an optional property is omitted', async () => {
      const artifacts = loadFixture('optional-and-clauses');
      const sample = { ...(artifacts.sampleJson as Record<string, unknown>) };
      delete sample.loyaltyStatus;

      const result = await validateTemplateArtifacts({ ...artifacts, sampleJson: sample }, { currentTime: FIXED_NOW });
      expect(result.ok).toBe(true);
      expect(result.renderedMarkdown).toContain('No loyalty status on file.');
    });
  });

  describe('Negative conformance cases', () => {
    const cases: Array<{ name: string; stage: ValidationStage; pattern: RegExp; artifacts: TemplateArtifacts }> = [
      {
        name: 'capitalized-optional',
        stage: 'model',
        pattern: /Expected|Syntax|Parse/i,
        artifacts: {
          modelCto: `namespace org.acme.badopt@1.0.0\n@template\nconcept User { o String nickname Optional }`,
          sampleJson: { $class: 'org.acme.badopt@1.0.0.User' },
        },
      },
      {
        name: 'missing-template-decorator',
        stage: 'model',
        pattern: /@template/i,
        artifacts: {
          modelCto: `namespace org.acme.notpl@1.0.0\nconcept Plain { o String title }`,
          sampleJson: { $class: 'org.acme.notpl@1.0.0.Plain', title: 'Test' },
        },
      },
      {
        name: 'non-iso-datetime',
        stage: 'data',
        pattern: /DateTime|Invalid|format|ISO|ValidationException/i,
        artifacts: {
          modelCto: `namespace org.acme.dt@1.0.0\n@template\nconcept Notice { o DateTime effectiveDate }`,
          templateMarkdown: 'Effective: {{effectiveDate}}',
          sampleJson: { $class: 'org.acme.dt@1.0.0.Notice', effectiveDate: 'not-an-iso-datetime' },
        },
      },
      {
        name: 'unguarded-optional',
        stage: 'template',
        pattern: /Optional properties used without guards/i,
        artifacts: {
          modelCto: `namespace org.acme.opt@1.0.0\n@template\nconcept User { o String name\n o String nickname optional }`,
          templateMarkdown: 'Hello {{name}}, aka {{nickname}}!',
          sampleJson: { $class: 'org.acme.opt@1.0.0.User', name: 'Alice' },
        },
      },
      {
        name: 'runtime-enum-import',
        stage: 'logic-runtime',
        pattern: /Failed to resolve module specifier|generated|ERR_UNSUPPORTED/i,
        artifacts: {
          modelCto: `namespace org.acme.enumfail@1.0.0
import org.accordproject.contract@0.2.0.Contract
import org.accordproject.runtime@0.2.0.{Request, Response}
import org.accordproject.money@0.3.0.{MonetaryAmount, CurrencyCode}
@template
asset PaymentContract extends Contract { o Double baseAmount }
transaction PaymentRequest extends Request { o Double multiplier }
transaction PaymentResponse extends Response { o MonetaryAmount total }`,
          templateMarkdown: 'Base: {{baseAmount}}',
          sampleJson: {
            $class: 'org.acme.enumfail@1.0.0.PaymentContract',
            contractId: 'c1',
            $identifier: 'c1',
            baseAmount: 100,
          },
          requestJson: {
            $class: 'org.acme.enumfail@1.0.0.PaymentRequest',
            $timestamp: FIXED_NOW,
            multiplier: 2,
          },
          logicTs: `import type { IPaymentContract, IPaymentRequest } from './generated/org.acme.enumfail@1.0.0';
import { CurrencyCode } from './generated/org.accordproject.money@0.3.0';
class BadLogic extends TemplateLogic<IPaymentContract> {
  async trigger(data: IPaymentContract, request: IPaymentRequest): Promise<TriggerResponse> {
    return {
      result: {
        $class: 'org.acme.enumfail@1.0.0.PaymentResponse',
        $timestamp: new Date().toISOString(),
        total: {
          $class: 'org.accordproject.money@0.3.0.MonetaryAmount',
          doubleValue: data.baseAmount * request.multiplier,
          currencyCode: CurrencyCode.USD,
        },
      },
    };
  }
}
export default BadLogic;`,
        },
      },
    ];

    it.each(cases)('rejects $name at $stage', async ({ stage, pattern, artifacts }) => {
      const result = await validateTemplateArtifacts(artifacts, { currentTime: FIXED_NOW });
      expect(result.ok).toBe(false);
      expect(result.failedStage).toBe(stage);
      expect(result.error).toMatch(pattern);
    });

    it('rejects numeric timestamps for DateTime fields', () => {
      const result = validateInstance(
        `namespace org.acme.dt@1.0.0\n@template\nconcept Notice { o DateTime issuedAt }`,
        { $class: 'org.acme.dt@1.0.0.Notice', issuedAt: 1734696000000 },
      );
      expect(result.ok).toBe(false);
    });
  });
});
