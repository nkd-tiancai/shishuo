import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from 'node:crypto';
import path from 'node:path';
import { PATHS } from './env';
import { readJsonFile, atomicWriteJson, fileLock } from './server-storage';

export interface DesktopProvider {
  id: string;
  name: string;
  baseURL: string;
  apiKey: string;
  model: string;
  role: string;
}
const roles = new Set(['default', 'classroom', 'groupchat', 'paper', 'private', 'feynman', 'practice']);
function location() {
  if (!PATHS.webDataDir) throw new Error('桌面资料目录未配置');
  return path.join(PATHS.webDataDir, 'desktop-providers.enc.json');
}
function key() {
  const value = process.env.SOCRATOPIA_SECRET_KEY || '';
  const decoded = Buffer.from(value, 'base64');
  if (decoded.length !== 32 || decoded.toString('base64') !== value) throw new Error('本机密钥保护不可用');
  return decoded;
}
export async function readDesktopProviders(): Promise<DesktopProvider[]> {
  const stored = await readJsonFile<{ version: number; iv: string; tag: string; data: string } | null>(location(), null);
  if (!stored) return [];
  try {
    if (stored.version !== 1) throw new Error('version');
    const decipher = createDecipheriv('aes-256-gcm', key(), Buffer.from(stored.iv, 'base64'));
    decipher.setAAD(Buffer.from('socratopia-providers-v1'));
    decipher.setAuthTag(Buffer.from(stored.tag, 'base64'));
    const clear = Buffer.concat([decipher.update(Buffer.from(stored.data, 'base64')), decipher.final()]);
    const data = JSON.parse(clear.toString('utf8'));
    if (!Array.isArray(data)) throw new Error('shape');
    return data;
  } catch { throw new Error('无法解锁 API 配置，原文件未改动；请检查本机密钥或恢复资料'); }
}
export async function listDesktopProviders() {
  return (await readDesktopProviders()).map(provider => ({ ...provider, apiKey: '', hasKey: !!provider.apiKey }));
}
export async function saveDesktopProviders(inputs: unknown[]) {
  if (inputs.length > 20) throw new Error('API 配置数量过多');
  return fileLock.run(location(), async () => {
    const previous = await readDesktopProviders();
    const ids = new Set<string>(), purposes = new Set<string>();
    const providers = inputs.map(raw => {
      if (!raw || typeof raw !== 'object') throw new Error('API 配置格式无效');
      const input = raw as Partial<DesktopProvider>;
      const text = (value: unknown) => typeof value === 'string' ? value.trim() : '';
      const provider: DesktopProvider = {
        id: text(input.id) || randomUUID(), name: text(input.name),
        baseURL: text(input.baseURL).replace(/\/+$/, ''), apiKey: text(input.apiKey),
        model: text(input.model), role: text(input.role) || 'default',
      };
      if (!provider.name || !provider.model || !roles.has(provider.role)) throw new Error('名称、模型或用途无效');
      let url: URL;
      try { url = new URL(provider.baseURL); } catch { throw new Error('服务地址无效'); }
      if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw new Error('服务地址无效');
      if (ids.has(provider.id) || purposes.has(provider.role)) throw new Error('API 标识或用途重复');
      ids.add(provider.id); purposes.add(provider.role);
      const old = previous.find(item => item.id === provider.id);
      if (!provider.apiKey && old) {
        if (old.baseURL !== provider.baseURL) throw new Error('更改服务地址后请重新输入密钥');
        provider.apiKey = old.apiKey;
      }
      if (!provider.apiKey) throw new Error('请输入 API 密钥');
      return provider;
    });
    if (providers.length && !purposes.has('default')) throw new Error('请保留一个通用 API 配置');
    const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', key(), iv);
    cipher.setAAD(Buffer.from('socratopia-providers-v1'));
    const data = Buffer.concat([cipher.update(JSON.stringify(providers), 'utf8'), cipher.final()]);
    await atomicWriteJson(location(), { version: 1, iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), data: data.toString('base64') });
  });
}
export async function desktopProvider(purpose = 'default') {
  const providers = await readDesktopProviders();
  const selected = providers.find(item => item.role === purpose) || providers.find(item => item.role === 'default');
  if (!selected) throw new Error('请先在设置中配置通用 API');
  return selected;
}
