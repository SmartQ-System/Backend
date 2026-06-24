/**
 * Question Routes
 * 
 * نقاط النهاية:
 * - GET /api/questions - جلب جميع الأسئلة (مع التصفح والتخزين المؤقت)
 * - GET /api/questions/:id - جلب سؤال واحد
 * - POST /api/questions - إنشاء سؤال (للمدير فقط)
 * - PUT /api/questions/:id - تحديث سؤال (للمدير فقط)
 * - DELETE /api/questions/:id - حذف سؤال (للمدير فقط)
 * - POST /api/questions/bulk - رفع أسئلة من ملف Excel (للمدير فقط)
 */

import { Router, Response } from 'express';
import { body, query } from 'express-validator';
import multer from 'multer';
import * as XLSX from 'xlsx';
import { prisma } from '../server';
import { authenticate, authorize, AuthRequest } from '../middleware/auth.middleware';
import { uploadLimiter } from '../middleware/rateLimiter.middleware';
import { validate } from '../middleware/validate.middleware';
import { asyncHandler, AppError } from '../middleware/error.middleware';

const router = Router();

// =====================================================
// إعداد Multer لرفع ملفات Excel
// =====================================================

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024, // 5 ميجابايت
  },
  fileFilter: (_req, file, cb) => {
    const allowedTypes = [
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ];
    
    if (allowedTypes.includes(file.mimetype) || 
        file.originalname.endsWith('.xlsx') || 
        file.originalname.endsWith('.xls')) {
      cb(null, true);
    } else {
      cb(new Error('يُسمح فقط بملفات Excel'));
    }
  },
});

// =====================================================
// التخزين المؤقت في الذاكرة
// =====================================================

interface QuestionCache {
  data: any[];
  timestamp: number;
  adminId: number;
}

const questionCache = new Map<number, QuestionCache>();
const CACHE_TTL = 60 * 1000; // دقيقة واحدة

function getCachedQuestions(adminId: number): any[] | null {
  const cached = questionCache.get(adminId);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
    return cached.data;
  }
  return null;
}

function setCachedQuestions(adminId: number, data: any[]): void {
  questionCache.set(adminId, {
    data,
    timestamp: Date.now(),
    adminId,
  });
}

function invalidateCache(adminId: number): void {
  questionCache.delete(adminId);
}

// =====================================================
// قواعد التحقق
// =====================================================

const createQuestionValidation = [
  body('questionNumber')
    .isInt({ min: 1 })
    .withMessage('رقم السؤال يجب أن يكون رقم صحيح موجب'),
  body('questionText')
    .isString()
    .isLength({ min: 5, max: 1000 })
    .withMessage('نص السؤال يجب أن يكون بين 5 و 1000 حرف'),
  body('correctAnswer')
    .isString()
    .notEmpty()
    .withMessage('الإجابة الصحيحة مطلوبة'),
  body('option2')
    .isString()
    .notEmpty()
    .withMessage('الاختيار الثاني مطلوب'),
  body('option3')
    .isString()
    .notEmpty()
    .withMessage('الاختيار الثالث مطلوب'),
  body('option4')
    .isString()
    .notEmpty()
    .withMessage('الاختيار الرابع مطلوب'),
  body('levelId')
    .optional()
    .isInt({ min: 1 })
    .withMessage('معرف المستوى غير صالح'),
  body('categoryIds')
    .optional()
    .isArray()
    .withMessage('التصنيفات يجب أن تكون مصفوفة'),
];

const paginationValidation = [
  query('page')
    .optional()
    .isInt({ min: 1 })
    .withMessage('رقم الصفحة غير صالح'),
  query('limit')
    .optional()
    .isInt({ min: 1, max: 100 })
    .withMessage('حد النتائج غير صالح'),
  query('levelId')
    .optional()
    .isInt({ min: 1 })
    .withMessage('معرف المستوى غير صالح'),
  query('categoryId')
    .optional()
    .isInt({ min: 1 })
    .withMessage('معرف التصنيف غير صالح'),
  query('excludeAnswered')
    .optional()
    .isBoolean()
    .withMessage('قيمة استبعاد الأسئلة المجابة غير صالحة'),
];

