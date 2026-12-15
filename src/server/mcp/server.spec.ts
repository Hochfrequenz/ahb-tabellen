import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { buildMcpServer } from './server';
import { MCP_TOOL_NAMES } from './tools';
import { McpServices } from './services';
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
      services.ahb.getAhb.mockResolvedValue({ fileType: 'json', content: ahb });

      const result = (await client.callTool({
        name: 'get_ahb',
        arguments: { formatVersion: 'FV2410', pruefi: '11001' },
      })) as CallResult;

      expect(services.ahb.getAhb).toHaveBeenCalledWith('11001', 'FV2410', 'json');
      expect(result.isError).toBeFalsy();
      expect(parse(result)).toEqual(ahb);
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
      expect(parse(result)).toEqual({ meta: {}, lines: [line] });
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
      expect(parse(result)).toEqual(usage);

      const { tools } = await client.listTools();
      const tool = tools.find(t => t.name === 'search_bedingung_usage');
      expect(tool?.description).toContain('via');
      expect(tool?.description).toContain('default 200');
      expect(tool?.description).toContain('truncated');
      expect(tool?.description).toContain('totalLines');
      expect(tool?.description).toContain('https://ahbicht.hochfrequenz.app/mcp');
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
        arguments: { formatVersion: 'FV2410', pruefi: '99999' },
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
});
