/**
 * SmartQ Backend Server
 * نظام الاختبارات التفاعلية - الخادم الرئيسي
 * 
 * Features:
 * - Express.js with TypeScript
 * - Security: Helmet, CORS, Rate Limiting
 * - Database: Prisma ORM
 * - Authentication: JWT
 * - Compression for performance
 * 
 * @author SmartQ Team
 * @version 1.0.0
 */

import express, { Application, Request, Response, NextFunction } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import dotenv from 'dotenv';
import { PrismaClient } from '@prisma/client';

// Route imports
import authRoutes from './routes/auth.routes';
import questionRoutes from './routes/question.routes';
import settingRoutes from './routes/setting.routes';
import categoryRoutes from './routes/category.routes';
import levelRoutes from './routes/level.routes';
import playlistRoutes from './routes/playlist.routes';

// Middleware imports
import { errorHandler } from './middleware/error.middleware';
import { apiLimiter } from './middleware/rateLimiter.middleware';

// Load environment variables
dotenv.config();

// =====================================================
// Application Setup
// =====================================================
const app: Application = express();
const PORT = process.env.PORT || 5000;

// Initialize Prisma Client with logging
export const prisma = new PrismaClient({
  log: process.env.NODE_ENV === 'development' 
    ? ['query', 'info', 'warn', 'error'] 
    : ['error'],
});

// =====================================================
// Security Middleware
// =====================================================
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      scriptSrc: ["'self'"],
      imgSrc: ["'self'", "data:", "https:"],
    },
  },
  crossOriginEmbedderPolicy: false,
}));

// CORS Configuration
app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:5173',
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));

// =====================================================
// Performance Middleware
// =====================================================
// Compression for all responses
app.use(compression());

// JSON body parser with size limit
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// General API rate limiting
app.use('/api', apiLimiter);

// =====================================================
// API Routes
// =====================================================
// Health check endpoint
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    status: 'OK',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    environment: process.env.NODE_ENV || 'development',
  });
});

// Auth routes - مسارات المصادقة
app.use('/api/auth', authRoutes);

// Question routes - مسارات الأسئلة
app.use('/api/questions', questionRoutes);

// مسارات الإعدادات - Setting routes
app.use('/api/settings', settingRoutes);

// مسارات التصنيفات - Category routes
app.use('/api/categories', categoryRoutes);

// مسارات المستويات - Level routes
app.use('/api/levels', levelRoutes);

// مسارات قوائم التشغيل - Playlist routes
app.use('/api/playlists', playlistRoutes);

// مسارات لوحة التحكم - Dashboard routes
import dashboardRoutes from './routes/dashboard.routes';
app.use('/api/dashboard', dashboardRoutes);

// مسارات التقدم - Progress routes
import progressRoutes from './routes/progress.routes';
app.use('/api/progress', progressRoutes);

// مسارات TTS - TTS routes
import ttsRoutes from './routes/tts.routes';
app.use('/api/tts', ttsRoutes);

// مسارات Edge TTS - Edge TTS routes (advanced multi-voice)
import edgeTtsRoutes from './routes/edge-tts.routes';
app.use('/api/edge-tts', edgeTtsRoutes);

// مسارات المستخدمين - User routes (Admin only)
import userRoutes from './routes/user.routes';
app.use('/api/users', userRoutes);

// =====================================================
// Error Handling
// =====================================================
// 404 handler
app.use((_req: Request, res: Response) => {
  res.status(404).json({
    success: false,
    error: 'المسار غير موجود - Route not found',
  });
});

// Global error handler
app.use(errorHandler);

// =====================================================
// Server Startup
// =====================================================
async function startServer(): Promise<void> {
  try {
    // Test database connection
    await prisma.$connect();
    console.log('✅ Database connected successfully');

    // Initialize default settings if needed
    await initializeDefaults();

    // Start listening
    app.listen(PORT, () => {
      console.log(`
🚀 SmartQ Backend Server
------------------------
📡 Port: ${PORT}
🌍 Environment: ${process.env.NODE_ENV || 'development'}
🔗 API URL: http://localhost:${PORT}/api
📚 Health: http://localhost:${PORT}/api/health
------------------------
      `);
    });
  } catch (error) {
    console.error('❌ Failed to start server:', error);
    process.exit(1);
  }
}

/**
 * Initialize default data if database is empty
 */
async function initializeDefaults(): Promise<void> {
  // Create default admin if none exists
  const adminCount = await prisma.user.count({
    where: { role: 'admin' },
  });

  if (adminCount === 0) {
    console.log('📝 Creating default admin user...');
    const bcrypt = await import('bcryptjs');
    const hashedPassword = await bcrypt.hash('admin123', 10);
    
    await prisma.user.create({
      data: {
        email: 'admin@smartq.com',
        passwordHash: hashedPassword,
        role: 'admin',
      },
    });
    console.log('✅ Default admin created: admin@smartq.com / admin123');
  }
}

// Graceful shutdown
process.on('SIGTERM', async () => {
  console.log('SIGTERM received, shutting down gracefully...');
  await prisma.$disconnect();
  process.exit(0);
});

process.on('SIGINT', async () => {
  console.log('SIGINT received, shutting down gracefully...');
  await prisma.$disconnect();
  process.exit(0);
});

// Only start the server locally or on Render
if (!process.env.VERCEL) {
  startServer();
}

// Export the Express API for Vercel Serverless Functions
export default app;
