/**
 * TTS Routes
 * مسارات تحويل النص إلى كلام
 * 
 * Endpoints:
 * - POST /api/tts/speak - تحويل النص إلى كلام باستخدام Hugging Face
 */

import { Router, Response } from 'express';
import { body } from 'express-validator';
// import axios from 'axios'; // Removed unused import
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { validate } from '../middleware/validate.middleware';
import { asyncHandler, AppError } from '../middleware/error.middleware';
import { ttsLimiter } from '../middleware/rateLimiter.middleware';

import * as googleTTS from 'google-tts-api';

const router = Router();

// Validation rules
const speakValidation = [
  body('text').isString().notEmpty().withMessage('Text is required'),
  // voice param is ignored for Google TTS (always Arabic)
];

router.post(
  '/speak',
  authenticate,
  ttsLimiter,
  validate(speakValidation),
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { text } = req.body;

    try {
      // Get base64 audio from Google TTS
      const base64 = await googleTTS.getAudioBase64(text, {
        lang: 'ar',
        slow: false,
        host: 'https://translate.google.com',
        timeout: 10000,
      });

      // Convert base64 to buffer
      const audioBuffer = Buffer.from(base64, 'base64');

      res.set({
        'Content-Type': 'audio/mp3', // Google TTS returns MP3
        'Content-Disposition': 'attachment; filename="voice.mp3"',
        'Content-Length': audioBuffer.length,
      });

      res.send(audioBuffer);

    } catch (error: any) {
      console.error('TTS Error:', error.message);
      throw new AppError('Failed to generate speech', 500);
    }
  })
);

export default router;
