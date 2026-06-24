/**
 * مسارات التصنيفات
 * Category Routes
 * 
 * نقاط النهاية:
 * - GET /api/categories - جلب جميع التصنيفات
 * - GET /api/categories/:id - جلب تصنيف واحد
 * - POST /api/categories - إنشاء تصنيف (للمدير فقط)
 * - PUT /api/categories/:id - تحديث تصنيف (للمدير فقط)
 * - DELETE /api/categories/:id - حذف تصنيف (للمدير فقط)
 */

import { Router, Response } from 'express';
import { body } from 'express-validator';
import { prisma } from '../server';
import { authenticate, authorize, AuthRequest } from '../middleware/auth.middleware';
import { validate } from '../middleware/validate.middleware';
import { asyncHandler, AppError } from '../middleware/error.middleware';

const router = Router();

// =====================================================
// قواعد التحقق
// =====================================================

const createCategoryValidation = [
  body('name')
    .isString()
    .isLength({ min: 2, max: 100 })
    .withMessage('اسم التصنيف يجب أن يكون بين 2 و 100 حرف'),
  body('description')
    .optional()
    .isString()
    .isLength({ max: 500 })
    .withMessage('الوصف يجب ألا يتجاوز 500 حرف'),
];

// =====================================================
// المسارات
// =====================================================

/**
 * GET /api/categories
 * جلب جميع التصنيفات
 */
router.get(
  '/',
  authenticate,
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const userId = req.user!.userId;
    const userRole = req.user!.role;

    // للطلاب: جلب جميع التصنيفات
    // للمدير والمشرف: جلب تصنيفاتهم فقط
    const whereClause = ['admin', 'mentor'].includes(userRole) ? { adminId: userId } : {};

    const categories = await prisma.category.findMany({
      where: whereClause,
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        description: true,
        questionCount: true,
        createdAt: true,
      },
    });

    res.json({
      success: true,
      categories,
    });
  })
);

/**
 * GET /api/categories/:id
 * جلب تصنيف واحد مع الأسئلة
 */
router.get(
  '/:id',
  authenticate,
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { id } = req.params;

    const category = await prisma.category.findUnique({
      where: { id: parseInt(id, 10) },
      select: {
        id: true,
        name: true,
        description: true,
        questionCount: true,
        createdAt: true,
        questions: {
          select: {
            question: {
              select: {
                id: true,
                questionNumber: true,
                questionText: true,
                level: {
                  select: {
                    id: true,
                    name: true,
                    color: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!category) {
      throw new AppError('التصنيف غير موجود', 404);
    }

    res.json({
      success: true,
      category: {
        ...category,
        questions: category.questions.map(q => q.question),
      },
    });
  })
);

/**
 * POST /api/categories
 * إنشاء تصنيف جديد (للمدير فقط)
 */
router.post(
  '/',
  authenticate,
  authorize(['admin', 'mentor']),
  validate(createCategoryValidation),
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const adminId = req.user!.userId;
    const { name, description } = req.body;

    // التحقق من عدم تكرار الاسم
    const existing = await prisma.category.findFirst({
      where: { adminId, name },
    });

    if (existing) {
      throw new AppError('اسم التصنيف موجود مسبقاً', 400);
    }

    const category = await prisma.category.create({
      data: {
        adminId,
        name,
        description,
      },
    });

    res.status(201).json({
      success: true,
      message: 'تم إنشاء التصنيف بنجاح',
      category,
    });
  })
);

/**
 * PUT /api/categories/:id
 * تحديث تصنيف (للمدير فقط)
 */
router.put(
  '/:id',
  authenticate,
  authorize(['admin', 'mentor']),
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const adminId = req.user!.userId;
    const { id } = req.params;
    const { name, description } = req.body;

    // التحقق من الملكية
    const category = await prisma.category.findFirst({
      where: {
        id: parseInt(id, 10),
        adminId,
      },
    });

    if (!category) {
      throw new AppError('التصنيف غير موجود', 404);
    }

    const updated = await prisma.category.update({
      where: { id: parseInt(id, 10) },
      data: {
        ...(name && { name }),
        ...(description !== undefined && { description }),
      },
    });

    res.json({
      success: true,
      message: 'تم تحديث التصنيف بنجاح',
      category: updated,
    });
  })
);

/**
 * DELETE /api/categories/:id
 * حذف تصنيف (للمدير فقط)
 */
router.delete(
  '/:id',
  authenticate,
  authorize(['admin', 'mentor']),
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const adminId = req.user!.userId;
    const { id } = req.params;

    // التحقق من الملكية
    const category = await prisma.category.findFirst({
      where: {
        id: parseInt(id, 10),
        adminId,
      },
    });

    if (!category) {
      throw new AppError('التصنيف غير موجود', 404);
    }

    await prisma.category.delete({
      where: { id: parseInt(id, 10) },
    });

    res.json({
      success: true,
      message: 'تم حذف التصنيف بنجاح',
    });
  })
);

export default router;
