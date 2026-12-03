import dns from 'node:dns/promises';
import net from 'node:net';
import { GoogleGenAI } from '@google/genai';
import type {
  DiscoveredModel,
  UpstreamEndpointConfig,
} from '../shared/liveTypes.ts';

const DEFAULT_GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com';

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata.google.internal',
  'metadata',
]);

function isPrivateOrReservedIPv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a >= 224) return true; // Multicast & reserved
  return false;
}

function isPrivateOrReservedIPv6(ip: string): boolean {
  const normalized = ip.toLowerCase();
  if (normalized === '::1' || normalized === '::') return true;
  if (normalized.startsWith('fe80:') || normalized.startsWith('fe8') || normalized.startsWith('fe9') || normalized.startsWith('fea') || normalized.startsWith('feb')) {
    return true; // Link-local fe80::/10
  }
  if (normalized.startsWith('fc') || normalized.startsWith('fd')) {
    return true; // Unique local fc00::/7
  }
  if (normalized.startsWith('ff')) {
    return true; // Multicast
  }
  // IPv4-mapped IPv6 e.g. ::ffff:127.0.0.1
  if (normalized.startsWith('::ffff:')) {
    const v4 = normalized.slice(7);
    if (net.isIPv4(v4)) {
      return isPrivateOrReservedIPv4(v4);
    }
  }
  return false;
}

function isBlockedIp(ip: string): boolean {
  if (net.isIPv4(ip)) return isPrivateOrReservedIPv4(ip);
  if (net.isIPv6(ip)) return isPrivateOrReservedIPv6(ip);
  return true;
}

export function sanitizeSecretFromText(text: string): string {
  return text
    .replace(/([?&](?:key|api_key|access_token)=)[^&\s"']+/gi, '$1[REDACTED]')
    .replace(/(Bearer\s+)[A-Za-z0-9._-]+/gi, '$1[REDACTED]');
}

export async function validateAndNormalizeBaseUrl(rawUrl: string): Promise<string> {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error('请输入有效的上游端点 Base URL。');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Base URL 格式无效，请输入完整的 https:// 端点地址。');
  }

  if (parsed.protocol !== 'https:') {
    throw new Error('出于安全保护，自定义上游端点仅支持 HTTPS 协议。');
  }

  if (parsed.username || parsed.password) {
    throw new Error('Base URL 中不可包含内嵌凭据，请使用下方的 API Key 输入框。');
  }

  if (parsed.search || parsed.hash) {
    throw new Error('Base URL 不应包含查询参数或锚点。');
  }

  const hostname = parsed.hostname.toLowerCase();
  if (
    BLOCKED_HOSTNAMES.has(hostname) ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname.endsWith('.localhost')
  ) {
    throw new Error('不允许连接到本地或内网保留地址。');
  }

  if (net.isIP(hostname)) {
    if (isBlockedIp(hostname)) {
      throw new Error('不允许连接到私网、环回或保留 IP 地址。');
    }
  } else {
    let records: { address: string; family: number }[];
    try {
      records = await dns.lookup(hostname, { all: true });
    } catch {
      throw new Error(`无法解析上游主机域名：${hostname}`);
    }
    if (records.length === 0 || records.some((r) => isBlockedIp(r.address))) {
      throw new Error('目标主机解析到了受限或内网地址，已拒绝连接。');
    }
  }

  // Strip trailing slashes and optional trailing /v1beta or /v1 so SDK path assembly is clean
  let pathname = parsed.pathname.replace(/\/+$/, '');
  pathname = pathname.replace(/\/(v1beta|v1alpha|v1)$/i, '');
  return `${parsed.origin}${pathname}`;
}

export async function resolveUpstreamClient(
  upstream?: UpstreamEndpointConfig
): Promise<{ ai: GoogleGenAI; baseUrl: string; isCustom: boolean }> {
  if (upstream?.useCustom) {
    const apiKey = (upstream.apiKey || '').trim();
    if (!apiKey) {
      throw new Error('已启用自定义上游端点，请输入该端点的 API Key。');
    }
    const baseUrl = await validateAndNormalizeBaseUrl(upstream.baseUrl || '');
    const ai = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        baseUrl,
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    return { ai, baseUrl, isCustom: true };
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      '服务端未检测到默认 GEMINI_API_KEY，请在 Settings > Secrets 配置，或切换为自定义上游端点。'
    );
  }

  const ai = new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
  return { ai, baseUrl: DEFAULT_GEMINI_BASE_URL, isCustom: false };
}