// =====================================================
// المسارات
// =====================================================

/**
 * GET /api/questions
 * جلب جميع الأسئلة مع التصفح والتخزين المؤقت
 */
router.get(
  '/',
  authenticate,
  validate(paginationValidation),
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const userId = req.user!.userId;
    const userRole = req.user!.role;
    
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 20;
    const offset = (page - 1) * limit;
    const levelId = req.query.levelId ? parseInt(req.query.levelId as string) : undefined;
    const categoryId = req.query.categoryId ? parseInt(req.query.categoryId as string) : undefined;
    const excludeAnswered = req.query.excludeAnswered === 'true';

    // بناء شروط البحث
    let whereClause: any = {};
    
    if (['admin', 'mentor'].includes(userRole)) {
      whereClause.adminId = userId;
    }

    if (levelId) {
      whereClause.levelId = levelId;
    }

    if (categoryId) {
      whereClause.categories = {
        some: { categoryId },
      };
    }

    // Exclude answered questions if requested
    if (excludeAnswered && userRole === 'student') {
      const answeredQuestions = await prisma.userProgress.findMany({
        where: { userId },
        select: { questionId: true },
      });

      const answeredQuestionIds = answeredQuestions.map(p => p.questionId);

      if (answeredQuestionIds.length > 0) {
        whereClause.id = {
          notIn: answeredQuestionIds,
        };
      }
    }

    // استعلام قاعدة البيانات
    const [questions, total] = await Promise.all([
      prisma.question.findMany({
        where: whereClause,
        orderBy: { questionNumber: 'asc' },
        skip: offset,
        take: limit,
        select: {
          id: true,
          questionNumber: true,
          questionText: true,
          correctAnswer: true,
          option2: true,
          option3: true,
          option4: true,
          createdAt: true,
          level: {
            select: {
              id: true,
              name: true,
              nameEn: true,
              color: true,
            },
          },
          categories: {
            select: {
              category: {
                select: {
                  id: true,
                  name: true,
                  description: true,
                },
              },
            },
          },
        },
      }),
      prisma.question.count({ where: whereClause }),
    ]);

    // تحويل البيانات للعرض
    const formattedQuestions = questions.map(q => ({
      ...q,
      categories: q.categories.map(c => c.category),
    }));

    res.json({
      success: true,
      questions: formattedQuestions,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  })
);

/**
 * GET /api/questions/:id
 * جلب سؤال واحد بمعرفه
 */
router.get(
  '/:id',
  authenticate,
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { id } = req.params;

    const question = await prisma.question.findUnique({
      where: { id: parseInt(id, 10) },
      select: {
        id: true,
        questionNumber: true,
        questionText: true,
        correctAnswer: true,
        option2: true,
        option3: true,
        option4: true,
        createdAt: true,
        level: {
          select: {
            id: true,
            name: true,
            nameEn: true,
            color: true,
          },
        },
        categories: {
          select: {
            category: {
              select: {
                id: true,
                name: true,
                description: true,
              },
            },
          },
        },
      },
    });

    if (!question) {
      throw new AppError('السؤال غير موجود', 404);
    }

    res.json({
      success: true,
      question: {
        ...question,
        categories: question.categories.map(c => c.category),
      },
    });
  })
);

/**
 * POST /api/questions
 * إنشاء سؤال جديد (للمدير فقط)
 */
