/** What the API is told about sign-in, the audio worker and file storage. */
export type SupabaseUser = {
  id: string;
  email?: string;
  user_metadata?: { full_name?: string; name?: string };
};
export type ReaderAuthConfig = {
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  serviceRoleKey?: string;
  verifySupabaseUser?: (token: string) => Promise<SupabaseUser | null>;
  workerSecret?: string;
  modalWebhookUrl?: string;
  storageSignUpload?: (path: string) => Promise<string>;
  storageSignDownload?: (path: string) => Promise<string>;
};
