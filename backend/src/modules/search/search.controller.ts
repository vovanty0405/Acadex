import type { Request, Response } from 'express';
import type { HybridSearchService } from './hybrid-search.service';
import type { CitationChunkIdParam, SearchRequestBody } from './search.schema';

export class SearchController {
  constructor(private readonly service: HybridSearchService) {}

  search = async (req: Request, res: Response): Promise<void> => {
    const body = req.validated.body as SearchRequestBody;
    const response = await this.service.search(req.authContext, {
      query: body.query,
      topK: body.topK,
      category: body.category,
      courseCode: body.courseCode,
      mode: body.mode,
    });
    res.status(200).json(response);
  };

  getCitation = async (req: Request, res: Response): Promise<void> => {
    const params = req.validated.params as CitationChunkIdParam;
    const citation = await this.service.getCitationByChunkId(req.authContext, params.chunkId);
    res.status(200).json({ citation });
  };
}
