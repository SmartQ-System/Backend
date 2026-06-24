/**
 * Setting Routes
 * مسارات الإعدادات
 */

import { Router, Response } from 'express';
import { body } from 'express-validator';
import { prisma } from '../server';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { validate } from '../middleware/validate.middleware';
import { asyncHandler } from '../middleware/error.middleware';

const router = Router();

// =====================================================
// Available Options
// =====================================================

const QUESTION_COLORS = [
  { id: 'red', value: '#ef4444', label: 'أحمر - Red' },
  { id: 'green', value: '#22c55e', label: 'أخضر - Green' },
  { id: 'yellow', value: '#eab308', label: 'أصفر - Yellow' },
  { id: 'blue', value: '#3b82f6', label: 'أزرق - Blue' },
  { id: 'purple', value: '#a855f7', label: 'بنفسجي - Purple' },
];

const BACKGROUND_COLORS = [
  { id: 'dark-gray', value: '#1f2937', label: 'رمادي داكن - Dark Gray' },
  { id: 'dark-blue', value: '#1e3a5f', label: 'أزرق داكن - Dark Blue' },
  { id: 'dark-purple', value: '#2d1b4e', label: 'بنفسجي داكن - Dark Purple' },
  { id: 'dark-green', value: '#1a3c34', label: 'أخضر داكن - Dark Green' },
  { id: 'pure-black', value: '#0a0a0a', label: 'أسود - Pure Black' },
  { id: 'midnight', value: '#0f172a', label: 'منتصف الليل - Midnight' },
];

const TTS_VOICES = [
  { id: 'default', label: 'افتراضي - Default Arabic (Google)' },
  { id: 'ar-EG-ShakirNeural', label: 'شاكر - Shakir (Egy)' },
  { id: 'ar-EG-SalmaNeural', label: 'سلمى - Salma (Egy)' },
  { id: 'ar-SA-HamedNeural', label: 'حامد - Hamed (KSA)' },
  { id: 'ar-SA-ZariyahNeural', label: 'زارية - Zariyah (KSA)' },
  { id: 'ar-AE-FatimaNeural', label: 'فاطمة - Fatima (UAE)' },
  { id: 'ar-AE-HamdanNeural', label: 'حمدان - Hamdan (UAE)' },
];

// =====================================================
// Validation Rules
// =====================================================

const updateSettingsValidation = [
  body('voiceId').optional().isString(),
  body('questionColor').optional().matches(/^#[0-9A-Fa-f]{6}$/),
  body('backgroundColor').optional().matches(/^#[0-9A-Fa-f]{6}$/),
];

// =====================================================
// Routes
// =====================================================

/**
 * GET /api/settings
 * Get settings for current user (Admin or Student)
 */
router.get('/', authenticate, asyncHandler(async (req: AuthRequest, res: Response) => {
    const userId = req.user!.userId;
    
    let settings = await prisma.setting.findUnique({
      where: { userId },
    });

    if (!settings) {
      settings = await prisma.setting.create({
        data: {
          userId,
          voiceId: 'default',
          questionColor: '#22c55e',
          backgroundColor: '#1f2937',
        },
      });
    }

    res.json({
      success: true,
      settings: {
        id: settings.id,
        voiceId: settings.voiceId,
        questionColor: settings.questionColor,
        backgroundColor: settings.backgroundColor,
        updatedAt: settings.updatedAt,
      },
    });
}));

/**
 * PUT /api/settings
 * Update settings for current user
 */
router.put('/', authenticate, validate(updateSettingsValidation), asyncHandler(async (req: AuthRequest, res: Response) => {
    const userId = req.user!.userId;
    const { voiceId, questionColor, backgroundColor } = req.body;

    const settings = await prisma.setting.upsert({
      where: { userId },
      create: {
        userId,
        voiceId: voiceId || 'default',
        questionColor: questionColor || '#22c55e',
        backgroundColor: backgroundColor || '#1f2937',
      },
      update: {
        ...(voiceId && { voiceId }),
        ...(questionColor && { questionColor }),
        ...(backgroundColor && { backgroundColor }),
      },
    });

    res.json({
      success: true,
      message: 'تم تحديث الإعدادات بنجاح',
      settings
    });
}));

router.get('/colors', (_req, res: Response) => {
  res.json({ success: true, questionColors: QUESTION_COLORS, backgroundColors: BACKGROUND_COLORS });
});

router.get('/voices', (_req, res: Response) => {
  res.json({ success: true, voices: TTS_VOICES });
});

router.get('/options', (_req, res: Response) => {
  res.json({
    success: true,
    colors: [
      ...QUESTION_COLORS.map(c => ({ id: c.id, name: c.label, value: c.value })),
      ...BACKGROUND_COLORS.map(c => ({ id: c.id, name: c.label, value: c.value }))
    ],
    voices: TTS_VOICES.map(v => ({ id: v.id, name: v.label }))
  });
});

export default router;
