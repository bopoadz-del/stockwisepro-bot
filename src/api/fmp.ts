import axios from 'axios';
import { config } from '../config';
import { logger } from '../utils/logger';
import { QuotaGuard, intEnv } from '../utils/quota';

// FMP free plan = 250 requests/day. Stay under it with headroom.
const fmpQuota = new QuotaGuard('fmp', intEnv('FMP_DAILY_LIMIT', 230), 'day');

const BASE_V3 = 'https://financialmodelingprep.com/api/v3';
const BASE_STABLE = 'https://financialmodelingprep.com/stable';
const BASE_V4 = 'https://financialmodelingprep.com/api/v4';

export interface FMPQuote {
  symbol: string;
  name: string;
  price: number;
  change: number;
  changesPercentage: number;
  changePercentage?: number; // stable endpoint uses this
  dayLow: number;
  dayHigh: number;
  yearHigh: number;
  yearLow: number;
  marketCap: number;
  avgVolume?: number;
  volume: number;
  open?: number;
  previousClose?: number;
  eps?: number;
  pe?: number;
  earningsAnnouncement?: string;
  sharesOutstanding?: number;
  timestamp?: number;
  exchange?: string;
  priceAvg50?: number;
  priceAvg200?: number;
}

export interface FMPKeyMetrics {
  symbol: string;
  revenuePerShare: number;
  netIncomePerShare: number;
  marketCap: number;
  currentRatio: number;
  debtToEquity: number;
  roe: number;
  priceToBookRatio: number;
  priceToSalesRatio: number;
  dividendYield: number;
  payoutRatio: number;
  grahamNumber: number;
  peRatio: number;
  pbRatio: number;
  freeCashFlowPerShare: number;
  debtToAssets: number;
  netDebtToEBITDA: number;
  interestCoverage: number;
  returnOnAssets: number;
  returnOnEquity: number;
  returnOnCapitalEmployed: number;
  earningsYield: number;
  freeCashFlowYield: number;
  capexToRevenue: number;
  capexToDepreciation: number;
  revenueGrowth: number;
  netIncomeGrowth: number;
  freeCashFlowGrowth: number;
  grossProfitMargin: number;
  ebitdaMargin: number;
  operatingProfitMargin: number;
  netProfitMargin: number;
  [key: string]: number | string | undefined;
}

export interface FMPRating {
  symbol: string;
  date: string;
  rating: string;
  ratingScore: number;
  ratingRecommendation: string;
  ratingDetailsDCFScore: number;
  ratingDetailsDCFRecommendation: string;
  ratingDetailsROEScore: number;
  ratingDetailsROERecommendation: string;
  ratingDetailsROAScore: number;
  ratingDetailsROARecommendation: string;
  ratingDetailsDEScore: number;
  ratingDetailsDERecommendation: string;
  ratingDetailsPEScore: number;
  ratingDetailsPERecommendation: string;
  ratingDetailsPBScore: number;
  ratingDetailsPBRecommendation: string;
}

export interface FMPDCF {
  symbol: string;
  date: string;
  dcf: number;
  'Stock Price': number;
}

export interface FMPInsiderTrade {
  symbol: string;
  filingDate: string;
  transactionDate: string;
  reportingCik: string;
  companyCik: string;
  transactionType: string;
  securitiesOwned: number;
  reportingName: string;
  typeOfOwner: string;
  acquisitionOrDisposition: string;
  directOrIndirect: string;
  formType: string;
  securitiesTransacted: number;
  price: number;
  securityName: string;
  url: string;
}

export interface FMPIncomeStatement {
  date: string;
  symbol: string;
  revenue: number;
  netIncome: number;
  operatingIncome: number;
  grossProfit: number;
  researchAndDevelopmentExpenses?: number;
}

export interface FMPBalanceSheet {
  date: string;
  symbol: string;
  totalAssets: number;
  totalLiabilities: number;
  totalCurrentAssets: number;
  totalCurrentLiabilities: number;
  retainedEarnings: number;
  commonStock?: number;
}

class FMPClient {
  public readonly enabled: boolean;

  constructor() {
    this.enabled = !!config.fmpApiKey;
    if (!this.enabled) {
      logger.info('FMP client disabled (no FMP_API_KEY)');
    } else {
      logger.info('FMP client initialized');
    }
  }

