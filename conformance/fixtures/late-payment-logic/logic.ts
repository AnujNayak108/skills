import type {
  ILatePaymentContract,
  ILatePaymentRequest,
  ILatePaymentResponse,
} from './generated/org.acme.latepayment@1.0.0';
import type { CurrencyCode } from './generated/org.accordproject.money@0.3.0';

class LatePaymentLogic extends TemplateLogic<ILatePaymentContract> {
  async trigger(
    data: ILatePaymentContract,
    request: ILatePaymentRequest,
  ): Promise<TriggerResponse> {
    if (data.forceMajeure && request.forceMajeure) {
      return {
        result: {
          $class: 'org.acme.latepayment@1.0.0.LatePaymentResponse',
          $timestamp: new Date().toISOString(),
          penalty: {
            $class: 'org.accordproject.money@0.3.0.MonetaryAmount',
            doubleValue: 0,
            currencyCode: 'USD' as CurrencyCode,
          },
        },
      };
    }

    const agreedDate = new Date(request.agreedPayment);
    const evalDate = request.$timestamp ? new Date(request.$timestamp) : new Date();
    const diffMs = Math.max(0, evalDate.getTime() - agreedDate.getTime());
    const daysOverdue = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
    const periods = Math.floor(daysOverdue / data.penaltyDuration.amount);
    const rawPenalty = periods * (data.penaltyPercentage / 100) * request.invoiceValue;
    const maxPenalty = (data.capPercentage / 100) * request.invoiceValue;
    const penaltyValue = Math.min(rawPenalty, maxPenalty);

    return {
      result: {
        $class: 'org.acme.latepayment@1.0.0.LatePaymentResponse',
        $timestamp: new Date().toISOString(),
        penalty: {
          $class: 'org.accordproject.money@0.3.0.MonetaryAmount',
          doubleValue: penaltyValue,
          currencyCode: 'USD' as CurrencyCode,
        },
      },
    };
  }
}

export default LatePaymentLogic;
