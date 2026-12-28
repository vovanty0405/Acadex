import type { Request, Response } from 'express';
import type { ListMajorsQuery, ListScoresQuery } from './admissions.schema';
import type { AdmissionsService } from './admissions.service';

export class AdmissionsController {
  constructor(private readonly service: AdmissionsService) {}

  listMajors = async (req: Request, res: Response): Promise<void> => {
    const query = req.validated.query as ListMajorsQuery;
    const majors = await this.service.listMajors(query);
    res.status(200).json({ data: majors, total: majors.length });
  };

  listScores = async (req: Request, res: Response): Promise<void> => {
    const query = req.validated.query as ListScoresQuery;
    const scores = await this.service.listScores(query);
    res.status(200).json({ data: scores, total: scores.length });
  };
}