router.post(
  '/',
  authenticate,
  authorize(['admin', 'mentor']),
  validate(createQuestionValidation),
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const adminId = req.user!.userId;
    const { 
      questionNumber, 
      questionText, 
      correctAnswer, 
      option2, 
      option3, 
      option4,
      levelId,
      categoryIds,
    } = req.body;

    // التحقق من عدم تكرار رقم السؤال
    const existing = await prisma.question.findFirst({
      where: {
        adminId,
        questionNumber: parseInt(questionNumber, 10),
      },
    });

    if (existing) {
      throw new AppError('رقم السؤال موجود مسبقاً', 400);
    }

    // إنشاء السؤال مع التصنيفات
    const question = await prisma.question.create({
      data: {
        adminId,
        questionNumber: parseInt(questionNumber, 10),
        questionText,
        correctAnswer,
        option2,
        option3,
        option4,
        levelId: levelId ? parseInt(levelId, 10) : undefined,
        categories: categoryIds && categoryIds.length > 0 ? {
          create: categoryIds.map((catId: number) => ({
            categoryId: parseInt(String(catId), 10),
          })),
        } : undefined,
      },
      include: {
        level: true,
        categories: {
          include: {
            category: true,
          },
        },
      },
    });

    // تحديث عدد الأسئلة في التصنيفات
    if (categoryIds && categoryIds.length > 0) {
      for (const catId of categoryIds) {
        await updateCategoryQuestionCount(parseInt(String(catId), 10));
      }
    }

    // إبطال التخزين المؤقت
    invalidateCache(adminId);

    res.status(201).json({
      success: true,
      message: 'تم إنشاء السؤال بنجاح',
      question: {
        ...question,
        categories: question.categories.map(c => c.category),
      },
    });
  })
);

/**
 * PUT /api/questions/:id
 * تحديث سؤال (للمدير فقط)
 */
router.put(
  '/:id',
  authenticate,
  authorize(['admin', 'mentor']),
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const adminId = req.user!.userId;
    const { id } = req.params;
    const { 
      questionNumber, 
      questionText, 
      correctAnswer, 
      option2, 
      option3, 
      option4,
      levelId,
      categoryIds,
    } = req.body;

    // البحث عن السؤال والتحقق من الملكية
    const question = await prisma.question.findFirst({
      where: {
        id: parseInt(id, 10),
        adminId,
      },
      include: {
        categories: true,
      },
    });

    if (!question) {
      throw new AppError('السؤال غير موجود', 404);
    }

    // حذف التصنيفات القديمة إذا تم تحديثها
    if (categoryIds !== undefined) {
      await prisma.questionCategory.deleteMany({
        where: { questionId: parseInt(id, 10) },
      });
    }

    // تحديث السؤال
    const updated = await prisma.question.update({
      where: { id: parseInt(id, 10) },
      data: {
        ...(questionNumber && { questionNumber: parseInt(questionNumber, 10) }),
        ...(questionText && { questionText }),
        ...(correctAnswer && { correctAnswer }),
        ...(option2 && { option2 }),
        ...(option3 && { option3 }),
        ...(option4 && { option4 }),
        ...(levelId !== undefined && { levelId: levelId ? parseInt(levelId, 10) : null }),
        ...(categoryIds !== undefined && categoryIds.length > 0 && {
          categories: {
            create: categoryIds.map((catId: number) => ({
              categoryId: parseInt(String(catId), 10),
            })),
          },
        }),
      },
      include: {
        level: true,
        categories: {
          include: {
            category: true,
          },
        },
      },
    });

    // تحديث عدد الأسئلة في التصنيفات
    const oldCategoryIds = question.categories.map(c => c.categoryId);
    const newCategoryIds = categoryIds || [];
    const allCategoryIds = [...new Set([...oldCategoryIds, ...newCategoryIds])];
    
    for (const catId of allCategoryIds) {
      await updateCategoryQuestionCount(catId);
    }

    // إبطال التخزين المؤقت
    invalidateCache(adminId);

    res.json({
      success: true,
      message: 'تم تحديث السؤال بنجاح',
      question: {
        ...updated,
        categories: updated.categories.map(c => c.category),
      },
    });
  })
);

/**
 * DELETE /api/questions/:id
 * حذف سؤال (للمدير فقط)
 */
