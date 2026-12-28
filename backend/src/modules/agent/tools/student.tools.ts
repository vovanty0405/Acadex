import { Type } from '@google/genai';
import { z } from 'zod';
import { ForbiddenError } from '../../../shared/errors/app-error';
import type { AcademicsService } from '../../academics/academics.service';
import type { LetterGrade } from '../../academics/gpa.utils';
import type { AgentToolDefinition } from './tool.interface';

const STUDENT_ONLY = ['STUDENT'] as const;

/**
 * Security invariant: NONE of these schemas accept `studentId`.
 * The backend ALWAYS injects `ctx.userId` directly from the verified JWT ExecutionContext.
 */
export function createStudentTools(academicsService: AcademicsService): AgentToolDefinition[] {
  const getStudentTranscriptTool: AgentToolDefinition = {
    name: 'getStudentTranscript',
    description:
      'Lấy bảng điểm cá nhân, GPA từng học kỳ, GPA tích lũy, số tín chỉ đã hoàn thành và còn thiếu của chính sinh viên đang đăng nhập.',
    allowedRoles: STUDENT_ONLY,
    isPrivate: true,
    argsSchema: z.object({
      semester: z.string().trim().min(1).max(20).optional(),
    }),
    declaration: {
      name: 'getStudentTranscript',
      description: 'Lấy bảng điểm và GPA của sinh viên đang đăng nhập (không cần truyền studentId).',
      parameters: {
        type: Type.OBJECT,
        properties: {
          semester: { type: Type.STRING, description: 'Tùy chọn lọc theo học kỳ (vd: 2024-2025-2).' },
        },
      },
    },
    async execute(rawArgs, ctx) {
      if (ctx.role !== 'STUDENT') {
        throw new ForbiddenError('Tool getStudentTranscript is restricted to authenticated STUDENT accounts');
      }
      const args = rawArgs as { semester?: string };
      const transcript = await academicsService.getStudentTranscript(ctx.userId, args.semester);
      return {
        summary: `Bảng điểm cá nhân: GPA ${transcript.summary.cumulativeGpa4}/4.0 (${transcript.summary.completedCredits}/${transcript.summary.requiredCredits} TC)`,
        payload: transcript,
        usedPrivateData: true,
      };
    },
  };

  const getEnrolledCoursesTool: AgentToolDefinition = {
    name: 'getEnrolledCourses',
    description: 'Lấy danh sách các môn học sinh viên đang theo học hoặc đã hoàn thành.',
    allowedRoles: STUDENT_ONLY,
    isPrivate: true,
    argsSchema: z.object({
      semester: z.string().trim().min(1).max(20).optional(),
    }),
    declaration: {
      name: 'getEnrolledCourses',
      description: 'Lấy danh sách môn học đã đăng ký của sinh viên đang đăng nhập.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          semester: { type: Type.STRING, description: 'Tùy chọn lọc theo học kỳ.' },
        },
      },
    },
    async execute(rawArgs, ctx) {
      if (ctx.role !== 'STUDENT') {
        throw new ForbiddenError('Tool getEnrolledCourses is restricted to authenticated STUDENT accounts');
      }
      const args = rawArgs as { semester?: string };
      const courses = await academicsService.getStudentCourses(ctx.userId, args.semester);
      return {
        summary: `Danh sách ${courses.length} môn học đã đăng ký`,
        payload: { courses },
        usedPrivateData: true,
      };
    },
  };

  const simulateGpaImprovementTool: AgentToolDefinition = {
    name: 'simulateGpaImprovement',
    description:
      'Giả lập mức tăng GPA tích lũy nếu sinh viên học cải thiện một môn học đã có điểm lên mức điểm chữ mục tiêu (ví dụ từ C+ lên A).',
    allowedRoles: STUDENT_ONLY,
    isPrivate: true,
    argsSchema: z.object({
      courseCode: z.string().trim().min(1).max(120),
      targetGrade: z.enum(['A+', 'A', 'B+', 'B', 'C+', 'C', 'D+', 'D']),
    }),
    declaration: {
      name: 'simulateGpaImprovement',
      description: 'Tính toán chính xác GPA tích lũy mới nếu học cải thiện một môn lên điểm mục tiêu.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          courseCode: { type: Type.STRING, description: 'Mã môn hoặc tên môn (vd: "IT3080" hoặc "Mạng máy tính").' },
          targetGrade: { type: Type.STRING, description: 'Điểm chữ mục tiêu: A+, A, B+, B, C+, C, D+, hoặc D.' },
        },
        required: ['courseCode', 'targetGrade'],
      },
    },
    async execute(rawArgs, ctx) {
      if (ctx.role !== 'STUDENT') {
        throw new ForbiddenError('Tool simulateGpaImprovement is restricted to authenticated STUDENT accounts');
      }
      const args = rawArgs as { courseCode: string; targetGrade: Exclude<LetterGrade, 'F'> };
      const sim = await academicsService.simulateGpaImprovement(
        ctx.userId,
        args.courseCode,
        args.targetGrade,
      );
      return {
        summary: `Giả lập ${sim.courseCode} ${sim.currentGrade} → ${sim.targetGrade}: GPA ${sim.currentCumulativeGpa4} → ${sim.projectedCumulativeGpa4} (${sim.gpaDelta >= 0 ? '+' : ''}${sim.gpaDelta})`,
        payload: sim,
        usedPrivateData: true,
      };
    },
  };

  return [getStudentTranscriptTool, getEnrolledCoursesTool, simulateGpaImprovementTool];
}
