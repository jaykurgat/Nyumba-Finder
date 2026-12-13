import { NextResponse } from 'next/server';
import { adminCookie } from '@/lib/admin-auth';
import { USER_COOKIE } from '@/lib/user-auth';

export async function POST() {
  const response = NextResponse.json({ authenticated: false });
  response.cookies.set(adminCookie, '', { httpOnly: true, expires: new Date(0), path: '/' });
  response.cookies.set(USER_COOKIE, '', { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', expires: new Date(0), path: '/' });
  return response;
}
