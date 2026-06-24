import express from 'express';
import { saveProgress, getUserStats, getLeaderboard } from '../controllers/progressController';
import { authenticate } from '../middleware/auth.middleware';

const router = express.Router();

// Apply auth middleware to all routes
router.use(authenticate);

router.post('/save', saveProgress);
router.get('/stats', getUserStats);
router.get('/leaderboard', getLeaderboard);

export default router;
