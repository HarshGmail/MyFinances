import { Router } from 'express';
import {
  addStockTransaction,
  getStockTransactions,
  getNSEQuote,
  searchStocksByName,
  getFullStockProfile,
  getStockFinancials,
  getPortfolioAnalytics,
  updateStockTransaction,
  deleteStockTransaction,
  deleteAllUserStockTransactions,
  getStocksPortfolio,
  getStockPrices,
  getStockWatchlist,
  saveStockWatchlist,
  getStockIdeas,
  getStockIdeaHistory,
  getStockIdeaAccountability,
  refreshStockIdeas,
  submitStockIdea,
  linkIdeaTransaction,
  unlinkIdeaTransaction,
  listPriceTriggers,
  createPriceTrigger,
  updatePriceTrigger,
  cancelPriceTrigger,
  acknowledgePriceTrigger,
} from '../controllers';
import { authenticateToken } from '../middleware';
import { stockIdeaRefreshLimiter, stockIdeaSubmitLimiter } from '../middleware/rateLimits';

const router = Router();
router.use(authenticateToken);

// POST /stocks/transaction - Add a new stock transaction
router.post('/transaction', addStockTransaction);

router.put('/transaction/:id', updateStockTransaction);

// GET /stocks/transactions - Fetch all stock transactions for the authenticated user
router.get('/transactions', getStockTransactions);

// GET /stocks/search?stockName
router.get('/search', searchStocksByName);

// GET /stocks/nse-quote?symbol=SYMBOL - Fetch NSE quote for a stock symbol
router.get('/nse-quote', getNSEQuote);

// GET /stocks/stock-profile?symbol=SYMBOL&range=time period&interval=time interval
router.get('/stock-profile', getFullStockProfile);

// GET /stocks/financials?symbol=SYMBOL - quoteSummary metrics (P/E, margins, etc.)
router.get('/financials', getStockFinancials);

// GET /stocks/portfolio-analytics - fundamentals for all portfolio stocks in one call
router.get('/portfolio-analytics', getPortfolioAnalytics);

// GET /stocks/portfolio - Grouped portfolio with live prices, summary and raw transactions
router.get('/portfolio', getStocksPortfolio);

// GET /stocks/prices?symbol=X&symbol=Y - Fetch current prices for specific stocks
router.get('/prices', getStockPrices);

router.get('/watchlist', getStockWatchlist);
router.put('/watchlist', saveStockWatchlist);

// GET /stocks/ideas?style=swing|longTerm - open stock ideas for the signed-in user
router.get('/ideas', getStockIdeas);
router.post('/ideas', stockIdeaSubmitLimiter, submitStockIdea);
router.get('/ideas/history', getStockIdeaHistory);
router.get('/ideas/accountability', getStockIdeaAccountability);
router.post('/ideas/refresh', stockIdeaRefreshLimiter, refreshStockIdeas);
router.post('/ideas/:id/taken', linkIdeaTransaction);
router.delete('/ideas/:id/taken/:transactionId', unlinkIdeaTransaction);

router.get('/triggers', listPriceTriggers);
router.post('/triggers', createPriceTrigger);
router.patch('/triggers/:id', updatePriceTrigger);
router.delete('/triggers/:id', cancelPriceTrigger);
router.post('/triggers/:id/ack', acknowledgePriceTrigger);

router.delete('/transaction/:id', deleteStockTransaction);
router.delete('/all', deleteAllUserStockTransactions);
export default router;
