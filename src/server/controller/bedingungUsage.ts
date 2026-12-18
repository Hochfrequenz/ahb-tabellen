import { Request, Response, NextFunction } from 'express';
import BedingungUsageService from '../service/bedingungUsage.service';
import { ValidationError } from '../infrastructure/errors';

/** An optional integer query parameter; anything but an optionally signed digit string is a 400. */
function intParam(req: Request, name: string): number | undefined {
  const value = req.query[name];
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || !/^-?\d+$/.test(value)) {
    throw new ValidationError(`${name} must be an integer.`);
  }
  return Number(value);
}

export default class BedingungUsageController {
  private service: BedingungUsageService;

  constructor(service?: BedingungUsageService) {
    this.service = service ?? new BedingungUsageService();
  }

  /** `GET /api/bedingung-usage/:formatVersion/:format/:key?pruefi=&page=&pageSize=` */
  public async get(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const pruefi = req.query['pruefi'];
      if (pruefi !== undefined && typeof pruefi !== 'string') {
        throw new ValidationError('pruefi must be a single value.');
      }
      const result = await this.service.searchBedingungUsagePage({
        formatVersion: req.params['formatVersion'] as string,
        format: req.params['format'] as string,
        bedingung: req.params['key'] as string,
        pruefi,
        page: intParam(req, 'page'),
        pageSize: intParam(req, 'pageSize'),
      });
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  }
}
