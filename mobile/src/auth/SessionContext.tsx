import * as SecureStore from "expo-secure-store";
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { Platform } from "react-native";

import { ApiError, adminLogin, clientLogin, validateAdminSession, validateClientSession } from "../api";
import type { Client } from "../api";

export type Role = "client" | "admin";

type SessionValue = {
  role: Role | null;
  token: string | null;
  client: Client | null;
  loading: boolean;
  chooseRole: (role: Role) => Promise<void>;
  signIn: (username: string, password: string) => Promise<void>;
  signInClient: (phone: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
};

const ROLE_KEY = "sklad.role";
const TOKEN_KEY = "sklad.admin-token";
const CLIENT_TOKEN_KEY = "sklad.client-token";
const CLIENT_DATA_KEY = "sklad.client-data";
const SessionContext = createContext<SessionValue | null>(null);

async function readValue(key: string): Promise<string | null> {
  if (Platform.OS === "web") {
    return typeof window === "undefined" ? null : window.sessionStorage.getItem(key);
  }
  return SecureStore.getItemAsync(key);
}

async function writeValue(key: string, value: string): Promise<void> {
  if (Platform.OS === "web") {
    if (typeof window !== "undefined") window.sessionStorage.setItem(key, value);
    return;
  }
  await SecureStore.setItemAsync(key, value);
}

async function removeValue(key: string): Promise<void> {
  if (Platform.OS === "web") {
    if (typeof window !== "undefined") window.sessionStorage.removeItem(key);
    return;
  }
  await SecureStore.deleteItemAsync(key);
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [role, setRole] = useState<Role | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [client, setClient] = useState<Client | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function restore() {
      try {
        const [savedRole, savedToken, savedClientToken, savedClientData] = await Promise.all([
          readValue(ROLE_KEY),
          readValue(TOKEN_KEY),
          readValue(CLIENT_TOKEN_KEY),
          readValue(CLIENT_DATA_KEY),
        ]);
        const restoredRole: Role | null = savedRole === "client" || savedRole === "admin"
          ? savedRole
          : null;
        if (savedToken) {
          try {
            await validateAdminSession(savedToken);
            if (active) {
              setRole("admin");
              setToken(savedToken);
            }
          } catch (error) {
            if (error instanceof ApiError && error.status === 401) {
              await removeValue(TOKEN_KEY);
              if (active) {
                setRole("admin");
                setToken(null);
              }
            } else if (active) {
              // При временной сетевой ошибке токен остаётся сохранённым;
              // backend всё равно проверяет его при каждой операции.
              setRole("admin");
              setToken(savedToken);
            }
          }
        } else if (savedClientToken) {
          try {
            await validateClientSession(savedClientToken);
            if (active) { setRole("client"); setToken(savedClientToken); setClient(savedClientData ? JSON.parse(savedClientData) as Client : null); }
          } catch { await removeValue(CLIENT_TOKEN_KEY); if (active) { setRole(null); setToken(null); } }
        } else if (active) {
          setRole(restoredRole);
        }
      } catch {
        if (active) {
          setRole(null);
          setToken(null);
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void restore();
    return () => { active = false; };
  }, []);

  async function chooseRole(nextRole: Role) {
    await Promise.all([removeValue(TOKEN_KEY), removeValue(CLIENT_TOKEN_KEY), removeValue(CLIENT_DATA_KEY), writeValue(ROLE_KEY, nextRole)]);
    setToken(null);
    setRole(nextRole);
  }

  async function signIn(username: string, password: string) {
    const newToken = await adminLogin(username, password);
    await writeValue(TOKEN_KEY, newToken);
    await writeValue(ROLE_KEY, "admin");
    await removeValue(CLIENT_TOKEN_KEY);
    setClient(null);
    setToken(newToken);
    setRole("admin");
  }

  async function signInClient(phone: string, password: string) {
    const result = await clientLogin(phone, password);
    await writeValue(CLIENT_TOKEN_KEY, result.token);
    await writeValue(CLIENT_DATA_KEY, JSON.stringify(result.client));
    await writeValue(ROLE_KEY, "client");
    await removeValue(TOKEN_KEY);
    setToken(result.token); setClient(result.client); setRole("client");
  }

  async function signOut() {
    await Promise.all([
      removeValue(TOKEN_KEY),
      removeValue(ROLE_KEY),
      removeValue(CLIENT_TOKEN_KEY), removeValue(CLIENT_DATA_KEY),
    ]);
    setToken(null);
    setRole(null);
    setClient(null);
  }

  const value = useMemo(
    () => ({ role, token, client, loading, chooseRole, signIn, signInClient, signOut }),
    [role, token, client, loading],
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error("useSession() нужно вызывать внутри <SessionProvider>");
  return value;
}
