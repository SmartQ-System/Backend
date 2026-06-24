/**
 * Authentication Routes
 * مسارات المصادقة
 * 
 * Endpoints:
 * - POST /api/auth/register - تسجيل مستخدم جديد
 * - POST /api/auth/login - تسجيل الدخول
 * - POST /api/auth/refresh - تحديث رمز الوصول
 * - POST /api/auth/logout - تسجيل الخروج
 * - GET /api/auth/me - معلومات المستخدم الحالي
 * - POST /api/auth/quick-login - دخول سريع للتجربة
 */

import { Router, Request, Response } from 'express';
import { body } from 'express-validator';
import bcrypt from 'bcryptjs';
import { prisma } from '../server';
import {
  generateAccessToken,
  generateRefreshToken,
  verifyRefreshToken,
  getRefreshTokenExpiry,
} from '../utils/jwt.utils';
import { authenticate, AuthRequest } from '../middleware/auth.middleware';
import { authLimiter } from '../middleware/rateLimiter.middleware';
import { validate } from '../middleware/validate.middleware';
import { asyncHandler, AppError } from '../middleware/error.middleware';

const router = Router();

// =====================================================
// Validation Rules
// =====================================================

const registerValidation = [
  body('email')
    .isEmail()
    .withMessage('البريد الإلكتروني غير صالح - Invalid email')
    .normalizeEmail(),
  body('password')
    .isLength({ min: 6 })
    .withMessage('كلمة المرور يجب أن تكون 6 أحرف على الأقل - Password must be at least 6 characters'),
  body('role')
    .optional()
    .isIn(['admin', 'student'])
    .withMessage('الدور غير صالح - Invalid role'),
];

const loginValidation = [
  body('email')
    .isEmail()
    .withMessage('البريد الإلكتروني غير صالح - Invalid email')
    .normalizeEmail(),
  body('password')
    .notEmpty()
    .withMessage('كلمة المرور مطلوبة - Password is required'),
];

// =====================================================
// Routes
// =====================================================

/**
 * POST /api/auth/register
 * Register a new user
 * تسجيل مستخدم جديد
 */
router.post(
  '/register',
  authLimiter,
  validate(registerValidation),
  asyncHandler(async (req: Request, res: Response) => {
    const { email, password, role = 'student' } = req.body;

    // Check if user already exists
    const existingUser = await prisma.user.findUnique({
      where: { email },
    });

    if (existingUser) {
      throw new AppError('البريد الإلكتروني مستخدم مسبقاً - Email already exists', 400);
    }

    // Hash password
    const passwordHash = await bcrypt.hash(password, 12);

    // Create user
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash,
        role,
      },
      select: {
        id: true,
        email: true,
        name: true,
        avatar: true,
        role: true,
        createdAt: true,
      },
    });

    // Generate tokens
    const accessToken = generateAccessToken({
      userId: user.id,
      email: user.email,
      role: user.role,
    });
    const refreshToken = generateRefreshToken(user.id);

    // Store refresh token
    await prisma.refreshToken.create({
      data: {
        userId: user.id,
        token: refreshToken,
        expiresAt: getRefreshTokenExpiry(),
      },
    });

    res.status(201).json({
      success: true,
      message: 'تم التسجيل بنجاح - Registration successful',
      user,
      accessToken,
      refreshToken,
    });
  })
);

/**
 * POST /api/auth/login
 * Login with email and password
 * تسجيل الدخول بالبريد وكلمة المرور
 */
router.post(
  '/login',
  authLimiter,
  validate(loginValidation),
  asyncHandler(async (req: Request, res: Response) => {
    const { email, password } = req.body;

    // Find user
    const user = await prisma.user.findUnique({
      where: { email },
    });

    if (!user) {
      throw new AppError('بيانات الدخول غير صحيحة - Invalid credentials', 401);
    }

    // Check password
    const isValidPassword = await bcrypt.compare(password, user.passwordHash);

    if (!isValidPassword) {
      throw new AppError('بيانات الدخول غير صحيحة - Invalid credentials', 401);
    }

    // Generate tokens
    const accessToken = generateAccessToken({
      userId: user.id,
      email: user.email,
      role: user.role,
    });
    const refreshToken = generateRefreshToken(user.id);

    // Store refresh token (delete old ones first for this user)
    await prisma.refreshToken.deleteMany({
      where: { userId: user.id },
    });

    await prisma.refreshToken.create({
      data: {
        userId: user.id,
        token: refreshToken,
        expiresAt: getRefreshTokenExpiry(),
      },
    });

    res.json({
      success: true,
      message: 'تم تسجيل الدخول بنجاح - Login successful',
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        avatar: user.avatar,
        role: user.role,
      },
      accessToken,
      refreshToken,
    });
  })
);

/**
 * POST /api/auth/quick-login
 * Quick login for demo (creates user if not exists)
 * دخول سريع للتجربة
 */
