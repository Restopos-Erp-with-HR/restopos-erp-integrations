import { createHmac } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { PaymentsService } from './payments.service';

describe('PaymentsService webhook verification', () => {
  const tapSecret = 'sk_test_tap_secret';
  const moyasarWebhookSecret = 'moyasar-webhook-secret';
  let service: PaymentsService;

  beforeEach(() => {
    const config = {
      get: jest.fn((key: string) => {
        if (key === 'tapSecretKey') return tapSecret;
        if (key === 'moyasarWebhookSecret') return moyasarWebhookSecret;
        return undefined;
      }),
    } as unknown as ConfigService;
    service = new PaymentsService({} as never, config);
  });

  it('accepts a valid Tap charge webhook hashstring', () => {
    const payload = {
      id: 'chg_test_123',
      amount: 10,
      currency: 'SAR',
      status: 'CAPTURED',
      reference: { gateway: 'gw_123', payment: 'pay_123' },
      transaction: { created: '1730000000000' },
    };
    const canonical =
      'x_idchg_test_123' +
      'x_amount10.00' +
      'x_currencySAR' +
      'x_gateway_referencegw_123' +
      'x_payment_referencepay_123' +
      'x_statusCAPTURED' +
      'x_created1730000000000';
    const hash = createHmac('sha256', tapSecret)
      .update(canonical)
      .digest('hex');

    expect(() => service.verifyTapWebhook(payload, hash)).not.toThrow();
  });

  it('rejects an invalid Tap charge webhook hashstring', () => {
    expect(() =>
      service.verifyTapWebhook(
        {
          id: 'chg_test_123',
          amount: 10,
          currency: 'SAR',
          status: 'CAPTURED',
          transaction: { created: '1730000000000' },
        },
        'invalid',
      ),
    ).toThrow('Invalid payment webhook signature');
  });

  it('accepts a Moyasar webhook only with the configured shared secret', () => {
    expect(() =>
      service.verifyMoyasarWebhook({
        id: 'evt_123',
        type: 'payment_paid',
        secret_token: moyasarWebhookSecret,
      }),
    ).not.toThrow();
  });

  it('rejects a Moyasar webhook with the wrong shared secret', () => {
    expect(() =>
      service.verifyMoyasarWebhook({
        id: 'evt_123',
        type: 'payment_paid',
        secret_token: 'wrong-secret',
      }),
    ).toThrow('Invalid payment webhook signature');
  });
});
