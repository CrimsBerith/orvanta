import { isIP } from 'node:net';

/** Strips the IPv4-mapped IPv6 prefix and any zone so the same client always maps to one key. */
export function normalizeIp(value) {
  let ip = String(value || '').trim();
  if (ip.startsWith('[') && ip.includes(']')) ip = ip.slice(1, ip.indexOf(']'));
  const zone = ip.indexOf('%');
  if (zone >= 0) ip = ip.slice(0, zone);
  if (/^::ffff:\d{1,3}(\.\d{1,3}){3}$/i.test(ip)) ip = ip.slice(7);
  return isIP(ip) ? ip.toLowerCase() : '';
}

/** Parses TRUSTED_PROXY_IPS ("10.0.0.2, 10.0.0.3"). Invalid entries are returned separately for config validation. */
export function parseTrustedProxies(raw) {
  const valid = [];
  const invalid = [];
  for (const entry of String(raw || '').split(',').map((value) => value.trim()).filter(Boolean)) {
    const ip = normalizeIp(entry);
    if (ip) valid.push(ip);
    else invalid.push(entry);
  }
  return { valid, invalid };
}

/**
 * Returns the address of the real client. X-Forwarded-For is only honoured when the TCP peer is one of
 * the configured trusted proxies; it is then read right to left, skipping further trusted proxies, so a
 * client cannot pick its own rate-limit bucket by sending a forged header.
 */
export function resolveClientIp(remoteAddress, forwardedFor, trustedProxies = []) {
  const peer = normalizeIp(remoteAddress) || 'unknown';
  const trusted = new Set(trustedProxies.map(normalizeIp).filter(Boolean));
  if (!trusted.size || !trusted.has(peer)) return peer;
  const header = Array.isArray(forwardedFor) ? forwardedFor.join(',') : String(forwardedFor || '');
  const hops = header.split(',').map((value) => value.trim()).filter(Boolean);
  for (let index = hops.length - 1; index >= 0; index -= 1) {
    const hop = normalizeIp(hops[index]);
    if (!hop) return peer; // Malformed chain: fall back to the proxy address rather than trusting garbage.
    if (!trusted.has(hop)) return hop;
  }
  return peer;
}
