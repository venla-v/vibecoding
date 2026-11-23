/** Outgoing e-mail abstraction. A real provider (SES, Postmark, ...) can implement `Mailer` later. */
import type { Logger } from './logger.js';

export interface Mail {
  to: string;
  subject: string;
  text: string;
  /** Structured payload for tests/integrations, e.g. { kind: 'password_reset', token }. */
  meta?: Record<string, string>;
}

export interface Mailer {
  send(mail: Mail): Promise<void>;
}

/** Development mailer: prints the mail to stdout (dev only; it contains the reset token). */
export class ConsoleMailer implements Mailer {
  async send(mail: Mail): Promise<void> {
    process.stdout.write(`\n--- [dev mail] to=${mail.to} subject=${mail.subject}\n${mail.text}\n---\n`);
  }
}

/** Test mailer: keeps sent mails in memory. */
export class MemoryMailer implements Mailer {
  readonly sent: Mail[] = [];
  async send(mail: Mail): Promise<void> {
    this.sent.push(mail);
  }
  lastResetToken(): string | undefined {
    for (let i = this.sent.length - 1; i >= 0; i--) {
      const m = this.sent[i]!;
      if (m.meta?.kind === 'password_reset') return m.meta.token;
    }
    return undefined;
  }
}

/** Wraps a mailer so delivery failures are logged instead of leaking to the caller (no enumeration via errors). */
export function safeMailer(inner: Mailer, logger: Logger): Mailer {
  return {
    async send(mail) {
      try {
        await inner.send(mail);
      } catch (err) {
        logger.error('mail delivery failed', { subject: mail.subject, err });
      }
    },
  };
}
