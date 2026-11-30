import net from 'net';

let _authPortStatus = { reachable: false, lastCheck: 0, failCount: 0 };

function checkTcpPort(port, host = '127.0.0.1', timeout = 1200) {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let settled = false;

    const finish = (result) => {
      if (!settled) {
        settled = true;
        socket.destroy();
        resolve(result);
      }
    };

    socket.setTimeout(timeout);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));

    try {
      socket.connect(port, host);
    } catch {
      finish(false);
    }
  });
}

/**
 * Checks whether the local authentication server on port 3004
 * (or AUTH_PORT / AUTH_SERV_URL) is reachable.
 */
export async function isLocalAuthPortReachable(force = false) {
  const now = Date.now();
  const cacheTtl = _authPortStatus.reachable ? 2500 : 800;
  if (!force && _authPortStatus.lastCheck > 0 && (now - _authPortStatus.lastCheck < cacheTtl)) {
    return _authPortStatus.reachable;
  }

  let targetPort = 3004;
  let targetHost = '127.0.0.1';
  if (process.env.AUTH_PORT) {
    targetPort = parseInt(process.env.AUTH_PORT, 10);
  } else if (process.env.AUTH_SERV_URL) {
    try {
      const u = new URL(process.env.AUTH_SERV_URL);
      targetPort = parseInt(u.port || (u.protocol === 'https:' ? '443' : '80'), 10);
      targetHost = u.hostname || '127.0.0.1';
    } catch {}
  }

  const probeHosts = (targetHost === '127.0.0.1' || targetHost === 'localhost')
    ? ['127.0.0.1', '::1', 'localhost']
    : [targetHost];

  let reachable = false;
  try {
    const results = await Promise.all(probeHosts.map(h => checkTcpPort(targetPort, h, 1200)));
    reachable = results.some(Boolean);
  } catch {
    reachable = false;
  }

  if (!reachable) {
    for (const h of probeHosts) {
      try {
        const url = `http://${h.includes(':') ? `[${h}]` : h}:${targetPort}`;
        await fetch(url, { signal: AbortSignal.timeout(1000) });
        reachable = true;
        break;
      } catch (err) {
        if (err && err.name !== 'TypeError' && err.name !== 'TimeoutError') {
          reachable = true;
          break;
        }
      }
    }
  }

  _authPortStatus = {
    reachable,
    lastCheck: now,
    failCount: reachable ? 0 : (_authPortStatus.failCount || 0) + 1,
  };

  return _authPortStatus.reachable;
}

export async function isPort3004Reachable(force = false) {
  return isLocalAuthPortReachable(force);
}

