// Okamžité probuzení agentní pipeline po události (ADR 0011): GitHub repository_dispatch → agent-pipeline.yml.
// Bez konfigurace se nic neděje (pipeline stejně běží naplánovaně). Max. 1 dispatch za minutu, ať se nepálí minuty Actions.
let last = 0;

export function notifyPipeline(orderId: string, state: string): void {
  const token = process.env.GITHUB_DISPATCH_TOKEN;
  const repo = process.env.GITHUB_REPO; // např. davidjenys/topwebster
  if (!token || !repo || process.env.NODE_ENV === 'test') return;
  const now = Date.now();
  if (now - last < 60_000) return;
  last = now;
  fetch(`https://api.github.com/repos/${repo}/dispatches`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'topwebster-api' },
    body: JSON.stringify({ event_type: 'order-event', client_payload: { orderId, state } }),
    signal: AbortSignal.timeout(5000)
  }).catch(() => undefined);
}

// Obnova webu TopWebster (web-refresh.yml) po zveřejnění nebo stažení reference. Bez omezení frekvence:
// workflow má sdílenou frontu nasazení a reference se mění zřídka.
export function notifyWebRefresh(reason: string): void {
  const token = process.env.GITHUB_DISPATCH_TOKEN;
  const repo = process.env.GITHUB_REPO;
  if (!token || !repo || process.env.NODE_ENV === 'test') return;
  fetch(`https://api.github.com/repos/${repo}/dispatches`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'topwebster-api' },
    body: JSON.stringify({ event_type: 'web-refresh', client_payload: { reason } }),
    signal: AbortSignal.timeout(5000)
  }).catch(() => undefined);
}
