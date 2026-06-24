
import { Router, Request, Response } from 'express';
import { prisma } from '../server';
import { authenticate, authorize, AuthRequest } from '../middleware/auth.middleware';
import { asyncHandler, AppError } from '../middleware/error.middleware';
import { validate } from '../middleware/validate.middleware';
import { body } from 'express-validator';

const router = Router();

// Middleware: Require Authentication and Admin Role
router.use(authenticate, authorize(['admin']));

/**
 * GET /api/users
 * List all users
 */
router.get(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    const users = await prisma.user.findMany({
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        createdAt: true,
        avatar: true,
        isBanned: true,
        timeoutUntil: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    res.json({
      success: true,
      users,
    });
  })
);

/**
 * PUT /api/users/:id/role
 * Update user role
 */
router.put(
  '/:id/role',
  validate([
    body('role').isIn(['student', 'mentor', 'admin']).withMessage('Invalid role'),
  ]),
  asyncHandler(async (req: Request, res: Response) => {
    const userId = parseInt(req.params.id);
    const { role } = req.body;

    if (isNaN(userId)) {
      throw new AppError('Invalid user ID', 400);
    }

    // Check if user exists
    const user = await prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      throw new AppError('User not found', 404);
    }

    // Prevent changing own role
    if (userId === (req as AuthRequest).user!.userId) {
       throw new AppError('Cannot change your own role', 400);
    }
    
    // Update role
    const updatedUser = await prisma.user.update({
      where: { id: userId },
      data: { role },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
      }
    });

    res.json({
      success: true,
      message: 'User role updated successfully',
      user: updatedUser,
    });
  })
);

/**
 * PUT /api/users/:id/ban
 * Ban/Unban user
 */
router.put(
  '/:id/ban',
  authenticate,
  authorize(['admin', 'mentor']),
  validate([
    body('banned').isBoolean().withMessage('Banned status must be boolean'),
  ]),
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const targetUserId = parseInt(req.params.id);
    const { banned } = req.body;
    const currentUser = req.user!;

    if (isNaN(targetUserId)) throw new AppError('Invalid user ID', 400);
    
    // Prevent self-ban
    if (targetUserId === currentUser.userId) {
        throw new AppError('Cannot ban yourself', 400);
    }

    const targetUser = await prisma.user.findUnique({ where: { id: targetUserId } });
    if (!targetUser) throw new AppError('User not found', 404);

    // Authorization Logic
    if (currentUser.role === 'mentor' && targetUser.role !== 'student') {
        throw new AppError('Mentors can only ban students', 403);
    }
    if (targetUser.role === 'admin') {
        throw new AppError('Cannot ban an admin', 403);
    }

    await prisma.user.update({
        where: { id: targetUserId },
        data: { isBanned: banned }
    });

    res.json({
        success: true,
        message: banned ? 'تم حظر المستخدم - User banned' : 'تم إلغاء الحظر - User unbanned',
        userId: targetUserId,
        isBanned: banned
    });
  })
);

/**
 * PUT /api/users/:id/timeout
 * Timeout user (minutes)
 */
router.put(
  '/:id/timeout',
  authenticate,
  authorize(['admin', 'mentor']),
  validate([
    body('duration').isInt({ min: 0 }).withMessage('Duration must be positive integer (minutes)'), // 0 to clear
  ]),
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const targetUserId = parseInt(req.params.id);
    const { duration } = req.body;
    const currentUser = req.user!;

    if (isNaN(targetUserId)) throw new AppError('Invalid user ID', 400);
    if (targetUserId === currentUser.userId) throw new AppError('Cannot timeout yourself', 400);

    const targetUser = await prisma.user.findUnique({ where: { id: targetUserId } });
    if (!targetUser) throw new AppError('User not found', 404);

    // Authorization Logic
    if (currentUser.role === 'mentor' && targetUser.role !== 'student') {
        throw new AppError('Mentors can only timeout students', 403);
    }
    if (targetUser.role === 'admin') {
        throw new AppError('Cannot timeout an admin', 403);
    }

    const timeoutUntil = duration > 0 ? new Date(Date.now() + duration * 60000) : null;

    await prisma.user.update({
        where: { id: targetUserId },
        data: { timeoutUntil }
    });

    res.json({
        success: true,
        message: duration > 0 ? `تم تعليق الحساب لمدة ${duration} دقيقة` : 'تم إلغاء التعليق',
        userId: targetUserId,
        timeoutUntil
    });
  })
);

export default router;
