import { q } from './db.js';
import { sendMail } from './mail.js';

export interface Alert {
  sev: 1 | 2 | 3 | 4;
  key: string;
  title: string;
  impact?: string;
  cause?: string;
  remedy?: string;
  done?: string;
  waitingFor?: string;
}

/** Uloží alert, deduplikuje (30 min) a pro SEV1/SEV2 okamžitě notifikuje (docs/operations/severity-matrix.md). */
export async function raise(a: Alert): Promise<void> {
  const recent = await q('SELECT 1 FROM alerts WHERE key = $1 AND resolved_at IS NULL AND created_at > now() - interval \'30 minutes\'', [a.key]);
  if (recent.length) return;
  await q(
    'INSERT INTO alerts (sev, key, title, impact, cause, remedy, done, waiting_for) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
    [a.sev, a.key, a.title, a.impact, a.cause, a.remedy, a.done, a.waitingFor]
  );
  if (a.sev > 2) return; // SEV3/4 jen do reportu

  const text = [
    `[SEV${a.sev}] ${a.title}`,
    a.impact && `Dopad: ${a.impact}`,
    a.cause && `Příčina (pravděpodobná): ${a.cause}`,
    a.remedy && `Navržené řešení: ${a.remedy}`,
    a.done && `Už uděláno: ${a.done}`,
    a.waitingFor && `Čeká se na: ${a.waitingFor}`
  ].filter(Boolean).join('\n');

  const topic = process.env.NTFY_TOPIC;
  const jobs: Promise<unknown>[] = [];
  if (topic && process.env.NODE_ENV !== 'test') {
    jobs.push(fetch(`https://ntfy.sh/${encodeURIComponent(topic)}`, {
      method: 'POST',
      headers: { Title: `TopWebster SEV${a.sev}`, Priority: a.sev === 1 ? 'urgent' : 'high', Tags: 'rotating_light' },
      body: text,
      signal: AbortSignal.timeout(5000)
    }).catch(() => undefined));
  }
  if (process.env.OWNER_EMAIL) {
    jobs.push(sendMail({ to: process.env.OWNER_EMAIL, subject: `[SEV${a.sev}] ${a.title}`, text }).catch(() => undefined));
  }
  await Promise.all(jobs);
}

/** Obal pro volání integrací: 3 pokusy s backoffem, pak SEV2 s návrhem řešení. */
export async function withRetry<T>(key: string, label: string, fn: () => Promise<T>, remedy: string): Promise<T> {
  let last: unknown;
  for (let i = 0; i < 3; i++) {
    try {
      return await fn();
    } catch (e) {
      last = e;
      await new Promise((r) => setTimeout(r, 500 * 2 ** i));
    }
  }
  await raise({ sev: 2, key, title: `${label} selhalo po 3 pokusech`, cause: String((last as Error)?.message ?? last), remedy, done: '3 pokusy s exponenciálním čekáním' });
  throw last;
}