function classifyModel(
  rawId: string,
  displayName?: string,
  description?: string,
  supportedMethods?: string[]
): DiscoveredModel {
  const id = rawId.replace(/^models\//, '').trim();
  const lower = id.toLowerCase();
  const hasBidi = Array.isArray(supportedMethods)
    ? supportedMethods.some((m) =>
        m.toLowerCase().includes('bidigeneratecontent')
      )
    : false;
  const looksLive =
    hasBidi ||
    lower.includes('live') ||
    lower.includes('realtime') ||
    lower.includes('native-audio');

  let category: DiscoveredModel['category'] = 'other';
  if (lower.includes('translate')) {
    category = 'translate';
  } else if (looksLive && !lower.includes('transcribe')) {
    category = 'chat';
  }

  return {
    id,
    displayName: displayName?.trim() || id,
    description: description?.trim() || undefined,
    category,
    supportsLive: looksLive,
  };
}

export async function fetchUpstreamModels(
  upstream?: UpstreamEndpointConfig
): Promise<{ models: DiscoveredModel[]; sourceFormat: 'gemini' | 'openai' }> {
  let baseUrl = DEFAULT_GEMINI_BASE_URL;
  let apiKey = process.env.GEMINI_API_KEY || '';

  if (upstream?.useCustom) {
    apiKey = (upstream.apiKey || '').trim();
    if (!apiKey) {
      throw new Error('请先输入上游端点的 API Key 再拉取模型列表。');
    }
    baseUrl = await validateAndNormalizeBaseUrl(upstream.baseUrl || '');
  } else if (!apiKey) {
    throw new Error(
      '服务端未配置默认 GEMINI_API_KEY，请在 Settings > Secrets 中配置，或切换为自定义上游端点。'
    );
  }

  // Attempt 1: Gemini-native /v1beta/models
  const geminiUrl = `${baseUrl}/v1beta/models?pageSize=200`;
  const geminiRes = await fetch(geminiUrl, {
    method: 'GET',
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
    headers: {
      'x-goog-api-key': apiKey,
      'User-Agent': 'aistudio-build',
      Accept: 'application/json',
    },
  });

  if (geminiRes.ok) {
    const data = (await geminiRes.json()) as {
      models?: Array<{
        name?: string;
        displayName?: string;
        description?: string;
        supportedGenerationMethods?: string[];
      }>;
    };
    if (Array.isArray(data.models)) {
      const models = data.models
        .filter((m) => typeof m.name === 'string' && m.name.trim().length > 0)
        .map((m) =>
          classifyModel(
            m.name!,
            m.displayName,
            m.description,
            m.supportedGenerationMethods
          )
        )
        .sort((a, b) => {
          const rank = (m: DiscoveredModel) =>
            m.category === 'chat'
              ? 0
              : m.category === 'translate'
                ? 1
                : m.supportsLive
                  ? 2
                  : 3;
          const diff = rank(a) - rank(b);
          return diff !== 0 ? diff : a.id.localeCompare(b.id);
        });
      return { models, sourceFormat: 'gemini' };
    }
  }

  // Attempt 2: OpenAI-compatible gateway /v1/models fallback (for unified proxy endpoints)
  if (upstream?.useCustom) {
    const openaiUrl = `${baseUrl}/v1/models`;
    const openaiRes = await fetch(openaiUrl, {
      method: 'GET',
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'User-Agent': 'aistudio-build',
        Accept: 'application/json',
      },
    });

    if (openaiRes.ok) {
      const data = (await openaiRes.json()) as {
        data?: Array<{ id?: string; owned_by?: string }>;
      };
      if (Array.isArray(data.data)) {
        const models = data.data
          .filter((m) => typeof m.id === 'string' && m.id.trim().length > 0)
          .map((m) => classifyModel(m.id!, m.id!))
          .sort((a, b) => {
            const rank = (m: DiscoveredModel) =>
              m.category === 'chat'
                ? 0
                : m.category === 'translate'
                  ? 1
                  : m.supportsLive
                    ? 2
                    : 3;
            const diff = rank(a) - rank(b);
            return diff !== 0 ? diff : a.id.localeCompare(b.id);
          });
        return { models, sourceFormat: 'openai' };
      }
    }
  }

  const statusCode = geminiRes.status;
  if (statusCode === 401 || statusCode === 403) {
    throw new Error('上游端点鉴权失败（401/403），请检查 API Key 是否有效。');
  }
  if (statusCode === 404) {
    throw new Error('上游端点未返回模型列表接口（404），请确认 Base URL 或手动输入模型名称。');
  }
  throw new Error(`拉取上游模型列表失败（HTTP ${statusCode}），请检查端点地址与网络连接。`);
}
