import { describe, expect, it } from 'vitest';
import {
  type TemplateArtifacts,
  type ValidationStage,
  loadConformanceFixtures,
  validateInstance,
  validateTemplateArtifacts,
} from '../src/validators.js';

const FIXED_NOW = '2026-12-20T12:00:00.000Z';

describe('Accord Project Skills Conformance Suite', () => {
  const fixtures = loadConformanceFixtures();

  describe('Positive fixtures', () => {
    it.each(fixtures)('validates $id deterministically end-to-end offline', async (fixture) => {
      const first = await validateTemplateArtifacts(fixture.artifacts, { currentTime: FIXED_NOW });
      const second = await validateTemplateArtifacts(fixture.artifacts, { currentTime: FIXED_NOW });

      expect(first.error).toBeUndefined();
      expect(first.ok).toBe(true);
      expect(first).toEqual(second);

      for (const snippet of fixture.expected.renderedContains) {
        expect(first.renderedMarkdown).toContain(snippet);
      }

      if (fixture.expected.triggerResultContains) {
        const trigger = first.triggerResult as { result?: Record<string, unknown> };
        expect(trigger.result).toMatchObject(fixture.expected.triggerResultContains);
      }
    });

    it('renders the {{else}} branch when an optional property is omitted', async () => {
      const optionalFixture = fixtures.find((f) => f.id === 'optional-and-clauses')!;
      const sample = { ...(optionalFixture.artifacts.sampleJson as Record<string, unknown>) };
      delete sample.loyaltyStatus;

      const result = await validateTemplateArtifacts(
        { ...optionalFixture.artifacts, sampleJson: sample },
        { currentTime: FIXED_NOW },
      );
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
