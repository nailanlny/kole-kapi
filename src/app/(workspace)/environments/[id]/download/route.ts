import { requireActor } from '@/lib/session';
import { uuidInput } from '@/domain/inputs';
import { downloadEnvironment } from '@/server/environments';

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { db, actor } = await requireActor();
  let id: string;
  try { id = uuidInput((await params).id); } catch { return new Response('Environment not found.', { status: 404 }); }
  const revisionParam = new URL(request.url).searchParams.get('revision');
  if (revisionParam !== null && !/^[1-9]\d{0,8}$/.test(revisionParam)) {
    return new Response('The revision number is not valid.', { status: 400 });
  }
  const result = await downloadEnvironment(db, actor, id, revisionParam === null ? undefined : Number(revisionParam));
  if (!result) return new Response('Environment or revision not found.', { status: 404 });
  const safeName = result.name.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'environment';
  return new Response(result.document, { headers: {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Disposition': `attachment; filename="${safeName}-r${result.revision}.postman_environment.json"`,
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
  } });
}
