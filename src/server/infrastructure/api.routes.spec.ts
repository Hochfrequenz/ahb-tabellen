import { IRouter } from 'express';
import { createApiRouter } from './api.routes';

/** The GET paths a router answers. */
const getPaths = (router: IRouter): string[] =>
  router.stack
    .filter(layer => layer.route && (layer.route as { methods?: { get?: boolean } }).methods?.get)
    .map(layer => String(layer.route!.path));

const MIG_PATHS = ['/migs', '/mig/:formatVersion/:format', '/ahb-mig/:formatVersion/:pruefi'];

describe('createApiRouter', () => {
  it('mounts the MIG routes with the MIG view on', () => {
    const paths = getPaths(createApiRouter({ enableMigView: true }));
    expect(paths).toEqual(expect.arrayContaining(MIG_PATHS));
  });

  it('leaves the MIG routes out with the MIG view off, so they answer 404', () => {
    const paths = getPaths(createApiRouter({ enableMigView: false }));
    for (const path of MIG_PATHS) expect(paths).not.toContain(path);
    expect(paths).toContain('/ahb/:formatVersion/:pruefi');
  });

  it('mounts the Bedingung usage route', () => {
    expect(getPaths(createApiRouter({ enableMigView: false }))).toContain(
      '/bedingung-usage/:formatVersion/:format/:key'
    );
  });
});
