import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { describe, expect, it, vi } from 'vitest';
import { BackendClient } from '../backendClient.js';
import { registerPriceTriggerTools } from './priceTriggers.js';
import { registerStockIdeaTools } from './stockIdeas.js';

type ToolConfig = { annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean } };
type ToolHandler = (input: Record<string, unknown>) => Promise<{ content: { text: string }[] }>;

function fakeClient() {
  return {
    get: vi.fn(),
    post: vi.fn(async () => ({ id: 'created' })),
    put: vi.fn(async () => ({ symbols: [] })),
    patch: vi.fn(async () => ({ id: 'patched' })),
    delete: vi.fn(async () => ({ message: 'done' })),
  };
}

function registerAll(client: ReturnType<typeof fakeClient>) {
  const tools = new Map<string, { config: ToolConfig; handler: ToolHandler }>();
  const server = {
    registerTool: (name: string, config: ToolConfig, handler: ToolHandler) => {
      tools.set(name, { config, handler });
    },
  } as unknown as McpServer;
  const backend = client as unknown as BackendClient;
  registerStockIdeaTools(server, backend);
  registerPriceTriggerTools(server, backend);
  return tools;
}

const IDEA_ID = '507f1f77bcf86cd799439012';
const TRANSACTION_ID = '507f1f77bcf86cd799439013';

describe('stock idea and price trigger tools', () => {
  it('registers every expected tool', () => {
    const names = [...registerAll(fakeClient()).keys()].sort();
    expect(names).toEqual(
      [
        'price_triggers_acknowledge',
        'price_triggers_cancel',
        'price_triggers_create',
        'price_triggers_list',
        'price_triggers_update',
        'stock_ideas_history',
        'stock_ideas_link_transaction',
        'stock_ideas_list',
        'stock_ideas_refresh',
        'stock_ideas_submit',
        'stock_ideas_track_record',
        'stock_ideas_unlink_transaction',
        'stock_watchlist_add',
        'stock_watchlist_get',
        'stock_watchlist_remove',
      ].sort()
    );
  });

  it('marks read tools read-only and removing tools destructive', () => {
    const tools = registerAll(fakeClient());
    for (const name of [
      'stock_ideas_list',
      'stock_ideas_history',
      'stock_ideas_track_record',
      'stock_watchlist_get',
      'price_triggers_list',
    ]) {
      expect(tools.get(name)?.config.annotations?.readOnlyHint).toBe(true);
    }
    for (const name of [
      'price_triggers_cancel',
      'stock_watchlist_remove',
      'stock_ideas_unlink_transaction',
    ]) {
      expect(tools.get(name)?.config.annotations?.destructiveHint).toBe(true);
    }
  });

  it('posts a submitted idea to the ideas endpoint unchanged', async () => {
    const client = fakeClient();
    const idea = { symbol: 'INFY', sourceModel: 'claude-opus-5-5' };
    await registerAll(client).get('stock_ideas_submit')?.handler(idea);
    expect(client.post).toHaveBeenCalledWith('/stocks/ideas', idea);
  });

  it('adds to the watchlist by merging into the current list before the PUT', async () => {
    const client = fakeClient();
    client.get.mockResolvedValue({ symbols: [{ symbol: 'INFY', addedAt: 'x' }] });
    await registerAll(client)
      .get('stock_watchlist_add')
      ?.handler({ symbols: ['tcs.ns', 'INFY'] });
    expect(client.put).toHaveBeenCalledWith('/stocks/watchlist', { symbols: ['INFY', 'TCS'] });
  });

  it('removes from the watchlist by putting back the remaining symbols', async () => {
    const client = fakeClient();
    client.get.mockResolvedValue({ symbols: [{ symbol: 'INFY' }, { symbol: 'TCS' }] });
    await registerAll(client)
      .get('stock_watchlist_remove')
      ?.handler({ symbols: ['tcs'] });
    expect(client.put).toHaveBeenCalledWith('/stocks/watchlist', { symbols: ['INFY'] });
  });

  it('links and unlinks transactions on the taken routes', async () => {
    const client = fakeClient();
    const tools = registerAll(client);
    await tools
      .get('stock_ideas_link_transaction')
      ?.handler({ ideaId: IDEA_ID, transactionId: TRANSACTION_ID });
    await tools
      .get('stock_ideas_unlink_transaction')
      ?.handler({ ideaId: IDEA_ID, transactionId: TRANSACTION_ID });
    expect(client.post).toHaveBeenCalledWith(`/stocks/ideas/${IDEA_ID}/taken`, {
      transactionId: TRANSACTION_ID,
    });
    expect(client.delete).toHaveBeenCalledWith(`/stocks/ideas/${IDEA_ID}/taken/${TRANSACTION_ID}`);
  });

  it('patches only the changed trigger fields and cancels with DELETE', async () => {
    const client = fakeClient();
    const tools = registerAll(client);
    await tools.get('price_triggers_update')?.handler({ triggerId: IDEA_ID, price: 1700 });
    await tools.get('price_triggers_cancel')?.handler({ triggerId: IDEA_ID });
    expect(client.patch).toHaveBeenCalledWith(`/stocks/triggers/${IDEA_ID}`, { price: 1700 });
    expect(client.delete).toHaveBeenCalledWith(`/stocks/triggers/${IDEA_ID}`);
  });
});
