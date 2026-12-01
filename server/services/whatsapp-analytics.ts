export type WabaPricingRow = {
  category: string;
  pricingType: string;
  country: string;
  volume: number;
  cost: number;
  billable: boolean;
};

export type ParsedWabaPricingAnalytics = {
  wabaId: string | null;
  wabaName: string | null;
  currency: string;
  ownerBusinessId: string | null;
  ownerBusinessName: string | null;
  totalCost: number;
  totalVolume: number;
  billableVolume: number;
  freeVolume: number;
  rows: WabaPricingRow[];
};

export type MetaMoneyAmount = {
  amount: number | null;
  currency: string | null;
};

export type ParsedExtendedCredit = {
  id: string;
  creditType: string | null;
  legalEntityName: string | null;
  balance: MetaMoneyAmount;
  creditAvailable: MetaMoneyAmount;
  maxBalance: MetaMoneyAmount;
};

function toFiniteNumber(value: unknown): number {
  const num = Number(value);
  return Number.isFinite(num) ? num : 0;
}

function isFreePricingType(pricingType: string): boolean {
  return pricingType.startsWith('FREE_');
}

function parseMetaMoney(raw: unknown): MetaMoneyAmount {
  if (raw == null) return { amount: null, currency: null };
  if (typeof raw === 'number' || typeof raw === 'string') {
    const parsed = Number(raw);
    return { amount: Number.isFinite(parsed) ? parsed : null, currency: null };
  }
  if (typeof raw === 'object') {
    const record = raw as Record<string, unknown>;
    const currency = typeof record.currency === 'string' && record.currency.trim()
      ? record.currency.trim().toUpperCase()
      : null;
    if (record.amount != null) {
      const parsed = Number(record.amount);
      return { amount: Number.isFinite(parsed) ? parsed : null, currency };
    }
    if (record.amount_in_hundredths != null) {
      const parsed = Number(record.amount_in_hundredths);
      return { amount: Number.isFinite(parsed) ? parsed / 100 : null, currency };
    }
  }
  return { amount: null, currency: null };
}

/**
 * Normaliza o retorno do campo `pricing_analytics` da Meta Graph API.
 */
export function parseWabaPricingAnalytics(payload: Record<string, unknown> | null | undefined): ParsedWabaPricingAnalytics {
  const record = payload && typeof payload === 'object' ? payload : {};
  const ownerBusiness =
    record.owner_business_info && typeof record.owner_business_info === 'object'
      ? (record.owner_business_info as Record<string, unknown>)
      : null;

  const currency =
    typeof record.currency === 'string' && record.currency.trim()
      ? record.currency.trim().toUpperCase()
      : 'USD';

  const pricingAnalytics =
    record.pricing_analytics && typeof record.pricing_analytics === 'object'
      ? (record.pricing_analytics as Record<string, unknown>)
      : {};
  const dataPoints = Array.isArray(pricingAnalytics.data_points) ? pricingAnalytics.data_points : [];

  const grouped = new Map<string, WabaPricingRow>();
  let totalCost = 0;
  let totalVolume = 0;
  let billableVolume = 0;
  let freeVolume = 0;

  for (const rawPoint of dataPoints) {
    if (!rawPoint || typeof rawPoint !== 'object') continue;
    const point = rawPoint as Record<string, unknown>;

    const category =
      typeof point.pricing_category === 'string' && point.pricing_category.trim()
        ? point.pricing_category.trim().toUpperCase()
        : 'OUTROS';
    const pricingType =
      typeof point.pricing_type === 'string' && point.pricing_type.trim()
        ? point.pricing_type.trim().toUpperCase()
        : 'UNKNOWN';
    const country =
      typeof point.country === 'string' && point.country.trim()
        ? point.country.trim().toUpperCase()
        : 'UNKNOWN';

    const volume = Math.max(0, Math.round(toFiniteNumber(point.volume)));
    const cost = Math.max(0, toFiniteNumber(point.cost));
    const billable = !isFreePricingType(pricingType) && (pricingType === 'REGULAR' || cost > 0);

    totalCost += cost;
    totalVolume += volume;
    if (billable) {
      billableVolume += volume;
    } else {
      freeVolume += volume;
    }

    const key = `${category}:${pricingType}:${country}`;
    const existing = grouped.get(key) ?? {
      category,
      pricingType,
      country,
      volume: 0,
      cost: 0,
      billable,
    };
    existing.volume += volume;
    existing.cost += cost;
    existing.billable = existing.billable || billable;
    grouped.set(key, existing);
  }

  const rows = [...grouped.values()]
    .map((row) => ({ ...row, cost: Number(row.cost.toFixed(6)) }))
    .sort((a, b) => {
      if (b.cost !== a.cost) return b.cost - a.cost;
      return b.volume - a.volume;
    });

  return {
    wabaId: typeof record.id === 'string' ? record.id : null,
    wabaName: typeof record.name === 'string' ? record.name : null,
    currency,
    ownerBusinessId: ownerBusiness && typeof ownerBusiness.id === 'string' ? ownerBusiness.id : null,
    ownerBusinessName: ownerBusiness && typeof ownerBusiness.name === 'string' ? ownerBusiness.name : null,
    totalCost: Number(totalCost.toFixed(6)),
    totalVolume,
    billableVolume,
    freeVolume,
    rows,
  };
}

/**
 * Normaliza as linhas de crédito corporativas (`extendedcredits`) da Meta.
 */
export function parseExtendedCredits(items: unknown): ParsedExtendedCredit[] {
  if (!Array.isArray(items)) return [];

  return items
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => ({
      id: typeof item.id === 'string' ? item.id : String(item.id ?? ''),
      creditType: typeof item.credit_type === 'string' ? item.credit_type : null,
      legalEntityName: typeof item.legal_entity_name === 'string' ? item.legal_entity_name : null,
      balance: parseMetaMoney(item.balance),
      creditAvailable: parseMetaMoney(item.credit_available),
      maxBalance: parseMetaMoney(item.max_balance),
    }))
    .filter((credit) => credit.id.length > 0);
}
