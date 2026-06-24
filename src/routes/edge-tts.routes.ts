/**
 * Edge TTS Routes (Proxy to Python Microservice)
 * مسارات تحويل النص إلى كلام - وسيط لخدمة بايثون
 * 
 * Endpoints:
 * - POST /api/edge-tts/speak - تحويل نص واحد إلى كلام
 * - GET /api/edge-tts/voices - الأصوات المتاحة
 */

import { Router, Response, Request } from 'express';
import { body } from 'express-validator';
import axios from 'axios';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { validate } from '../middleware/validate.middleware';
import { asyncHandler, AppError } from '../middleware/error.middleware';
import { ttsLimiter } from '../middleware/rateLimiter.middleware';

const router = Router();

// Python TTS microservice URL
const TTS_SERVICE_URL = process.env.TTS_SERVICE_URL || 'http://localhost:5001';

// Available Arabic voices (cached locally for fast responses)
const ARABIC_VOICES = [
  { id: 'ar-EG-ShakirNeural', name: 'شاكر', gender: 'male', locale: 'مصر' },
  { id: 'ar-EG-SalmaNeural', name: 'سلمى', gender: 'female', locale: 'مصر' },
  { id: 'ar-SA-HamedNeural', name: 'حامد', gender: 'male', locale: 'السعودية' },
  { id: 'ar-SA-ZariyahNeural', name: 'زارية', gender: 'female', locale: 'السعودية' },
  { id: 'ar-AE-FatimaNeural', name: 'فاطمة', gender: 'female', locale: 'الإمارات' },
  { id: 'ar-AE-HamdanNeural', name: 'حمدان', gender: 'male', locale: 'الإمارات' },
];

// Validation rules
const speakValidation = [
  body('text').isString().notEmpty().withMessage('النص مطلوب - Text is required'),
  body('voice').optional().isString().withMessage('الصوت غير صالح - Invalid voice'),
];

/**
 * GET /api/edge-tts/voices
 * Get available Arabic voices
 * جلب الأصوات العربية المتاحة
 */
router.get('/voices', (_req: Request, res: Response) => {
  res.json({
    success: true,
    voices: ARABIC_VOICES,
  });
});

/**
 * POST /api/edge-tts/speak
 * Proxy request to Python TTS microservice
 * تحويل نص واحد إلى كلام عبر خدمة بايثون
 */
router.post(
  '/speak',
  authenticate,
  ttsLimiter,
  validate(speakValidation),
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { text, voice = 'ar-EG-ShakirNeural' } = req.body;

    try {
      console.log(`[TTS Proxy] Forwarding request to Python service: ${text.substring(0, 30)}...`);
      
      const response = await axios.post(
        `${TTS_SERVICE_URL}/api/tts/speak`,
        { text, voice },
        {
          responseType: 'arraybuffer',
          timeout: 30000, // 30 second timeout
          headers: {
            'Content-Type': 'application/json',
          },
        }
      );

      console.log(`[TTS Proxy] Received ${response.data.length} bytes from Python service`);

      res.set({
        'Content-Type': 'audio/mp3',
        'Content-Disposition': 'attachment; filename="speech.mp3"',
        'Content-Length': response.data.length,
      });

      res.send(Buffer.from(response.data));
    } catch (error: any) {
      console.error('[TTS Proxy] Error:', error.message);
      
      if (error.code === 'ECONNREFUSED') {
        throw new AppError('خدمة TTS غير متاحة - TTS service unavailable', 503);
      }
      
      throw new AppError('فشل في تحويل النص إلى كلام - Failed to generate speech', 500);
    }
  })
);

export default router;
