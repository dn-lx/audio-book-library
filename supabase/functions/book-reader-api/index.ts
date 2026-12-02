import { createReaderApi, restDatabase } from '../../../server/reader-api.ts';
const url = Deno.env.get('SUPABASE_URL')!;
const secret = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
async function signStorage(path: string, upload: boolean) {
  const encoded = path.split('/').map(encodeURIComponent).join('/');
  const response = await fetch(`${url}/storage/v1/object/${upload ? 'upload/sign' : 'sign'}/pagechime-narration-results/${encoded}`, {
    method: 'POST', headers: { apikey: secret, Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ expiresIn: 300 }), signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw new Error('Storage signing failed');
  const result = await response.json();
  const signed = result.url ?? result.signedURL;
  if (typeof signed !== 'string') throw new Error('Invalid storage response');
  return signed.startsWith('http') ? signed : `${url}/storage/v1${signed.startsWith('/') ? '' : '/'}${signed}`;
}
const handler = createReaderApi(restDatabase(url,secret),secret,{ supabaseUrl: url, supabaseAnonKey: Deno.env.get('SUPABASE_ANON_KEY'), serviceRoleKey: secret, workerSecret: Deno.env.get('NARRATION_WORKER_SECRET'), modalWebhookUrl: Deno.env.get('MODAL_NARRATOR_WEBHOOK_URL'), storageSignUpload: path => signStorage(path, true), storageSignDownload: path => signStorage(path, false) });
Deno.serve((req:Request)=>handler(req,req.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim()||'unknown'));
