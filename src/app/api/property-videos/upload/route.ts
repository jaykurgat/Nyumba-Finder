import { handleUpload, type HandleUploadBody } from '@vercel/blob/client';
import { NextResponse, type NextRequest } from 'next/server';
import { getCurrentUser } from '@/lib/user-auth';
import { isAdminSession } from '@/lib/admin-auth';
import { allowRateLimitedRequest, hasValidRequestOrigin } from '@/lib/security';

export const runtime = 'nodejs';

const MAX_VIDEO_SIZE = 100 * 1024 * 1024;
const VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime'];

export async function POST(request: NextRequest) {
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    return NextResponse.json({ message: 'Video uploads are not configured yet. Please contact support.' }, { status: 503 });
  }

  try {
    const body = (await request.json()) as HandleUploadBody;
    const response = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname) => {
        if (!hasValidRequestOrigin(request)) throw new Error('Invalid upload origin.');
        if (!allowRateLimitedRequest(request, 'property-video-upload', 30, 15 * 60 * 1000)) {
          throw new Error('Too many upload attempts. Please wait a few minutes and try again.');
        }

        const user = await getCurrentUser();
        const admin = await isAdminSession();
        if (!user && !admin) throw new Error('Please sign in before uploading a property video.');

        const [folder, filename, ...extraPath] = pathname.split('/');
        const [fileId, extension, ...extraName] = (filename ?? '').split('.');
        if (folder !== 'property-videos' || extraPath.length || extraName.length
          || !/^[0-9a-f-]{36}$/i.test(fileId ?? '')
          || !['mp4', 'webm', 'mov'].includes((extension ?? '').toLowerCase())) {
          throw new Error('Invalid property video upload path.');
        }

        return {
          allowedContentTypes: VIDEO_TYPES,
          maximumSizeInBytes: MAX_VIDEO_SIZE,
          addRandomSuffix: true,
          tokenPayload: JSON.stringify({ actor: user?.id ?? 'admin' }),
        };
      },
    });

    return NextResponse.json(response);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to start the video upload.';
    const status = message.includes('sign in') ? 401
      : message.includes('origin') || message.includes('path') ? 403
      : message.includes('Too many') ? 429
      : 400;
    return NextResponse.json({ message }, { status });
  }
}
