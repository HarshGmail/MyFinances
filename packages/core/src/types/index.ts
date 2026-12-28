export interface AdjClose {
  adjclose: number[];
}

export interface BulkExpensePayload {
  expenses: ExpensePayload[];
}

export interface Chart {
  result: ChartResult[];
  error: ChartError | null;
}

export interface ChartError {
  code: string;
  description: string;
}

export interface ChartResult {
  meta: StockMeta;
  timestamp: number[];
  indicators: Indicators;
}

export interface CoinCandle {
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  time: number;
}

export interface CoinPricesResponse {
  success: boolean;
  message: string;
  data: { [coinName: string]: number | null };
}

export interface CoinSearchResult {
  id: string;
  name: string;
  symbol: string;
  rank: number;
  is_new: boolean;
  is_active: boolean;
  type: 'coin' | 'token';
}

export interface CoinTickerChange {
  price: number;
  changePct24h: number;
}

export interface CoinTickerChangesResponse {
  success: boolean;
  data: { [coinName: string]: CoinTickerChange | null };
}

export interface CryptoPortfolioItem {
  coinName: string;
  totalQuantity: number;
  totalInvested: number;
  avgPurchasePrice: number;
  currentPrice: number;
  currentValue: number;
  profitLoss: number;
  profitLossPercentage: number;
  lastUpdated: string;
}

export interface CryptoPortfolioResponse {
  data: CryptoPortfolioItem[];
  summary: CryptoPortfolioSummary;
}

export interface CryptoPortfolioSummary {
  totalInvested: number;
  totalCurrentValue: number;
  totalProfitLoss: number;
  totalProfitLossPercentage: number;
}

