/**
 * Rate Limiter Middleware
 * وسيط تحديد معدل الطلبات
 * 
 * Prevents:
 * - Brute force attacks
 * - DDoS protection
 * - API abuse
 */

import rateLimit from 'express-rate-limit';

// =====================================================
// Configuration from Environment
// =====================================================
const WINDOW_MS = parseInt(process.env.RATE_LIMIT_WINDOW_MS || '900000', 10); // 15 min
const MAX_REQUESTS = parseInt(process.env.RATE_LIMIT_MAX_REQUESTS || '100', 10);
const AUTH_MAX_REQUESTS = parseInt(process.env.AUTH_RATE_LIMIT_MAX || '5', 10);

// =====================================================
// General API Rate Limiter
// =====================================================

/**
 * General rate limiter for all API endpoints
 * محدد معدل عام لجميع نقاط النهاية
 * 
 * Default: 100 requests per 15 minutes
 */
export const apiLimiter = rateLimit({
  windowMs: WINDOW_MS,
  max: MAX_REQUESTS,
  message: {
    success: false,
    error: 'عدد كبير جداً من الطلبات، حاول مرة أخرى لاحقاً',
    message: 'Too many requests, please try again later',
    retryAfter: Math.ceil(WINDOW_MS / 1000), // seconds
  },
  standardHeaders: true, // Return rate limit info in headers
  legacyHeaders: false, // Disable X-RateLimit-* headers
  skipSuccessfulRequests: false,
  keyGenerator: (req) => {
    // Use IP address as key, with fallback
    return req.ip || req.socket.remoteAddress || 'unknown';
  },
  skip: (req) => {
    // Skip rate limiting for admins and mentors
    const user = (req as any).user;
    return user && (user.role === 'admin' || user.role === 'mentor');
  },
});

// =====================================================
// Authentication Rate Limiter
// =====================================================

/**
 * Strict rate limiter for authentication endpoints
 * محدد معدل صارم لنقاط المصادقة
 * 
 * Default: 5 attempts per 15 minutes
 * Prevents brute force password attacks
 */
export const authLimiter = rateLimit({
  windowMs: WINDOW_MS,
  max: AUTH_MAX_REQUESTS,
  message: {
    success: false,
    error: 'عدد كبير جداً من محاولات تسجيل الدخول',
    message: 'Too many authentication attempts, please try again later',
    retryAfter: Math.ceil(WINDOW_MS / 1000),
  },
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true, // Only count failed attempts
  keyGenerator: (req) => {
    // Combine IP and email for more precise limiting
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const email = req.body?.email || '';
    return `${ip}-${email}`;
  },
});

// =====================================================
// Upload Rate Limiter
// =====================================================

/**
 * Rate limiter for file upload endpoints
 * محدد معدل لنقاط رفع الملفات
 * 
 * Default: 10 uploads per 15 minutes
 */
export const uploadLimiter = rateLimit({
  windowMs: WINDOW_MS,
  max: 10,
  message: {
    success: false,
    error: 'عدد كبير جداً من عمليات الرفع',
    message: 'Too many upload attempts, please try again later',
  },
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => {
    // Skip rate limiting for admins and mentors (they can upload 1000+ questions)
    const user = (req as any).user;
    return user && (user.role === 'admin' || user.role === 'mentor');
  },
});

// =====================================================
// TTS Rate Limiter
// =====================================================

/**
 * Rate limiter for TTS synthesis requests
 * محدد معدل لطلبات تحويل النص إلى كلام
 * 
 * Default: 50 requests per 15 minutes (TTS is expensive)
 */
export const ttsLimiter = rateLimit({
  windowMs: WINDOW_MS,
  max: 50,
  message: {
    success: false,
    error: 'عدد كبير جداً من طلبات الصوت',
    message: 'Too many TTS requests, please try again later',
  },
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => {
    // Skip rate limiting for admins and mentors
    const user = (req as any).user;
    return user && (user.role === 'admin' || user.role === 'mentor');
  },
});
