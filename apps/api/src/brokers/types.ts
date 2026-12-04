export interface ImportedHolding {
  asset_type: 'equity' | 'mutual_fund' | 'etf';
  symbol: string;
  name: string;
  exchange?: 'NSE' | 'BSE';
  quantity: number;
  avg_cost_paise: number;
  last_price_paise?: number;
}

export interface OrderRequest { side: 'buy' | 'sell'; symbol: string; quantity: number }

/** A broker integration. Real brokers (OAuth-based) implement the same shape later. */
export interface BrokerAdapter {
  readonly provider: string;
  importHoldings(content: string): ImportedHolding[];
  /** Absent for import-only adapters. Never called unless the order flag is on and the user confirmed. */
  placeOrder?(order: OrderRequest): Promise<{ broker_ref: string }>;
}
