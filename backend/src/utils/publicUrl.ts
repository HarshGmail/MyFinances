import net from 'net';

const LOCAL_HOSTNAMES = new Set(['localhost', 'localhost.localdomain']);
const LOCAL_HOSTNAME_SUFFIXES = ['.localhost', '.local', '.internal'];

const PRIVATE_IPV4_RANGES: Array<[number, number]> = [
  [0x00000000, 8],
  [0x0a000000, 8],
  [0x64400000, 10],
  [0x7f000000, 8],
  [0xa9fe0000, 16],
  [0xac100000, 12],
  [0xc0000000, 24],
  [0xc0a80000, 16],
  [0xc6120000, 15],
  [0xe0000000, 3],
];

function ipv4ToNumber(address: string): number {
  return address.split('.').reduce((value, octet) => value * 256 + Number(octet), 0);
}

function isPrivateIpv4(address: string): boolean {
  const value = ipv4ToNumber(address);
  return PRIVATE_IPV4_RANGES.some(([base, prefixLength]) => {
    const blockSize = 2 ** (32 - prefixLength);
    return value >= base && value < base + blockSize;
  });
}

const IPV4_MAPPED_PREFIX = '::ffff:';

function isPrivateIpv6(address: string): boolean {
  const normalized = address.toLowerCase();
  if (normalized === '::' || normalized === '::1') return true;
  if (normalized.startsWith(IPV4_MAPPED_PREFIX)) {
    const mapped = normalized.slice(IPV4_MAPPED_PREFIX.length);
    return net.isIPv4(mapped) ? isPrivateIpv4(mapped) : true;
  }
  const firstHextet = parseInt(normalized.split(':')[0] || '0', 16);
  const isUniqueLocal = (firstHextet & 0xfe00) === 0xfc00;
  const isLinkLocal = (firstHextet & 0xffc0) === 0xfe80;
  const isMulticast = (firstHextet & 0xff00) === 0xff00;
  return isUniqueLocal || isLinkLocal || isMulticast;
}

function isLocalHostname(hostname: string): boolean {
  return (
    LOCAL_HOSTNAMES.has(hostname) ||
    LOCAL_HOSTNAME_SUFFIXES.some((suffix) => hostname.endsWith(suffix)) ||
    !hostname.includes('.')
  );
}

export function isPublicHttpsUrl(candidate: string): boolean {
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.username || url.password) return false;

  const hostname = url.hostname
    .toLowerCase()
    .replace(/^\[|\]$/g, '')
    .replace(/\.$/, '');
  if (net.isIPv4(hostname)) return !isPrivateIpv4(hostname);
  if (net.isIPv6(hostname)) return !isPrivateIpv6(hostname);
  return !isLocalHostname(hostname);
}
