/**
 * JWT Utility Functions
 * وظائف المصادقة باستخدام JWT
 */

import jwt from 'jsonwebtoken';

// =====================================================
// Configuration
// =====================================================
const JWT_SECRET = process.env.JWT_SECRET || 'smartq-default-secret';
const JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'smartq-default-refresh';

// Token expiry in seconds
const ACCESS_TOKEN_EXPIRY = 15 * 60; // 15 minutes
const REFRESH_TOKEN_EXPIRY = 7 * 24 * 60 * 60; // 7 days

// =====================================================
// Type Definitions
// =====================================================
export interface TokenPayload {
  userId: number;
  email: string;
  role: string;
}

export interface DecodedToken {
  userId: number;
  email: string;
  role: string;
  iat: number;
  exp: number;
}

// =====================================================
// Access Token Functions
// =====================================================

/**
 * Generate access token for authenticated user
 * إنشاء رمز الوصول للمستخدم المصادق
 */
export function generateAccessToken(payload: TokenPayload): string {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: ACCESS_TOKEN_EXPIRY });
}

/**
 * Verify access token and return decoded payload
 * التحقق من رمز الوصول وإرجاع البيانات
 */
export function verifyAccessToken(token: string): DecodedToken {
  return jwt.verify(token, JWT_SECRET) as DecodedToken;
}

// =====================================================
// Refresh Token Functions
// =====================================================

/**
 * Generate refresh token for session management
 * إنشاء رمز التحديث لإدارة الجلسة
 */
export function generateRefreshToken(userId: number): string {
  return jwt.sign({ userId }, JWT_REFRESH_SECRET, { expiresIn: REFRESH_TOKEN_EXPIRY });
}

/**
 * Verify refresh token and return user ID
 * التحقق من رمز التحديث وإرجاع معرف المستخدم
 */
export function verifyRefreshToken(token: string): { userId: number } {
  const decoded = jwt.verify(token, JWT_REFRESH_SECRET) as { userId: number };
  return decoded;
}

/**
 * Calculate refresh token expiry date
 * حساب تاريخ انتهاء رمز التحديث
 */
export function getRefreshTokenExpiry(): Date {
  return new Date(Date.now() + REFRESH_TOKEN_EXPIRY * 1000);
}
