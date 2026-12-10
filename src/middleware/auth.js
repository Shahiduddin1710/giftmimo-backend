import { prisma } from '../config/prisma.js';
import { AppError } from '../utils/errors.js';
import { verifyAccessToken } from '../utils/crypto.js';

export async function requireAuth(req, _res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new AppError('Authentication required', 401, 'UNAUTHORIZED');
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      throw new AppError('Authentication required', 401, 'UNAUTHORIZED');
    }

    let payload;
    try {
      payload = verifyAccessToken(token);
    } catch {
      throw new AppError('Invalid or expired session', 401, 'TOKEN_EXPIRED');
    }

    if (payload.type !== 'access' || !payload.sub) {
      throw new AppError('Invalid access token', 401, 'UNAUTHORIZED');
    }

    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        email: true,
        fullName: true,
        avatarPublicId: true,
        avatarVersion: true,
        emailVerified: true,
        onboardingCompleted: true,
        createdAt: true,
      },
    });

    if (!user) {
      throw new AppError('Account not found', 401, 'UNAUTHORIZED');
    }

    if (!user.emailVerified) {
      throw new AppError(
        'Please verify your email address before accessing GiftMimo.',
        403,
        'EMAIL_NOT_VERIFIED'
      );
    }

    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}
