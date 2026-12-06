import { Router } from 'express';
import {
  addEpfAccount,
  getEpfAccounts,
  getEpfTimeline,
  deleteAllUserEpfAccounts,
  updateEpfAccount,
  deleteEpfAccount,
  parseEpfPassbooks,
  bulkUpdateEpfAccounts,
} from '../controllers';
import { authenticateToken } from '../middleware';

const router = Router();
router.use(authenticateToken);

router.post('/addInfo', addEpfAccount);
router.get('/timeline', getEpfTimeline);
router.get('/getInfo', getEpfAccounts);
router.delete('/all', deleteAllUserEpfAccounts);
router.put('/account/:id', updateEpfAccount);
router.delete('/account/:id', deleteEpfAccount);
router.post('/parse-passbook', parseEpfPassbooks);
router.post('/bulk-update', bulkUpdateEpfAccounts);

export default router;
