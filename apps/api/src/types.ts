export interface Env {
  DB: D1Database;
  VAULT_KEY: string;
  SERVICE_TOKEN: string;
  ALLOWED_ORIGINS: string;
}

export type Actor = 'user' | 'agent:voice' | 'agent:chat' | 'agent:whatsapp' | 'system' | 'service';

export interface AuthContext {
  userId: string;
  actor: Actor;
}

export type AppEnv = { Bindings: Env; Variables: { auth: AuthContext } };
