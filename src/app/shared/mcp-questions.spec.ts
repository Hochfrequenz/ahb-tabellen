import { MCP_QUESTION_DEFAULT, mcpQuestionForUrl } from './mcp-questions';

describe('mcpQuestionForUrl', () => {
  it('names Prüfidentifikator and Formatversion on an AHB page', () => {
    expect(mcpQuestionForUrl('/ahb/FV2410/11001')).toBe(
      'Was hat sich bei 11001 mit FV2410 geändert?'
    );
  });

  it('says "der aktuellen Formatversion" for current', () => {
    expect(mcpQuestionForUrl('/ahb/current/11001')).toBe(
      'Was hat sich bei 11001 mit der aktuellen Formatversion geändert?'
    );
  });

  it('uses fv-new on a comparison page', () => {
    expect(mcpQuestionForUrl('/compare/11001?fv-old=FV2404&fv-new=FV2410')).toBe(
      'Was hat sich bei 11001 mit FV2410 geändert?'
    );
    expect(mcpQuestionForUrl('/compare/11001?fv-new=current')).toBe(
      'Was hat sich bei 11001 mit der aktuellen Formatversion geändert?'
    );
  });

  it('falls back without fv-new and on every other page', () => {
    expect(mcpQuestionForUrl('/compare/11001')).toBe(MCP_QUESTION_DEFAULT);
    expect(mcpQuestionForUrl('/search')).toBe(MCP_QUESTION_DEFAULT);
    expect(mcpQuestionForUrl('/ahb')).toBe(MCP_QUESTION_DEFAULT);
    expect(mcpQuestionForUrl('/compare-pruefis/11001/11002')).toBe(MCP_QUESTION_DEFAULT);
    expect(MCP_QUESTION_DEFAULT).toBe(
      'Was hat sich bei 55001 mit der aktuellen Formatversion geändert?'
    );
  });

  it('never takes a value of another shape into the sentence (quotes, markup, encoding)', () => {
    expect(mcpQuestionForUrl('/ahb/FV2410/11001%22%20oder%20%22x')).toBe(MCP_QUESTION_DEFAULT);
    expect(mcpQuestionForUrl('/ahb/FV%2210/11001')).toBe(MCP_QUESTION_DEFAULT);
    expect(mcpQuestionForUrl('/compare/11001?fv-new=%22FV2410%22')).toBe(MCP_QUESTION_DEFAULT);
    expect(mcpQuestionForUrl('/ahb/FV2410/11001/extra')).toBe(MCP_QUESTION_DEFAULT);
  });
});
