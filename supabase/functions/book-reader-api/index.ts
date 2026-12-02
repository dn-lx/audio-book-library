import { createReaderApi, restDatabase } from '../../../server/reader-api.ts';
const url = Deno.env.get('SUPABASE_URL')!;
const secret = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const handler = createReaderApi(restDatabase(url,secret),secret,{ supabaseUrl: url, supabaseAnonKey: Deno.env.get("SUPABASE_ANON_KEY"), serviceRoleKey: secret });
Deno.serve((req:Request)=>handler(req,req.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim()||'unknown'));
