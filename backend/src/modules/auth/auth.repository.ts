import type { PrismaClient, UserRole } from '@prisma/client';
import type Redis from 'ioredis';

export interface AuthUserRecord {
  id: string;
  email: string;
  passwordHash: string;
  fullName: string;
  role: UserRole;
  studentCode: string | null;
  facultyId: string | null;
  majorId: string | null;
  cohortYear: number | null;
  isActive: boolean;
  faculty: { code: string; name: string } | null;
  major: { code: string; name: string; requiredCredits: number } | null;
}

export interface AuthRepository {
  findUserByEmail(email: string): Promise<AuthUserRecord | null>;
  findUserById(id: string): Promise<AuthUserRecord | null>;
  storeRefreshToken(userId: string, jti: string, ttlSeconds: number): Promise<void>;
  hasRefreshToken(userId: string, jti: string): Promise<boolean>;
  revokeRefreshToken(userId: string, jti: string): Promise<void>;
}

const REFRESH_KEY_PREFIX = 'unimind:refresh';

const authUserSelect = {
  id: true,
  email: true,
  passwordHash: true,
  fullName: true,
  role: true,
  studentCode: true,
  facultyId: true,
  majorId: true,
  cohortYear: true,
  isActive: true,
  faculty: { select: { code: true, name: true } },
  major: { select: { code: true, name: true, requiredCredits: true } },
} as const;

export class PrismaRedisAuthRepository implements AuthRepository {
  constructor(
    private readonly prisma: Pick<PrismaClient, 'user'>,
    private readonly redis: Pick<Redis, 'set' | 'exists' | 'del'>,
  ) {}

  private buildKey(userId: string, jti: string): string {
    return `${REFRESH_KEY_PREFIX}:${userId}:${jti}`;
  }

  async findUserByEmail(email: string): Promise<AuthUserRecord | null> {
    return this.prisma.user.findUnique({
      where: { email },
      select: authUserSelect,
    });
  }

  async findUserById(id: string): Promise<AuthUserRecord | null> {
    return this.prisma.user.findUnique({
      where: { id },
      select: authUserSelect,
    });
  }

  async storeRefreshToken(userId: string, jti: string, ttlSeconds: number): Promise<void> {
    await this.redis.set(this.buildKey(userId, jti), '1', 'EX', ttlSeconds);
  }

  async hasRefreshToken(userId: string, jti: string): Promise<boolean> {
    const count = await this.redis.exists(this.buildKey(userId, jti));
    return count === 1;
  }

  async revokeRefreshToken(userId: string, jti: string): Promise<void> {
    await this.redis.del(this.buildKey(userId, jti));
  }
}
