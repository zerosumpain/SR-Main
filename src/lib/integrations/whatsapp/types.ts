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
  /** The text of the message this one replies to, when it quotes one. */
  quotedText?: string;
  // Media fields (populated when the WhatsApp message is a media message)
  mediaKind?: 'image' | 'audio' | 'video' | 'document';
  mediaMimeType?: string;
  mediaFilename?: string;
  mediaBuffer?: Buffer;
  mediaDuration?: number;
}

export interface WhatsAppSendResult {
  sent: boolean;
  messageId?: string;
  error?: string;
}
