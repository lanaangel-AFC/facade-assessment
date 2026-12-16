// Users (admins only): add people, choose which projects each can open, reset
// passwords, make admin, deactivate or delete.
import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Link } from "wouter";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/hooks/use-toast";
import { useMe } from "@/components/AuthGate";
import { ArrowLeft } from "lucide-react";

type U = { id: number; email: string; name: string; role: "admin" | "user"; active: boolean; mustChangePassword: boolean; projectIds: number[]; lastLoginAt: string | null };
type P = { id: number; name: string; address?: string };

const USERS_KEY = ["/api/auth/users"];

function tempPassword() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const a = new Uint32Array(12);
  crypto.getRandomValues(a);
  return Array.from(a, (n) => chars[n % chars.length]).join("");
}

function ProjectPicker({ projects, value, onChange, disabled }: { projects: P[]; value: number[]; onChange: (v: number[]) => void; disabled?: boolean }) {
  const set = new Set(value);
  return (
    <div className="grid sm:grid-cols-2 gap-1.5">
      {projects.map((p) => (
        <label key={p.id} className="flex items-start gap-2 text-sm cursor-pointer">
          <Checkbox
            checked={set.has(p.id)}
            disabled={disabled}
            onCheckedChange={(c) => { const s = new Set(value); if (c === true) s.add(p.id); else s.delete(p.id); onChange(Array.from(s)); }}
          />
          <span>{p.name}{p.address ? <span className="text-muted-foreground"> — {p.address}</span> : null}</span>
        </label>
      ))}
      {projects.length === 0 && <p className="text-sm text-muted-foreground">No projects yet.</p>}
    </div>
  );
}

