/**
 * Dashboard Routes
 * مسارات لوحة التحكم
 * 
 * Endpoints:
 * - GET /api/dashboard/stats - إحصائيات عامة
 */

import { Router, Response } from 'express';
import { prisma } from '../server';
import { authenticate, authorize, AuthRequest } from '../middleware/auth.middleware';
import { asyncHandler } from '../middleware/error.middleware';

const router = Router();

router.get(
  '/stats',
  authenticate,
  authorize(['admin', 'mentor']),
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const adminId = req.user!.userId;
    const userRole = req.user!.role;
    console.log('Dashboard Stats Request:', { adminId, userRole });

    const queries: any[] = [
      prisma.question.count({ where: { adminId } }),
      prisma.category.count({ where: { adminId } }),
      prisma.level.count(),
      prisma.playlist.count({ where: { adminId } }),
      prisma.user.count({ where: { role: 'student' } }) // Count students only? or all? Let's count all or just students. Usually "Users" implies everyone or students. Let's count all for now as per previous logic, but maybe filtered? The previous implementation was `prisma.user.count()`. Let's stick to that but make it available.
    ];

    const [questionsCount, categoriesCount, levelsCount, playlistsCount, usersCount] = await Promise.all(queries);

    // Get distribution by level
    const questionsByLevel = await prisma.question.groupBy({
      by: ['levelId'],
      where: { adminId },
      _count: {
        id: true
      }
    });

    // Dates for activity
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

    // Leaderboard (Top 5)
    const leaderboardData = await prisma.userProgress.groupBy({
      by: ['userId'],
      where: { isCorrect: true },
      _count: { isCorrect: true },
      orderBy: { _count: { isCorrect: 'desc' } },
      take: 5
    });

    const leaderboardUsers = await prisma.user.findMany({
      where: { id: { in: leaderboardData.map(d => d.userId) } },
      select: { id: true, email: true, name: true }
    });

    const leaderboard = leaderboardData.map((entry, index) => {
      const user = leaderboardUsers.find(u => u.id === entry.userId);
      return {
        rank: index + 1,
        name: user?.name || user?.email?.split('@')[0] || 'Unknown',
        score: entry._count.isCorrect,
        email: user?.email
      };
    });

    // Student Activity (Last 7 days - Global)
    // Fetch all progress logs from last 7 days to calculate daily volume
    const studentActivityRaw = await prisma.userProgress.findMany({
      where: { answeredAt: { gte: sevenDaysAgo } },
      select: { answeredAt: true }
    });

    // Group by Date
    const studentActivityMap = new Map<string, number>();
    studentActivityRaw.forEach(p => {
      const date = p.answeredAt.toISOString().split('T')[0];
      studentActivityMap.set(date, (studentActivityMap.get(date) || 0) + 1);
    });

    const studentActivity = Array.from({ length: 7 }, (_, i) => {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const dateStr = d.toISOString().split('T')[0];
      return {
        date: dateStr,
        count: studentActivityMap.get(dateStr) || 0
      };
    }).reverse();

    // Mentor Activity (Questions Created - Scoped to User)
    const mentorActivityRaw = await prisma.question.findMany({
      where: { 
        adminId: adminId,
        createdAt: { gte: sevenDaysAgo }
      },
      select: { createdAt: true }
    });

    const mentorActivityMap = new Map<string, number>();
    mentorActivityRaw.forEach(q => {
      const date = q.createdAt.toISOString().split('T')[0];
      mentorActivityMap.set(date, (mentorActivityMap.get(date) || 0) + 1);
    });

    const mentorActivity = Array.from({ length: 7 }, (_, i) => {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const dateStr = d.toISOString().split('T')[0];
      return {
        date: dateStr,
        count: mentorActivityMap.get(dateStr) || 0
      };
    }).reverse();

    res.json({
      success: true,
      stats: {
        questionsCount,
        categoriesCount,
        levelsCount,
        playlistsCount,
        usersCount,
        questionsByLevel,
        leaderboard,
        studentActivity,
        mentorActivity
      }
    });
  })
);

export default router;
