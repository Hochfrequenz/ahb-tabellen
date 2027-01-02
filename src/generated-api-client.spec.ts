import { execFileSync } from 'child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join, relative, resolve } from 'path';

const root = resolve(__dirname, '..');
const committed = join(root, 'src/app/core/api');

function readTree(dir: string): Record<string, string> {
  const files: Record<string, string> = {};
  for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (entry.isFile()) {
      const path = join(entry.parentPath, entry.name);
      const name = relative(dir, path).replace(/\\/g, '/');
      // the line endings depend on the platform and on git's autocrlf
      files[name] = readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
    }
  }
  return files;
}

/**
 * Fails if src/app/core/api was edited by hand, if openapi.yml was changed without
 * `npm run ng-openapi-gen`, or if another version of the generator produces other files.
 */
describe('generated API client', () => {
  const output = mkdtempSync(join(tmpdir(), 'api-client-'));

  afterAll(() => rmSync(output, { recursive: true, force: true }));

  it('is what `npm run ng-openapi-gen` produces from openapi.yml', () => {
    const script: string = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).scripts[
      'ng-openapi-gen'
    ];
    // the arguments of the npm script, but writing into a temporary directory
    const args = script.split(' ').slice(1);
    args[args.indexOf('--output') + 1] = output;
    execFileSync(process.execPath, [require.resolve('ng-openapi-gen/lib/index.js'), ...args], {
      cwd: root,
      stdio: 'pipe',
    });

    expect(readTree(committed)).toEqual(readTree(output));
  }, 30_000);
});
