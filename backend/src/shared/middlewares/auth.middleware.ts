import type { UserRole } from '@prisma/client';
import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { env } from '../../config/env';
import { ForbiddenError, UnauthorizedError } from '../errors/app-error';
import { GUEST_CONTEXT, type AuthenticatedContext } from '../types/auth.types';

const accessTokenPayloadSchema = z.object({
  sub: z.string().uuid(),
  email: z.string().email(),
  role: z.enum(['STUDENT', 'LECTURER', 'ADMIN']),
  facultyId: z.string().uuid().nullable(),
  majorId: z.string().uuid().nullable(),
  studentCode: z.string().nullable(),
  type: z.literal('access'),
});

export function attachAuthContext(req: Request, _res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;

  if (!authHeader) {
    req.authContext = GUEST_CONTEXT;
    return next();
  }

  const [scheme, token] = authHeader.split(' ');
  if (scheme !== 'Bearer' || !token) {
    return next(new UnauthorizedError('Malformed Authorization header. Expected: Bearer <token>'));
  }

  // Security rule: never silently downgrade an invalid/expired token to GUEST.
  try {
    const rawDecoded = jwt.verify(token, env.JWT_ACCESS_SECRET);
    const parsed = accessTokenPayloadSchema.safeParse(rawDecoded);
    if (!parsed.success) {
      return next(new UnauthorizedError('Invalid access token payload'));
    }

    const ctx: AuthenticatedContext = {
      role: parsed.data.role,
      userId: parsed.data.sub,
      email: parsed.data.email,
      facultyId: parsed.data.facultyId,
      majorId: parsed.data.majorId,
      studentCode: parsed.data.studentCode,
    };

    req.authContext = ctx;
    return next();
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) {
      return next(new UnauthorizedError('Access token has expired'));
    }
    return next(new UnauthorizedError('Invalid access token'));
  }
}

export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  if (!req.authContext || req.authContext.role === 'GUEST') {
    return next(new UnauthorizedError('Authentication required'));
  }
  return next();
}

export function requireRoles(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.authContext || req.authContext.role === 'GUEST') {
      return next(new UnauthorizedError('Authentication required'));
    }
    if (!allowedRoles.includes(req.authContext.role)) {
      return next(new ForbiddenError(`Required role: ${allowedRoles.join(' or ')}`));
    }
    return next();
  };
}

export function getAuthenticatedContext(req: Request): AuthenticatedContext {
  if (!req.authContext || req.authContext.role === 'GUEST') {
    throw new UnauthorizedError('Authentication required');
  }
  return req.authContext;
}
