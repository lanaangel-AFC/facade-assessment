// Sign-in gate: shows the sign-in (or first-time setup) screen until a user is
// signed in, forces a new password after an admin-set temporary one, and adds a
// slim account bar (name, Users for admins, Change password, Sign out).
import { useEffect, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const API_BASE = "__PORT_5000__".startsWith("__") ? "" : "__PORT_5000__";

export type Me = {
  user: null | { id: number; email: string; name: string; role: "admin" | "user"; mustChangePassword: boolean; projectIds: number[] };
  setupRequired: boolean;
  appName: string;
};

export const ME_KEY = ["/api/auth/me"];

async function post(url: string, body: unknown) {
  const res = await fetch(`${API_BASE}${url}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), credentials: "same-origin",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.message || `${res.status}`);
  return data;
}

export function useMe() {
  return useQuery<Me>({
    queryKey: ME_KEY,
    queryFn: async () => (await fetch(`${API_BASE}/api/auth/me`, { credentials: "same-origin" })).json(),
    staleTime: 60_000,
  });
}

// Drop any data from the previous user and re-check who is signed in.
async function afterSignIn() {
  await queryClient.resetQueries();
}

function CenterCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-muted/30">
      <Card className="w-full max-w-sm p-6">
        <h1 className="text-lg font-semibold mb-4">{title}</h1>
        {children}
      </Card>
    </div>
  );
}

function SignIn({ appName, setup }: { appName: string; setup: boolean }) {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      await post(setup ? "/api/auth/setup" : "/api/auth/login", { email, name, password });
      await afterSignIn();
    } catch (err: any) { setError(err.message); } finally { setBusy(false); }
  };
  return (
    <CenterCard title={setup ? `Set up ${appName}` : `Sign in to ${appName}`}>
      {setup && <p className="text-sm text-muted-foreground mb-4">Create the first (admin) account. You can add other people afterwards on the Users page.</p>}
      <form onSubmit={submit} className="space-y-3">
        {setup && (
          <div><Label htmlFor="auth-name">Name</Label><Input id="auth-name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" /></div>
        )}
        <div><Label htmlFor="auth-email">Email</Label><Input id="auth-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required data-testid="input-auth-email" /></div>
        <div><Label htmlFor="auth-password">Password</Label><Input id="auth-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={setup ? "new-password" : "current-password"} required data-testid="input-auth-password" /></div>
        {error && <p className="text-sm text-red-600" data-testid="text-auth-error">{error}</p>}
        <Button type="submit" className="w-full" disabled={busy} data-testid="button-sign-in">{busy ? "Please wait…" : setup ? "Create account" : "Sign in"}</Button>
        {!setup && <p className="text-xs text-muted-foreground">Forgotten your password? Ask your admin to reset it.</p>}
      </form>
    </CenterCard>
  );
}

function ChangePasswordForm({ onDone, forced }: { onDone: () => void; forced?: boolean }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (next !== confirm) return setError("The new passwords don't match.");
    setBusy(true); setError("");
    try {
      await post("/api/auth/change-password", { currentPassword: current, newPassword: next });
      await queryClient.invalidateQueries({ queryKey: ME_KEY });
      onDone();
    } catch (err: any) { setError(err.message); } finally { setBusy(false); }
  };
  return (
    <form onSubmit={submit} className="space-y-3">
      {forced && <p className="text-sm text-muted-foreground">Your account has a temporary password. Choose your own to continue.</p>}
      <div><Label htmlFor="pw-current">{forced ? "Temporary password" : "Current password"}</Label><Input id="pw-current" type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" required /></div>
      <div><Label htmlFor="pw-new">New password (at least 8 characters)</Label><Input id="pw-new" type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" required /></div>
      <div><Label htmlFor="pw-confirm">Confirm new password</Label><Input id="pw-confirm" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" required /></div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <Button type="submit" className="w-full" disabled={busy}>{busy ? "Saving…" : "Save new password"}</Button>
    </form>
  );
}

async function signOut() {
  await post("/api/auth/logout", {}).catch(() => {});
  await queryClient.resetQueries();
}

function AccountBar({ me }: { me: Me }) {
  const [pwOpen, setPwOpen] = useState(false);
  const u = me.user!;
  return (
    <div className="flex items-center justify-end gap-3 px-4 py-1.5 border-b text-xs text-muted-foreground bg-muted/30">
      <span data-testid="text-signed-in-as">{u.name || u.email}{u.role === "admin" ? " (admin)" : ""}</span>
      {u.role === "admin" && <a href="#/users" className="underline hover:text-foreground" data-testid="link-users">Users</a>}
      <button className="underline hover:text-foreground" onClick={() => setPwOpen(true)}>Change password</button>
      <button className="underline hover:text-foreground" onClick={signOut} data-testid="button-sign-out">Sign out</button>
      <Dialog open={pwOpen} onOpenChange={setPwOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Change password</DialogTitle></DialogHeader>
          <ChangePasswordForm onDone={() => setPwOpen(false)} />
        </DialogContent>
      </Dialog>
    </div>
  );
}

// `bypass` lets public pages (e.g. a client share link) render without signing in.
export function AuthGate({ children, bypass = false }: { children: ReactNode; bypass?: boolean }) {
  const { data: me, isLoading } = useMe();

  // Any API call that comes back 401 (e.g. session expired) re-checks sign-in.
  useEffect(() => {
    const onExpired = () => queryClient.invalidateQueries({ queryKey: ME_KEY });
    window.addEventListener("auth:expired", onExpired);
    return () => window.removeEventListener("auth:expired", onExpired);
  }, []);

  if (bypass) return <>{children}</>;
  if (isLoading || !me) return <div className="min-h-screen flex items-center justify-center text-sm text-muted-foreground">Loading…</div>;
  if (!me.user) return <SignIn appName={me.appName} setup={me.setupRequired} />;
  if (me.user.mustChangePassword) {
    return (
      <CenterCard title="Set your password">
        <ChangePasswordForm forced onDone={() => {}} />
        <button className="mt-3 text-xs underline text-muted-foreground" onClick={signOut}>Sign out</button>
      </CenterCard>
    );
  }
  return (
    <>
      <AccountBar me={me} />
      {children}
    </>
  );
}
