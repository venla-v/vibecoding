import type { Logger } from '../lib/logger.js';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  /** Machine-readable kind so tests/outbox can find messages without parsing text. */
  kind: 'password_reset';
  /** Extra data (e.g. reset token) for in-memory outbox only; never logged. */
  data?: Record<string, string>;
}

/** Pluggable mail delivery (production: SMTP/transactional mail provider adapter). */
export interface Mailer {
  send(message: MailMessage): Promise<void>;
}

/** Test/dev mailer collecting messages in memory. */
export class InMemoryMailer implements Mailer {
  readonly outbox: MailMessage[] = [];
  async send(message: MailMessage): Promise<void> {
    this.outbox.push(message);
  }
}

/**
 * Development mailer: prints the mail (including reset link) to the console so a developer can
 * use it locally. Must not be used in production, where logs must not contain tokens.
 */
export class ConsoleMailer implements Mailer {
  async send(message: MailMessage): Promise<void> {
    process.stdout.write(`\n--- DEV MAIL to ${message.to} ---\nSubject: ${message.subject}\n${message.text}\n---\n`);
  }
}

/**
 * Placeholder used in production until a real provider adapter is configured: records that a
 * message would have been sent, without recipient or content.
 */
export class UnconfiguredMailer implements Mailer {
  constructor(private readonly logger: Logger) {}
  async send(message: MailMessage): Promise<void> {
    this.logger.warn('mailer not configured; message dropped', { kind: message.kind });
  }
}
