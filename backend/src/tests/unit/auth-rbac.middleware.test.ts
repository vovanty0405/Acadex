import type { Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { describe, expect, it, vi } from 'vitest';
import { env } from '../../config/env';
import { ForbiddenError, UnauthorizedError } from '../../shared/errors/app-error';
import {
  attachAuthContext,
  requireAuth,
  requireRoles,
} from '../../shared/middlewares/auth.middleware';
import { GUEST_CONTEXT } from '../../shared/types/auth.types';

function mockReq(authorization?: string): Request {
  return {
    headers: authorization ? { authorization } : {},
  } as Request;
}

function createNextMock() {
  return vi.fn<(err?: unknown) => void>();
}

describe('auth.middleware', () => {
  it('assigns GUEST_CONTEXT when Authorization header is absent', () => {
    const req = mockReq();
    const next = createNextMock();

    attachAuthContext(req, {} as Response, next);

    expect(req.authContext).toEqual(GUEST_CONTEXT);
    expect(next).toHaveBeenCalledWith();
  });

  it('rejects malformed Authorization header with 401', () => {
    const req = mockReq('Basic abc123');
    const next = createNextMock();

    attachAuthContext(req, {} as Response, next);

    const passedError = next.mock.calls[0]?.[0];
    expect(passedError).toBeInstanceOf(UnauthorizedError);
  });

  it('rejects invalid or expired Bearer token with 401 (no silent Guest downgrade)', () => {
    const expiredToken = jwt.sign(
      {
        sub: '11111111-1111-4111-8111-111111111111',
        email: 'sv.an@unimind.edu.vn',
        role: 'STUDENT',
        facultyId: null,
        majorId: null,
        studentCode: 'SV2022001',
        type: 'access',
      },
      env.JWT_ACCESS_SECRET,
      { expiresIn: -10 },
    );

    const req = mockReq(`Bearer ${expiredToken}`);
    const next = createNextMock();

    attachAuthContext(req, {} as Response, next);

    const passedError = next.mock.calls[0]?.[0];
    expect(passedError).toBeInstanceOf(UnauthorizedError);
  });

  it('populates AuthenticatedContext for a valid access token', () => {
    const token = jwt.sign(
      {
        sub: '11111111-1111-4111-8111-111111111111',
        email: 'sv.an@unimind.edu.vn',
        role: 'STUDENT',
        facultyId: '22222222-2222-4222-8222-222222222222',
        majorId: null,
        studentCode: 'SV2022001',
        type: 'access',
      },
      env.JWT_ACCESS_SECRET,
      { expiresIn: 300 },
    );

    const req = mockReq(`Bearer ${token}`);
    const next = createNextMock();

    attachAuthContext(req, {} as Response, next);

    expect(req.authContext).toEqual({
      role: 'STUDENT',
      userId: '11111111-1111-4111-8111-111111111111',
      email: 'sv.an@unimind.edu.vn',
      facultyId: '22222222-2222-4222-8222-222222222222',
      majorId: null,
      studentCode: 'SV2022001',
    });
    expect(next).toHaveBeenCalledWith();
  });

  it('enforces requireAuth and requireRoles strictly', () => {
    const guestReq = { authContext: GUEST_CONTEXT } as Request;
    const nextGuestAuth = createNextMock();
    requireAuth(guestReq, {} as Response, nextGuestAuth);
    expect(nextGuestAuth.mock.calls[0]?.[0]).toBeInstanceOf(UnauthorizedError);

    const studentReq = {
      authContext: {
        role: 'STUDENT',
        userId: '11111111-1111-4111-8111-111111111111',
        email: 'sv.an@unimind.edu.vn',
        facultyId: null,
        majorId: null,
        studentCode: 'SV2022001',
      },
    } as Request;

    const nextStudentForbidden = createNextMock();
    requireRoles('ADMIN')(studentReq, {} as Response, nextStudentForbidden);
    expect(nextStudentForbidden.mock.calls[0]?.[0]).toBeInstanceOf(ForbiddenError);

    const adminReq = {
      authContext: {
        role: 'ADMIN',
        userId: '33333333-3333-4333-8333-333333333333',
        email: 'admin@unimind.edu.vn',
        facultyId: null,
        majorId: null,
        studentCode: null,
      },
    } as Request;

    const nextAdminOk = createNextMock();
    requireRoles('ADMIN')(adminReq, {} as Response, nextAdminOk);
    expect(nextAdminOk).toHaveBeenCalledWith();
  });
});
