import type { EnrollmentStatus, Prisma, PrismaClient } from '@prisma/client';

export interface StudentEnrollmentRecord {
  id: string;
  semester: string;
  status: EnrollmentStatus;
  course: {
    id: string;
    code: string;
    name: string;
    credits: number;
    faculty: { code: string; name: string };
    lecturer: { fullName: string } | null;
  };
}

export interface StudentGradeRecord {
  id: string;
  semester: string;
  midtermScore: Prisma.Decimal | number | string | null;
  finalScore: Prisma.Decimal | number | string | null;
  totalScore10: Prisma.Decimal | number | string;
  gpa4: Prisma.Decimal | number | string;
  letterGrade: string;
  isCountedInGpa: boolean;
  course: {
    code: string;
    name: string;
    credits: number;
  };
}

export interface StudentProfileCredits {
  studentCode: string | null;
  fullName: string;
  major: { code: string; name: string; requiredCredits: number } | null;
}

export interface AcademicsRepository {
  findStudentEnrollments(studentId: string, semester?: string): Promise<StudentEnrollmentRecord[]>;
  findStudentGrades(studentId: string, semester?: string): Promise<StudentGradeRecord[]>;
  findStudentProfile(studentId: string): Promise<StudentProfileCredits | null>;
}

export class PrismaAcademicsRepository implements AcademicsRepository {
  constructor(private readonly prisma: Pick<PrismaClient, 'enrollment' | 'studentGrade' | 'user'>) {}

  async findStudentEnrollments(
    studentId: string,
    semester?: string,
  ): Promise<StudentEnrollmentRecord[]> {
    return this.prisma.enrollment.findMany({
      where: {
        studentId,
        ...(semester ? { semester } : {}),
      },
      select: {
        id: true,
        semester: true,
        status: true,
        course: {
          select: {
            id: true,
            code: true,
            name: true,
            credits: true,
            faculty: { select: { code: true, name: true } },
            lecturer: { select: { fullName: true } },
          },
        },
      },
      orderBy: [{ semester: 'desc' }, { course: { code: 'asc' } }],
    });
  }

  async findStudentGrades(studentId: string, semester?: string): Promise<StudentGradeRecord[]> {
    return this.prisma.studentGrade.findMany({
      where: {
        studentId,
        ...(semester ? { semester } : {}),
      },
      select: {
        id: true,
        semester: true,
        midtermScore: true,
        finalScore: true,
        totalScore10: true,
        gpa4: true,
        letterGrade: true,
        isCountedInGpa: true,
        course: {
          select: {
            code: true,
            name: true,
            credits: true,
          },
        },
      },
      orderBy: [{ semester: 'asc' }, { course: { code: 'asc' } }],
    });
  }

  async findStudentProfile(studentId: string): Promise<StudentProfileCredits | null> {
    return this.prisma.user.findUnique({
      where: { id: studentId },
      select: {
        studentCode: true,
        fullName: true,
        major: {
          select: {
            code: true,
            name: true,
            requiredCredits: true,
          },
        },
      },
    });
  }
}
