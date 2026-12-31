export type WhatsAppServiceStatus = 'disconnected' | 'connecting' | 'qr_pending' | 'connected';

export interface WhatsAppServiceState {
  status: WhatsAppServiceStatus;
  qrCode: string | null;
  connectedNumber: string | null;
}

export interface WhatsAppInboundMessage {
  from: string; // E.164 phone number or LID
  replyJid?: string; // Full JID to reply to (used for LID messages)
  text: string;
  timestamp: number;
  messageId: string;
  isGroup: boolean;
  groupId?: string;
  /** Group messages: the group's subject, when the socket could read it. */
  groupName?: string;
  /** The name the sender gave WhatsApp — a hint only, never an identity. */
  pushName?: string;
  /** Group messages: jkai was @mentioned, or this replies to one of its messages. */
  mentionsMe?: boolean;
  repliesToMe?: boolean;
  /** Group messages: the author's participant JID as WhatsApp sent it (for reactions). */
  participantJid?: string;
  /** The id of the message this one replies to, when it quotes one. */
  quotedId?: string;
  /** The text of the message this one replies to, when it quotes one. */
  quotedText?: string;
  /** Set when the message this one replies to is a picture: fetches it, null when it is gone. */
  quotedImage?: () => Promise<Buffer | null>;
  // Media fields (populated when the WhatsApp message is a media message)
  mediaKind?: 'image' | 'audio' | 'video' | 'document';
  mediaMimeType?: string;
  mediaFilename?: string;
  mediaBuffer?: Buffer;
  mediaDuration?: number;
}

/** A vote on a poll in a group. Encrypted: only whoever kept the poll's secret can read it. */
export interface WhatsAppPollVote {
  from: string;
  groupId: string;
  pollId: string;
  /** The options chosen, [] for a withdrawn vote, null when it cannot be read. */
  read: (secret: string, options: readonly string[]) => string[] | null;
}

export interface WhatsAppSendResult {
  sent: boolean;
  /** It was handed over and no answer came in time, so it may well have gone. Sending it again could send it twice. */
  unsure?: boolean;
  messageId?: string;
  /** A sent poll's secret (base64): what its votes are read with. */
  pollSecret?: string;
  error?: string;
}
