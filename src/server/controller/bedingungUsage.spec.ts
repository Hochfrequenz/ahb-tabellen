import { Request, Response } from 'express';
import BedingungUsageController from './bedingungUsage';
import BedingungUsageService from '../service/bedingungUsage.service';
import { ValidationError } from '../infrastructure/errors';

describe('BedingungUsageController', () => {
  let service: jest.Mocked<BedingungUsageService>;
  let controller: BedingungUsageController;
  let res: Partial<Response>;
  let next: jest.Mock;

  const request = (query: Record<string, unknown> = {}): Request =>
    ({
      params: { formatVersion: 'FV2610', format: 'UTILMD', key: '931' },
      query,
    }) as unknown as Request;

  beforeEach(() => {
    service = {
      searchBedingungUsagePage: jest.fn().mockResolvedValue({ pruefis: [] }),
    } as unknown as jest.Mocked<BedingungUsageService>;
    controller = new BedingungUsageController(service);
    res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    next = jest.fn();
  });

  it('passes path and query to the service and answers 200', async () => {
    await controller.get(
      request({ pruefi: '11001', page: '2', pageSize: '50' }),
      res as Response,
      next
    );
    expect(service.searchBedingungUsagePage).toHaveBeenCalledWith({
      formatVersion: 'FV2610',
      format: 'UTILMD',
      bedingung: '931',
      pruefi: '11001',
      page: 2,
      pageSize: 50,
    });
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({ pruefis: [] });
    expect(next).not.toHaveBeenCalled();
  });

  it('leaves absent query parameters undefined', async () => {
    await controller.get(request(), res as Response, next);
    expect(service.searchBedingungUsagePage).toHaveBeenCalledWith(
      expect.objectContaining({ pruefi: undefined, page: undefined, pageSize: undefined })
    );
  });

  it.each([
    { page: 'abc' },
    { page: '1.5' },
    { page: '' },
    { page: ['1', '2'] },
    { pageSize: '1e2' },
    { pageSize: '0x10' },
    { pruefi: ['11001', '11002'] },
  ])('answers %j with a ValidationError and does not call the service', async query => {
    await controller.get(request(query), res as Response, next);
    expect(next).toHaveBeenCalledWith(expect.any(ValidationError));
    expect(service.searchBedingungUsagePage).not.toHaveBeenCalled();
    expect(res.status).not.toHaveBeenCalled();
  });

  it('forwards service errors to next()', async () => {
    const error = new ValidationError('nope');
    service.searchBedingungUsagePage.mockRejectedValue(error);
    await controller.get(request(), res as Response, next);
    expect(next).toHaveBeenCalledWith(error);
  });

  it('creates its own service when none is given', () => {
    expect(new BedingungUsageController()).toBeInstanceOf(BedingungUsageController);
  });
});
