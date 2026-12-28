import type { Request, Response } from 'express';
import type {
  ListMajorsQuery,
  ListScoresQuery,
  SuggestQuery,
  TrendsQuery,
  UpsertScoreBody,
} from './admissions.schema';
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

  getTrends = async (req: Request, res: Response): Promise<void> => {
    const query = req.validated.query as TrendsQuery;
    const trends = await this.service.compareTrends(
      query.majorCode,
      query.method,
      query.combination,
    );
    res.status(200).json(trends);
  };

  suggestMajors = async (req: Request, res: Response): Promise<void> => {
    const query = req.validated.query as SuggestQuery;
    const result = await this.service.suggestEligibleMajors(
      query.score,
      query.combination,
      query.year,
      query.method,
    );
    res.status(200).json(result);
  };

  upsertScore = async (req: Request, res: Response): Promise<void> => {
    const body = req.validated.body as UpsertScoreBody;
    const score = await this.service.upsertScore(body);
    res.status(200).json({ score });
  };
}
