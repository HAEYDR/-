import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  PLATFORM_CURRENCY,
  PLATFORM_MONTHLY_PRICE_IQD,
  PLATFORM_YEARLY_ORIGINAL_PRICE_IQD,
  PLATFORM_YEARLY_PRICE_IQD,
  PLATFORM_YEARLY_SAVINGS_IQD,
  calculatePlatformEndDate,
  computeYearlySavings,
  formatIqdNumber,
  formatIqdPrice,
  getPlatformPlanSpec,
  getPlatformPlans,
  isOfficialPlatformPrice,
} from './pricing.ts';

describe('VIGORA official platform subscription pricing', () => {
  it('defines exact official IQD prices, durations, and annual savings', () => {
    assert.equal(PLATFORM_CURRENCY, 'IQD');
    assert.equal(PLATFORM_MONTHLY_PRICE_IQD, 25_000);
    assert.equal(PLATFORM_YEARLY_PRICE_IQD, 250_000);
    assert.equal(PLATFORM_YEARLY_ORIGINAL_PRICE_IQD, 300_000);
    assert.equal(PLATFORM_YEARLY_SAVINGS_IQD, 50_000);

    const { originalYearlyPrice, savings } = computeYearlySavings(25_000, 250_000);
    assert.equal(originalYearlyPrice, 300_000);
    assert.equal(savings, 50_000);
  });

  it('returns accurate plan specs for monthly (1 mo) and yearly (12 mo)', () => {
    const plans = getPlatformPlans();
    assert.equal(plans.length, 2);

    const monthly = getPlatformPlanSpec('monthly');
    assert.equal(monthly.durationMonths, 1);
    assert.equal(monthly.priceIqd, 25_000);
    assert.equal(monthly.originalPriceIqd, null);
    assert.equal(monthly.savingsIqd, 0);
    assert.equal(monthly.currency, 'IQD');

    const yearly = getPlatformPlanSpec('yearly');
    assert.equal(yearly.durationMonths, 12);
    assert.equal(yearly.priceIqd, 250_000);
    assert.equal(yearly.originalPriceIqd, 300_000);
    assert.equal(yearly.savingsIqd, 50_000);
    assert.equal(yearly.currency, 'IQD');
  });

  it('calculates subscription end dates accurately for 1 month and 12 months', () => {
    assert.equal(calculatePlatformEndDate('2026-01-15', 'monthly'), '2026-02-15');
    assert.equal(calculatePlatformEndDate('2026-01-15', 'yearly'), '2027-01-15');
    assert.equal(calculatePlatformEndDate('2026-12-20', 'monthly'), '2027-01-20');
    assert.equal(calculatePlatformEndDate('2026-12-20', 'yearly'), '2027-12-20');
  });

  it('validates official prices strictly and rejects tampered amounts or currencies', () => {
    assert.equal(isOfficialPlatformPrice('monthly', 25_000, 'IQD'), true);
    assert.equal(isOfficialPlatformPrice('yearly', 250_000, 'IQD'), true);

    assert.equal(isOfficialPlatformPrice('monthly', 24_999, 'IQD'), false);
    assert.equal(isOfficialPlatformPrice('monthly', 250_000, 'IQD'), false);
    assert.equal(isOfficialPlatformPrice('yearly', 300_000, 'IQD'), false);
    assert.equal(isOfficialPlatformPrice('yearly', 50_000, 'IQD'), false);
    assert.equal(isOfficialPlatformPrice('monthly', 25_000, 'USD'), false);
    assert.equal(isOfficialPlatformPrice('yearly', 250_000, 'USD'), false);
  });

  it('formats prices cleanly in tabular digits for Arabic and English', () => {
    assert.equal(formatIqdNumber(25_000), '25,000');
    assert.equal(formatIqdNumber(250_000), '250,000');
    assert.equal(formatIqdNumber(300_000), '300,000');
    assert.equal(formatIqdNumber(50_000), '50,000');
    assert.equal(formatIqdPrice(25_000, 'ar'), '25,000 دينار عراقي');
    assert.equal(formatIqdPrice(250_000, 'en'), '250,000 IQD');
  });
});

describe('Pricing security invariants across UI and Firestore rules', () => {
  it('enforces exact official IQD prices on platformPayments create in firestore.rules', () => {
    const rules = fs.readFileSync(path.resolve('firestore.rules'), 'utf8');
    assert.match(rules, /incoming\(\)\.currency == 'IQD'/);
    assert.match(rules, /incoming\(\)\.planCycle == 'monthly' && incoming\(\)\.amount == 25000/);
    assert.match(rules, /incoming\(\)\.planCycle == 'yearly' && incoming\(\)\.amount == 250000/);
  });

  it('removes editable platform price inputs from OwnerDashboard', () => {
    const ownerSource = fs.readFileSync(path.resolve('src/features/dashboards/OwnerDashboard.tsx'), 'utf8');
    assert.equal(ownerSource.includes('id="pp-amount"'), false);
    assert.equal(ownerSource.includes('id="pp-currency"'), false);
    assert.match(ownerSource, /amount:\s*selectedPlan\.priceIqd/);
    assert.match(ownerSource, /currency:\s*PLATFORM_CURRENCY/);
  });
});
