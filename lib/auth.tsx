"use client";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { supabase } from "./supabase";

export type Profile = {
  id: string;
  full_name: string;
  role: "gerente" | "funcionario";
  status: "ativo" | "inativo" | "bloqueado";
  can_register_exits: boolean;
};
type Ctx = {
  loading: boolean;
  profile: Profile | null;
  email: string;
  isManager: boolean;
  canExit: boolean;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
};
const C = createContext<Ctx>(null as any);
export const useAuth = () => useContext(C);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [email, setEmail] = useState("");

  const load = useCallback(async () => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) { setProfile(null); setEmail(""); setLoading(false); return; }
    setEmail(session.user.email || "");
    const { data } = await supabase
      .from("profiles")
      .select("id,full_name,role,status,can_register_exits")
      .eq("id", session.user.id)
      .maybeSingle();
    setProfile((data as Profile) || null);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
    const { data: sub } = supabase.auth.onAuthStateChange(() => { setTimeout(load, 0); });
    return () => sub.subscription.unsubscribe();
  }, [load]);

  const active = profile?.status === "ativo";
  const isManager = !!profile && active && profile.role === "gerente";
  const canExit = isManager || (!!profile && active && profile.can_register_exits);

  return (
    <C.Provider
      value={{
        loading, profile, email, isManager, canExit,
        refresh: load,
        signOut: async () => { await supabase.auth.signOut(); setProfile(null); },
      }}
    >
      {children}
    </C.Provider>
  );
}
