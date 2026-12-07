import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Laptop, Mail, Wifi, Printer, Cloud, Phone, LockKeyhole, Monitor, ShieldAlert, UserPlus, Package, Ellipsis, UploadCloud, X } from "lucide-react";
import { getPortalSession, listPortalTicketSchema, submitPortalTicket } from "@/lib/portal/api";
import { useShopToken } from "@/lib/portal/shop-session";
import { Field, Input, Textarea } from "@/components/ui";
import { applyConditions, control } from "@/routes/portal/tickets/new";
import { SUPPORT_CATEGORIES, BUSINESS_IMPACTS, MAX_ATTACHMENTS, MAX_ATTACHMENT_BYTES, ACCEPTED_ATTACHMENT_TYPES, classifyIntake, needsDevice, type SupportCategory, type BusinessImpact, type SmartAttachment } from "@/lib/portal/smart-ticket";

const icons = [Laptop, Mail, Wifi, Printer, Cloud, Phone, LockKeyhole, Monitor, ShieldAlert, UserPlus, Package, Ellipsis];
const selectClass = "h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm";
function encodeFile(file: File): Promise<SmartAttachment> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`Could not read ${file.name}.`));
    reader.onload = () => resolve({ name: file.name, type: file.type, content: String(reader.result).split(",")[1] || "" });
    reader.readAsDataURL(file);
  });
}

