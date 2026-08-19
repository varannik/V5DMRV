/**
 * Carbon Credit Pricing Configuration
 * 
 * Real-world market prices for carbon removal credits by registry
 * Prices are in USD per tonne of CO2 (tCO2)
 * 
 * Updated: November 2024
 * Source: Market data from Puro.earth, CDR.fyi, Frontier Climate
 */

export interface CarbonCreditPrice {
  registry: string;
  registryName: string;
  methodology: string;
  minPrice: number;
  avgPrice: number;
  maxPrice: number;
  currency: string;
  notes: string;
  lastUpdated: string;
}

export const CARBON_CREDIT_PRICES: Record<string, CarbonCreditPrice> = {
  // ============================================================================
  // PURO.EARTH - Carbon Removal Credits (CORC)
  // ============================================================================
  'PURO': {
    registry: 'PURO',
    registryName: 'Puro.earth',
    methodology: 'Carbon Removal (CORC)',
    minPrice: 150,
    avgPrice: 250,
    maxPrice: 400,
    currency: 'USD',
    notes: 'High-quality permanent carbon removal credits. Prices vary by removal method and permanence. Mineralization typically commands premium pricing.',
    lastUpdated: '2024-11-14'
  },
  
  'Puro.earth': {
    registry: 'Puro.earth',
    registryName: 'Puro.earth',
    methodology: 'Carbon Removal (CORC)',
    minPrice: 150,
    avgPrice: 250,
    maxPrice: 400,
    currency: 'USD',
    notes: 'High-quality permanent carbon removal credits. Prices vary by removal method and permanence. Mineralization typically commands premium pricing.',
    lastUpdated: '2024-11-14'
  },

  // PURO Specific Methodologies
  'C03000000-DACCS': {
    registry: 'PURO',
    registryName: 'Puro.earth',
    methodology: 'Direct Air Capture with Carbon Storage (DACCS)',
    minPrice: 200,
    avgPrice: 300,
    maxPrice: 500,
    currency: 'USD',
    notes: 'Premium pricing for DAC + geological/mineralization storage. High permanence (10,000+ years).',
    lastUpdated: '2024-11-14'
  },

  // ============================================================================
  // ISOMETRIC - Enhanced Rock Weathering & Mineralization
  // ============================================================================
  'ISOMETRIC': {
    registry: 'ISOMETRIC',
    registryName: 'Isometric',
    methodology: 'Enhanced Rock Weathering / Mineralization',
    minPrice: 180,
    avgPrice: 280,
    maxPrice: 450,
    currency: 'USD',
    notes: 'Premium pricing for permanent mineralization-based removal. Rigorous MRV standards.',
    lastUpdated: '2024-11-14'
  },

  'Isometric': {
    registry: 'Isometric',
    registryName: 'Isometric',
    methodology: 'Enhanced Rock Weathering / Mineralization',
    minPrice: 180,
    avgPrice: 280,
    maxPrice: 450,
    currency: 'USD',
    notes: 'Premium pricing for permanent mineralization-based removal. Rigorous MRV standards.',
    lastUpdated: '2024-11-14'
  },

  'ISO000000': {
    registry: 'Isometric',
    registryName: 'Isometric',
    methodology: 'Carbon Mineralization',
    minPrice: 180,
    avgPrice: 280,
    maxPrice: 450,
    currency: 'USD',
    notes: 'Permanent storage via CO2 mineralization. High-quality credits with advanced MRV.',
    lastUpdated: '2024-11-14'
  },

  // ============================================================================
  // DEFAULT / FALLBACK
  // ============================================================================
  'DEFAULT': {
    registry: 'DEFAULT',
    registryName: 'Market Average',
    methodology: 'Carbon Removal',
    minPrice: 150,
    avgPrice: 250,
    maxPrice: 400,
    currency: 'USD',
    notes: 'Average market pricing for high-quality carbon removal credits.',
    lastUpdated: '2024-11-14'
  }
};

/**
 * Get carbon credit pricing for a specific registry/methodology
 * 
 * @param registryCode - Registry code (e.g., "PURO", "Isometric")
 * @param methodologyCode - Optional methodology code (e.g., "C03000000-DACCS")
 * @returns CarbonCreditPrice object with pricing information
 */
export function getCarbonCreditPrice(
  registryCode?: string | null,
  methodologyCode?: string | null
): CarbonCreditPrice {
  // Priority 1: Try exact methodology match
  if (methodologyCode && CARBON_CREDIT_PRICES[methodologyCode]) {
    return CARBON_CREDIT_PRICES[methodologyCode];
  }

  // Priority 2: Try registry match
  if (registryCode) {
    // Try exact match
    if (CARBON_CREDIT_PRICES[registryCode]) {
      return CARBON_CREDIT_PRICES[registryCode];
    }

    // Try case-insensitive match
    const upperRegistry = registryCode.toUpperCase();
    if (CARBON_CREDIT_PRICES[upperRegistry]) {
      return CARBON_CREDIT_PRICES[upperRegistry];
    }

    // Try partial match
    const matchingKey = Object.keys(CARBON_CREDIT_PRICES).find(
      key => key.toUpperCase().includes(upperRegistry) || upperRegistry.includes(key.toUpperCase())
    );
    if (matchingKey) {
      return CARBON_CREDIT_PRICES[matchingKey];
    }
  }

  // Priority 3: Default fallback
  return CARBON_CREDIT_PRICES.DEFAULT;
}

/**
 * Calculate revenue from carbon credits
 * 
 * @param tCO2 - Tonnes of CO2 removed (net_co2_removal)
 * @param priceType - 'min' | 'avg' | 'max'
 * @param registryCode - Registry code
 * @param methodologyCode - Optional methodology code
 * @returns Revenue in USD
 */
export function calculateCarbonCreditRevenue(
  tCO2: number,
  priceType: 'min' | 'avg' | 'max' = 'avg',
  registryCode?: string | null,
  methodologyCode?: string | null
): number {
  const pricing = getCarbonCreditPrice(registryCode, methodologyCode);
  const pricePerTonne = pricing[priceType === 'min' ? 'minPrice' : priceType === 'max' ? 'maxPrice' : 'avgPrice'];
  return tCO2 * pricePerTonne;
}

/**
 * Format revenue as currency string
 */
export function formatRevenue(amount: number, currency: string = 'USD'): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: 0,
    maximumFractionDigits: 0
  }).format(amount);
}

/**
 * Get price range display string
 */
export function getPriceRangeDisplay(registryCode?: string | null, methodologyCode?: string | null): string {
  const pricing = getCarbonCreditPrice(registryCode, methodologyCode);
  return `$${pricing.minPrice}-${pricing.maxPrice}`;
}

