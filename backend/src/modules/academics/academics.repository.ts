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

export interface UpsertGradeInput {
  studentCode: string;
  courseCode: string;
  semester: string;
  midtermScore: number | null;
  finalScore: number | null;
  totalScore10: number;
  gpa4: number;
  letterGrade: string;
  isCountedInGpa: boolean;
}

export interface GradeLookupTarget {
  studentId: string;
  courseId: string;
  courseLecturerId: string | null;
}

export interface AcademicsRepository {
  findStudentEnrollments(studentId: string, semester?: string): Promise<StudentEnrollmentRecord[]>;
  findStudentGrades(studentId: string, semester?: string): Promise<StudentGradeRecord[]>;
  findStudentProfile(studentId: string): Promise<StudentProfileCredits | null>;
  findGradeLookupTarget?(studentCode: string, courseCode: string): Promise<GradeLookupTarget | null>;
  upsertGrade?(target: GradeLookupTarget, input: UpsertGradeInput): Promise<StudentGradeRecord>;
}

export class PrismaAcademicsRepository implements AcademicsRepository {
  constructor(
    private readonly prisma: Pick<PrismaClient, 'enrollment' | 'studentGrade' | 'user' | 'course'>,
  ) {}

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

  async findGradeLookupTarget(
    studentCode: string,
    courseCode: string,
  ): Promise<GradeLookupTarget | null> {
    const [student, course] = await Promise.all([
      this.prisma.user.findUnique({
        where: { studentCode },
        select: { id: true },
      }),
      this.prisma.course.findUnique({
        where: { code: courseCode },
        select: { id: true, lecturerId: true },
      }),
    ]);

    if (!student || !course) return null;
    return {
      studentId: student.id,
      courseId: course.id,
      courseLecturerId: course.lecturerId,
    };
  }

  async upsertGrade(
    target: GradeLookupTarget,
    input: UpsertGradeInput,
  ): Promise<StudentGradeRecord> {
    const enrollment = await this.prisma.enrollment.upsert({
      where: {
        studentId_courseId_semester: {
          studentId: target.studentId,
          courseId: target.courseId,
          semester: input.semester,
        },
      },
      update: { status: 'COMPLETED' },
      create: {
        studentId: target.studentId,
        courseId: target.courseId,
        semester: input.semester,
        status: 'COMPLETED',
      },
    });

    return this.prisma.studentGrade.upsert({
      where: { enrollmentId: enrollment.id },
      update: {
        midtermScore: input.midtermScore,
        finalScore: input.finalScore,
        totalScore10: input.totalScore10,
        gpa4: input.gpa4,
        letterGrade: input.letterGrade,
        isCountedInGpa: input.isCountedInGpa,
      },
      create: {
        enrollmentId: enrollment.id,
        studentId: target.studentId,
        courseId: target.courseId,
        semester: input.semester,
        midtermScore: input.midtermScore,
        finalScore: input.finalScore,
        totalScore10: input.totalScore10,
        gpa4: input.gpa4,
        letterGrade: input.letterGrade,
        isCountedInGpa: input.isCountedInGpa,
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
        course: { select: { code: true, name: true, credits: true } },
      },
    });
  }
}
