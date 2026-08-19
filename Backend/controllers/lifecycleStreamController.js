/**
 * Lifecycle SSE Stream - Phase 7
 *
 * Pushes realtime lifecycle state to the UI. Subscribers register per-project
 * and receive updates any time:
 *   - a lifecycle task status changes
 *   - a webhook inbound flips a stage
 *   - an issue is created / resolved
 *
 * This is implemented with a process-local pub/sub so horizontal scaling
 * requires a broker swap later (Redis pub/sub). The contract is stable.
 */

import lifecycleService from '../service/lifecycleService.js';
import logger from '../logger.js';

const subscribers = new Map(); // projectId -> Set<res>

export const publish = (projectId, event) => {
  const set = subscribers.get(projectId);
  if (!set) return;
  const payload = `event: ${event.type}\ndata: ${JSON.stringify(event.data || {})}\n\n`;
  for (const res of set) {
    try { res.write(payload); } catch { /* dropped */ }
  }
};

export const streamLifecycle = async (req, res) => {
  const { projectId } = req.params;
  const tenantId = req.tenantId || req.user?.tenantId || req.user?.tenant_id || req.query?.tenantId || 'default';

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const set = subscribers.get(projectId) || new Set();
  set.add(res);
  subscribers.set(projectId, set);

  try {
    const state = await lifecycleService.getLifecycle(tenantId, projectId);
    res.write(`event: snapshot\ndata: ${JSON.stringify(state)}\n\n`);
  } catch (err) {
    logger.warn(`lifecycle stream snapshot: ${err.message}`);
  }

  const ping = setInterval(() => {
    try { res.write(`event: heartbeat\ndata: ${JSON.stringify({ t: Date.now() })}\n\n`); } catch {}
  }, 25000);

  req.on('close', () => {
    clearInterval(ping);
    set.delete(res);
    if (set.size === 0) subscribers.delete(projectId);
  });
};

export default { streamLifecycle, publish };