  private async getV3<T>(path: string, params: Record<string, string | number> = {}): Promise<T | null> {
    if (!this.enabled) return null;
    if (!(await fmpQuota.take())) return null;
    try {
      const res = await axios.get<T>(`${BASE_V3}${path}`, {
        params: { ...params, apikey: config.fmpApiKey },
        timeout: 10000,
      });
      return res.data;
    } catch (err) {
      logger.warn('FMP v3 request failed', { path, error: String(err) });
      return null;
    }
  }

  private async getStable<T>(path: string, params: Record<string, string | number> = {}): Promise<T | null> {
    if (!this.enabled) return null;
    if (!(await fmpQuota.take())) return null;
    try {
      const res = await axios.get<T>(`${BASE_STABLE}${path}`, {
        params: { ...params, apikey: config.fmpApiKey },
        timeout: 10000,
      });
      return res.data;
    } catch (err) {
      logger.warn('FMP stable request failed', { path, error: String(err) });
      return null;
    }
  }

  private async getV4<T>(path: string, params: Record<string, string | number> = {}): Promise<T | null> {
    if (!this.enabled) return null;
    if (!(await fmpQuota.take())) return null;
    try {
      const res = await axios.get<T>(`${BASE_V4}${path}`, {
        params: { ...params, apikey: config.fmpApiKey },
        timeout: 10000,
      });
      return res.data;
    } catch (err) {
      logger.warn('FMP v4 request failed', { path, error: String(err) });
      return null;
    }
  }

  async getQuote(symbol: string): Promise<FMPQuote | null> {
    // Use stable endpoint (legacy v3 is deprecated for new free-tier users)
    const data = await this.getStable<FMPQuote[]>('/quote', { symbol: symbol.toUpperCase() });
    if (!data || data.length === 0) {
      // Fallback to v3 for legacy users
      const v3data = await this.getV3<FMPQuote[]>(`/quote/${symbol.toUpperCase()}`);
      return v3data?.[0] || null;
    }
    const q = data[0];
    // Normalize field names between stable and v3
    if (q.changePercentage !== undefined && q.changesPercentage === undefined) {
      q.changesPercentage = q.changePercentage;
    }
    return q;
  }

  async getKeyMetrics(symbol: string): Promise<FMPKeyMetrics | null> {
    // Try free tier v3 endpoint first, fall back to stable ttm
    const data = await this.getV3<FMPKeyMetrics[]>(`/key-metrics/${symbol.toUpperCase()}`);
    if (data && data.length > 0) return data[0];
    const stable = await this.getStable<FMPKeyMetrics[]>(`/key-metrics-ttm/${symbol.toUpperCase()}`);
    return stable?.[0] || null;
  }

  async getRatings(symbol: string): Promise<FMPRating | null> {
    // Try free tier v3 endpoint first, fall back to stable snapshot
    const data = await this.getV3<FMPRating[]>(`/rating/${symbol.toUpperCase()}`);
    if (data && data.length > 0) return data[0];
    const stable = await this.getStable<FMPRating[]>(`/ratings-snapshot/${symbol.toUpperCase()}`);
    return stable?.[0] || null;
  }

  async getDCF(symbol: string): Promise<FMPDCF | null> {
    const data = await this.getV3<FMPDCF[]>(`/discounted-cash-flow/${symbol.toUpperCase()}`);
    return data?.[0] || null;
  }

  async getInsiderTrading(symbol: string, limit = 20): Promise<FMPInsiderTrade[]> {
    const data = await this.getV4<FMPInsiderTrade[]>(`/insider-trading`, {
      symbol: symbol.toUpperCase(),
      page: 0,
      limit,
    });
    return data || [];
  }

  async getIncomeStatements(symbol: string, limit = 5): Promise<FMPIncomeStatement[]> {
    const data = await this.getV3<FMPIncomeStatement[]>(`/income-statement/${symbol.toUpperCase()}`, { limit });
    return data || [];
  }

  async getBalanceSheets(symbol: string, limit = 5): Promise<FMPBalanceSheet[]> {
    const data = await this.getV3<FMPBalanceSheet[]>(`/balance-sheet-statement/${symbol.toUpperCase()}`, { limit });
    return data || [];
  }

  async searchSymbols(query: string, limit = 10): Promise<Array<{ symbol: string; name: string; currency?: string; stockExchange?: string; exchangeShortName?: string }>> {
    const data = await this.getV3<any[]>('/search', { query, limit });
    return (data || []).map((item: any) => ({
      symbol: item.symbol || '',
      name: item.name || '',
      currency: item.currency,
      stockExchange: item.stockExchange,
      exchangeShortName: item.exchangeShortName,
    })).filter((item) => item.symbol && item.name);
  }
}

export const fmp = new FMPClient();
