/**
 * 密码哈希：PBKDF2-SHA256。
 *
 * 选它的原因是「哪里都能跑」——Node 与 Cloudflare Workers 都内置 Web Crypto，
 * 不需要 bcrypt/argon2 这类原生模块（Workers 里根本编译不了）。
 * 存储格式：pbkdf2$<迭代次数>$<盐base64url>$<摘要base64url>，
 * 迭代次数写进串里，以后调参不会让老密码失效。
 */
/**
 * 迭代次数不是「越大越安全」就能随便定的，Workers 上有两道硬墙：
 * 1. workerd 的 Web Crypto 只接受 ≤ 100000 次，超了直接抛
 *    "Pbkdf2 failed: iteration counts above 100000 are not supported"；
 * 2. 免费版每次请求 CPU 上限只有 10 ms，而 100k 次 PBKDF2-SHA256 实测约 25 ms，
 *    会被 1102（Worker exceeded CPU time limit）打断。
 * 所以默认取 25k（实测约 6 ms），可用 PBKDF2_ITERATIONS 环境变量调整（1000 ~ 100000）。
 * 迭代次数写在哈希串里，改默认值不会让老密码失效。
 */
const WORKERS_MAX_ITERATIONS = 100_000;
const DEFAULT_ITERATIONS = 25_000;
const MIN_ITERATIONS = 1_000;
const KEY_BITS = 256;
const SALT_BYTES = 16;

/** 该次哈希使用的迭代次数（每次现读，便于在控制台改环境变量后立即生效） */
function configuredIterations(): number {
  const raw =
    typeof process !== "undefined" && process.env ? process.env.PBKDF2_ITERATIONS : undefined;
  const parsed = Number(raw);
  if (!raw || !Number.isInteger(parsed) || parsed < MIN_ITERATIONS) return DEFAULT_ITERATIONS;
  return Math.min(parsed, WORKERS_MAX_ITERATIONS);
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(value: string): Uint8Array {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(padded + "=".repeat((4 - (padded.length % 4)) % 4));
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

async function derive(plain: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(plain),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: salt as unknown as BufferSource, iterations, hash: "SHA-256" },
    key,
    KEY_BITS
  );
  return new Uint8Array(bits);
}

export async function hashPassword(plain: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const iterations = configuredIterations();
  const digest = await derive(plain, salt, iterations);
  return `pbkdf2$${iterations}$${toBase64Url(salt)}$${toBase64Url(digest)}`;
}

/** 定长比较，避免逐字节短路带来的时序差异 */
function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a[i] ^ b[i];
  return diff === 0;
}

export async function verifyPassword(plain: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2") return false;
  const iterations = Number(parts[1]);
  if (!Number.isInteger(iterations) || iterations < 1) return false;
  try {
    const salt = fromBase64Url(parts[2]);
    const expected = fromBase64Url(parts[3]);
    const actual = await derive(plain, salt, iterations);
    return timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}