router.delete(
  '/:id',
  authenticate,
  authorize(['admin', 'mentor']),
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const adminId = req.user!.userId;
    const { id } = req.params;

    // البحث عن السؤال والتحقق من الملكية
    const question = await prisma.question.findFirst({
      where: {
        id: parseInt(id, 10),
        adminId,
      },
      include: {
        categories: true,
      },
    });

    if (!question) {
      throw new AppError('السؤال غير موجود', 404);
    }

    await prisma.question.delete({
      where: { id: parseInt(id, 10) },
    });

    // تحديث عدد الأسئلة في التصنيفات
    for (const cat of question.categories) {
      await updateCategoryQuestionCount(cat.categoryId);
    }

    // إبطال التخزين المؤقت
    invalidateCache(adminId);

    res.json({
      success: true,
      message: 'تم حذف السؤال بنجاح',
    });
  })
);

/**
 * POST /api/questions/bulk
 * رفع أسئلة من ملف Excel (للمدير فقط)
 */
router.post(
  '/bulk',
  authenticate,
  authorize(['admin', 'mentor']),
  uploadLimiter,
  upload.single('file'),
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const adminId = req.user!.userId;

    if (!req.file) {
      throw new AppError('لم يتم رفع ملف', 400);
    }

    // تحليل ملف Excel
    const workbook = XLSX.read(req.file.buffer, { type: 'buffer' });
    const sheetName = workbook.SheetNames[0];
    const worksheet = workbook.Sheets[sheetName];
    const data = XLSX.utils.sheet_to_json(worksheet) as any[];

    if (data.length === 0) {
      throw new AppError('الملف فارغ', 400);
    }

    // Limit for Full Version
    if (data.length > 1000) {
      throw new AppError('عذراً، الحد الأقصى للأسئلة في الملف هو 1000 سؤال.', 400);
    }

    // Get current max question number
    const maxResult = await prisma.question.aggregate({
      where: { adminId },
      _max: { questionNumber: true },
    });
    let currentMaxNumber = maxResult._max.questionNumber || 0;

    const errors: string[] = [];
    let inserted = 0;
    
    // معالجة كل صف
    for (let i = 0; i < data.length; i++) {
      const row = data[i];
      const rowNum = i + 2;

      // Assign new number sequentially
      currentMaxNumber++;
      const questionNumber = currentMaxNumber;
      
      const questionText = row['نص السؤال'] || row['question_text'] || row['Question'];
      const correctAnswer = row['الإجابة الصحيحة'] || row['correct_answer'] || row['Answer'];
      const option2 = row['الاختيار الثاني'] || row['option_2'] || row['Option 2'];
      const option3 = row['الاختيار الثالث'] || row['option_3'] || row['Option 3'];
      const option4 = row['الاختيار الرابع'] || row['option_4'] || row['Option 4'];
      const levelName = row['المستوى'] || row['level'] || row['Level'];
      const categoryName = row['التصنيف'] || row['category'] || row['Category'];

      // التحقق من الحقول المطلوبة
      if (!questionText || !correctAnswer || !option2 || !option3 || !option4) {
        errors.push(`الصف ${rowNum}: بيانات ناقصة`);
        continue;
      }

      try {
        // البحث عن المستوى إذا وُجد
        let levelId: number | undefined;
        if (levelName) {
          const level = await prisma.level.findFirst({
            where: {
              OR: [
                { name: String(levelName) },
                { nameEn: String(levelName).toLowerCase() },
              ],
            },
          });
          if (level) {
            levelId = level.id;
          }
        }

        // البحث عن التصنيف أو إنشاؤه
        let categoryId: number | undefined;
        if (categoryName) {
          let category = await prisma.category.findFirst({
            where: {
              adminId,
              name: String(categoryName),
            },
          });
          
          if (!category) {
            category = await prisma.category.create({
              data: {
                adminId,
                name: String(categoryName),
              },
            });
          }
          categoryId = category.id;
        }

        // إنشاء سؤال جديد دائماً
        const newQuestion = await prisma.question.create({
          data: {
            adminId,
            questionNumber,
            questionText: String(questionText),
            correctAnswer: String(correctAnswer),
            option2: String(option2),
            option3: String(option3),
            option4: String(option4),
            levelId,
          },
        });

        // إضافة التصنيف
        if (categoryId) {
          await prisma.questionCategory.create({
            data: {
              questionId: newQuestion.id,
              categoryId,
            },
          });
        }

        inserted++;
      } catch (err: any) {
        errors.push(`الصف ${rowNum}: ${err.message}`);
      }
    }

    // تحديث عدد الأسئلة في جميع التصنيفات
    const categories = await prisma.category.findMany({
      where: { adminId },
    });
    for (const cat of categories) {
      await updateCategoryQuestionCount(cat.id);
    }

    // إبطال التخزين المؤقت
    invalidateCache(adminId);

    res.json({
      success: true,
      message: `تم إضافة ${inserted} سؤال بنجاح`,
      stats: {
        inserted,
        updated: 0,
        total: inserted,
        errors: errors.length,
      },
      errors: errors.length > 0 ? errors : undefined,
    });
  })
);

