import type { Request, Response } from 'express';
import { getAuthenticatedContext } from '../../shared/middlewares/auth.middleware';
import type { GetTranscriptQuery, ListCoursesQuery } from './academics.schema';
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
}
