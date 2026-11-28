import { NextRequest, NextResponse } from 'next/server';
import { listCharacters } from '@/lib/desktop-characters';

export async function GET(request: NextRequest) {
  if (process.env.SOCRATOPIA_DESKTOP !== '1') return new NextResponse(null, { status: 404 });
  const character = (await listCharacters(true)).find(c => c.id === request.nextUrl.searchParams.get('id'));
  if (!character?.avatar) return new NextResponse(null, { status: 404 });
  return new NextResponse(Buffer.from(character.avatar.split(',')[1], 'base64'), { headers: { 'Content-Type': 'image/png', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, max-age=60' } });
}
