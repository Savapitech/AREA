import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { THIRD_PARTY_TIMEOUT_MS, thirdPartyFetch } from './third-party-fetch';

describe('thirdPartyFetch', () => {
  let server: Server;
  let url: string;

  beforeAll(async () => {
    server = createServer((req, res) => {
      if (req.url === '/ok') res.end(req.method);
      if (req.url === '/stuck-body') res.write('partial');
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    server.closeAllConnections();
    await new Promise((done) => server.close(done));
  });

  function shortenTimeout() {
    const timeout = AbortSignal.timeout.bind(AbortSignal);
    return jest
      .spyOn(AbortSignal, 'timeout')
      .mockImplementation(() => timeout(50));
  }

  afterEach(() => jest.restoreAllMocks());

  it('passes the request and the answer through', async () => {
    const response = await thirdPartyFetch(`${url}/ok`, { method: 'POST' });
    expect(await response.text()).toBe('POST');
  });

  it('gives up on a server that never answers', async () => {
    const timeout = shortenTimeout();
    await expect(thirdPartyFetch(`${url}/silent`)).rejects.toMatchObject({
      name: 'TimeoutError',
    });
    expect(timeout).toHaveBeenCalledWith(THIRD_PARTY_TIMEOUT_MS);
  });

  it('gives up on an answer that never ends', async () => {
    shortenTimeout();
    const response = await thirdPartyFetch(`${url}/stuck-body`);
    await expect(response.text()).rejects.toMatchObject({
      name: 'TimeoutError',
    });
  });

  it('keeps the timeout when the caller gives its own signal', async () => {
    shortenTimeout();
    const { signal } = new AbortController();
    await expect(
      thirdPartyFetch(`${url}/silent`, { signal }),
    ).rejects.toMatchObject({ name: 'TimeoutError' });
  });

  it('lets the caller abort before the timeout', async () => {
    const controller = new AbortController();
    const call = thirdPartyFetch(`${url}/silent`, {
      signal: controller.signal,
    });
    controller.abort();
    await expect(call).rejects.toMatchObject({ name: 'AbortError' });
  });
});
