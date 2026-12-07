import { createClient } from "@supabase/supabase-js";

// Apenas URL e chave PÚBLICA (publishable/anon). A segurança vem das políticas RLS e funções do banco.
export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL as string,
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY as string
);
