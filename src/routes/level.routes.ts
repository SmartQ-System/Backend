/**
 * مسارات المستويات
 * Level Routes
 * 
 * نقاط النهاية:
 * - GET /api/levels - جلب جميع المستويات
 */

import { Router, Response } from 'express';
import { prisma } from '../server';
import { asyncHandler } from '../middleware/error.middleware';

const router = Router();

// =====================================================
// المستويات الافتراضية
// =====================================================

const DEFAULT_LEVELS = [
  { name: 'سهل', nameEn: 'easy', order: 1, color: '#22c55e' },
  { name: 'متوسط', nameEn: 'intermediate', order: 2, color: '#eab308' },
  { name: 'صعب', nameEn: 'hard', order: 3, color: '#ef4444' },
];

/**
 * تهيئة المستويات الافتراضية
 */
async function initializeLevels(): Promise<void> {
  const count = await prisma.level.count();
  
  if (count === 0) {
    await prisma.level.createMany({
      data: DEFAULT_LEVELS,
    });
  }
}

// =====================================================
// المسارات
// =====================================================

/**
 * GET /api/levels
 * جلب جميع المستويات
 */
router.get(
  '/',
  asyncHandler(async (_req, res: Response) => {
    // التأكد من وجود المستويات
    await initializeLevels();

    const levels = await prisma.level.findMany({
      orderBy: { order: 'asc' },
      select: {
        id: true,
        name: true,
        nameEn: true,
        color: true,
        order: true,
      },
    });

    res.json({
      success: true,
      levels,
    });
  })
);

export default router;
