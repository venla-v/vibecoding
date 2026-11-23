export interface Mailer {
  send(to: string, subject: string, body: string): Promise<void>;
}

export interface SentMail { to: string; subject: string; body: string }

/** Dev/test mailer: keeps messages in `outbox` and logs them. */
// shortcut: no real email transport (no SMTP available here); plug an SMTP/API Mailer in before production use.
export class MemoryMailer implements Mailer {
  outbox: SentMail[] = [];
  log: ((msg: string) => void) | undefined;
  constructor(log?: (msg: string) => void) {
    this.log = log;
  }
  async send(to: string, subject: string, body: string): Promise<void> {
    this.outbox.push({ to, subject, body });
    this.log?.(`mail to=${to} subject=${subject}\n${body}`);
  }
}
