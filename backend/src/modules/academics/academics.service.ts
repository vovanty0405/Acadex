import { NotFoundError } from '../../shared/errors/app-error';
import type { AcademicsRepository } from './academics.repository';
import { summarizeTranscript } from './gpa.utils';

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
}
