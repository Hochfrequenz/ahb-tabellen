import { Request, Response, NextFunction } from 'express';
import AhbService from '../service/ahb.service';

export default class SearchController {
  private service: AhbService;

  constructor(service?: AhbService) {
    this.service = service ?? new AhbService();
  }

  public async query(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await this.service.searchAhbLines(req.body || {});
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  }

  public async export(req: Request, res: Response, next: NextFunction): Promise<void> {
    // 'close' also follows a sent response, when the abort no longer matters
    const client = new AbortController();
    res.once('close', () => client.abort());
    try {
      const { content, total, exported } = await this.service.exportSearch(
        req.body || {},
        client.signal
      );
      res
        .status(200)
        .setHeader(
          'Content-Type',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        )
        .setHeader('Content-Disposition', 'attachment; filename=AHB-Suche.xlsx')
        .setHeader('X-Total-Count', String(total))
        .setHeader('X-Exported-Count', String(exported))
        .send(content);
    } catch (error) {
      if (!client.signal.aborted) next(error);
    }
  }
}
