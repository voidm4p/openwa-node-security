import type { WAMessage, WASocket } from '@whiskeysockets/baileys';
import { BaileysHistory, BaileysHistoryHost } from './baileys-history';
import { createLogger } from '../../common/services/logger.service';

// The phone can re-send history media with no url, directPath or key: the full copy is asked for once.
describe('BaileysHistory keyless on-demand media', () => {
  const CHAT = '628111@s.whatsapp.net';
  const image = (id: string, fields: Record<string, unknown> = {}): WAMessage => ({
    key: { id, remoteJid: CHAT, fromMe: false },
    message: { imageMessage: { mimetype: 'image/jpeg', ...fields } },
    messageTimestamp: 1_765_000_000,
  });

  const setup = (media: { data?: string } = {}) => {
    const requestPlaceholderResend = jest.fn().mockResolvedValue('REQ');
    const host = {
      getSocket: () => ({ requestPlaceholderResend }) as unknown as WASocket,
      logger: createLogger('baileys-history.resend.spec'),
      loadLib: () =>
        Promise.resolve({
          normalizeMessageContent: (m: unknown) => m,
          getContentType: (m: object) => Object.keys(m)[0],
          extractMessageContent: (m: unknown) => m,
          proto: { Message: { ProtocolMessage: { Type: { REVOKE: 0, MESSAGE_EDIT: 14 } } } },
        }),
      normalizedSelfJid: () => '628222@s.whatsapp.net',
      toNeutralJid: (jid: string) => jid.replace('@s.whatsapp.net', '@c.us'),
      extractEphemeralDuration: () => undefined,
      recordMessage: () => undefined,
      recordMessageEdit: () => undefined,
      upsertContacts: () => undefined,
      getOnHistoryMessages: () => jest.fn().mockResolvedValue([]),
      downloadHistoryMedia: () => Promise.resolve({ mimetype: 'image/jpeg', omitted: true, ...media }),
    };
    return { history: new BaileysHistory(host as unknown as BaileysHistoryHost), requestPlaceholderResend };
  };

  it('asks the phone once for the full copy and recognises its answer', async () => {
    const { history, requestPlaceholderResend } = setup();
    const keyless = image('K1');

    await history.captureHistoryMessages([keyless], true);
    await history.captureHistoryMessages([keyless], true);

    expect(requestPlaceholderResend).toHaveBeenCalledTimes(1);
    expect(requestPlaceholderResend).toHaveBeenCalledWith(keyless.key);
    expect(history.isAskedResend([image('K1')])).toBe(true);
    expect(history.isAskedResend([image('K1'), image('LIVE')])).toBe(false);
  });

  it('does not ask for media that has a key, was downloaded, or came from the bulk sync', async () => {
    const keyed = setup();
    await keyed.history.captureHistoryMessages([image('K2', { mediaKey: new Uint8Array([1]) })], true);
    const downloaded = setup({ data: 'eA==' });
    await downloaded.history.captureHistoryMessages([image('K3')], true);
    const bulk = setup();
    await bulk.history.captureHistoryMessages([image('K4')]);

    for (const s of [keyed, downloaded, bulk]) expect(s.requestPlaceholderResend).not.toHaveBeenCalled();
  });
});
