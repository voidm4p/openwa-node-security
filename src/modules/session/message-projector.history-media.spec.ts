import 'reflect-metadata';
import { DataSource, type Repository } from 'typeorm';
import { EngineRegistry } from '../../engine/engine-registry.service';
import type { IncomingMessage, IWhatsAppEngine } from '../../engine/interfaces/whatsapp-engine.interface';
import type { HookManager } from '../../core/hooks';
import type { EventsGateway } from '../events/events.gateway';
import { Message, MessageDirection } from '../message/entities/message.entity';
import type { StatusStoreService } from '../status-store/status-store.service';
import type { WebhookService } from '../webhook/webhook.service';
import type { ChatMediaArchiveService } from '../chat-media/chat-media-archive.service';
import { MessageProjector } from './message-projector.service';
import type { SessionLidResolver } from './session-lid-resolver.service';
import type { Session } from './entities/session.entity';

// Bulk history sync stores media messages with a bare marker; an on-demand re-sync brings the bytes back.
describe('media recovered by an on-demand history sync', () => {
  let db: DataSource;
  let repository: Repository<Message>;
  let engine: IWhatsAppEngine;
  let projector: MessageProjector;
  let archive: jest.Mock;

  const chatId = '628111@c.us';
  const media = { mimetype: 'image/jpeg', data: Buffer.from('jpeg bytes').toString('base64') };
  const incoming = (id: string, withMedia = true): IncomingMessage => ({
    id,
    chatId,
    from: chatId,
    to: '620000@c.us',
    fromMe: false,
    isGroup: false,
    kind: 'individual',
    body: '',
    type: 'image',
    timestamp: 1_765_000_000,
    ...(withMedia ? { media } : {}),
  });
  const stored = (waMessageId: string, metadata: Record<string, unknown>) =>
    repository.save(
      repository.create({
        sessionId: 's1',
        waMessageId,
        chatId,
        from: chatId,
        to: '620000@c.us',
        body: '',
        type: 'image',
        direction: MessageDirection.INCOMING,
        timestamp: 1_765_000_000,
        metadata,
      }),
    );
  const metadataOf = async (waMessageId: string) =>
    (await repository.findOneByOrFail({ sessionId: 's1', waMessageId })).metadata as {
      media?: Record<string, unknown>;
    };

  beforeEach(async () => {
    db = await new DataSource({
      type: 'better-sqlite3',
      database: ':memory:',
      entities: [Message],
      synchronize: true,
    }).initialize();
    repository = db.getRepository(Message);
    const engines = new EngineRegistry();
    engine = {} as IWhatsAppEngine;
    engines.set('s1', engine);
    archive = jest.fn().mockResolvedValue('chat-media/s1/x.jpg');
    projector = new MessageProjector(
      repository,
      {} as Repository<Session>,
      engines,
      {} as EventsGateway,
      {} as WebhookService,
      { execute: jest.fn().mockResolvedValue({ continue: true }) } as unknown as HookManager,
      {} as StatusStoreService,
      {} as SessionLidResolver,
      undefined,
      { archive } as unknown as ChatMediaArchiveService,
    );
  });

  afterEach(() => db.destroy());

  it('fills the bare marker of a stored row and archives it', async () => {
    await stored('OLD', { media: { mimetype: '', omitted: true } });

    await projector.persistHistoryMessages('s1', engine, [incoming('OLD')]);

    expect((await metadataOf('OLD')).media).toEqual(media);
    expect(archive).toHaveBeenCalledWith(expect.objectContaining({ waMessageId: 'OLD', metadata: { media } }));
  });

  it('archives a row the re-sync inserts, and leaves media-free messages alone', async () => {
    await projector.persistHistoryMessages('s1', engine, [incoming('NEW'), incoming('BARE', false)]);

    expect(archive.mock.calls.map(([row]) => (row as Message).waMessageId)).toEqual(['NEW']);
  });

  it('never replaces media a row already holds or a marker that names a real file', async () => {
    const own = { media: { mimetype: 'image/png', data: 'b3du' } };
    const capped = { media: { mimetype: 'video/mp4', omitted: true, sizeBytes: 99 } };
    await stored('OWN', own);
    await stored('CAPPED', capped);

    await projector.persistHistoryMessages('s1', engine, [incoming('OWN'), incoming('CAPPED')]);

    expect(await metadataOf('OWN')).toEqual(own);
    expect(await metadataOf('CAPPED')).toEqual(capped);
    expect(archive).not.toHaveBeenCalled();
  });
});
