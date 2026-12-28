import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { env } from '../../config/env';
import { ForbiddenError, UnauthorizedError } from '../../shared/errors/app-error';
import type { AccessTokenPayload, RefreshTokenPayload } from '../../shared/types/auth.types';
import type { AuthRepository, AuthUserRecord } from './auth.repository';

const refreshTokenPayloadSchema = z.object({
  sub: z.string().uuid(),
  jti: z.string().uuid(),
  type: z.literal('refresh'),
});

export interface PublicUserDto {
  id: string;
  email: string;
  fullName: string;
  role: AuthUserRecord['role'];
  studentCode: string | null;
  facultyId: string | null;
  majorId: string | null;
  cohortYear: number | null;
  faculty: { code: string; name: string } | null;
  major: { code: string; name: string; requiredCredits: number } | null;
}

export interface AuthTokenResponse {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: PublicUserDto;
}

function toPublicUser(user: AuthUserRecord): PublicUserDto {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    studentCode: user.studentCode,
    facultyId: user.facultyId,
    majorId: user.majorId,
    cohortYear: user.cohortYear,
    faculty: user.faculty,
    major: user.major,
  };
}

export class AuthService {
  constructor(private readonly repository: AuthRepository) {}

  private signAccessToken(user: AuthUserRecord): string {
    const payload: AccessTokenPayload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      facultyId: user.facultyId,
      majorId: user.majorId,
      studentCode: user.studentCode,
      type: 'access',
    };
    return jwt.sign(payload, env.JWT_ACCESS_SECRET, {
      expiresIn: env.JWT_ACCESS_EXPIRES_SECONDS,
    });
  }

  private signRefreshToken(userId: string, jti: string): string {
    const payload: RefreshTokenPayload = {
      sub: userId,
      jti,
      type: 'refresh',
    };
    return jwt.sign(payload, env.JWT_REFRESH_SECRET, {
      expiresIn: env.JWT_REFRESH_EXPIRES_SECONDS,
    });
  }

  private verifyRefreshToken(token: string): RefreshTokenPayload {
    try {
      const raw = jwt.verify(token, env.JWT_REFRESH_SECRET);
      const parsed = refreshTokenPayloadSchema.safeParse(raw);
      if (!parsed.success) {
        throw new UnauthorizedError('Invalid refresh token payload');
      }
      return parsed.data;
    } catch (error) {
      if (error instanceof UnauthorizedError) throw error;
      throw new UnauthorizedError('Invalid or expired refresh token');
    }
  }

  private async issueTokenPair(user: AuthUserRecord): Promise<AuthTokenResponse> {
    const jti = crypto.randomUUID();
    const accessToken = this.signAccessToken(user);
    const refreshToken = this.signRefreshToken(user.id, jti);
    await this.repository.storeRefreshToken(user.id, jti, env.JWT_REFRESH_EXPIRES_SECONDS);

    return {
      accessToken,
      refreshToken,
      expiresIn: env.JWT_ACCESS_EXPIRES_SECONDS,
      user: toPublicUser(user),
    };
  }

  async login(email: string, password: string): Promise<AuthTokenResponse> {
    const user = await this.repository.findUserByEmail(email);
    if (!user || !user.isActive) {
      throw new UnauthorizedError('Invalid email or password');
    }

    const passwordMatched = await bcrypt.compare(password, user.passwordHash);
    if (!passwordMatched) {
      throw new UnauthorizedError('Invalid email or password');
    }

    return this.issueTokenPair(user);
  }

  async refresh(refreshToken: string): Promise<AuthTokenResponse> {
    const payload = this.verifyRefreshToken(refreshToken);

    const exists = await this.repository.hasRefreshToken(payload.sub, payload.jti);
    if (!exists) {
      throw new UnauthorizedError('Refresh token has been revoked or expired');
    }

    const user = await this.repository.findUserById(payload.sub);
    if (!user || !user.isActive) {
      await this.repository.revokeRefreshToken(payload.sub, payload.jti);
      throw new UnauthorizedError('User account is inactive or no longer exists');
    }

    // Rotate refresh token: revoke old jti before issuing a fresh pair
    await this.repository.revokeRefreshToken(payload.sub, payload.jti);
    return this.issueTokenPair(user);
  }

  async logout(authenticatedUserId: string, refreshToken: string): Promise<void> {
    const payload = this.verifyRefreshToken(refreshToken);
    if (payload.sub !== authenticatedUserId) {
      throw new ForbiddenError('Cannot revoke a refresh token belonging to another user');
    }
    await this.repository.revokeRefreshToken(payload.sub, payload.jti);
  }

  async getMe(userId: string): Promise<PublicUserDto> {
    const user = await this.repository.findUserById(userId);
    if (!user || !user.isActive) {
      throw new UnauthorizedError('User account is inactive or no longer exists');
    }
    return toPublicUser(user);
  }
}
