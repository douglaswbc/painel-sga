import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseExtendedCredits,
  parseWabaPricingAnalytics,
} from '../services/whatsapp-analytics.js';

test('parseWabaPricingAnalytics agrega moeda, custo total, tarifadas vs gratuitas e linhas', () => {
  const result = parseWabaPricingAnalytics({
    id: '1234567890',
    name: 'SGA Frota',
    currency: 'brl',
    owner_business_info: {
      id: '9988776655',
      name: 'SGA Business',
    },
    pricing_analytics: {
      data_points: [
        {
          pricing_category: 'UTILITY',
          pricing_type: 'REGULAR',
          country: 'BR',
          volume: 10,
          cost: 0.35,
        },
        {
          pricing_category: 'UTILITY',
          pricing_type: 'REGULAR',
          country: 'BR',
          volume: 5,
          cost: 0.175,
        },
        {
          pricing_category: 'MARKETING',
          pricing_type: 'REGULAR',
          country: 'BR',
          volume: 2,
          cost: 0.6434,
        },
        {
          pricing_category: 'SERVICE',
          pricing_type: 'FREE_CUSTOMER_SERVICE',
          country: 'BR',
          volume: 14,
          cost: 0,
        },
        {
          pricing_category: 'MARKETING',
          pricing_type: 'FREE_ENTRY_POINT',
          country: 'US',
          volume: 3,
          cost: 0,
        },
      ],
    },
  });

  assert.equal(result.wabaId, '1234567890');
  assert.equal(result.wabaName, 'SGA Frota');
  assert.equal(result.currency, 'BRL');
  assert.equal(result.ownerBusinessId, '9988776655');
  assert.equal(result.totalVolume, 34);
  assert.equal(result.billableVolume, 17);
  assert.equal(result.freeVolume, 17);
  assert.equal(result.totalCost, 1.1684);
  assert.equal(result.rows.length, 4);
  assert.deepEqual(result.rows[0], {
    category: 'MARKETING',
    pricingType: 'REGULAR',
    country: 'BR',
    volume: 2,
    cost: 0.6434,
    billable: true,
  });
  assert.deepEqual(result.rows[1], {
    category: 'UTILITY',
    pricingType: 'REGULAR',
    country: 'BR',
    volume: 15,
    cost: 0.525,
    billable: true,
  });
});

test('parseWabaPricingAnalytics trata payload vazio com fallback seguro', () => {
  const result = parseWabaPricingAnalytics({});
  assert.equal(result.currency, 'USD');
  assert.equal(result.totalCost, 0);
  assert.equal(result.totalVolume, 0);
  assert.equal(result.billableVolume, 0);
  assert.equal(result.freeVolume, 0);
  assert.deepEqual(result.rows, []);
});

test('parseExtendedCredits normaliza saldos em objeto, centésimos e numéricos', () => {
  const credits = parseExtendedCredits([
    {
      id: 'cred-1',
      credit_type: 'LINE_OF_CREDIT',
      legal_entity_name: 'SGA Locadora LTDA',
      balance: { amount: '125.50', currency: 'brl' },
      credit_available: { amount_in_hundredths: 87450, currency: 'BRL' },
      max_balance: 1000,
    },
    {
      credit_type: 'INVALID_NO_ID',
    },
  ]);

  assert.equal(credits.length, 1);
  assert.deepEqual(credits[0], {
    id: 'cred-1',
    creditType: 'LINE_OF_CREDIT',
    legalEntityName: 'SGA Locadora LTDA',
    balance: { amount: 125.5, currency: 'BRL' },
    creditAvailable: { amount: 874.5, currency: 'BRL' },
    maxBalance: { amount: 1000, currency: null },
  });
});
