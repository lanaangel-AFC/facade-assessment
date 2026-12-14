import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { DictationButton } from "@/components/DictationButton";
import { FileText, Loader2, Trash2, Upload, Download, Check } from "lucide-react";

const API_BASE = "__PORT_5000__".startsWith("__") ? "" : "__PORT_5000__";

interface DrawingDoc {
  id: number;
  originalName: string;
  title: string | null;
  systemId: number | null;
  designCommentary: string | null;
  extractionStatus: string | null;
}

/** Commentary box that saves itself shortly after typing stops. */
function CommentaryInput({ doc }: { doc: DrawingDoc }) {
  const [value, setValue] = useState(doc.designCommentary || "");
  const [saved, setSaved] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const last = useRef(doc.designCommentary || "");

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const schedule = (next: string) => {
    setValue(next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      if (next === last.current) return;
      const res = await fetch(`${API_BASE}/api/project-documents/${doc.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ designCommentary: next }),
      });
      if (res.ok) {
        last.current = next;
        setSaved(true);
        setTimeout(() => setSaved(false), 1500);
      }
    }, 700);
  };

  return (
    <div className="space-y-1">
      <div className="flex items-center gap-2">
        <Label className="text-xs">Design commentary</Label>
        <DictationButton onTranscript={(t) => schedule(value + (value ? " " : "") + t)} />
        {saved && <Check className="w-3.5 h-3.5 text-emerald-600" />}
      </div>
      <Textarea
        rows={2}
        value={value}
        onChange={(e) => schedule(e.target.value)}
        placeholder="What the drawing shows and its implications, e.g. no head flashing detailed above windows."
      />
    </div>
  );
}

/**
 * Drawings uploaded against a single facade system. They are stored as Project
 * Data documents (type "Drawing", linked to this system) so they also appear in
 * the Project Data list and the report references. The AI reads each drawing
 * and its commentary when generating this system's description.
 */
export function SystemDrawingsCard({ projectId, systemId }: { projectId: number; systemId?: number }) {
  const { toast } = useToast();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [commentary, setCommentary] = useState("");
  const [uploading, setUploading] = useState(false);

  const docsKey = [`/api/projects/${projectId}/documents`];
  const { data: docs = [] } = useQuery<DrawingDoc[]>({ queryKey: docsKey, enabled: !!systemId });
  const drawings = docs.filter((d) => systemId != null && d.systemId === systemId);

  const upload = async () => {
    if (!file || !systemId) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("title", file.name.replace(/\.[^.]+$/, ""));
      fd.append("documentType", "Drawing");
      fd.append("systemId", String(systemId));
      fd.append("reviewForSystems", "1");
      if (commentary.trim()) fd.append("designCommentary", commentary.trim());
      const res = await fetch(`${API_BASE}/api/projects/${projectId}/documents`, { method: "POST", body: fd });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || "Upload failed");
      }
      setFile(null);
      setCommentary("");
      if (fileRef.current) fileRef.current.value = "";
      queryClient.invalidateQueries({ queryKey: docsKey });
      toast({ title: "Drawing added" });
    } catch (e: any) {
      toast({ title: "Upload failed", description: e.message, variant: "destructive" });
    } finally {
      setUploading(false);
    }
  };

  const remove = async (d: DrawingDoc) => {
    if (!confirm(`Delete "${d.title || d.originalName}"? It will also be removed from Project Data.`)) return;
    await fetch(`${API_BASE}/api/project-documents/${d.id}`, { method: "DELETE" });
    queryClient.invalidateQueries({ queryKey: docsKey });
  };

  return (
    <Card className="p-4 space-y-3">
      <div>
        <h3 className="text-sm font-medium">Drawings</h3>
        <p className="text-xs text-muted-foreground mt-0.5">
          Upload drawings of this system with a short note on what the design implies. The AI reads them when generating the description. They are also listed in Project Data and the report references.
        </p>
      </div>

      {!systemId ? (
        <p className="text-xs text-muted-foreground">Save the system first to add drawings.</p>
      ) : (
        <>
          {drawings.map((d) => (
            <div key={d.id} className="rounded-md border p-3 space-y-2">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-muted-foreground shrink-0" />
                <span className="text-sm flex-1 truncate" title={d.originalName}>{d.title || d.originalName}</span>
                {(d.extractionStatus === "pending" || d.extractionStatus === "processing") && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-muted-foreground" />
                )}
                <a href={`${API_BASE}/api/project-documents/${d.id}/file`} target="_blank" rel="noopener noreferrer">
                  <Button type="button" size="icon" variant="ghost" className="h-7 w-7"><Download className="w-4 h-4" /></Button>
                </a>
                <Button type="button" size="icon" variant="ghost" className="h-7 w-7 text-destructive hover:text-destructive" onClick={() => remove(d)}>
                  <Trash2 className="w-4 h-4" />
                </Button>
              </div>
              <CommentaryInput doc={d} />
            </div>
          ))}

          <div className="rounded-md border border-dashed p-3 space-y-2">
            <Input
              ref={fileRef}
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
            />
            <div className="flex items-center gap-2">
              <Label className="text-xs">Design commentary</Label>
              <DictationButton onTranscript={(t) => setCommentary((p) => p + (p ? " " : "") + t)} />
            </div>
            <Textarea
              rows={2}
              value={commentary}
              onChange={(e) => setCommentary(e.target.value)}
              placeholder="e.g. Section shows sealed (face-sealed) joints with no secondary drainage; brackets are galvanised steel."
            />
            <Button type="button" size="sm" variant="outline" onClick={upload} disabled={!file || uploading}>
              {uploading ? <><Loader2 className="w-4 h-4 mr-1 animate-spin" /> Uploading…</> : <><Upload className="w-4 h-4 mr-1" /> Add drawing</>}
            </Button>
          </div>
        </>
      )}
    </Card>
  );
}
