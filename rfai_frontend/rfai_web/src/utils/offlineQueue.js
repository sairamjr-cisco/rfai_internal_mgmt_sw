const OUTBOX_STORAGE_KEY = 'rfai_offline_outbox';

export function getOutbox() {
  try {
    const raw = localStorage.getItem(OUTBOX_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveOutbox(items) {
  localStorage.setItem(OUTBOX_STORAGE_KEY, JSON.stringify(items));
}

export function enqueueMutation({ endpoint, method = 'POST', body, label }) {
  const item = {
    id: crypto.randomUUID(),
    endpoint,
    method,
    body,
    label: label || `${method} ${endpoint}`,
    idempotencyKey: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
  };
  const current = getOutbox();
  const next = [...current, item];
  saveOutbox(next);
  return { item, outbox: next };
}

export function removeFromOutbox(id) {
  const next = getOutbox().filter((item) => item.id !== id);
  saveOutbox(next);
  return next;
}

export function clearOutbox() {
  saveOutbox([]);
  return [];
}

export async function flushOutbox(requestFn) {
  const queue = getOutbox();
  if (queue.length === 0) {
    return { flushedCount: 0, remaining: [], error: null };
  }

  let flushedCount = 0;
  let remaining = [...queue];

  for (const item of queue) {
    try {
      await requestFn(item.endpoint, {
        method: item.method,
        body: item.body,
        idempotencyKey: item.idempotencyKey,
      });
      flushedCount += 1;
      remaining = remaining.filter((r) => r.id !== item.id);
      saveOutbox(remaining);
    } catch (err) {
      return {
        flushedCount,
        remaining,
        error: err,
        failedItem: item,
      };
    }
  }

  return { flushedCount, remaining: [], error: null };
}