router.post(
  '/quick-login',
  asyncHandler(async (req: Request, res: Response) => {
    const { role = 'student' } = req.body;

    if (!['admin', 'student'].includes(role)) {
      throw new AppError('الدور غير صالح - Invalid role', 400);
    }

    // Find or create demo user
    const email = role === 'admin' ? 'admin@smartq.com' : 'student@smartq.com';
    
    let user = await prisma.user.findUnique({
      where: { email },
    });

    if (!user) {
      const passwordHash = await bcrypt.hash('demo123', 12);
      user = await prisma.user.create({
        data: {
          email,
          passwordHash,
          role,
        },
      });
    }

    // Generate tokens
    const accessToken = generateAccessToken({
      userId: user.id,
      email: user.email,
      role: user.role,
    });
    const refreshToken = generateRefreshToken(user.id);

    // Store refresh token
    await prisma.refreshToken.deleteMany({
      where: { userId: user.id },
    });

    await prisma.refreshToken.create({
      data: {
        userId: user.id,
        token: refreshToken,
        expiresAt: getRefreshTokenExpiry(),
      },
    });

    res.json({
      success: true,
      message: 'تم الدخول بنجاح - Quick login successful',
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        avatar: user.avatar,
        role: user.role,
      },
      accessToken,
      refreshToken,
    });
  })
);

/**
 * POST /api/auth/refresh
 * Refresh access token using refresh token
 * تحديث رمز الوصول
 */
router.post(
  '/refresh',
  asyncHandler(async (req: Request, res: Response) => {
    const { refreshToken: token } = req.body;

    if (!token) {
      throw new AppError('رمز التحديث مطلوب - Refresh token required', 400);
    }

    // Verify token
    let userId: number;
    try {
      const decoded = verifyRefreshToken(token);
      userId = decoded.userId;
    } catch {
      throw new AppError('رمز التحديث غير صالح - Invalid refresh token', 401);
    }

    // Check if token exists in database
    const storedToken = await prisma.refreshToken.findUnique({
      where: { token },
      include: { user: true },
    });

    if (!storedToken || storedToken.expiresAt < new Date()) {
      // Delete expired token if exists
      if (storedToken) {
        await prisma.refreshToken.delete({ where: { id: storedToken.id } });
      }
      throw new AppError('رمز التحديث منتهي الصلاحية - Refresh token expired', 401);
    }

    // Generate new tokens
    const user = storedToken.user;
    const accessToken = generateAccessToken({
      userId: user.id,
      email: user.email,
      role: user.role,
    });
    const refreshToken = generateRefreshToken(user.id);

    // Update stored refresh token
    await prisma.refreshToken.update({
      where: { id: storedToken.id },
      data: {
        token: refreshToken,
        expiresAt: getRefreshTokenExpiry(),
      },
    });

    res.json({
      success: true,
      accessToken,
      refreshToken,
    });
  })
);

/**
 * POST /api/auth/logout
 * Logout and invalidate refresh token
 * تسجيل الخروج
 */
router.post(
  '/logout',
  authenticate,
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const userId = req.user!.userId;

    // Delete all refresh tokens for this user
    await prisma.refreshToken.deleteMany({
      where: { userId },
    });

    res.json({
      success: true,
      message: 'تم تسجيل الخروج بنجاح - Logout successful',
    });
  })
);

/**
 * GET /api/auth/me
 * Get current user information
 * معلومات المستخدم الحالي
 */
router.get(
  '/me',
  authenticate,
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const userId = req.user!.userId;

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        role: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (!user) {
      throw new AppError('المستخدم غير موجود - User not found', 404);
    }

    res.json({
      success: true,
      user,
    });
  })
);

/**
 * PUT /api/auth/profile
 * Update user profile (name, avatar)
 * تحديث الملف الشخصي
 */
router.put(
  '/profile',
  authenticate,
  validate([
    body('name').optional().isString().trim(),
    body('avatar').optional().isString().trim(),
  ]),
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const userId = req.user!.userId;
    const { name, avatar } = req.body;

    const user = await prisma.user.update({
      where: { id: userId },
      data: {
        name,
        avatar,
      },
      select: {
        id: true,
        email: true,
        name: true,
        avatar: true,
        role: true,
      },
    });

    res.json({
      success: true,
      message: 'تم تحديث الملف الشخصي بنجاح',
      user,
    });
  })
);

/**
 * PUT /api/auth/password
 * Update user password
 * تغيير كلمة المرور
 */
router.put(
  '/password',
  authenticate,
  validate([
    body('currentPassword').notEmpty().withMessage('كلمة المرور الحالية مطلوبة'),
    body('newPassword').isLength({ min: 6 }).withMessage('كلمة المرور الجديدة يجب أن تكون 6 أحرف على الأقل'),
  ]),
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const userId = req.user!.userId;
    const { currentPassword, newPassword } = req.body;

    // Get user with password hash
    const user = await prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      throw new AppError('المستخدم غير موجود', 404);
    }

    // Verify current password
    const isValid = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!isValid) {
      throw new AppError('كلمة المرور الحالية غير صحيحة', 400);
    }

    // Hash new password
    const passwordHash = await bcrypt.hash(newPassword, 12);

    // Update password
    await prisma.user.update({
      where: { id: userId },
      data: { passwordHash },
    });

    res.json({
      success: true,
      message: 'تم تغيير كلمة المرور بنجاح',
    });
  })
);

export default router;
