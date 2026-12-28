import { ForbiddenError, NotFoundError } from '../../shared/errors/app-error';
import type { AuthenticatedContext } from '../../shared/types/auth.types';
import { normalizeVietnameseForTokens } from '../search/fts-query.utils';
import type { AcademicsRepository } from './academics.repository';
import type { UpsertGradeBody } from './academics.schema';
import {
  simulateCourseGpaImprovement,
  summarizeTranscript,
  type GpaSimulationResult,
  type LetterGrade,
} from './gpa.utils';

const DEFAULT_REQUIRED_CREDITS = 130;

export class AcademicsService {
  constructor(private readonly repository: AcademicsRepository) {}

  async getStudentCourses(studentId: string, semester?: string) {
    const enrollments = await this.repository.findStudentEnrollments(studentId, semester);
    return enrollments.map((e) => ({
      enrollmentId: e.id,
      semester: e.semester,
      status: e.status,
      courseId: e.course.id,
      courseCode: e.course.code,
      courseName: e.course.name,
      credits: e.course.credits,
      facultyCode: e.course.faculty.code,
      facultyName: e.course.faculty.name,
      lecturerName: e.course.lecturer?.fullName ?? null,
    }));
  }

  async getStudentTranscript(studentId: string, semester?: string) {
    const [profile, allGrades] = await Promise.all([
      this.repository.findStudentProfile(studentId),
      this.repository.findStudentGrades(studentId, semester),
    ]);

    if (!profile) {
      throw new NotFoundError('Student profile not found');
    }

    const requiredCredits = profile.major?.requiredCredits ?? DEFAULT_REQUIRED_CREDITS;

    const gradesDto = allGrades.map((g) => ({
      id: g.id,
      semester: g.semester,
      courseCode: g.course.code,
      courseName: g.course.name,
      credits: g.course.credits,
      midtermScore: g.midtermScore !== null ? Number(g.midtermScore) : null,
      finalScore: g.finalScore !== null ? Number(g.finalScore) : null,
      totalScore10: Number(g.totalScore10),
      gpa4: Number(g.gpa4),
      letterGrade: g.letterGrade,
      isCountedInGpa: g.isCountedInGpa,
    }));

    const summary = summarizeTranscript(
      gradesDto.map((g) => ({
        semester: g.semester,
        credits: g.credits,
        gpa4: g.gpa4,
        isCountedInGpa: g.isCountedInGpa,
      })),
      requiredCredits,
    );

    return {
      student: {
        fullName: profile.fullName,
        studentCode: profile.studentCode,
        major: profile.major,
      },
      summary,
      grades: gradesDto,
    };
  }

  async simulateGpaImprovement(
    studentId: string,
    courseCodeOrName: string,
    targetGrade: Exclude<LetterGrade, 'F'>,
  ): Promise<GpaSimulationResult> {
    const allGrades = await this.repository.findStudentGrades(studentId);
    const normalizedQuery = normalizeVietnameseForTokens(courseCodeOrName).trim();

    const matchedRow = allGrades.find(
      (g) =>
        g.isCountedInGpa &&
        (g.course.code.toLowerCase() === normalizedQuery ||
          normalizeVietnameseForTokens(g.course.name).includes(normalizedQuery)),
    );

    if (!matchedRow) {
      throw new NotFoundError(
        `Không tìm thấy môn học đã có điểm tính GPA khớp với "${courseCodeOrName}"`,
      );
    }

    const sim = simulateCourseGpaImprovement(
      allGrades.map((g) => ({
        courseCode: g.course.code,
        courseName: g.course.name,
        credits: g.course.credits,
        gpa4: Number(g.gpa4),
        letterGrade: g.letterGrade,
        isCountedInGpa: g.isCountedInGpa,
      })),
      matchedRow.course.code,
      targetGrade,
    );

    if (!sim) {
      throw new NotFoundError(`Không thể giả lập điểm cho môn "${courseCodeOrName}"`);
    }

    return sim;
  }

  async upsertStudentGrade(ctx: AuthenticatedContext, body: UpsertGradeBody) {
    if (!this.repository.findGradeLookupTarget || !this.repository.upsertGrade) {
      throw new Error('upsertStudentGrade is not supported by this repository');
    }

    const target = await this.repository.findGradeLookupTarget(body.studentCode, body.courseCode);
    if (!target) {
      throw new NotFoundError('Không tìm thấy sinh viên hoặc học phần tương ứng');
    }

    if (ctx.role === 'LECTURER' && target.courseLecturerId !== ctx.userId) {
      throw new ForbiddenError('Giảng viên chỉ được cập nhật điểm cho học phần mình phụ trách');
    }

    const saved = await this.repository.upsertGrade(target, {
      studentCode: body.studentCode,
      courseCode: body.courseCode,
      semester: body.semester,
      midtermScore: body.midtermScore ?? null,
      finalScore: body.finalScore ?? null,
      totalScore10: body.totalScore10,
      gpa4: body.gpa4,
      letterGrade: body.letterGrade,
      isCountedInGpa: body.isCountedInGpa,
    });

    return {
      id: saved.id,
      semester: saved.semester,
      courseCode: saved.course.code,
      courseName: saved.course.name,
      credits: saved.course.credits,
      midtermScore: saved.midtermScore !== null ? Number(saved.midtermScore) : null,
      finalScore: saved.finalScore !== null ? Number(saved.finalScore) : null,
      totalScore10: Number(saved.totalScore10),
      gpa4: Number(saved.gpa4),
      letterGrade: saved.letterGrade,
      isCountedInGpa: saved.isCountedInGpa,
    };
  }
}
