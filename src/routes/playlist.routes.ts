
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

const createPlaylistValidation = [
  body('title')
    .isString()
    .isLength({ min: 3, max: 100 })
    .withMessage('عنوان القائمة يجب أن يكون بين 3 و 100 حرف'),
  body('description')
    .optional()
    .isString()
    .isLength({ max: 500 })
    .withMessage('الوصف يجب ألا يتجاوز 500 حرف'),
];

const addQuestionValidation = [
  body('questionId')
    .isInt({ min: 1 })
    .withMessage('معرف السؤال غير صالح'),
];

// =====================================================
// المسارات
// =====================================================

/**
 * GET /api/playlists
 * جلب قوائم التشغيل الخاصة بالمستخدم
 */
router.get(
  '/',
  authenticate,
  authorize(['admin', 'mentor']),
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const userId = req.user!.userId;

    const playlists = await prisma.playlist.findMany({
      where: { adminId: userId },
      orderBy: { createdAt: 'desc' },
      include: {
        _count: {
          select: { questions: true },
        },
      },
    });

    res.json({
      success: true,
      playlists: playlists.map(p => ({
        ...p,
        questionCount: p._count.questions,
      })),
    });
  })
);

/**
 * GET /api/playlists/:id
 * جلب تفاصيل قائمة تشغيل مع الأسئلة
 */
router.get(
  '/:id',
  authenticate,
  authorize(['admin', 'mentor']),
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const userId = req.user!.userId;
    const { id } = req.params;

    const playlist = await prisma.playlist.findUnique({
      where: { id: parseInt(id, 10) },
      include: {
        questions: {
          include: {
            question: {
              select: {
                id: true,
                questionText: true,
                questionNumber: true,
                level: true,
                categories: {
                  include: { category: true }
                }
              }
            }
          },
          orderBy: { order: 'asc' },
        }
      }
    });

    if (!playlist) {
      throw new AppError('قائمة التشغيل غير موجودة', 404);
    }

    if (playlist.adminId !== userId) {
      throw new AppError('غير مصرح لك بالوصول لهذه القائمة', 403);
    }

    res.json({
      success: true,
      playlist: {
        ...playlist,
        questions: playlist.questions.map(pq => ({
          ...pq.question,
          order: pq.order, // Include order if needed
          playlistQuestionId: pq.id
        }))
      },
    });
  })
);

/**
 * POST /api/playlists
 * إنشاء قائمة تشغيل جديدة
 */
router.post(
  '/',
  authenticate,
  authorize(['admin', 'mentor']),
  validate(createPlaylistValidation),
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const userId = req.user!.userId;
    const { title, description } = req.body;

    const playlist = await prisma.playlist.create({
      data: {
        adminId: userId,
        title,
        description,
      },
    });

    res.status(201).json({
      success: true,
      message: 'تم إنشاء القائمة بنجاح',
      playlist,
    });
  })
);

/**
 * PUT /api/playlists/:id
 * تحديث بيانات القائمة
 */
router.put(
  '/:id',
  authenticate,
  authorize(['admin', 'mentor']),
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const userId = req.user!.userId;
    const { id } = req.params;
    const { title, description } = req.body;

    const playlist = await prisma.playlist.findUnique({
      where: { id: parseInt(id, 10) },
    });

    if (!playlist) {
      throw new AppError('قائمة التشغيل غير موجودة', 404);
    }

    if (playlist.adminId !== userId) {
      throw new AppError('غير مصرح لك بتعديل هذه القائمة', 403);
    }

    const updated = await prisma.playlist.update({
      where: { id: parseInt(id, 10) },
      data: {
        ...(title && { title }),
        ...(description !== undefined && { description }),
      },
    });

    res.json({
      success: true,
      message: 'تم تحديث القائمة بنجاح',
      playlist: updated,
    });
  })
);

/**
 * DELETE /api/playlists/:id
 * حذف قائمة تشغيل
 */
router.delete(
  '/:id',
  authenticate,
  authorize(['admin', 'mentor']),
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const userId = req.user!.userId;
    const { id } = req.params;

    const playlist = await prisma.playlist.findUnique({
      where: { id: parseInt(id, 10) },
    });

    if (!playlist) {
      throw new AppError('قائمة التشغيل غير موجودة', 404);
    }

    if (playlist.adminId !== userId) {
      throw new AppError('غير مصرح لك بحذف هذه القائمة', 403);
    }

    await prisma.playlist.delete({
      where: { id: parseInt(id, 10) },
    });

    res.json({
      success: true,
      message: 'تم حذف القائمة بنجاح',
    });
  })
);

/**
 * POST /api/playlists/:id/questions
 * إضافة سؤال للقائمة
 */
router.post(
  '/:id/questions',
  authenticate,
  authorize(['admin', 'mentor']),
  validate(addQuestionValidation),
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const userId = req.user!.userId;
    const { id } = req.params;
    const { questionId } = req.body;

    const playlist = await prisma.playlist.findUnique({
      where: { id: parseInt(id, 10) },
    });

    if (!playlist) {
      throw new AppError('قائمة التشغيل غير موجودة', 404);
    }

    if (playlist.adminId !== userId) {
      throw new AppError('غير مصرح لك بالتعديل على هذه القائمة', 403);
    }

    // Check if question exists and belongs to user (optional: can add other's questions? No, per previous scoping)
    const question = await prisma.question.findUnique({
      where: { id: parseInt(questionId, 10) },
    });

    if (!question) {
       throw new AppError('السؤال غير موجود', 404);
    }

    // Optional: Check if question belongs to user? 
    // Usually yes, verify adminId.
    if (question.adminId !== userId) {
        throw new AppError('لا يمكنك إضافة أسئلة لا تملكها', 403);
    }

    // Check if already in playlist
    const existing = await prisma.playlistQuestion.findUnique({
      where: {
        playlistId_questionId: {
          playlistId: parseInt(id, 10),
          questionId: parseInt(questionId, 10),
        }
      }
    });

    if (existing) {
      throw new AppError('السؤال موجود بالفعل في القائمة', 400);
    }

    // Get max order
    const maxOrder = await prisma.playlistQuestion.aggregate({
      where: { playlistId: parseInt(id, 10) },
      _max: { order: true }
    });
    const nextOrder = (maxOrder._max.order || 0) + 1;

    await prisma.playlistQuestion.create({
      data: {
        playlistId: parseInt(id, 10),
        questionId: parseInt(questionId, 10),
        order: nextOrder,
      }
    });

    res.status(201).json({
      success: true,
      message: 'تم إضافة السؤال للقائمة',
    });
  })
);

/**
 * DELETE /api/playlists/:id/questions/:questionId
 * حذف سؤال من القائمة
 */
router.delete(
  '/:id/questions/:questionId',
  authenticate,
  authorize(['admin', 'mentor']),
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const userId = req.user!.userId;
    const { id, questionId } = req.params;

    const playlist = await prisma.playlist.findUnique({
      where: { id: parseInt(id, 10) },
    });

    if (!playlist) {
      throw new AppError('قائمة التشغيل غير موجودة', 404);
    }

    if (playlist.adminId !== userId) {
      throw new AppError('غير مصرح لك بالتعديل على هذه القائمة', 403);
    }

    await prisma.playlistQuestion.delete({
      where: {
        playlistId_questionId: {
          playlistId: parseInt(id, 10),
          questionId: parseInt(questionId, 10),
        }
      }
    });

    res.json({
      success: true,
      message: 'تم حذف السؤال من القائمة',
    });
  })
);

export default router;
