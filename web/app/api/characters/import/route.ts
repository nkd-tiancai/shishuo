import { NextRequest, NextResponse } from 'next/server';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { parseCharacterCard, type CardProfile } from '@/lib/character-card';
import { pathOrThrow } from '@/lib/env';
import { atomicWriteJson, readJsonFile } from '@/lib/server-storage';
import { saveCharacter } from '@/lib/desktop-characters';

export async function POST(request: NextRequest) {
  if (process.env.SOCRATOPIA_DESKTOP !== '1') return NextResponse.json({ error: '本角色卡导入入口用于桌面版' }, { status: 404 });
  try {
    const directory = path.join(pathOrThrow('webDataDir'), 'character-previews');
    if (request.headers.get('content-type')?.includes('application/json')) {
      const body = await request.json();
      if (typeof body?.id !== 'string' || !/^[a-f0-9-]{36}$/.test(body.id) || typeof body.teacher !== 'boolean') throw new Error('无效的角色卡确认请求');
      const preview = await readJsonFile<{ character: CardProfile } | null>(path.join(directory, `${body.id}.json`), null);
      if (!preview) throw new Error('预览不存在，请重新选择');
      const character = await saveCharacter({ ...preview.character, is_professor: body.teacher ? 1 : 0 }, body.id);
      return NextResponse.json({ ok: true, character });
    }
    const form = await request.formData(), file = form.get('file');
    if (!(file instanceof File) || !file.size || file.size > 8 * 1024 * 1024) throw new Error('请选择最大 8MB 的角色卡');
    const preview = { id: randomUUID(), ...parseCharacterCard(Buffer.from(await file.arrayBuffer()), file.name) };
    await atomicWriteJson(path.join(directory, `${preview.id}.json`), preview);
    return NextResponse.json(preview);
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error && !('code' in error) ? error.message : '角色卡读取失败，未新增角色' }, { status: 400 });
  }
}
