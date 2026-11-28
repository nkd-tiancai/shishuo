import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { hashToken } from "@/lib/crypto";
import { hashPassword, verifyPassword } from "@/lib/password";
import { ensureUserDirs } from "@/lib/user-paths";
import { authLimiter } from "@/lib/rate-limit";

const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z
    .string()
    .min(8)
    .regex(/[A-Za-z]/)
    .regex(/[0-9]/),
  name: z.string().trim().max(80).optional(),
  inviteCode: z.string().trim().min(8),
});

const INVITE_ALREADY_USED = "INVITE_ALREADY_USED";
const INVITE_EXPIRED = "INVITE_EXPIRED";

async function existingRegistrationResponse(email: string, password: string, codeHash: string) {
  const existingUser = await db.user.findUnique({ where: { email } });
  if (!existingUser) return null;

  const invite = await db.inviteCode.findUnique({ where: { codeHash } });
  if (invite?.usedByUserId === existingUser.id
    && existingUser.passwordHash
    && !existingUser.disabledAt
    && await verifyPassword(password, existingUser.passwordHash)) {
    await ensureUserDirs(existingUser.id);
    return NextResponse.json({ ok: true, alreadyRegistered: true });
  }
  return NextResponse.json({ error: "该邮箱已注册" }, { status: 409 });
}

function clientKey(request: NextRequest): string {
  return request.headers.get("x-forwarded-for")
    || request.headers.get("x-real-ip")
    || "local";
}

export async function POST(request: NextRequest) {
  try {
    // ── 速率限制 ──
    if (!await authLimiter.check(clientKey(request))) {
      return NextResponse.json(
        { error: "请求过于频繁，请稍后再试" },
        { status: 429 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      const passwordIssue = parsed.error.issues.some((issue) => issue.path[0] === "password");
      return NextResponse.json(
        {
          error: passwordIssue
            ? "密码至少 8 位，并且必须同时包含字母和数字"
            : "注册信息不完整或格式不正确",
        },
        { status: 400 }
      );
    }

    const email = parsed.data.email;
    const codeHash = hashToken(parsed.data.inviteCode);
    const existingResponse = await existingRegistrationResponse(email, parsed.data.password, codeHash);
    if (existingResponse) return existingResponse;

    const invite = await db.inviteCode.findUnique({ where: { codeHash } });
    if (!invite || invite.usedAt || invite.usedByUserId) {
      return NextResponse.json({ error: "邀请码无效或已被使用" }, { status: 400 });
    }
    if (invite.expiresAt && invite.expiresAt.getTime() <= Date.now()) {
      return NextResponse.json({ error: "邀请码已过期" }, { status: 400 });
    }

    const passwordHash = await hashPassword(parsed.data.password);
    let user;
    try {
      user = await db.$transaction(async (tx) => {
        const created = await tx.user.create({
          data: {
            email,
            name: parsed.data.name || null,
            passwordHash,
            workspace: {
              create: { name: "我的自学空间" },
            },
          },
        });
        const claimedAt = new Date();
        const claimed = await tx.inviteCode.updateMany({
          where: {
            id: invite.id,
            usedAt: null,
            usedByUserId: null,
            OR: [{ expiresAt: null }, { expiresAt: { gt: claimedAt } }],
          },
          data: { usedAt: claimedAt, usedByUserId: created.id },
        });
        if (claimed.count !== 1) {
          const currentInvite = await tx.inviteCode.findUnique({ where: { id: invite.id } });
          if (currentInvite?.expiresAt && currentInvite.expiresAt <= claimedAt) {
            throw new Error(INVITE_EXPIRED);
          }
          throw new Error(INVITE_ALREADY_USED);
        }
        return created;
      });
    } catch (error) {
      // 并发重复提交可能在预检查之后创建同一账号，事务回滚后重新核验。
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        const recovered = await existingRegistrationResponse(email, parsed.data.password, codeHash);
        if (recovered) return recovered;
      }
      throw error;
    }

    await ensureUserDirs(user.id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof Error && error.message === INVITE_EXPIRED) {
      return NextResponse.json({ error: "邀请码已过期" }, { status: 400 });
    }
    if (error instanceof Error && error.message === INVITE_ALREADY_USED) {
      return NextResponse.json({ error: "邀请码已被使用" }, { status: 400 });
    }
    console.error("/api/register error:", error);
    return NextResponse.json({ error: "注册失败" }, { status: 500 });
  }
}
