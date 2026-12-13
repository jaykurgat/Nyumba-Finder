import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { requireAdmin } from '@/lib/require-admin';
import { getCurrentUser } from '@/lib/user-auth';

export async function GET() {
  try {
    await requireAdmin();
    const users = await prisma.user.findMany({
      select: {
        id: true,
        email: true,
        phone: true,
        status: true,
        accessRole: true,
        emailVerifiedAt: true,
        createdAt: true,
        updatedAt: true,
        profile: true,
        landlordProfile: true,
        tenantProfile: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 500,
    });
    return NextResponse.json({ users });
  } catch (error) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED_ADMIN') return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
    return NextResponse.json({ message: 'Unable to load users.' }, { status: 500 });
  }
}

const updateSchema = z.object({
  id: z.string().uuid(),
  accessRole: z.enum(['LANDLORD', 'SUPERLANDLORD', 'ADMIN']),
  status: z.enum(['ACTIVE', 'SUSPENDED', 'DEACTIVATED']),
});

export async function PATCH(request: NextRequest) {
  try {
    await requireAdmin();
    const parsed = updateSchema.safeParse(await request.json());
    if (!parsed.success) return NextResponse.json({ message: 'Choose a valid user role and account status.' }, { status: 400 });

    const actor = await getCurrentUser();
    if (actor?.id === parsed.data.id) {
      return NextResponse.json({ message: 'You cannot change your own admin role or remove your own access.' }, { status: 409 });
    }

    const result = await prisma.$transaction(async (tx) => {
      const current = await tx.user.findUnique({ where: { id: parsed.data.id }, select: { id: true, accessRole: true, status: true } });
      if (!current) return { error: 'User not found.', status: 404 as const };

      const isRemovingActiveAdmin = current.accessRole === 'ADMIN' && current.status === 'ACTIVE'
        && (parsed.data.accessRole !== 'ADMIN' || parsed.data.status !== 'ACTIVE');
      if (isRemovingActiveAdmin) {
        const otherActiveAdmins = await tx.user.count({ where: { id: { not: current.id }, accessRole: 'ADMIN', status: 'ACTIVE' } });
        if (otherActiveAdmins === 0) return { error: 'Keep at least one active user administrator.', status: 409 as const };
      }

      const user = await tx.user.update({ where: { id: current.id }, data: { accessRole: parsed.data.accessRole, status: parsed.data.status }, select: { id: true, email: true, phone: true, accessRole: true, status: true } });
      await tx.auditLog.create({
        data: {
          action: 'USER_ACCESS_UPDATED', entityType: 'User', entityId: user.id,
          details: { previousRole: current.accessRole, previousStatus: current.status, accessRole: user.accessRole, status: user.status },
        },
      });
      return { user };
    }, { isolationLevel: 'Serializable' });

    if ('error' in result) return NextResponse.json({ message: result.error }, { status: result.status });
    return NextResponse.json({ user: result.user, message: 'User access updated.' });
  } catch (error) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED_ADMIN') return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2034') {
      return NextResponse.json({ message: 'Another administrator changed user access at the same time. Refresh the list and try again.' }, { status: 409 });
    }
    console.error('ADMIN_USERS_PATCH_FAILED', error);
    return NextResponse.json({ message: 'Unable to update user access.' }, { status: 500 });
  }
}
