import nodemailer, { type Transporter } from 'nodemailer';
import type { Config } from './config';

export interface Mail { to: string; subject: string; text: string }
export interface Mailer { send(m: Mail): Promise<unknown> | void }

/** Development mailer: prints the message (incl. reset token) to the server log. */
export class ConsoleMailer implements Mailer {
  send(m: Mail) { console.log(JSON.stringify({ level: 'info', msg: 'mail', ...m })); }
}
export class MemoryMailer implements Mailer {
  messages: Mail[] = [];
  send(m: Mail) { this.messages.push(m); }
}
/** Production mailer over SMTP (or any nodemailer transport, e.g. jsonTransport in tests). */
export class SmtpMailer implements Mailer {
  private transport: Transporter;
  constructor(transport: string | object, private from: string) { this.transport = nodemailer.createTransport(transport as never); }
  send(m: Mail) { return this.transport.sendMail({ from: this.from, ...m }); }
}

/** Production requires SMTP_URL + MAIL_FROM and never falls back to ConsoleMailer (reset tokens must not be logged). */
export function selectMailer(config: Pick<Config, 'nodeEnv'>, env: Record<string, string | undefined> = process.env): Mailer {
  if (config.nodeEnv !== 'production') return new ConsoleMailer();
  if (!env.SMTP_URL) throw new Error('SMTP_URL must be set in production (e.g. smtps://user:pass@host:465)');
  if (!env.MAIL_FROM) throw new Error('MAIL_FROM must be set in production (e.g. "Gym <no-reply@example.com>")');
  return new SmtpMailer(env.SMTP_URL, env.MAIL_FROM);
}
