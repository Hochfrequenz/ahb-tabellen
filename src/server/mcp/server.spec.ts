import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { buildMcpServer } from './server';
import { MCP_TOOL_NAMES } from './tools';
import { McpServices } from './services';
import { MAX_SEARCH_PAGE_SIZE } from '../repository/ahb';
import { ValidationError } from '../infrastructure/errors';

interface CallResult {
  isError?: boolean;
  content: { type: string; text: string }[];
}

function parse(result: CallResult): unknown {
  return JSON.parse(result.content[0].text);
}

describe('MCP server (in-memory integration)', () => {
  let services: {
    ahb: { getAhb: jest.Mock; searchAhbLines: jest.Mock };
    ahbDiff: { getDiff: jest.Mock; getSummary: jest.Mock };
    bedingungUsage: { searchBedingungUsage: jest.Mock };
    metadata: {
      listFormatVersions: jest.Mock;
      listFormate: jest.Mock;
      listDirections: jest.Mock;
      getDatenstand: jest.Mock;
      listPruefisByFormatVersion: jest.Mock;
    };
  };
  let client: Client;

  beforeEach(async () => {
    services = {
      ahb: { getAhb: jest.fn(), searchAhbLines: jest.fn() },
      ahbDiff: { getDiff: jest.fn(), getSummary: jest.fn() },
      bedingungUsage: { searchBedingungUsage: jest.fn() },
      metadata: {
        listFormatVersions: jest.fn(),
        listFormate: jest.fn(),
        listDirections: jest.fn(),
        getDatenstand: jest.fn(),
        listPruefisByFormatVersion: jest.fn(),
      },
    };

    const server = buildMcpServer(services as unknown as McpServices, 'test');
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    client = new Client({ name: 'test-client', version: '1.0.0' });
    await server.connect(serverTransport);
    await client.connect(clientTransport);
  });

  afterEach(async () => {
    await client.close();
  });

  describe('initialize', () => {
    it('returns the server identity', () => {
      expect(client.getServerVersion()).toMatchObject({
        name: 'ahb-tabellen',
        title: 'AHB-Tabellen',
        version: 'test',
        websiteUrl: 'https://ahb-tabellen.hochfrequenz.app',
        icons: [
          {
            src: 'https://ahb-tabellen.hochfrequenz.app/assets/favicon/hf_logo_192x192.png',
            mimeType: 'image/png',
            sizes: ['192x192'],
          },
        ],
      });
    });

    it('sends instructions of at most 2000 characters with the three Not here clauses', () => {
      const instructions = client.getInstructions();
      expect(instructions).toBeDefined();
      expect(instructions!.length).toBeLessThanOrEqual(2000);
      expect(instructions).toContain(
        'Not here: evaluating a Bedingung expression such as [2] ∧ [3] → Bedingungsbaum (parse_expression, https://ahbicht.hochfrequenz.app/mcp); ' +
          'decision tree behind an ebd_key → Entscheidungsbaumdiagramme (get_ebd, https://ebd.hochfrequenz.app/mcp); ' +
          'processes that use a Prüfidentifikator → MaKo-Prozesse (search_processes, https://mako-prozesse.hochfrequenz.app/mcp).'
      );
      expect(instructions).toContain('FVxxxx, current or a date (YYYY-MM-DD)');
    });
  });

  describe('listTools', () => {
    it('describes every input parameter', async () => {
      const { tools } = await client.listTools();
      const missing: string[] = [];
      const walk = (node: unknown, path: string): void => {
        if (!node || typeof node !== 'object') return;
        const schema = node as Record<string, unknown>;
        const props = schema['properties'] as Record<string, Record<string, unknown>> | undefined;
        for (const [name, prop] of Object.entries(props ?? {})) {
          if (!prop['description']) missing.push(`${path}.${name}`);
          walk(prop, `${path}.${name}`);
        }
        walk(schema['items'], `${path}[]`);
      };
      for (const tool of tools) walk(tool.inputSchema, tool.name);
      expect(missing).toEqual([]);
    });

    it('exposes exactly the AHB tools, all annotated read-only', async () => {
      const { tools } = await client.listTools();
      expect(tools.map(t => t.name).sort()).toEqual([...MCP_TOOL_NAMES].sort());
      for (const tool of tools) {
        expect(tool.annotations?.readOnlyHint).toBe(true);
        expect(tool.annotations?.openWorldHint).toBe(false);
        expect(tool.description).toBeTruthy();
      }
    });

    it('advertises the EBD and Bedingung jump-offs in the get_ahb and get_ahb_diff descriptions', async () => {
      const { tools } = await client.listTools();
      const byName = Object.fromEntries(tools.map(t => [t.name, t]));
      for (const name of ['get_ahb', 'get_ahb_diff']) {
        const tool = byName[name];
        expect(tool).toBeDefined();
        // EBD jump-off
        expect(tool.description).toContain('ebd_key');
        expect(tool.description).toContain('machine-readable_entscheidungsbaumdiagramme');
        // the EBD server comes first, the raw data files are the marked fallback
        const description = tool.description as string;
        const serverAt = description.indexOf(
          'use Entscheidungsbaumdiagramme (get_ebd, https://ebd.hochfrequenz.app/mcp)'
        );
        const fallbackAt = description.indexOf('If that server is not connected, fetch');
        const rawAt = description.indexOf(
          'https://raw.githubusercontent.com/Hochfrequenz/machine-readable_entscheidungsbaumdiagramme'
        );
        expect(description).toContain('machine-readable_entscheidungsbaumdiagramme/main/llms.txt');
        expect(serverAt).toBeGreaterThanOrEqual(0);
        expect(fallbackAt).toBeGreaterThan(serverAt);
        expect(rawAt).toBeGreaterThan(fallbackAt);
        expect(tool.description).toContain(
          'Not here: decision tree behind an ebd_key → Entscheidungsbaumdiagramme (get_ebd, https://ebd.hochfrequenz.app/mcp).'
        );
        // Bedingung / AHBicht jump-off
        expect(tool.description).toContain('ahb_expression');
        expect(tool.description).toContain('https://ahbicht.hochfrequenz.app/mcp');
      }
    });

    it('documents wildcard search for full-text and contains filters', async () => {
      const { tools } = await client.listTools();
      const searchTool = tools.find(tool => tool.name === 'search_ahb_lines');

      expect(JSON.stringify(searchTool?.inputSchema)).toContain('Änderung*TR');
    });
  });

  describe('tool calls delegate to the services', () => {
    it('get_ahb returns the JSON AHB content', async () => {
      const ahb = { meta: { pruefidentifikator: '11001' }, lines: [] };
      services.ahb.getAhb.mockResolvedValue({
        fileType: 'json',
        formatVersion: 'FV2410',
        content: ahb,
      });

      const result = (await client.callTool({
        name: 'get_ahb',
        arguments: { formatVersion: 'FV2410', pruefi: '11001' },
      })) as CallResult;

      expect(services.ahb.getAhb).toHaveBeenCalledWith('11001', 'FV2410', 'json');
      expect(result.isError).toBeFalsy();
      expect(parse(result)).toEqual({
        ...ahb,
        links: {
          app: 'https://ahb-tabellen.hochfrequenz.app/ahb/FV2410/11001',
          mako_prozesse: 'https://mako-prozesse.hochfrequenz.app/prozesse?pruefi=11001',
        },
        link_templates: {
          bedingungsbaum:
            'https://bedingungsbaum.hochfrequenz.app/tree/?format_version=FV2410&format=UTILMD&expression={expression}',
        },
      });
    });

    it('get_ahb leaves out the id_path the web UI uses', async () => {
      const line = { guid: 'g', name: 'Nachrichten-Kopfsegment' };
      services.ahb.getAhb.mockResolvedValue({
        fileType: 'json',
        content: { meta: {}, lines: [{ ...line, id_path: 'UNH>' }] },
      });
      const result = (await client.callTool({
        name: 'get_ahb',
        arguments: { formatVersion: 'FV2410', pruefi: '11001' },
      })) as CallResult;
      expect(parse(result)).toEqual(expect.objectContaining({ meta: {}, lines: [line] }));
    });

    it('search_ahb_lines documents and enforces the same maximum pageSize as the repository', async () => {
      const tools = await client.listTools();
      const schema = tools.tools.find(t => t.name === 'search_ahb_lines')
        ?.inputSchema as unknown as {
        properties: { pageSize: { maximum: number; description: string } };
      };
      expect(MAX_SEARCH_PAGE_SIZE).toBe(200);
      expect(schema.properties.pageSize.maximum).toBe(MAX_SEARCH_PAGE_SIZE);
      expect(schema.properties.pageSize.description).toContain(`1–${MAX_SEARCH_PAGE_SIZE}`);

      services.ahb.searchAhbLines.mockResolvedValue({ items: [], total: 0 });
      const ok = (await client.callTool({
        name: 'search_ahb_lines',
        arguments: { q: '', page: 1, pageSize: MAX_SEARCH_PAGE_SIZE, sort: [] },
      })) as CallResult;
      expect(ok.isError).toBeFalsy();
      services.ahb.searchAhbLines.mockClear();
      const tooBig = (await client.callTool({
        name: 'search_ahb_lines',
        arguments: { q: '', page: 1, pageSize: MAX_SEARCH_PAGE_SIZE + 1, sort: [] },
      })) as CallResult;
      expect(tooBig.isError).toBe(true);
      expect(services.ahb.searchAhbLines).not.toHaveBeenCalled();
    });

    it('search_ahb_lines forwards the validated payload', async () => {
      const searchResult = { items: [], total: 0, page: 1, pageSize: 25 };
      services.ahb.searchAhbLines.mockResolvedValue(searchResult);

      const result = (await client.callTool({
        name: 'search_ahb_lines',
        arguments: {
          q: 'test',
          page: 1,
          pageSize: 25,
          sort: [{ field: 'format_version', direction: 'asc' }],
          filters: { format: { eq: 'UTILMD' }, sender: { in: ['LF'] } },
        },
      })) as CallResult;

      expect(services.ahb.searchAhbLines).toHaveBeenCalledWith({
        q: 'test',
        page: 1,
        pageSize: 25,
        sort: [{ field: 'format_version', direction: 'asc' }],
        filters: { format: { eq: 'UTILMD' }, sender: { in: ['LF'] } },
      });
      expect(parse(result)).toEqual(searchResult);
    });

    it('search_bedingung_usage forwards the validated input and advertises the via marker', async () => {
      const usage = { formatVersion: 'FV2610', bedingung: '931', totalLines: 0, pruefis: [] };
      services.bedingungUsage.searchBedingungUsage.mockResolvedValue(usage);

      const result = (await client.callTool({
        name: 'search_bedingung_usage',
        arguments: { formatVersion: 'FV2610', bedingung: '[931]', format: 'UTILMDS', limit: 50 },
      })) as CallResult;

      expect(services.bedingungUsage.searchBedingungUsage).toHaveBeenCalledWith({
        formatVersion: 'FV2610',
        bedingung: '[931]',
        format: 'UTILMDS',
        pruefi: undefined,
        limit: 50,
      });
      expect(parse(result)).toEqual({
        ...usage,
        links: { app: 'https://ahb-tabellen.hochfrequenz.app/bedingung/FV2610/UTILMDS/931' },
      });

      const { tools } = await client.listTools();
      const tool = tools.find(t => t.name === 'search_bedingung_usage');
      expect(tool?.description).toContain('via');
      expect(tool?.description).toContain('default 200');
      expect(tool?.description).toContain('truncated');
      expect(tool?.description).toContain('totalLines');
      expect(tool?.description).toContain('https://ahbicht.hochfrequenz.app/mcp');
      expect(tool?.description).toContain('"links" object');
      expect(tool?.description).toContain('narrow the search with format to get all');
      expect(tool?.description).toContain('never guess');
      expect(tool?.description).not.toContain('of the result (e.g.');
    });

    it('search_bedingung_usage rejects an out-of-range limit before calling the service', async () => {
      const result = (await client.callTool({
        name: 'search_bedingung_usage',
        arguments: { formatVersion: 'FV2610', bedingung: '931', limit: 1001 },
      })) as CallResult;

      expect(result.isError).toBe(true);
      expect(services.bedingungUsage.searchBedingungUsage).not.toHaveBeenCalled();
    });

    it('get_ahb_diff_summary returns the summary', async () => {
      const summary = { '11001': { added: 1, deleted: 0, modified: 2 } };
      services.ahbDiff.getSummary.mockResolvedValue(summary);

      const result = (await client.callTool({
        name: 'get_ahb_diff_summary',
        arguments: { formatVersionNew: 'FV2504', formatVersionOld: 'FV2410' },
      })) as CallResult;

      expect(services.ahbDiff.getSummary).toHaveBeenCalledWith('FV2504', 'FV2410');
      expect(parse(result)).toEqual(summary);
    });

    it('list_format_versions takes no arguments', async () => {
      services.metadata.listFormatVersions.mockResolvedValue(['FV2410', 'FV2504']);

      const result = (await client.callTool({
        name: 'list_format_versions',
        arguments: {},
      })) as CallResult;

      expect(parse(result)).toEqual(['FV2410', 'FV2504']);
    });

    it('list_pruefis_by_format_version passes the format version', async () => {
      services.metadata.listPruefisByFormatVersion.mockResolvedValue([
        { pruefidentifikator: '11001', name: 'x' },
      ]);

      await client.callTool({
        name: 'list_pruefis_by_format_version',
        arguments: { formatVersion: 'FV2410' },
      });

      expect(services.metadata.listPruefisByFormatVersion).toHaveBeenCalledWith('FV2410');
    });
  });

  describe('error handling', () => {
    it('maps a service ValidationError to an isError tool result', async () => {
      services.ahb.getAhb.mockRejectedValue(new ValidationError('Invalid Prüfidentifikator'));

      const result = (await client.callTool({
        name: 'get_ahb',
        arguments: { formatVersion: 'FV2410', pruefi: '12345' },
      })) as CallResult;

      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain('VALIDATION_ERROR: Invalid Prüfidentifikator');
    });

    it('returns a schema-validation error without invoking the service', async () => {
      const result = (await client.callTool({
        name: 'get_ahb',
        arguments: { formatVersion: 'FV2410' },
      })) as CallResult;

      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain('validation');
      expect(services.ahb.getAhb).not.toHaveBeenCalled();
    });
  });

  describe('links in get_ahb and get_ahb_diff results', () => {
    const ahb = () => ({
      meta: { pruefidentifikator: '11001' },
      lines: [
        { name: 'with ebd', ebd_key: 'E_0401' },
        { name: 'without ebd', ebd_key: null },
      ],
    });
    const diff = () => ({
      meta: {
        pruefidentifikator: '11001',
        format_version_old: 'FV2404',
        format_version_new: 'FV2410',
      },
      lines: [
        {
          diff_status: 'modified',
          old: { qualifier: 'x', ebd_key: 'E_0401' },
          new: { qualifier: 'y', ebd_key: 'E_0402' },
        },
        { diff_status: 'added', old: null, new: { qualifier: 'z', ebd_key: null } },
      ],
    });

    async function build(env: Record<string, string | undefined>): Promise<Client> {
      const saved = process.env['APP_BASE_URL'];
      if (env['APP_BASE_URL'] === undefined) delete process.env['APP_BASE_URL'];
      else process.env['APP_BASE_URL'] = env['APP_BASE_URL'];
      try {
        const server = buildMcpServer(services as unknown as McpServices, 'test');
        const [c, s] = InMemoryTransport.createLinkedPair();
        const own = new Client({ name: 'links-client', version: '1.0.0' });
        await server.connect(s);
        await own.connect(c);
        return own;
      } finally {
        if (saved === undefined) delete process.env['APP_BASE_URL'];
        else process.env['APP_BASE_URL'] = saved;
      }
    }

    it('get_ahb links the app, the process search and each line with an ebd_key', async () => {
      services.ahb.getAhb.mockResolvedValue({
        fileType: 'json',
        formatVersion: 'FV2410',
        content: ahb(),
      });
      const result = (await client.callTool({
        name: 'get_ahb',
        arguments: { formatVersion: 'FV2410', pruefi: '11001' },
      })) as CallResult;
      const body = parse(result) as { links: unknown; lines: { links?: unknown }[] };
      expect(body.links).toEqual({
        app: 'https://ahb-tabellen.hochfrequenz.app/ahb/FV2410/11001',
        mako_prozesse: 'https://mako-prozesse.hochfrequenz.app/prozesse?pruefi=11001',
      });
      expect(body.lines[0].links).toEqual({
        ebd: 'https://ebd.hochfrequenz.app/ebd/?formatversion=FV2410&ebd=E_0401',
      });
      expect(body.lines[1]).not.toHaveProperty('links');
    });

    it.each(['FV2104', 'FV2110', 'FV2204', 'FV2210', 'FV2304', 'FV2310'])(
      'get_ahb gives no EBD link in %s, the EBD app has no data for it',
      async fv => {
        services.ahb.getAhb.mockResolvedValue({
          fileType: 'json',
          formatVersion: fv,
          content: ahb(),
        });
        const result = (await client.callTool({
          name: 'get_ahb',
          arguments: { formatVersion: fv, pruefi: '11001' },
        })) as CallResult;
        const body = parse(result) as { links: unknown; lines: { ebd_key: string | null }[] };
        expect(body.lines[0].ebd_key).toBe('E_0401');
        expect(body.lines[0]).not.toHaveProperty('links');
        expect(result.content[0].text).not.toContain('ebd.hochfrequenz.app');
        expect(body.links).toHaveProperty('app');
      }
    );

    it.each(['current', '2024-10-15'])(
      'get_ahb uses the resolved FVxxxx for input %s',
      async input => {
        services.ahb.getAhb.mockResolvedValue({
          fileType: 'json',
          formatVersion: 'FV2410',
          content: ahb(),
        });
        const result = (await client.callTool({
          name: 'get_ahb',
          arguments: { formatVersion: input, pruefi: '11001' },
        })) as CallResult;
        const text = result.content[0].text;
        expect(text).toContain('/ahb/FV2410/11001');
        expect(text).toContain('formatversion=FV2410&ebd=E_0401');
        expect(text).not.toContain(input);
      }
    );

    it('get_ahb carries one Bedingungsbaum template, not a link per line', async () => {
      const lines = Array.from({ length: 50 }, (_, i) => ({
        name: `line ${i}`,
        ahb_expression: 'Muss [2] ∧ [3]',
      }));
      services.ahb.getAhb.mockResolvedValue({
        fileType: 'json',
        formatVersion: 'FV2610',
        content: { meta: { pruefidentifikator: '55001' }, lines },
      });
      const result = (await client.callTool({
        name: 'get_ahb',
        arguments: { formatVersion: 'FV2610', pruefi: '55001' },
      })) as CallResult;
      const body = parse(result) as {
        link_templates: unknown;
        lines: { links?: unknown; link_templates?: unknown }[];
      };
      expect(body.link_templates).toEqual({
        bedingungsbaum:
          'https://bedingungsbaum.hochfrequenz.app/tree/?format_version=FV2610&format=UTILMDS&expression={expression}',
      });
      expect(body.lines.every(l => !('links' in l) && !('link_templates' in l))).toBe(true);
      const { tools } = await client.listTools();
      const desc = (n: string) => tools.find(t => t.name === n)?.description;
      expect(desc('get_ahb')).toContain('link_templates.bedingungsbaum');
      expect(desc('get_ahb_diff')).not.toContain('link_templates');
    });

    it('get_ahb leaves link_templates out for an unknown Prüfidentifikator, without an error', async () => {
      services.ahb.getAhb.mockResolvedValue({
        fileType: 'json',
        formatVersion: 'FV2410',
        content: ahb(),
      });
      const result = (await client.callTool({
        name: 'get_ahb',
        arguments: { formatVersion: 'FV2410', pruefi: '12345' },
      })) as CallResult;
      expect(result.isError).toBeFalsy();
      const body = parse(result);
      expect(body).not.toHaveProperty('link_templates');
      expect(body).toHaveProperty('links');
    });

    it('get_ahb gives no links on an error', async () => {
      services.ahb.getAhb.mockRejectedValue(new Error('boom'));
      const result = (await client.callTool({
        name: 'get_ahb',
        arguments: { formatVersion: 'FV2410', pruefi: '55001' },
      })) as CallResult;
      expect(result.isError).toBe(true);
      expect(result.content[0].text).not.toContain('link_templates');
    });

    describe('search_bedingung_usage links', () => {
      const pruefi = (id: string) => ({ pruefidentifikator: id, description: null, lines: [] });
      const usage = (ids: string[]) => ({
        formatVersion: 'FV2610',
        bedingung: 'UB1',
        totalLines: 0,
        returnedLines: 0,
        truncated: false,
        pruefis: ids.map(pruefi),
      });
      const call = async (args: Record<string, unknown>) =>
        parse(
          (await client.callTool({
            name: 'search_bedingung_usage',
            arguments: { formatVersion: 'FV2610', bedingung: '[UB1]', ...args },
          })) as CallResult
        ) as { links?: { app: string }; link_templates?: { app: string } };
      const BASE = 'https://ahb-tabellen.hochfrequenz.app/bedingung/FV2610';

      it('uses the format of the call, normalised like the service does', async () => {
        services.bedingungUsage.searchBedingungUsage.mockResolvedValue(usage(['55001', '13002']));
        const body = await call({ format: ' utilmds ' });
        expect(body.links).toEqual({ app: `${BASE}/UTILMDS/UB1` });
        expect(body).not.toHaveProperty('link_templates');
      });

      it('maps the one format of the returned lines to the plain format', async () => {
        services.bedingungUsage.searchBedingungUsage.mockResolvedValue(usage(['55001', '55002']));
        expect((await call({})).links).toEqual({ app: `${BASE}/UTILMD/UB1` });
      });

      it.each([
        ['several formats', ['55001', '13002']],
        ['no lines', []],
        ['only unknown Prüfidentifikatoren', ['12345']],
      ])('offers a template with {format} for %s', async (_n, ids) => {
        services.bedingungUsage.searchBedingungUsage.mockResolvedValue(usage(ids));
        const body = await call({});
        expect(body.link_templates).toEqual({ app: `${BASE}/{format}/UB1` });
        expect(body).not.toHaveProperty('links');
      });

      it('does not touch the service result and links nothing on an error', async () => {
        const original = usage(['55001']);
        services.bedingungUsage.searchBedingungUsage.mockResolvedValue(original);
        await call({});
        expect(original).not.toHaveProperty('links');
        services.bedingungUsage.searchBedingungUsage.mockRejectedValue(new Error('boom'));
        const result = (await client.callTool({
          name: 'search_bedingung_usage',
          arguments: { formatVersion: 'FV2610', bedingung: '931' },
        })) as CallResult;
        expect(result.isError).toBe(true);
        expect(result.content[0].text).not.toContain('/bedingung/');
      });

      it('uses APP_BASE_URL for the page link', async () => {
        const stage = await build({ APP_BASE_URL: 'https://ahb-tabellen-stage.hochfrequenz.app/' });
        services.bedingungUsage.searchBedingungUsage.mockResolvedValue(usage([]));
        const body = parse(
          (await stage.callTool({
            name: 'search_bedingung_usage',
            arguments: { formatVersion: 'FV2610', bedingung: '931', format: 'UTILMD' },
          })) as CallResult
        ) as { links: { app: string } };
        expect(body.links.app).toBe(
          'https://ahb-tabellen-stage.hochfrequenz.app/bedingung/FV2610/UTILMD/UB1'
        );
      });
    });

    it('does not write links into the service result (REST output stays unchanged)', async () => {
      const content = ahb();
      services.ahb.getAhb.mockResolvedValue({ fileType: 'json', formatVersion: 'FV2410', content });
      await client.callTool({
        name: 'get_ahb',
        arguments: { formatVersion: 'FV2410', pruefi: '11001' },
      });
      expect(content).toEqual(ahb());
      expect(content).not.toHaveProperty('links');
      expect(content.lines[0]).not.toHaveProperty('links');
    });

    it('get_ahb_diff links the comparison and each side with an ebd_key', async () => {
      const original = diff();
      services.ahbDiff.getDiff.mockResolvedValue(original);
      const result = (await client.callTool({
        name: 'get_ahb_diff',
        arguments: { pruefi: '11001', formatVersionNew: 'current', formatVersionOld: 'FV2404' },
      })) as CallResult;
      const body = parse(result) as {
        links: unknown;
        lines: { old: { links?: unknown } | null; new: { links?: unknown } | null }[];
      };
      expect(body.links).toEqual({
        app: 'https://ahb-tabellen.hochfrequenz.app/compare/11001?fv-old=FV2404&fv-new=FV2410',
      });
      expect(body.lines[0].old?.links).toEqual({
        ebd: 'https://ebd.hochfrequenz.app/ebd/?formatversion=FV2404&ebd=E_0401',
      });
      expect(body.lines[0].new?.links).toEqual({
        ebd: 'https://ebd.hochfrequenz.app/ebd/?formatversion=FV2410&ebd=E_0402',
      });
      expect(body.lines[1].old).toBeNull();
      expect(body.lines[1].new).not.toHaveProperty('links');
      expect(original).toEqual(diff());
    });

    it('get_ahb_diff gives an EBD link only for the side whose format version the EBD app has', async () => {
      const d = diff();
      d.meta.format_version_old = 'FV2310';
      services.ahbDiff.getDiff.mockResolvedValue(d);
      const result = (await client.callTool({
        name: 'get_ahb_diff',
        arguments: { pruefi: '11001', formatVersionNew: 'FV2410', formatVersionOld: 'FV2310' },
      })) as CallResult;
      const body = parse(result) as {
        lines: {
          old: { ebd_key: string; links?: unknown } | null;
          new: { links?: unknown } | null;
        }[];
      };
      expect(body.lines[0].old?.ebd_key).toBe('E_0401');
      expect(body.lines[0].old).not.toHaveProperty('links');
      expect(body.lines[0].new?.links).toEqual({
        ebd: 'https://ebd.hochfrequenz.app/ebd/?formatversion=FV2410&ebd=E_0402',
      });
    });

    it('uses APP_BASE_URL for app links only, other apps stay on production hosts', async () => {
      const stage = await build({ APP_BASE_URL: 'https://ahb-tabellen-stage.hochfrequenz.app/' });
      services.ahb.getAhb.mockResolvedValue({
        fileType: 'json',
        formatVersion: 'FV2410',
        content: ahb(),
      });
      services.ahbDiff.getDiff.mockResolvedValue(diff());
      const a = parse(
        (await stage.callTool({
          name: 'get_ahb',
          arguments: { formatVersion: 'FV2410', pruefi: '11001' },
        })) as CallResult
      ) as { links: { app: string; mako_prozesse?: string }; lines: { links?: { ebd: string } }[] };
      expect(a.links.app).toBe('https://ahb-tabellen-stage.hochfrequenz.app/ahb/FV2410/11001');
      expect(a.links.mako_prozesse).toBe(
        'https://mako-prozesse.hochfrequenz.app/prozesse?pruefi=11001'
      );
      expect(JSON.stringify(a)).toContain('https://bedingungsbaum.hochfrequenz.app/tree/');
      expect(a.lines[0].links?.ebd).toMatch(/^https:\/\/ebd\.hochfrequenz\.app\//);
      const d = parse(
        (await stage.callTool({
          name: 'get_ahb_diff',
          arguments: { pruefi: '11001', formatVersionNew: 'FV2410', formatVersionOld: 'FV2404' },
        })) as CallResult
      ) as {
        links: { app: string; mako_prozesse?: string };
        lines: {
          old: { links?: { ebd: string } } | null;
          new: { links?: { ebd: string } } | null;
        }[];
      };
      expect(d.lines[0].old?.links?.ebd).toMatch(/^https:\/\/ebd\.hochfrequenz\.app\//);
      expect(d.lines[0].new?.links?.ebd).toMatch(/^https:\/\/ebd\.hochfrequenz\.app\//);
      expect(d.links.app).toMatch(/^https:\/\/ahb-tabellen-stage\.hochfrequenz\.app\/compare\//);
      await stage.close();
    });

    it('adds no links to other tools', async () => {
      services.ahb.searchAhbLines.mockResolvedValue({ items: [], total: 0 });
      services.metadata.listFormatVersions.mockResolvedValue(['FV2410']);
      const s = (await client.callTool({
        name: 'search_ahb_lines',
        arguments: { q: '', page: 1, pageSize: 5, sort: [] },
      })) as CallResult;
      const l = (await client.callTool({
        name: 'list_format_versions',
        arguments: {},
      })) as CallResult;
      expect(s.content[0].text).not.toContain('links');
      expect(l.content[0].text).not.toContain('links');
    });

    it('mentions the links in the get_ahb and get_ahb_diff descriptions', async () => {
      const { tools } = await client.listTools();
      for (const name of ['get_ahb', 'get_ahb_diff']) {
        expect(tools.find(t => t.name === name)?.description).toContain(
          'Results carry a "links" object with ready-made URLs; give them to the user unchanged.'
        );
      }
    });
  });
});