export function SmartSupportTicket() {
  const token = useShopToken();
  const client = useQueryClient();
  const navigate = useNavigate();
  const session = useQuery({ queryKey: ["portal-session", token], queryFn: () => getPortalSession({ data: token }), enabled: Boolean(token) });
  const schema = useQuery({ queryKey: ["ticket-schema", token], queryFn: () => listPortalTicketSchema({ data: token }), enabled: Boolean(token) });
  const [category, setCategory] = useState<SupportCategory | "">("");
  const [impact, setImpact] = useState<BusinessImpact | "">("");
  const [callback, setCallback] = useState<string | null>(null);
  const [device, setDevice] = useState("");
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [formId, setFormId] = useState("");
  const [values, setValues] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState("");
  const [saved, setSaved] = useState<number | null>(null);
  const forms = schema.data?.forms ?? [];
  const selected = forms.find(f => f.id === formId) || forms[0];
  const fields = useMemo(() => schema.data?.fields ?? [], [schema.data?.fields]);
  const triage = category && impact ? classifyIntake(category, impact) : null;
  const priority = triage?.priority || "";
  const tickettype = triage?.type || "";
  const effective = { ...values };
  for (const field of fields) {
    if (field.key === "subject") effective[field.id] = subject;
    if (field.key === "description") effective[field.id] = description;
    if (field.key === "priority") effective[field.id] = priority;
    if (field.key === "tickettype") effective[field.id] = tickettype;
  }
  const shown = applyConditions(fields, selected, effective);
  const extras = shown.filter(f => !["subject", "description", "priority", "tickettype"].includes(f.key));
  const send = useMutation({
    mutationFn: async () => {
      if (!category || !impact || !triage) throw new Error("Select an issue category and business impact.");
      return submitPortalTicket({ data: {
        token, subject, body: description, category: triage.category.label, severity: triage.priority,
        formId: selected?.id || "", fields: Object.fromEntries(shown.map(f => [f.id, effective[f.id] || ""])),
        smart: { category, impact, callback: callback ?? session.data?.customer.phone ?? "", device: needsDevice(category) ? device : "", attachments: await Promise.all(files.map(encodeFile)) },
      } });
    },
    onSuccess: result => {
      void client.invalidateQueries({ queryKey: ["portal-session", token] });
      setSaved(result.ticketId);
      if (!result.zendeskId) { setNotice("Your request has been saved. Zendesk synchronization is pending. Please do not submit it again."); return; }
      void navigate({ to: "/production/user-portal/tickets/$ticketId", params: { ticketId: String(result.ticketId) } });
    },
    onError: error => setNotice(error instanceof Error ? error.message : "Could not submit your request."),
  });
  function addFiles(incoming: File[]) {
    const combined = [...files, ...incoming].filter((f, i, all) => all.findIndex(x => x.name === f.name && x.size === f.size && x.lastModified === f.lastModified) === i);
    if (combined.length > MAX_ATTACHMENTS || combined.reduce((sum, f) => sum + f.size, 0) > MAX_ATTACHMENT_BYTES) { setNotice("Attach up to 3 files, 3 MB total."); return; }
    if (combined.some(f => !f.size || !ACCEPTED_ATTACHMENT_TYPES.some(t => t === f.type))) { setNotice("Only PNG, JPEG, WebP and PDF files are accepted."); return; }
    setFiles(combined); setNotice("");
  }
  if (!token || session.isPending || schema.isPending) return <p className="text-sm text-muted">Loading your support form…</p>;
  if (session.isError || !session.data) return <p role="alert" className="text-sm text-bad">Could not load your account. Please sign in again.</p>;
  if (!session.data.access.canTicket) return <p role="alert" className="text-sm text-bad">This account cannot open support tickets.</p>;
  if (schema.isError) return <div role="alert" className="grid gap-3 text-sm"><p>Could not load the support form.</p><button type="button" onClick={() => void schema.refetch()} className="underline">Retry</button></div>;
  if (saved !== null) return <section className="grid gap-4 rounded-2xl border border-line bg-surface p-6" aria-live="polite"><h1 className="text-2xl font-medium">Request received</h1><p>Reference: {saved}</p>{notice && <p>{notice}</p>}<Link to="/production/user-portal/tickets" className="underline">Back to my tickets</Link></section>;
  const customer = session.data.customer;
  return <form className="mx-auto grid w-full max-w-4xl gap-6" onSubmit={event => { event.preventDefault(); setNotice(""); if (!category || !impact) { setNotice("Select an issue category and business impact."); return; } send.mutate(); }}>
    <header><h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">How can we help you?</h1><p className="mt-1 text-sm text-muted">Submit a support request and our IT team will assist you.</p></header>
    <fieldset disabled={send.isPending} className="grid gap-6 disabled:opacity-70">
      <section className="grid gap-3 rounded-2xl border border-line bg-surface p-4 sm:p-5">
        <h2 className="font-medium">Your information</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Full name"><Input value={customer.name || customer.email} readOnly /></Field>
          <Field label="Work email"><Input value={customer.email} readOnly /></Field>
          <Field label="Company / Facility"><Input value={session.data.organization || session.data.business || "Not assigned to a facility"} readOnly /></Field>
          <Field label="Callback number"><Input type="tel" value={callback ?? customer.phone} onChange={e => setCallback(e.target.value)} maxLength={60} /></Field>
        </div>
      </section>
      <fieldset className="grid gap-3"><legend className="mb-3 font-medium">What do you need help with? *</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
          {SUPPORT_CATEGORIES.map((item, index) => { const Icon = icons[index]; return <label key={item.id} className={`relative flex min-h-24 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border p-3 text-center text-sm transition-colors focus-within:ring-2 focus-within:ring-blue-500 ${category === item.id ? "border-blue-500 bg-blue-500/10 text-blue-600" : "border-line bg-surface hover:border-blue-400"}`}><input type="radio" name="support-category" value={item.id} checked={category === item.id} required className="sr-only" onChange={() => { setCategory(item.id); setDevice(""); }} /><Icon className="size-6" aria-hidden="true"/><span>{item.label}</span></label>; })}
        </div>
      </fieldset>
      <section className="grid gap-3 rounded-2xl border border-line bg-surface p-4 sm:p-5">
        <h2 className="font-medium">Tell us what happened</h2>
        {needsDevice(category) && <Field label="Device name or asset tag (if known)"><Input value={device} onChange={e => setDevice(e.target.value)} maxLength={120} placeholder="Computer name or MTS sticker number" /></Field>}
        <Field label="Brief summary of the issue *"><Input value={subject} onChange={e => setSubject(e.target.value)} required maxLength={180} placeholder="Example: Unable to open Outlook" /></Field>
        <Field label="Please describe the problem *"><Textarea value={description} onChange={e => setDescription(e.target.value)} required maxLength={4000} placeholder="Tell us what happened and any error messages you received." /></Field>
      </section>
      <fieldset className="grid gap-2"><legend className="mb-3 font-medium">How is this affecting your work? *</legend>
        {BUSINESS_IMPACTS.map(item => <label key={item.id} className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 text-sm ${impact === item.id ? "border-blue-500 bg-blue-500/10" : "border-line bg-surface"}`}><input type="radio" name="impact" required checked={impact === item.id} onChange={() => setImpact(item.id)} value={item.id} /><span>{item.label}</span></label>)}
        <p className="text-xs text-muted">Our team uses this information to prioritize your request.</p>
      </fieldset>
      {(forms.length > 1 || extras.length > 0 || schema.data?.warning) && <section className="grid gap-3 rounded-2xl border border-line bg-surface p-4 sm:p-5"><h2 className="font-medium">Additional support details</h2>
        {schema.data?.warning && <p className="text-xs text-muted">The support catalog may be temporarily out of date.</p>}
        {forms.length > 1 && <Field label="Support form"><select className={selectClass} value={selected?.id || ""} onChange={e => { setFormId(e.target.value); setValues({}); }}>{forms.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}</select></Field>}
        {extras.map(field => <Field key={`${selected?.id || ""}:${field.id}`} label={field.type === "checkbox" ? "" : field.title} hint={field.description || undefined}>{control(field, values[field.id] || "", next => setValues(old => ({ ...old, [field.id]: next })))}</Field>)}
      </section>}
      <section className="grid gap-3"><h2 className="font-medium">Attachments (optional)</h2>
        <label className="grid cursor-pointer justify-items-center gap-2 rounded-xl border border-dashed border-line bg-surface p-6 text-center focus-within:ring-2 focus-within:ring-blue-500" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); addFiles(Array.from(e.dataTransfer.files)); }}><UploadCloud className="size-7 text-muted"/><span className="text-sm font-medium">Attach a screenshot or photo</span><span className="text-xs text-muted">PNG, JPEG, WebP or PDF · up to 3 files, 3 MB total</span><input type="file" className="sr-only" multiple accept={ACCEPTED_ATTACHMENT_TYPES.join(",")} onChange={e => { addFiles(Array.from(e.target.files || [])); e.target.value = ""; }} /></label>
        {files.map((file, index) => <div key={`${file.name}-${file.lastModified}`} className="flex items-center justify-between gap-3 rounded-xl border border-line p-2 text-sm"><span className="min-w-0 truncate">{file.name}</span><button type="button" aria-label={`Remove ${file.name}`} onClick={() => setFiles(old => old.filter((_, i) => i !== index))}><X className="size-4"/></button></div>)}
        <p className="text-xs text-muted">Please do not include passwords or confidential patient information.</p>
      </section>
      {notice && <p role="alert" className="text-sm text-bad">{notice}</p>}
      <button type="submit" className="h-12 rounded-xl bg-ink text-sm font-medium text-white disabled:opacity-50" disabled={send.isPending}>{send.isPending ? "Submitting…" : "Submit support request"}</button>
    </fieldset>
  </form>;
}
