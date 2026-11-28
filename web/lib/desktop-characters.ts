import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { pathOrThrow } from './env';
import { fileLock, readJsonFile, atomicWriteJson } from './server-storage';
import { normalizedAvatar } from './character-card';

export interface DesktopCharacter {
  id: string; name: string; description: string; personality: string;
  scenario: string; first_message: string; is_professor: number; deletedAt?: number;
  mes_example?: string; avatar?: string; importId?: string;
}
interface State { version: number; characters: DesktopCharacter[]; rosters: Record<string, string[]> }
const file = () => path.join(pathOrThrow('webDataDir'), 'desktop-characters.json');
const scopeKey = (scope: string) => createHash('sha256').update(scope).digest('hex');
function defaults(): State {
  const profile = (id: string, name: string, personality: string, teacher = false): DesktopCharacter => ({ id, name, personality, is_professor: teacher ? 1 : 0, description: '', scenario: '', first_message: '' });
  return { version: 1, rosters: {}, characters: [
    profile('teacher-default', '明理', '耐心、严谨。先讲清概念与具体例子，一次只问一个问题，不故弄玄虚。', true),
    profile('student-curious', '知行', '好奇坦诚，愿意提出具体疑问，不抢答留给用户的问题。'),
    profile('student-reflective', '问溪', '善于比较解法，能承认不知道，交流简短自然，不编造共同经历。'),
  ] };
}
async function state(): Promise<State> {
  const data = await readJsonFile<State | null>(file(), null);
  if (!data) { const initial = defaults(); await atomicWriteJson(file(), initial); return initial; }
  if (data.version !== 1 || !Array.isArray(data.characters) || !data.rosters || typeof data.rosters !== 'object') throw new Error('角色资料损坏，未覆盖原文件');
  return data;
}
export async function listCharacters(includeDeleted = false) {
  return fileLock.run(file(), async () => (await state()).characters.filter(c => includeDeleted || !c.deletedAt));
}
export async function saveCharacter(input: Partial<DesktopCharacter>, importId?: string) {
  return fileLock.run(file(), async () => {
    const data = await state();
    const imported = importId && data.characters.find(c => c.importId === importId);
    if (imported) return imported;
    const name = typeof input.name === 'string' ? input.name.trim() : '';
    if (!name || name.length > 40 || /[\[\]\r\n<>]/.test(name) || /^(user|system|assistant)$/i.test(name)) throw new Error('角色名字无效');
    const old = input.id ? data.characters.find(c => c.id === input.id) : undefined;
    if (input.id && (!old || old.deletedAt)) throw new Error('角色不存在或已删除');
    const text = (value: unknown) => { if (value === undefined) return ''; if (typeof value !== 'string' || value.length > 12000) throw new Error('人物设定格式无效或过长'); return value.trim(); };
    const character: DesktopCharacter = { id: old?.id || randomUUID(), name, description: text(input.description), personality: text(input.personality), scenario: text(input.scenario), first_message: text(input.first_message), is_professor: input.is_professor ? 1 : 0 };
    character.mes_example = text(input.mes_example ?? old?.mes_example);
    character.importId = old?.importId || importId;
    const avatar = input.avatar ?? old?.avatar;
    if (avatar) {
      if (typeof avatar !== 'string' || avatar.length > 6_000_000 || !/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(avatar)) throw new Error('头像必须为本地 PNG');
      character.avatar = normalizedAvatar(Buffer.from(avatar.split(',')[1], 'base64'));
    }
    data.characters = old ? data.characters.map(c => c.id === old.id ? character : c) : [...data.characters, character];
    await atomicWriteJson(file(), data);
    return character;
  });
}
export async function deleteCharacter(id: string) {
  return fileLock.run(file(), async () => {
    const data = await state();
    const character = data.characters.find(c => c.id === id);
    if (!character) throw new Error('角色不存在');
    character.deletedAt ||= Date.now();
    await atomicWriteJson(file(), data);
  });
}
function resolveRoster(data: State, ids: string[], requireTeacher: boolean) {
  if (!ids.length || ids.length > 8 || new Set(ids).size !== ids.length) throw new Error('请选择一至八位不重复的角色');
  const roster = ids.map(id => {
    const character = data.characters.find(c => c.id === id && !c.deletedAt);
    if (!character) throw new Error('名单中的角色已删除或不存在，请重新选择');
    return character;
  });
  if (requireTeacher && (roster[0].is_professor !== 1 || roster.filter(c => c.is_professor).length !== 1)) throw new Error('课堂需要一位主讲老师，其余为同学');
  return roster;
}
export async function getRoster(scope: string) {
  return fileLock.run(file(), async () => {
    const data = await state(), key = scopeKey(scope);
    const active = data.characters.filter(c => !c.deletedAt);
    const ids = data.rosters[key] || [active.find(c => c.is_professor)?.id, ...active.filter(c => !c.is_professor).slice(0, 2).map(c => c.id)].filter(Boolean) as string[];
    const roster = resolveRoster(data, ids, scope !== 'group');
    if (!data.rosters[key]) { data.rosters[key] = ids; await atomicWriteJson(file(), data); }
    return roster;
  });
}
export async function saveRoster(scope: string, ids: string[]) {
  return fileLock.run(file(), async () => {
    const data = await state();
    const roster = resolveRoster(data, ids, scope !== 'group');
    data.rosters[scopeKey(scope)] = ids;
    await atomicWriteJson(file(), data);
    return roster;
  });
}
