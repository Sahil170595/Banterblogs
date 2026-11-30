import { NextResponse } from 'next/server';
export const runtime = 'nodejs';
import { revalidatePath } from 'next/cache';
import { timingSafeEqual } from 'crypto';
import { webhookSecret } from '@/lib/serverEnv';

// Simple webhook authentication
function verifyWebhookSignature(request: Request): boolean {
  const authHeader = request.headers.get('authorization');
  const secretToken = webhookSecret();

  if (!secretToken) {
    console.warn('WEBHOOK_SECRET_TOKEN not configured');
    return false;
  }

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return false;
  }

  const token = Buffer.from(authHeader.substring(7));
  const secret = Buffer.from(secretToken);
  return token.length === secret.length && timingSafeEqual(token, secret);
}

export async function POST(request: Request) {
  try {
    // Verify authentication
    if (!verifyWebhookSignature(request)) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }

    // The request body is unused — a bare authenticated POST is enough to
    // trigger revalidation, so don't parse (empty bodies used to 500 here).

    // Revalidate the episodes pages
    revalidatePath('/episodes');
    revalidatePath('/');
    revalidatePath('/tags');
    revalidatePath('/api/episodes');

    return NextResponse.json({
      message: 'Pages revalidated successfully',
      timestamp: new Date().toISOString(),
      revalidated: [
        '/episodes',
        '/',
        '/tags',
        '/api/episodes',
      ],
    });
  } catch (error) {
    console.error('Webhook error:', error);
    return NextResponse.json(
      { error: 'Webhook processing failed' }, 
      { status: 500 }
    );
  }
}

export async function OPTIONS() {
  return NextResponse.json({ ok: true }, {
    status: 200,
    headers: {
      'Access-Control-Allow-Origin': process.env.NODE_ENV === 'production' 
        ? 'https://chimeraforge.vercel.app' 
        : 'http://localhost:3000',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    },
  });
}
