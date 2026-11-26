import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createApp } from './app';
import { loadConfig } from './config';
import { selectMailer } from './mailer';

const config = loadConfig();
if (config.dbPath !== ':memory:') mkdirSync(dirname(config.dbPath), { recursive: true });
const db = new DatabaseSync(config.dbPath);
db.exec('PRAGMA journal_mode = WAL');
createApp({ db, mailer: selectMailer(config), config }).listen(config.port, () =>
  console.log(JSON.stringify({ level: 'info', msg: 'listening', port: config.port, env: config.nodeEnv })));