export interface CryptoTransaction {
  _id: string;
  type: 'credit' | 'debit';
  date: string;
  coinPrice: number;
  quantity: number;
  amount: number;
  coinName: string;
  coinSymbol: string;
  userId?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface CurrentTradingPeriod {
  pre: TradingPeriod;
  regular: TradingPeriod;
  post: TradingPeriod;
}

export interface EmailIntegrationStatus {
  connected: boolean;
  accounts: LinkedEmailAccount[];
}

export type SyncSource = 'cdsl' | 'safegold' | 'coindcx';

export interface SyncSourceReport {
  new: number;
  duplicatesSkipped: number;
  errors: string[];
}

export interface EmailSyncPreview {
  mutualFunds: ParsedMFTransaction[];
  gold: ParsedGoldTransaction[];
  stocks: ParsedEmailStockHolding[];
  crypto: ParsedCryptoEmailTransaction[];
  duplicatesSkipped: number;
  errors: string[];
  perSource?: Partial<Record<SyncSource, SyncSourceReport>>;
}

export interface EpfAccount {
  _id: string;
  userId: string;
  organizationName: string;
  epfAmount: number;
  creditDay: number;
  startDate: string;
  createdAt: string;
  updatedAt: string;
}

export interface EpfAccountPayload {
  organizationName: string;
  epfAmount: number;
  creditDay: number;
  startDate: Date;
}

export interface EpfBulkUpdatePayload {
  accounts: Array<{
    organizationName: string;
    epfAmount: number;
    creditDay: number;
    startDate: string;
  }>;
}

export interface EpfParsedSegment {
  organizationName: string;
  epfAmount: number;
  creditDay: number;
  startDate: string;
  alreadyExists: boolean;
}

export interface EpfPassbookParseResult {
  segments: EpfParsedSegment[];
  uan: string;
  establishmentName: string;
}

export interface EpfTimelineSummary {
  totalCurrentBalance: number;
  totalContributions: number;
  totalInterest: number;
  timeline: TimelineRow[];
}

export interface Expense {
  _id: string;
  userId: string;
  tag: string;
  expenseAmount: number;
  expenseName: string;
  expenseFrequency: string;
  isFixed?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface ExpensePayload {
  tag: string;
  expenseAmount: number;
  expenseName: string;
  expenseFrequency: string;
  isFixed?: boolean;
}

export interface ExpenseResponse {
  success: boolean;
  data: Expense[];
}

export interface ExpenseSummary {
  totalExpenses: number;
  expensesByTag: Record<string, number>;
  expensesByFrequency: Record<string, number>;
  monthlyRecurring: number;
  yearlyRecurring: number;
}

export interface ExpenseTransaction {
  _id: string;
  userId: string;
  date: string;
  name: string;
  amount: number;
  category: string;
  reason?: string;
  categoryUmbrella?: string;
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ExpenseTransactionPayload {
  date: string;
  name: string;
  amount: number;
  category: string;
  reason?: string;
  categoryUmbrella?: string;
  notes?: string;
}

export interface FixedDeposit {
  _id: string;
  userId: string;
  dateOfCreation: Date;
  dateOfMaturity: Date;
  amountInvested: number;
  platform?: string;
  fixedDepositName: string;
  rateOfInterest: number;
}

export interface FixedDepositPayload {
  dateOfCreation: string;
  dateOfMaturity: string;
  amountInvested: number;
  platform?: string;
  fixedDepositName: string;
  rateOfInterest: number;
}

export interface GoldAccountSummary {
  asOf: string;
  totalGold: number;
  availableGold: number;
  leasedGold: number;
}

export type GoldCategory = 'purchase' | 'sale' | 'lease_interest' | 'lease_tds';

export interface GoldLease {
  _id: string;
  commitId: string;
  borrower: string;
  leasedGrams: number;
  earnedGrams: number;
  yieldPercent: number;
  startDate: string;
  endDate: string;
  tenureDays: number;
  remainingPayouts: number;
  payouts: GoldLeasePayout[];
  statementMonth: string | null;
}

export interface GoldLeasePayout {
  date: string;
  grams: number;
}

export interface GoldLeasesResponse {
  leases: GoldLease[];
  accountSummary: GoldAccountSummary | null;
}

export interface GoldTransaction {
  id: string;
  type: 'credit' | 'debit';
  date: string;
  goldPrice: number;
  quantity: number;
  amount: number;
  tax: number;
  platform?: string;
  category?: GoldCategory;
  borrower?: string;
  leasedGrams?: number;
  userId?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface Indicators {
  quote: Quote[];
  adjclose: AdjClose[];
}

export interface InflationResult {
  meta: WorldBankMeta;
  data: WorldBankDataPoint[];
  tidy: Array<{ year: number; value: number | null }>;
  average?: number;
}

export type SyncWatermark = string | null | Partial<Record<SyncSource, string | null>>;

export interface LinkedEmailAccount {
  email: string;
  lastSyncAt?: SyncWatermark;
  safegoldSender?: string;
}

export interface MonthlyInvestmentSummaryItem {
  monthKey: string; // 'YYYY-MM'
  investments: {
    stocks: number;
    gold: number;
    crypto: number;
    mutualFunds: number;
    rd: number;
  };
  total: number;
}

export interface MonthlyPayment {
  month: string;
  baseAmount: number;
  bonus: number;
  arrears: number;
  totalPaid: number;
  notes?: string;
}

export interface MutualFundInfo {
  _id: string;
  userId?: string;
  date?: string;
  sipAmount?: number;
  goal?: string;
  platform?: string;
  fundName?: string;
  schemeNumber: number;
}

export interface MutualFundMeta {
  fund_house: string;
  scheme_type: string;
  scheme_category: string;
  scheme_code: number;
  scheme_name: string;
  isin_growth: string;
  isin_div_reinvestment: string | null;
}

export interface MutualFundNavHistory {
  [schemeCode: string]: MutualFundNavHistoryItem;
}

export interface MutualFundNavHistoryData {
  date: string;
  nav: string;
}

export interface MutualFundNavHistoryItem {
  meta: MutualFundMeta;
  data: MutualFundNavHistoryData[];
  status: string;
}

export interface MutualFundSearchResponse {
  schemeCode: number;
  schemeName: string | null;
  isinGrowth: string | null;
  isinDivReinvestment: string | null;
}

export interface MutualFundTransaction {
  id: string;
  type: 'credit' | 'debit';
  date: string;
  fundPrice: number;
  numOfUnits: number;
  amount: number;
  fundName: string;
  platform?: string;
  userId?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ParsedCryptoEmailTransaction {
  coinSymbol: string;
  coinName: string;
  quantity: number;
  coinPrice: number;
  amount: number;
  fees: number;
  date: string;
  type: 'credit' | 'debit';
}

export interface ParsedEmailStockHolding {
  stockName: string;
  numOfShares: number;
  marketPrice: number;
  amount: number;
  date: string;
  type: 'credit';
}

export interface ParsedGoldTransaction {
  date: string;
  goldPrice: number;
  quantity: number;
  amount: number;
  tax: number;
  type: 'credit' | 'debit';
  platform: string;
  category?: GoldCategory;
  borrower?: string;
  leasedGrams?: number;
}

export interface ParsedMFTransaction {
  date: string;
  fundName: string;
  numOfUnits: number;
  fundPrice: number;
  amount: number;
  type: 'credit' | 'debit';
}

export interface Quote {
  open: number[];
  volume: number[];
  close: number[];
  low: number[];
  high: number[];
}

export interface RecurringDeposit {
  _id: string;
  userId: string;
  dateOfCreation: Date;
  dateOfMaturity: Date;
  amountInvested: number;
  monthlyDeposit: number;
  platform?: string;
  recurringDepositName: string;
  rateOfInterest: number;
}

export interface RecurringDepositPayload {
  dateOfCreation: string;
  dateOfMaturity: string;
  amountInvested: number;
  monthlyDeposit: number;
  platform?: string;
  recurringDepositName: string;
  rateOfInterest: number;
}

export interface SafeGoldRate {
  date: string;
  rate: string;
}

export interface SafeGoldRatesResponse {
  success: boolean;
  data: SafeGoldRate[];
}

export interface SalaryRecord {
  baseSalary: number;
  effectiveDate: string;
  notes?: string;
}

export interface SingleExpenseResponse {
  success: boolean;
  data: Expense;
}

export interface StockData {
  chart: Chart;
}

export interface StockFinancials {
  price?: {
    shortName?: string;
    longName?: string;
    regularMarketPrice?: number;
    regularMarketChange?: number;
    regularMarketChangePercent?: number;
    regularMarketVolume?: number;
    marketCap?: number;
    marketState?: string;
    currency?: string;
    exchangeName?: string;
  };
  summaryDetail?: {
    trailingPE?: number;
    forwardPE?: number;
    dividendYield?: number;
    dividendRate?: number;
    fiftyTwoWeekHigh?: number;
    fiftyTwoWeekLow?: number;
    beta?: number;
    averageVolume?: number;
    priceToSalesTrailing12Months?: number;
  };
  defaultKeyStatistics?: {
    trailingEps?: number;
    forwardEps?: number;
    pegRatio?: number;
    priceToBook?: number;
    enterpriseValue?: number;
    enterpriseToRevenue?: number;
    enterpriseToEbitda?: number;
    shortRatio?: number;
  };
  financialData?: {
    returnOnEquity?: number;
    returnOnAssets?: number;
    grossMargins?: number;
    operatingMargins?: number;
    profitMargins?: number;
    debtToEquity?: number;
    currentRatio?: number;
    revenueGrowth?: number;
    earningsGrowth?: number;
    freeCashflow?: number;
    totalCash?: number;
    totalDebt?: number;
    totalRevenue?: number;
    revenuePerShare?: number;
  };
  earningsTrend?: {
    trend?: Array<{
      period?: string;
      growth?: { raw?: number };
      revenueEstimate?: { growth?: { raw?: number } };
    }>;
  };
}

export interface StockMeta {
  currency: string;
  symbol: string;
  exchangeName: string;
  fullExchangeName: string;
  instrumentType: string;
  firstTradeDate: number;
  regularMarketTime: number;
  hasPrePostMarketData: boolean;
  gmtoffset: number;
  timezone: string;
  exchangeTimezoneName: string;
  regularMarketPrice: number;
  fiftyTwoWeekHigh: number;
  fiftyTwoWeekLow: number;
  regularMarketDayHigh: number;
  regularMarketDayLow: number;
  regularMarketVolume: number;
  longName: string;
  shortName: string;
  chartPreviousClose: number;
  priceHint: number;
  currentTradingPeriod: CurrentTradingPeriod;
  dataGranularity: string;
  range: string;
  validRanges: string[];
}

export interface StockSearchResponse {
  exchange: string;
  shortname: string;
  quoteType: string;
  symbol: string;
  index: string;
  score: string;
  typeDisp: string;
  longname: string;
  exchDisp: string;
  sector: string;
  sectorDisp: string;
  industry: string;
  industryDisp: string;
}

export interface StocksPortfolioItem {
  stockName: string;
  numOfShares: number;
  avgPrice: number;
  investedAmount: number;
  currentPrice: number;
  previousClose: number;
  currentValuation: number;
  profitLoss: number;
  profitLossPercentage: number;
  oneDayChange: number;
  oneDayChangePercentage: number;
  isDataAvailable: boolean;
}

export interface StocksPortfolioResponse {
  portfolio: StocksPortfolioItem[];
  priceData?: Record<string, StockData>;
  summary: StocksPortfolioSummary;
  transactions: StockTransaction[];
}

export interface StocksPortfolioSummary {
  totalInvested: number;
  totalCurrentValue: number;
  totalProfitLoss: number;
  totalProfitLossPercentage: number;
  totalOneDayChange: number;
  totalOneDayChangePercentage: number;
  lastTradeTime?: string | null;
}

export interface StockTransaction {
  id: string;
  type: 'credit' | 'debit';
  date: string;
  marketPrice: number;
  numOfShares: number;
  amount: number;
  stockName: string;
  userId?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface SyncJobStatus {
  status: 'processing' | 'done' | 'failed' | 'cancelled';
  result: EmailSyncPreview | null;
  error: string | null;
}

export interface TimelineRow {
  type: 'contribution' | 'interest';
  organization?: string;
  monthlyContribution?: number;
  startDate?: string;
  endDate?: string;
  totalContribution: number;
  financialYear?: string;
  interestCreditDate?: string;
}

export interface TradingPeriod {
  timezone: string;
  start: number;
  end: number;
  gmtoffset: number;
}

export interface UpdateExpensePayload {
  id: string;
  data: Partial<ExpensePayload>;
}

export interface UpdateExpenseTransactionPayload {
  id: string;
  data: Partial<ExpenseTransactionPayload>;
}

export interface User {
  id?: string;
  name: string | null;
  email: string | null;
  isDemo?: boolean;
}

export type GoalAssetType = 'stock' | 'mutualFund' | 'crypto' | 'gold' | 'epf' | 'fd' | 'rd';

export interface GoalAllocation {
  assetType: GoalAssetType;
  assetKey: string;
  percent: number;
}

export interface UserGoal {
  _id: string;
  userId: string;
  goalName: string;
  description?: string;
  targetAmount: number;
  targetDate: string;
  inflationAdjusted?: boolean;
  expectedReturnPct?: number;
  plannedMonthly?: number;
  manualAmount?: number;
  allocations: GoalAllocation[];
  createdAt: string;
  updatedAt: string;
}

export type GoalPayload = Omit<UserGoal, '_id' | 'userId' | 'createdAt' | 'updatedAt'>;

export interface UserProfile {
  userName: string;
  userEmail: string;
  dob?: string;
  joined?: string;
  monthlySalary?: number;
  currentBaseSalary?: number | null;
  salaryHistory?: SalaryRecord[];
  paymentHistory?: MonthlyPayment[];
  ingestToken?: string;
  ingestSenderEmail?: string | null;
  phone?: string;
  panNumber?: string; // masked, e.g. "ABCDE****F"
  session?: {
    loginTime: string | null;
    expiry: string | null;
  };
}

export type VaultCategory = 'bank' | 'card' | 'insurance' | 'other';

export interface VaultCustomField {
  label: string;
  value: string;
  secret: boolean;
}

export interface VaultInitPayload {
  salt: string;
  verifier: string;
  iterations: number;
  publicKey?: JsonWebKey;
  wrappedPrivateKey?: string;
}

export interface VaultItemContent {
  fields: Record<string, string>;
  customFields: VaultCustomField[];
}

export interface VaultItemPayload {
  itemId: string;
  category: VaultCategory;
  ciphertext: string;
}

export interface VaultItemRecord {
  id: string;
  category: VaultCategory;
  ciphertext: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface VaultKdf {
  algo: string;
  iterations: number;
}

export interface VaultKeyPairPayload {
  publicKey: JsonWebKey;
  wrappedPrivateKey: string;
}

export interface VaultMeta {
  exists: boolean;
  salt?: string;
  kdf?: VaultKdf;
  keyEpoch?: number;
  lockedUntil?: string | null;
  attemptsRemaining?: number;
}

export interface VaultRekeyPayload {
  salt: string;
  verifier: string;
  iterations: number;
  wrappedPrivateKey?: string | null;
  items: { id: string; category: VaultCategory; ciphertext: string; createdAt: string }[];
}

export interface VaultUnlockResponse {
  salt: string;
  verifier: string;
  kdf: VaultKdf;
  keyEpoch: number;
  publicKey: JsonWebKey | null;
  wrappedPrivateKey: string | null;
  attemptsRemaining: number;
}

export interface WalletCreatePayload {
  encryptedName: string;
  wrappedWalletKey: WrappedWalletKey;
}

export interface WalletDetailResponse {
  id: string;
  encryptedName: string | null;
  wrappedWalletKey: WrappedWalletKey | null;
  keyEpoch: number;
  role: WalletRole;
  isOwner: boolean;
  items: WalletItemRecord[];
}

export interface WalletInviteInfo {
  walletId: string;
  ownerName: string;
  itemCount: number;
  isOwner: boolean;
  membershipStatus: WalletMemberStatus | null;
}

export interface WalletInviteResponse {
  id: string;
  token: string;
  expiresAt: string;
  maxUses: number;
}

export interface WalletItemPayload {
  walletId: string;
  itemId: string;
  category: VaultCategory;
  ciphertext: string;
  sourceItemId?: string | null;
}

export interface WalletItemRecord {
  id: string;
  category: VaultCategory;
  ciphertext: string | null;
  sourceItemId: string | null;
  addedBy: string;
  addedByName: string;
  isMine: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface WalletMemberRecord {
  userId: string;
  name: string;
  email: string;
  role: WalletRole;
  status: WalletMemberStatus;
  isMe: boolean;
  requestedAt: string;
  approvedAt: string | null;
}

export type WalletMemberStatus = 'pending' | 'active';

export type WalletRole = 'owner' | 'member';

export interface WalletRotatePayload {
  walletId: string;
  encryptedName: string;
  items: {
    id: string;
    category: VaultCategory;
    ciphertext: string;
    sourceItemId?: string | null;
    createdAt: string;
  }[];
  members: { userId: string; wrappedWalletKey: WrappedWalletKey }[];
}

export interface WalletSummary {
  id: string;
  encryptedName: string | null;
  wrappedWalletKey: WrappedWalletKey | null;
  keyEpoch: number;
  memberKeyEpoch: number;
  role: WalletRole;
  isOwner: boolean;
  ownerName: string;
  itemCount: number;
  memberCount: number;
  pendingCount: number;
  updatedAt: string;
}

export type WorldBankApiResponse = [WorldBankMeta, WorldBankDataPoint[]];

export interface WorldBankCountryRef {
  id: string; // e.g., "IN"
  value: string; // e.g., "India"
}

export interface WorldBankDataPoint {
  indicator: WorldBankIndicatorRef;
  country: WorldBankCountryRef;
  countryiso3code: string; // "IND"
  date: string; // "YYYY"
  value: number | null; // may be null for some years
  unit: string;
  obs_status: string;
  decimal: number;
}

export interface WorldBankIndicatorRef {
  id: string; // e.g., "FP.CPI.TOTL.ZG"
  value: string; // e.g., "Inflation, consumer prices (annual %)"
}

export interface WorldBankMeta {
  page: number;
  pages: number;
  per_page: number;
  total: number;
  sourceid: string;
  lastupdated: string; // ISO date
}

export interface WrappedWalletKey {
  epk: JsonWebKey;
  wrapped: string;
}

export interface CapitalGainsFYSummary {
  equityStcg: number;
  equityLtcg: number;
  goldStcg: number;
  goldLtcg: number;
  cryptoGains: number;
  equityStcgTax: number;
  equityLtcgTax: number;
  goldLtcgTax: number;
  cryptoTax: number;
  totalEstimatedTax: number;
}

export interface CapitalGainsAssetFY {
  stcgGains: number;
  ltcgGains: number;
  stcgTax: number;
  ltcgTax: number;
  flatGains?: number;
  flatTax?: number;
  lots: unknown[];
}

interface CapitalGainsLotBase {
  units: number;
  costPerUnit: number;
  purchaseDate: string;
  holdingDays: number;
}

export interface CapitalGainsResponse {
  byAsset: {
    stocks: {
      realizedByFY: Record<string, CapitalGainsAssetFY>;
      currentLots: (CapitalGainsLotBase & { stockName: string })[];
    };
    gold: {
      realizedByFY: Record<string, CapitalGainsAssetFY>;
      currentLots: {
        grams: number;
        costPerGram: number;
        purchaseDate: string;
        holdingDays: number;
      }[];
    };
    crypto: {
      realizedByFY: Record<string, CapitalGainsAssetFY>;
      currentLots: (CapitalGainsLotBase & { coinName: string })[];
    };
    mutualFunds: {
      realizedByFY: Record<string, CapitalGainsAssetFY>;
      currentLots: (CapitalGainsLotBase & { fundName: string })[];
    };
  };
  summary: {
    currentFY: string;
    byFY: Record<string, CapitalGainsFYSummary>;
    notes: string[];
  };
}

export type CreditCardIssuer = 'sbi' | 'hdfc' | 'icici' | 'axis' | 'hsbc' | 'yes' | 'other';

export type CardPasswordSource = 'user' | 'derived';

export interface CreditCard {
  _id: string;
  issuer: CreditCardIssuer;
  label: string;
  lastDigits: string;
  nameOnCard?: string;
  senderEmails: string[];
  hasPassword: boolean;
  passwordSource: CardPasswordSource | null;
  passwordHint?: string;
  lastSyncAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreditCardPayload {
  issuer: CreditCardIssuer;
  label: string;
  lastDigits: string;
  nameOnCard?: string;
  senderEmails: string[];
  pdfPassword?: string;
}

export interface CreditCardStatement {
  _id: string;
  cardId: string;
  periodStart: string | null;
  periodEnd: string;
  statementDate?: string;
  dueDate?: string;
  totalDue: number;
  minimumDue?: number;
  previousBalance?: number;
  creditLimit?: number;
  availableLimit?: number;
  reconciled: boolean;
  parsedAt: string;
}

export type CardTransactionKind =
  | 'purchase'
  | 'payment'
  | 'refund'
  | 'cashback'
  | 'emi_principal'
  | 'emi_interest'
  | 'tax'
  | 'fee'
  | 'interest'
  | 'other';

export type CardTransactionDirection = 'debit' | 'credit';

export interface EmiInstallment {
  number: number;
  of: number;
}

export interface CreditCardTransaction {
  _id: string;
  cardId: string;
  statementId: string;
  date: string;
  description: string;
  amount: number;
  direction: CardTransactionDirection;
  kind: CardTransactionKind;
  category: string;
  emiInstallment?: EmiInstallment;
}

export interface CardTransactionAlert {
  _id: string;
  cardId: string;
  date: string;
  description: string;
  amount: number;
  direction: CardTransactionDirection;
  category: string;
  gmailMessageId: string;
  supersededByStatement: boolean;
}

export interface CardSenderSuggestion {
  email: string;
  issuer: CreditCardIssuer | null;
  count: number;
  latestSubject?: string;
  isKnown: boolean;
  isAlertSender: boolean;
}

export interface CardSyncResult {
  statementsImported: number;
  transactionsImported: number;
  alertsImported: number;
  passwordsDiscovered: number;
  errors: string[];
}

export interface CardSyncJobStatus {
  status: 'processing' | 'done' | 'failed' | 'cancelled';
  result: CardSyncResult | null;
  error: string | null;
}

export type StockIdeaStyle = 'swing' | 'longTerm';
export type StockIdeaAction = 'BUY' | 'ADD' | 'HOLD' | 'TRIM' | 'SELL';
export type StockIdeaSource = 'ai' | 'levels' | 'external';
export type StockIdeaStatus = 'open' | 'target_hit' | 'stop_hit' | 'expired' | 'not_triggered';

export interface StockIdeaNews {
  title: string;
  link: string;
  source: string;
  publishedAt: string;
}

export interface StockIdeaSuggestion {
  id: string;
  type: 'credit' | 'debit';
  date: string;
  numOfShares: number;
  marketPrice: number;
}

export interface StockIdea {
  id: string;
  symbol: string;
  name: string;
  style: StockIdeaStyle;
  action: StockIdeaAction;
  entryLow: number;
  entryHigh: number;
  target: number;
  stop: number | null;
  rewardRisk: number | null;
  horizon: string;
  confidence: 'low' | 'medium' | 'high';
  thesis: string[];
  risks: string[];
  news: StockIdeaNews[];
  source: StockIdeaSource;
  sourceModel: string | null;
  issuedAt: string;
  priceAtIssue: number;
  horizonEndsOn: string;
  status: StockIdeaStatus;
  closedAt: string | null;
  closePrice: number | null;
  attributedCostInr: number;
  takenTransactionIds: string[];
  suggestedTransactions: StockIdeaSuggestion[];
}

export interface StockIdeaRunSummary {
  id: string;
  trigger: 'manual' | 'scheduled';
  status: 'running' | 'succeeded' | 'failed';
  startedAt: string;
  finishedAt: string | null;
  stocks: number;
  ideaCount: number;
  costInr: number;
  errors: { symbol?: string; message: string }[];
}

export interface StockIdeasResponse {
  aiEnabled: boolean;
  ideas: StockIdea[];
  lastRun: StockIdeaRunSummary | null;
  isRunning: boolean;
  refreshesRemaining: number;
}

export interface StockIdeaBenchmarkStats {
  averageNetReturnPercent: number | null;
  averageNiftyReturnPercent: number | null;
  averageAlphaPercent: number | null;
  averageComparedGrossReturnPercent: number | null;
  averageComparedNetReturnPercent: number | null;
  beatNiftyCount: number;
  benchmarkComparedCount: number;
}

export interface StockIdeaTrackStat extends StockIdeaBenchmarkStats {
  style: StockIdeaStyle;
  openCount: number;
  closedCount: number;
  resolvedCount: number;
  hits: number;
  hitRatePercent: number | null;
  averageReturnPercent: number | null;
}

export interface StockIdeaClosed extends StockIdea {
  returnPercent: number | null;
  netReturnPercent: number | null;
  niftyReturnPercent: number | null;
  alphaPercent: number | null;
  grossAlphaPercent: number | null;
}

export interface StockIdeaHistoryResponse {
  closed: StockIdeaClosed[];
  openCount: number;
  stats: StockIdeaTrackStat[];
}

export interface StockAccountabilityTaken {
  count: number;
  realisedInr: number;
  unrealisedInr: number;
  pnlInr: number;
  roiPercent: number | null;
  chargesInr: number;
  estimatedTaxInr: number;
  netPnlInr: number;
  niftyPnlInr: number | null;
  netVsNiftyInr: number | null;
}

export interface StockAccountabilityPaper {
  label: 'hypothetical';
  budgetPerIdeaInr: number;
  ideaCount: number;
  pnlInr: number;
  chargesInr: number;
  estimatedTaxInr: number;
  netPnlInr: number;
}

export interface StockCostAssumptions {
  sttDeliveryPercent: number;
  stampDutyBuyPercent: number;
  exchangeChargePercent: number;
  sebiFeePercent: number;
  gstPercentOnBrokerageAndExchangeFees: number;
  dpChargeInrPerSell: number;
  brokerageFlatInrPerOrder: number;
  brokeragePercentPerOrder: number;
  stcgPercent: number;
  ltcgPercent: number;
  cessPercentOnTax: number;
  longTermAfterMonths: number;
  ltcgExemptionApplied: boolean;
  paperPositionInr: number;
  benchmark: string;
}

export interface StockAccountabilitySourceRow extends StockIdeaBenchmarkStats {
  source: StockIdeaSource;
  sourceModel: string | null;
  ideaCount: number;
  openCount: number;
  closedCount: number;
  resolvedCount: number;
  hits: number;
  hitRatePercent: number | null;
  averageReturnPercent: number | null;
  costInr: number;
  taken: StockAccountabilityTaken;
  paper: StockAccountabilityPaper;
}

export interface StockAccountabilitySummary {
  aiSpend: {
    allTimeInr: number;
    thisMonthInr: number;
    runCount: number;
    ideaCount: number;
    costPerIdeaInr: number | null;
  };
  taken: StockAccountabilityTaken;
  paper: StockAccountabilityPaper;
  bySource: StockAccountabilitySourceRow[];
  costAssumptions: StockCostAssumptions;
}

export interface StockWatchlistEntry {
  symbol: string;
  addedAt: string;
}

export type StockPriceTriggerStatus = 'armed' | 'firing' | 'acknowledged' | 'cancelled';
export type StockPriceTriggerDirection = 'above' | 'below';
export type StockPriceTriggerAction = 'BUY' | 'SELL' | 'ALERT';

export interface StockPriceTrigger {
  id: string;
  symbol: string;
  direction: StockPriceTriggerDirection;
  price: number;
  action: StockPriceTriggerAction;
  note: string;
  status: StockPriceTriggerStatus;
  repeatEveryMinutes: number;
  maxRepeats: number;
  repeatCount: number;
  createdAt: string;
  firedAt: string | null;
  firedPrice: number | null;
  acknowledgedAt: string | null;
  lastNotifiedAt: string | null;
}

export interface StockPriceTriggerInput {
  symbol: string;
  direction: StockPriceTriggerDirection;
  price: number;
  action?: StockPriceTriggerAction;
  note?: string;
  repeatEveryMinutes?: number;
  maxRepeats?: number;
}