/**
 * DELETE /api/questions
 * حذف جميع الأسئلة (للمدير فقط)
 */
router.delete(
  '/',
  authenticate,
  authorize(['admin', 'mentor']),
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const adminId = req.user!.userId;

    const result = await prisma.question.deleteMany({
      where: { adminId },
    });

    // تحديث عدد الأسئلة في جميع التصنيفات
    const categories = await prisma.category.findMany({
      where: { adminId },
    });
    for (const cat of categories) {
      await updateCategoryQuestionCount(cat.id);
    }

    // إبطال التخزين المؤقت
    invalidateCache(adminId);

    res.json({
      success: true,
      message: `تم حذف ${result.count} سؤال`,
      count: result.count,
    });
  })
);

/**
 * POST /api/questions/batch-delete
 * حذف مجموعة من الأسئلة (للمدير فقط)
 */
router.post(
  '/batch-delete',
  authenticate,
  authorize(['admin', 'mentor']),
  body('questionIds').isArray().withMessage('يجب توفير مصفوفة من معرفات الأسئلة'),
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const adminId = req.user!.userId;
    const { questionIds } = req.body;

    if (!questionIds || questionIds.length === 0) {
      throw new AppError('لم يتم تحديد أي أسئلة للحذف', 400);
    }

    // Verify ownership of questions to be deleted
    const count = await prisma.question.count({
      where: {
        id: { in: questionIds.map((id: any) => parseInt(id, 10)) },
        adminId,
      },
    });

    if (count !== questionIds.length) {
       // Some questions might not exist or belong to other admins (unlikely but safe)
       // We can either throw error or just delete what matches.
       // Let's just delete what matches for safety.
    }

    // Get categories before delete to update counts
    const questionsToDelete = await prisma.question.findMany({
      where: {
        id: { in: questionIds.map((id: any) => parseInt(id, 10)) },
        adminId,
      },
      include: { categories: true }
    });

    const categoryIdsToUpdate = new Set<number>();
    questionsToDelete.forEach(q => {
      q.categories.forEach(c => categoryIdsToUpdate.add(c.categoryId));
    });

    // Delete questions
    const result = await prisma.question.deleteMany({
      where: {
        id: { in: questionIds.map((id: any) => parseInt(id, 10)) },
        adminId,
      },
    });

    // Update category counts
    for (const catId of categoryIdsToUpdate) {
      await updateCategoryQuestionCount(catId);
    }

    // Invalidate cache
    invalidateCache(adminId);

    res.json({
      success: true,
      message: `تم حذف ${result.count} سؤال بنجاح`,
      count: result.count,
    });
  })
);

// =====================================================
// دوال مساعدة
// =====================================================

/**
 * تحديث عدد الأسئلة في التصنيف
 */
async function updateCategoryQuestionCount(categoryId: number): Promise<void> {
  const count = await prisma.questionCategory.count({
    where: { categoryId },
  });

  await prisma.category.update({
    where: { id: categoryId },
    data: { questionCount: count },
  });
}

export default router;