export default function UsersPage() {
  const { toast } = useToast();
  const { data: me } = useMe();
  const { data: users = [] } = useQuery<U[]>({ queryKey: USERS_KEY, enabled: me?.user?.role === "admin" });
  const { data: projects = [] } = useQuery<P[]>({ queryKey: ["/api/projects"], enabled: me?.user?.role === "admin" });
  const [form, setForm] = useState({ name: "", email: "", password: tempPassword(), role: "user" as "user" | "admin", projectIds: [] as number[] });
  const [created, setCreated] = useState<{ email: string; password: string } | null>(null);

  const refresh = () => queryClient.invalidateQueries({ queryKey: USERS_KEY });
  const onErr = (e: any) => toast({ title: "Not saved", description: e.message, variant: "destructive" });

  const create = useMutation({
    mutationFn: async () => (await apiRequest("POST", "/api/auth/users", form)).json(),
    onSuccess: () => {
      setCreated({ email: form.email.trim().toLowerCase(), password: form.password });
      setForm({ name: "", email: "", password: tempPassword(), role: "user", projectIds: [] });
      refresh();
    },
    onError: onErr,
  });
  const update = useMutation({
    mutationFn: async ({ id, ...body }: any) => (await apiRequest("PATCH", `/api/auth/users/${id}`, body)).json(),
    onSuccess: () => refresh(),
    onError: onErr,
  });
  const remove = useMutation({
    mutationFn: async (id: number) => (await apiRequest("DELETE", `/api/auth/users/${id}`)).json(),
    onSuccess: () => refresh(),
    onError: onErr,
  });

  if (me?.user?.role !== "admin") {
    return <div className="p-6 text-sm">Only an admin can manage users. <Link href="/" className="underline">Back to projects</Link></div>;
  }

  const resetPassword = (u: U) => {
    const pw = tempPassword();
    if (!confirm(`Reset ${u.name || u.email}'s password? They'll be signed out and asked to choose a new one.`)) return;
    update.mutate({ id: u.id, password: pw }, { onSuccess: () => { setCreated({ email: u.email, password: pw }); refresh(); } });
  };

  return (
    <div className="max-w-4xl mx-auto p-4 sm:p-6 space-y-6">
      <div className="flex items-center gap-3">
        <Link href="/"><Button variant="ghost" size="sm"><ArrowLeft className="w-4 h-4 mr-1" /> Projects</Button></Link>
        <h1 className="text-xl font-semibold">Users</h1>
      </div>

      {created && (
        <Card className="p-4 border-green-300 bg-green-50 dark:bg-green-900/20">
          <p className="text-sm font-medium mb-1">Send these sign-in details to the person:</p>
          <p className="text-sm font-mono select-all">Email: {created.email}<br />Temporary password: {created.password}</p>
          <p className="text-xs text-muted-foreground mt-2">They'll be asked to choose their own password the first time they sign in. This password isn't shown again.</p>
          <Button size="sm" variant="ghost" className="mt-2" onClick={() => setCreated(null)}>Done</Button>
        </Card>
      )}

      <Card className="p-4 space-y-3">
        <h2 className="font-semibold">Add a person</h2>
        <div className="grid sm:grid-cols-2 gap-3">
          <div><Label>Name</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} data-testid="input-new-user-name" /></div>
          <div><Label>Email</Label><Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} data-testid="input-new-user-email" /></div>
          <div><Label>Temporary password</Label><Input value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></div>
          <div className="flex items-end">
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <Checkbox checked={form.role === "admin"} onCheckedChange={(c) => setForm({ ...form, role: c === true ? "admin" : "user" })} />
              Admin (sees all projects and manages users)
            </label>
          </div>
        </div>
        {form.role !== "admin" && (
          <div>
            <Label className="mb-2 block">Projects they can open</Label>
            <ProjectPicker projects={projects} value={form.projectIds} onChange={(v) => setForm({ ...form, projectIds: v })} />
          </div>
        )}
        <Button onClick={() => create.mutate()} disabled={create.isPending || !form.email.trim()} data-testid="button-add-user">Add person</Button>
      </Card>

      <div className="space-y-3">
        {users.map((u) => {
          const self = u.id === me.user!.id;
          return (
            <Card key={u.id} className={`p-4 space-y-3 ${u.active ? "" : "opacity-60"}`} data-testid={`card-user-${u.id}`}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{u.name || u.email}</span>
                <span className="text-sm text-muted-foreground">{u.email}</span>
                {u.role === "admin" && <Badge>Admin</Badge>}
                {!u.active && <Badge variant="secondary">Deactivated</Badge>}
                {u.mustChangePassword && <Badge variant="secondary">Temporary password</Badge>}
                <span className="text-xs text-muted-foreground ml-auto">{u.lastLoginAt ? `Last signed in ${new Date(u.lastLoginAt).toLocaleDateString("en-AU")}` : "Not signed in yet"}</span>
              </div>
              {u.role === "admin" ? (
                <p className="text-sm text-muted-foreground">Admins can open every project.</p>
              ) : (
                <div>
                  <Label className="mb-2 block">Projects they can open</Label>
                  <ProjectPicker projects={projects} value={u.projectIds} onChange={(v) => update.mutate({ id: u.id, projectIds: v })} disabled={update.isPending} />
                </div>
              )}
              {!self && (
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="secondary" onClick={() => resetPassword(u)}>Reset password</Button>
                  <Button size="sm" variant="secondary" onClick={() => update.mutate({ id: u.id, role: u.role === "admin" ? "user" : "admin" })}>{u.role === "admin" ? "Remove admin" : "Make admin"}</Button>
                  <Button size="sm" variant="secondary" onClick={() => update.mutate({ id: u.id, active: !u.active })}>{u.active ? "Deactivate" : "Reactivate"}</Button>
                  <Button size="sm" variant="ghost" className="text-red-600" onClick={() => { if (confirm(`Delete ${u.name || u.email}'s account? Their records stay in the projects.`)) remove.mutate(u.id); }}>Delete</Button>
                </div>
              )}
            </Card>
          );
        })}
      </div>
    </div>
  );
}
