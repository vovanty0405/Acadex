import type { Request, Response } from 'express';
import { getAuthenticatedContext } from '../../shared/middlewares/auth.middleware';
import type {
  GetTranscriptQuery,
  ListCoursesQuery,
  SimulateGpaBody,
  UpsertGradeBody,
} from './academics.schema';
import type { AcademicsService } from './academics.service';

export class AcademicsController {
  constructor(private readonly service: AcademicsService) {}

  getMyCourses = async (req: Request, res: Response): Promise<void> => {
    // Security invariant: studentId ALWAYS comes from verified JWT context, never from client input
    const ctx = getAuthenticatedContext(req);
    const query = req.validated.query as ListCoursesQuery;
    const courses = await this.service.getStudentCourses(ctx.userId, query.semester);
    res.status(200).json({ data: courses, total: courses.length });
  };

  getMyTranscript = async (req: Request, res: Response): Promise<void> => {
    const ctx = getAuthenticatedContext(req);
    const query = req.validated.query as GetTranscriptQuery;
    const transcript = await this.service.getStudentTranscript(ctx.userId, query.semester);
    res.status(200).json(transcript);
  };

  simulateMyGpa = async (req: Request, res: Response): Promise<void> => {
    const ctx = getAuthenticatedContext(req);
    const body = req.validated.body as SimulateGpaBody;
    const result = await this.service.simulateGpaImprovement(
      ctx.userId,
      body.courseCode,
      body.targetGrade,
    );
    res.status(200).json(result);
  };

  upsertGrade = async (req: Request, res: Response): Promise<void> => {
    const ctx = getAuthenticatedContext(req);
    const body = req.validated.body as UpsertGradeBody;
    const grade = await this.service.upsertStudentGrade(ctx, body);
    res.status(200).json({ grade });
  };
}
