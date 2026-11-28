import path from 'node:path';
import yauzl from 'yauzl';
import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { convert } from 'html-to-text';
import crc from 'crc-32';

const MAX_ENTRY = 4 * 1024 * 1024, MAX_TOTAL = 40 * 1024 * 1024;
function xml(text: string) {
  if (/<!DOCTYPE|<!ENTITY/i.test(text) || XMLValidator.validate(text) !== true) throw new Error('EPUB XML 无效或包含不支持的实体声明');
  return new XMLParser({ ignoreAttributes: false, removeNSPrefix: true, processEntities: false }).parse(text);
}
const array = <T,>(value: T | T[] | undefined): T[] => value === undefined ? [] : Array.isArray(value) ? value : [value];
function relative(base: string, href: string): string {
  const decoded = decodeURIComponent(href.split('#')[0]);
  if (!decoded || /[:\\?\0]/.test(decoded) || decoded.startsWith('/')) throw new Error('EPUB 引用必须为书内相对路径');
  const target = path.posix.normalize(path.posix.join(base, decoded));
  if (target === '..' || target.startsWith('../')) throw new Error('EPUB 路径越界');
  return target;
}
async function entries(buffer: Buffer): Promise<Map<string, Buffer>> {
  if (buffer.length > 20 * 1024 * 1024) throw new Error('EPUB 最大 20MB');
  return new Promise((resolve, reject) => yauzl.fromBuffer(buffer, { lazyEntries: true, validateEntrySizes: true, strictFileNames: true }, (error, zip) => {
    if (error || !zip) { reject(error || new Error('EPUB 无效')); return; }
    const files = new Map<string, Buffer>(); let total = 0, count = 0, failed = false;
    const fail = (reason: unknown) => { if (!failed) { failed = true; zip.close(); reject(reason); } };
    zip.on('error', fail);
    zip.on('end', () => { if (!failed) resolve(files); });
    zip.on('entry', (entry: yauzl.Entry) => {
      if (failed) return;
      const name = entry.fileName;
      if (++count > 2000 || entry.uncompressedSize > MAX_ENTRY || (total += entry.uncompressedSize) > MAX_TOTAL || (entry.generalPurposeBitFlag & 1) || ((entry.externalFileAttributes >>> 16) & 0xf000) === 0xa000 || files.has(name)) { fail(new Error('EPUB 加密、重复条目、符号链接或解压体积超限')); return; }
      if (name.endsWith('/')) { zip.readEntry(); return; }
      zip.openReadStream(entry, (error, stream) => {
        if (error || !stream) { fail(error || new Error('无法读取 EPUB')); return; }
        const parts: Buffer[] = []; let size = 0;
        stream.on('error', fail);
        stream.on('data', (chunk: Buffer) => { size += chunk.length; if (size > MAX_ENTRY || size > entry.uncompressedSize) { stream.destroy(); fail(new Error('EPUB 解压超限')); } else parts.push(chunk); });
        stream.on('end', () => {
          if (failed) return;
          const data = Buffer.concat(parts);
          if ((crc.buf(data) >>> 0) !== entry.crc32) { fail(new Error('EPUB 文件校验失败，请重新下载')); return; }
          files.set(name, data); zip.readEntry();
        });
      });
    });
    zip.readEntry();
  }));
}
export async function extractEpub(buffer: Buffer): Promise<string> {
  const files = await entries(buffer);
  if (files.get('mimetype')?.toString().trim() !== 'application/epub+zip') throw new Error('不是有效 EPUB');
  if (files.has('META-INF/encryption.xml')) throw new Error('首版不支持包含加密资源的 EPUB，请提供无加密版本');
  const text = (name: string) => { const value = files.get(name); if (!value) throw new Error(`EPUB 缺少书内文件：${name}`); return value.toString('utf8'); };
  const container = xml(text('META-INF/container.xml'));
  const opf = relative('', array<any>(container.container?.rootfiles?.rootfile)[0]?.['@_full-path'] || '');
  const pkg = xml(text(opf)).package;
  const manifest = new Map<string, any>();
  for (const item of array<any>(pkg?.manifest?.item)) {
    if (!item['@_id'] || manifest.has(item['@_id'])) throw new Error('EPUB 目录编号无效');
    manifest.set(item['@_id'], item);
  }
  const chapters: string[] = []; let length = 0;
  for (const ref of array<any>(pkg?.spine?.itemref)) {
    if (ref['@_linear'] === 'no') continue;
    const item = manifest.get(ref['@_idref']);
    if (!item || !['application/xhtml+xml', 'text/html'].includes(item['@_media-type'])) throw new Error('EPUB 阅读顺序引用了不支持的章节');
    const html = text(relative(path.posix.dirname(opf), item['@_href'] || ''));
    const body = convert(html, { wordwrap: false, selectors: [{ selector: 'script', format: 'skip' }, { selector: 'style', format: 'skip' }, { selector: 'iframe', format: 'skip' }, { selector: 'object', format: 'skip' }, { selector: 'img', format: 'skip' }, { selector: 'a', options: { ignoreHref: true } }], limits: { maxInputLength: MAX_ENTRY } }).trim();
    length += body.length;
    if (length > 2_000_000) throw new Error('EPUB 正文超过 200 万字符，请分卷导入');
    if (body) chapters.push(`# ${body.split('\n').find(Boolean)?.slice(0, 100) || `章节 ${chapters.length + 1}`}\n\n${body}`);
  }
  if (!chapters.length) throw new Error('EPUB 未提取到可读正文');
  return chapters.join('\n\n');
}
