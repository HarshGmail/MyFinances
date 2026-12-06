import { Router } from 'express';
import {
  signup,
  login,
  logout,
  userProfile,
  updateUserProfile,
  regenerateIngestToken,
  ingestTokenExchange,
  updateIngestSenderEmail,
  changePassword,
  forgotPassword,
  resetPassword,
  demoLogin,
  mobileLogin,
  mobileSignup,
  mobileDemoLogin,
  mobileRefresh,
} from '../controllers';
import { authenticateToken } from '../middleware';
import {
  demoLoginLimiter,
  forgotPasswordEmailLimiter,
  forgotPasswordIpLimiter,
  ingestTokenExchangeLimiter,
  loginEmailLimiter,
  loginIpLimiter,
  resetPasswordLimiter,
  signupLimiter,
} from '../middleware/rateLimits';

const router = Router();

router.post('/signup', signupLimiter, signup);
router.post('/login', loginIpLimiter, loginEmailLimiter, login);
router.post('/demo-login', demoLoginLimiter, demoLogin);
router.post('/logout', logout);
router.post('/mobile/signup', signupLimiter, mobileSignup);
router.post('/mobile/login', loginIpLimiter, loginEmailLimiter, mobileLogin);
router.post('/mobile/demo-login', demoLoginLimiter, mobileDemoLogin);
router.post('/mobile/refresh', mobileRefresh);
router.get('/profile', authenticateToken, userProfile);
router.put('/profile', authenticateToken, updateUserProfile);
router.post('/ingest-token/regenerate', authenticateToken, regenerateIngestToken);
router.post('/ingest-token/exchange', ingestTokenExchangeLimiter, ingestTokenExchange);
router.put('/ingest-sender-email', authenticateToken, updateIngestSenderEmail);
router.post('/change-password', authenticateToken, changePassword);
router.post(
  '/forgot-password',
  forgotPasswordIpLimiter,
  forgotPasswordEmailLimiter,
  forgotPassword
);
router.post('/reset-password', resetPasswordLimiter, resetPassword);

export default router;
