import { PNG } from 'pngjs';
import extractChunks from 'png-chunks-extract';

export interface CardProfile {
  name: string; description: string; personality: string; scenario: string;
  first_message: string; mes_example: string; avatar?: string; is_professor: number;
}
export function normalizedAvatar(buffer: Buffer): string {
  // Bound chunk lengths before the chunk library allocates, then validate CRC/pixels.
  if (buffer.length < 33 || buffer.length > 8 * 1024 * 1024 || buffer.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') throw new Error('PNG 文件无效或过大');
  let offset = 8, ended = false;
  while (offset + 12 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    if (length > buffer.length - offset - 12) throw new Error('PNG 数据不完整');
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    offset += length + 12;
    if (type === 'IEND') { ended = length === 0 && offset === buffer.length; break; }
  }
  if (!ended || buffer.toString('ascii', 12, 16) !== 'IHDR' || buffer.readUInt32BE(8) !== 13) throw new Error('PNG 结构无效');
  const width = buffer.readUInt32BE(16), height = buffer.readUInt32BE(20);
  if (!width || !height || width > 2048 || height > 2048 || width * height > 1_048_576) throw new Error('角色图片最多 100 万像素，单边最多 2048');
  extractChunks(buffer);
  const pixels = PNG.sync.read(buffer, { checkCRC: true });
  return `data:image/png;base64,${PNG.sync.write(pixels).toString('base64')}`;
}
export function parseCharacterCard(buffer: Buffer, filename: string): { character: CardProfile; warnings: string[] } {
  if (!buffer.length || buffer.length > 8 * 1024 * 1024) throw new Error('角色卡最大 8MB');
  let json: unknown, avatar: string | undefined;
  if (/\.png$/i.test(filename)) {
    avatar = normalizedAvatar(buffer);
    const fields = extractChunks(buffer).filter(chunk => chunk.name === 'tEXt').map(chunk => Buffer.from(chunk.data)).filter(data => data.subarray(0, 6).toString() === 'chara\0');
    if (fields.length !== 1) throw new Error('PNG 需要且只能包含一份 chara 角色卡');
    const encoded = fields[0].subarray(6).toString('ascii');
    if (encoded.length > 400_000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) throw new Error('角色卡编码无效或过大');
    json = JSON.parse(Buffer.from(encoded, 'base64').toString('utf8'));
  } else if (/\.json$/i.test(filename)) {
    if (buffer.length > 300_000) throw new Error('JSON 角色卡最大 300KB');
    json = JSON.parse(buffer.toString('utf8').replace(/^\uFEFF/, ''));
  } else throw new Error('请选择 V2 PNG 或 JSON 角色卡');
  const card = json as { spec?: string; spec_version?: string; data?: Record<string, unknown> };
  if (!card || card.spec !== 'chara_card_v2' || card.spec_version !== '2.0' || !card.data || typeof card.data !== 'object') throw new Error('首版仅支持 Character Card V2 2.0 格式');
  const data = card.data;
  const field = (key: string, limit = 12000) => {
    if (typeof data[key] !== 'string' || data[key].length > limit) throw new Error(`角色卡字段 ${key} 缺失或过长`);
    return data[key].trim();
  };
  const name = field('name', 40);
  if (!name || /[\[\]\r\n<>]/.test(name) || /^(user|system|assistant)$/i.test(name)) throw new Error('角色名字无效');
  return { character: { name, description: field('description'), personality: field('personality'), scenario: field('scenario'), first_message: field('first_mes'), mes_example: field('mes_example'), avatar, is_professor: 0 }, warnings: ['仅导入基本人设、场景、开场白、对话示例及 PNG 头像。系统提示、世界书、扩展脚本、外部头像与其他扩展字段不会启用或保存；原文件不变。'] };
}
