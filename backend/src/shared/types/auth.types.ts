import type { UserRole } from '@prisma/client';

export interface GuestContext {
  role: 'GUEST';
  userId: null;
  facultyId: null;
  majorId: null;
}

export interface AuthenticatedContext {
  role: UserRole;
  userId: string;
  email: string;
  facultyId: string | null;
  majorId: string | null;
  studentCode: string | null;
}

export type ExecutionContext = GuestContext | AuthenticatedContext;

export const GUEST_CONTEXT: GuestContext = Object.freeze({
  role: 'GUEST',
  userId: null,
  facultyId: null,
  majorId: null,
});

export interface AccessTokenPayload {
  sub: string;
  email: string;
  role: UserRole;
  facultyId: string | null;
  majorId: string | null;
  studentCode: string | null;
  type: 'access';
}

export interface RefreshTokenPayload {
  sub: string;
  jti: string;
  type: 'refresh';
}

export interface ValidatedRequestData {
  body?: unknown;
  query?: unknown;
  params?: unknown;
}
