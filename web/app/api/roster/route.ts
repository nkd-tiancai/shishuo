import { NextRequest, NextResponse } from 'next/server';
import { getRoster, saveRoster, listCharacters } from '@/lib/desktop-characters';
import { getConcept, getPaper } from '@/lib/knowledge-index';

function scope(value: string | null) {
  if (value === 'group') return 'group';
  if (typeof value === 'string' && value.startsWith('paper:')) {
    if (!getPaper(value.slice(6))) throw new Error('论文不存在');
    return value;
  }
  if (!value || !getConcept(value)) throw new Error('课程不存在');
  return `classroom:${value}`;
}
export async function GET(request: NextRequest) {
  if (process.env.SOCRATOPIA_DESKTOP !== '1') return NextResponse.json({ desktop: false });
  try {
    const selected = scope(request.nextUrl.searchParams.get('scope'));
    const characters = await listCharacters();
    try { return NextResponse.json({ desktop: true, characters, roster: await getRoster(selected) }); }
    catch (error) { return NextResponse.json({ desktop: true, characters, roster: [], error: (error as Error).message }); }
  } catch { return NextResponse.json({ error: '名单读取失败，请检查课程和角色资料' }, { status: 400 }); }
}
export async function POST(request: NextRequest) {
  if (process.env.SOCRATOPIA_DESKTOP !== '1') return NextResponse.json({ error: '仅桌面模式可用' }, { status: 404 });
  try {
    const body = await request.json();
    if (!Array.isArray(body.ids) || body.ids.some((id: unknown) => typeof id !== 'string')) throw new Error('名单格式无效');
    return NextResponse.json({ roster: await saveRoster(scope(body.scope), body.ids) });
  } catch (error) { return NextResponse.json({ error: (error as Error).message }, { status: 400 }); }
}
