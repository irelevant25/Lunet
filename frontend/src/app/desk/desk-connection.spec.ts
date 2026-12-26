import { TestBed } from '@angular/core/testing';
import { DeskConnection } from './desk-connection';

/** SignalR ends every message with this character. */
const END = '\u001e';

/** The socket of the pretended network: the test plays the desk program at its other end. */
class PretendedSocket {
  static readonly OPEN = 1;
  /** The one opened last. */
  static last: PretendedSocket;

  readyState = 0;
  /** What the page sent, message by message. */
  readonly sent: { type?: number; target?: string; invocationId?: string }[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: ((event: { wasClean: boolean; code: number; reason: string }) => void) | null = null;

  constructor() {
    PretendedSocket.last = this;
    setTimeout(() => {
      this.readyState = PretendedSocket.OPEN;
      this.onopen?.();
    });
  }

  send(data: string): void {
    for (const message of data.split(END).filter((part) => part !== '')) this.sent.push(JSON.parse(message));
    if (this.sent.length === 1) this.says({}); // the handshake is answered
  }

  says(message: object): void {
    this.onmessage?.({ data: JSON.stringify(message) + END });
  }

  close(): void {
    this.readyState = 3;
  }

  /** The connection goes: the browser says how. */
  goes(code: number, wasClean: boolean): void {
    this.readyState = 3;
    this.onclose?.({ wasClean, code, reason: '' });
  }
}

/** The page's connection with SignalR itself, as in a browser, over a pretended network: its errors are those SignalR gives. */
describe('the connection to the desk program', () => {
  /** What the desk program answers to the start of a connection: 200, or 401 for a device without the LAN password. */
  let status = 200;
  let reloads = 0;
  let connection: DeskConnection;

  beforeEach(() => {
    vi.useFakeTimers();
    sessionStorage.clear();
    status = 200;
    reloads = 0;
    // SignalR takes a test for Node, where it wants packages of its own: here it is in a browser
    const node = (globalThis as unknown as { process: object }).process;
    vi.stubGlobal('process', Object.create(node, { release: { value: { name: 'browser' } } }));
    vi.stubGlobal('WebSocket', PretendedSocket);
    vi.stubGlobal('location', { reload: () => reloads++ });
    vi.stubGlobal('fetch', async () =>
      status === 200
        ? new Response(
            JSON.stringify({
              negotiateVersion: 1,
              connectionId: 'a',
              connectionToken: 'b',
              availableTransports: [{ transport: 'WebSockets', transferFormats: ['Text'] }],
            }),
          )
        : new Response('The desk asks for the LAN password.', { status }),
    );
    connection = TestBed.inject(DeskConnection);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

  async function connected(): Promise<void> {
    connection.start();
    await pass(10);
    expect(connection.online()).toBe(true);
  }

  it('a device whose LAN password was changed gets the password page, once in half a minute at most', async () => {
    status = 401;
    connection.start();
    await pass(10);
    expect(connection.online()).toBe(false);
    expect(reloads).toBe(1);
    await pass(20_000); // it tries again every second, and does not load the page again each time
    expect(reloads).toBe(1);
    await pass(12_000);
    expect(reloads).toBe(2);
  });

  it('a device that is cut off while it is connected gets the password page too', async () => {
    await connected();
    status = 401;
    PretendedSocket.last.goes(1006, false);
    await pass(3000);
    expect(reloads).toBe(1);
  });

  it('a desk program that is only away brings no password page', async () => {
    status = 503;
    connection.start();
    await pass(5000);
    expect(reloads).toBe(0);
    status = 200;
    await pass(1100);
    expect(connection.online()).toBe(true); // and the page connects by itself
  });

  it('a call on its way when the connection goes says in plain words that nobody knows whether it was done', async () => {
    const LOST = 'The connection was lost before the desk answered: look whether it was done.';
    const said = (call: Promise<unknown>) => call.then(() => 'answered', (error: Error) => error.message);
    await connected();

    // the Wi-Fi drops: the browser closes the socket
    let answer = said(connection.invoke('GetNotes'));
    PretendedSocket.last.goes(1006, false);
    await pass(2000);
    expect(await answer).toBe(LOST);

    // it closes without a fault
    expect(connection.online()).toBe(true);
    answer = said(connection.invoke('GetNotes'));
    PretendedSocket.last.goes(1000, true);
    await pass(2000);
    expect(await answer).toBe(LOST);

    // the desk program ends the connection
    answer = said(connection.invoke('GetNotes'));
    PretendedSocket.last.says({ type: 7, error: 'Connection closed with an error.', allowReconnect: true });
    await pass(2000);
    expect(await answer).toBe(LOST);

    // nothing comes any more; one that answers as a stream (Save) says the same
    answer = said(connection.invoke('GetNotes'));
    const save = said(connection.ask('SaveProject', null));
    await pass(35_000);
    expect(await answer).toBe(LOST);
    expect(await save).toBe(LOST);
  });

  it('a call while the socket closes says that nothing was done, and a refusal of the desk its own words', async () => {
    await connected();
    const refused = connection.invoke('GetNotes').catch((error: Error) => error.message);
    await pass(1);
    const asked = PretendedSocket.last.sent.find((message) => message.target === 'GetNotes')!;
    PretendedSocket.last.says({
      type: 3,
      invocationId: asked.invocationId,
      error: "An unexpected error occurred invoking 'GetNotes' on the server. HubException: The stack is live.",
    });
    expect(await refused).toBe('The stack is live.');

    PretendedSocket.last.close();
    const call = connection.invoke('GetNotes').catch((error: Error) => error.message);
    await pass(1);
    expect(await call).toBe('The desk program is not connected now: nothing was done.');
  });

  it('a desk that says nothing for ten seconds counts as lost, and the page says something every three', async () => {
    const pings = () => PretendedSocket.last.sent.filter((message) => message.type === 6).length;
    await connected();
    const before = pings();
    for (let second = 0; second < 30; second += 2) {
      PretendedSocket.last.says({ type: 6 }); // the desk program says something every two seconds
      await pass(2000);
    }
    expect(connection.online()).toBe(true);
    expect(pings() - before).toBeGreaterThanOrEqual(7);
    expect(pings() - before).toBeLessThanOrEqual(10);

    PretendedSocket.last.says({ type: 6 });
    await pass(9900);
    expect(connection.online()).toBe(true);
    await pass(200);
    expect(connection.online()).toBe(false);
  });
});
