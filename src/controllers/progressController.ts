import { Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

// Save quiz result
export const saveProgress = async (req: Request, res: Response) => {
  try {
    // req.user is set by auth middleware
    const userId = (req as any).user.userId;
    const { questionId, isCorrect } = req.body;

    if (!questionId || isCorrect === undefined) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    // Check if progress already exists (prevent duplicate submissions for same question?)
    // Making it unique based on schema: @@unique([userId, questionId])
    // So we use upsert
    const progress = await prisma.userProgress.upsert({
      where: {
        userId_questionId: {
          userId: parseInt(userId),
          questionId: parseInt(questionId),
        },
      },
      update: {
        isCorrect: isCorrect,
        answeredAt: new Date(),
      },
      create: {
        userId: parseInt(userId),
        questionId: parseInt(questionId),
        isCorrect: isCorrect,
      },
    });

    res.json({ success: true, progress });
  } catch (error) {
    console.error('Save progress error:', error);
    res.status(500).json({ error: 'Failed to save progress' });
  }
};

// Get current user stats
export const getUserStats = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.userId;
    
    // Total questions answered
    const totalAnswered = await prisma.userProgress.count({
      where: { userId: parseInt(userId) }
    });

    // Total correct
    const totalCorrect = await prisma.userProgress.count({
      where: { 
        userId: parseInt(userId),
        isCorrect: true
      }
    });

    // Recent activity (last 10)
    const recentActivity = await prisma.userProgress.findMany({
      where: { userId: parseInt(userId) },
      take: 10,
      orderBy: { answeredAt: 'desc' },
      include: {
        question: {
          select: {
            questionText: true,
            level: true
          }
        }
      }
    });

    res.json({
      stats: {
        totalAnswered,
        totalCorrect,
        accuracy: totalAnswered > 0 ? Math.round((totalCorrect / totalAnswered) * 100) : 0
      },
      recentActivity
    });
  } catch (error) {
    console.error('Get stats error:', error);
    res.status(500).json({ error: 'Failed to fetch stats' });
  }
};

// Get Global Leaderboard
export const getLeaderboard = async (req: Request, res: Response) => {
  try {
    // Group by user and count correct answers
    const leaderboard = await prisma.userProgress.groupBy({
      by: ['userId'],
      where: { isCorrect: true },
      _count: {
        isCorrect: true
      },
      orderBy: {
        _count: {
          isCorrect: 'desc'
        }
      },
      take: 10
    });

    // Fetch user details for these IDs
    // Prisma groupBy doesn't support include, so we need a second query
    // Or use raw query for efficiency, but this is fine for now
    const userIds = leaderboard.map(entry => entry.userId);
    
    const users = await prisma.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, email: true, role: true } // Should add Name field in future
    });

    // Map results
    const result = leaderboard.map((entry, index) => {
        const user = users.find(u => u.id === entry.userId);
        return {
            rank: index + 1,
            user: user ? { email: user.email.split('@')[0] } : { email: 'Unknown' }, // Hide full email
            score: entry._count.isCorrect
        };
    });

    res.json({ leaderboard: result });
  } catch (error) {
    console.error('Leaderboard error:', error);
    res.status(500).json({ error: 'Failed to fetch leaderboard' });
  }
};
