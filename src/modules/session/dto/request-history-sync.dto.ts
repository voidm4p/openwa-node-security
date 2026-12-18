import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsInt, IsNotEmpty, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { CHAT_ID_MAX_LENGTH, CHAT_JID_MESSAGE, CHAT_JID_PATTERN } from '../../message/dto/send-message.dto';
import { ToStrictBoolean, ToStrictString } from '../../../common/utils/strict-boolean';

/** The message the phone counts back from: it re-sends up to `count` messages older than this one. */
export class RequestHistorySyncDto {
  @ApiProperty({
    description: "The chat in the engine's own form (Baileys: 1234@s.whatsapp.net, 1234@lid, …@g.us)",
  })
  @ToStrictString()
  @IsString()
  @IsNotEmpty()
  @MaxLength(CHAT_ID_MAX_LENGTH)
  @Matches(CHAT_JID_PATTERN, { message: CHAT_JID_MESSAGE })
  chatJid!: string;

  @ApiProperty({ description: 'WhatsApp id of the anchor message' })
  @ToStrictString()
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  messageId!: string;

  @ApiProperty()
  @ToStrictBoolean()
  @IsBoolean()
  fromMe!: boolean;

  @ApiProperty({ description: 'Anchor message time, unix milliseconds' })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  timestampMs!: number;

  @ApiPropertyOptional({ minimum: 1, maximum: 50, default: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  count?: number;
}
