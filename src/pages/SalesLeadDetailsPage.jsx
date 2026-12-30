import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, CalendarDays, CheckCircle2, Mail, Phone, Save, UserRound } from "lucide-react";
import Breadcrumbs from "../components/Breadcrumbs";
import PageContainer from "../components/PageContainer";
import { createId } from "../utils/idHelpers";

const STATUS_OPTIONS = [["new", "New"], ["contacted", "Contacted"], ["qualified", "Qualified"], ["proposal", "Proposal / Takeoff"], ["won", "Won"], ["lost", "Lost"]];
const TYPE_OPTIONS = [["print-takeoff", "Print / Takeoff"], ["quote", "Quote"], ["project", "Project"], ["general", "General inquiry"]];
const LEAD_SIZE_OPTIONS = [["unknown", "Not sized yet"], ["small", "Small"], ["medium", "Medium"], ["large", "Large"], ["strategic", "Strategic / high value"]];
const RATING_OPTIONS = [["hot", "Hot"], ["warm", "Warm"], ["cold", "Cold"], ["unqualified", "Unqualified"]];
const ACTIVITY_OPTIONS = [["note", "Note"], ["call", "Phone call"], ["email", "Email"], ["meeting", "Meeting"], ["task", "Task"]];
const SOURCES = ["Walk-in / phone", "Referral", "Website", "Existing customer", "Jobsite", "Other"];
const EMPTY_FORM = { companyName: "", contactName: "", phone: "", email: "", leadType: "print-takeoff", leadSize: "unknown", leadRating: "warm", jobType: "", estimatedValue: "", decisionMaker: "", need: "", budget: "", timeline: "", nextAction: "", lastContactAt: "", source: "Walk-in / phone", status: "new", takenByName: "", ownerName: "", nextFollowUp: "", notes: "", activityType: "note", activityNote: "" };

function getPersonName(person) {
  return String(person?.displayName || person?.name || person?.driverName || person?.email || "").trim();
}

function formatPhone(value) {
  const digits = String(value || "").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "").slice(0, 10);
  if (!digits) return "";
  if (digits.length <= 3) return `(${digits}`;
  if (digits.length <= 6) return `(${digits.slice(0, 3)}) ${digits.slice(3)}`;
  return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
}

function labelFor(options, value) {
  return options.find(([optionValue]) => optionValue === value)?.[1] || value;
}

function formatActivityDate(value) {
  const date = new Date(value || 0);
  return Number.isNaN(date.getTime()) ? "" : new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(date);
}

function formatDate(value) {
  if (!value) return "No follow-up set";
  const date = new Date(`${value}T12:00:00`);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(date);
}

function Field({ label, children, className = "" }) {
  return <label className={`block ${className}`}><span className="mb-1.5 block text-[10px] font-black uppercase tracking-[0.14em] text-slate-500">{label}</span>{children}</label>;
}

const inputClass = "w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-900 outline-none transition focus:border-blue-400 focus:ring-4 focus:ring-blue-50";

export default function SalesLeadDetailsPage({ lead, users = [], currentUser = null, onSaveLead, onBack, isNew = false }) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");

  const people = useMemo(() => [...new Set([currentUser, ...users].map(getPersonName).filter(Boolean))].sort((a, b) => a.localeCompare(b)), [currentUser, users]);

  useEffect(() => {
    if (!lead) {
      if (isNew) {
        setForm({ ...EMPTY_FORM, takenByName: getPersonName(currentUser), ownerName: getPersonName(currentUser) });
        setError("");
      }
      return;
    }
    setForm({ ...EMPTY_FORM, ...lead, takenByName: lead.createdByName || getPersonName(currentUser), phone: formatPhone(lead.phone), activityType: "note", activityNote: "" });
    setError("");
  }, [currentUser, isNew, lead]);

  function update(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  async function submit(event) {
    event.preventDefault();
    if (!lead && !isNew) return;
    setIsSaving(true);
    setError("");
    const now = new Date().toISOString();
    const actorName = getPersonName(currentUser) || "Sales team";
    const takenByName = form.takenByName || lead.createdByName || actorName;
    const takenByUser = users.find((person) => getPersonName(person) === takenByName);
    const activityNote = String(form.activityNote || "").trim();
    const savedForm = { ...form };
    delete savedForm.activityType;
    delete savedForm.activityNote;
    const previousActivities = Array.isArray(lead?.activityHistory) ? lead.activityHistory : [];
    try {
      await onSaveLead({
        ...(lead || {}),
        ...savedForm,
        id: lead?.id || createId(),
        companyName: String(form.companyName || "").trim(),
        contactName: String(form.contactName || "").trim(),
        phone: formatPhone(form.phone),
        createdByName: takenByName,
        createdById: lead?.createdById || takenByUser?.id || takenByUser?.uid || (takenByName === actorName ? currentUser?.id || currentUser?.uid || "" : ""),
        ownerName: form.ownerName || takenByName,
        assignmentHistory: Array.isArray(lead?.assignmentHistory) ? lead.assignmentHistory : [],
        activityHistory: activityNote ? [...previousActivities, { id: createId(), type: form.activityType || "note", note: activityNote, by: actorName, at: now }] : previousActivities,
        createdAt: lead?.createdAt || now,
      });
      onBack?.();
    } catch (saveError) {
      setError(saveError?.message || "The lead details could not be saved.");
    } finally {
      setIsSaving(false);
    }
  }

  if (!lead && !isNew) return null;
  const displayLead = lead || { ...EMPTY_FORM, ...form };
  const activityHistory = Array.isArray(displayLead.activityHistory) ? displayLead.activityHistory : [];

  return <PageContainer>
    <Breadcrumbs items={[{ label: "Sales", onClick: () => onBack?.() }, { label: "Leads", onClick: () => onBack?.() }, { label: displayLead.companyName || displayLead.contactName || (isNew ? "New lead" : "Lead details") }]} />
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div><button type="button" onClick={onBack} className="mb-4 inline-flex items-center gap-2 text-sm font-black text-slate-500 hover:text-blue-700"><ArrowLeft className="h-4 w-4" /> Back to leads</button><p className="text-xs font-black uppercase tracking-[0.2em] text-blue-700">Lead workspace</p><h1 className="mt-2 text-3xl font-black tracking-tight text-slate-950 sm:text-4xl">{displayLead.companyName || displayLead.contactName || (isNew ? "New lead" : "Lead details")}</h1><p className="mt-2 max-w-2xl text-base font-semibold leading-6 text-slate-500">Keep the customer, qualification, follow-up, and activity history together in one working record.</p></div>
      <div className="rounded-2xl border border-blue-100 bg-blue-50/70 p-4 sm:min-w-64"><p className="text-[10px] font-black uppercase tracking-[0.14em] text-blue-700">Current owner</p><p className="mt-1 text-lg font-black text-slate-950">{form.ownerName || "Unassigned"}</p><p className="mt-2 text-xs font-semibold text-slate-600">Taken by {form.takenByName || "Sales team"}</p><p className="mt-1 text-xs font-semibold text-slate-600">Use the lead list’s “Send lead to” action for a guided handoff.</p></div>
    </div>

    <form onSubmit={submit} className="mt-7 grid gap-6 lg:grid-cols-[1.25fr_0.75fr]">
      <div className="space-y-6">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"><h2 className="text-lg font-black text-slate-950">Lead details</h2><p className="mt-1 text-sm font-semibold text-slate-500">Capture the information a salesperson or estimator needs to move this forward.</p><div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Company / project"><input value={form.companyName} onChange={(event) => update("companyName", event.target.value)} className={inputClass} /></Field><Field label="Contact name"><input value={form.contactName} onChange={(event) => update("contactName", event.target.value)} className={inputClass} /></Field><Field label="Phone"><input value={form.phone} onChange={(event) => update("phone", formatPhone(event.target.value))} className={inputClass} type="tel" inputMode="tel" placeholder="(208) 284-6163" /></Field><Field label="Email"><input value={form.email} onChange={(event) => update("email", event.target.value)} className={inputClass} type="email" /></Field><Field label="Lead type"><select value={form.leadType} onChange={(event) => update("leadType", event.target.value)} className={inputClass}>{TYPE_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field><Field label="Lead size"><select value={form.leadSize} onChange={(event) => update("leadSize", event.target.value)} className={inputClass}>{LEAD_SIZE_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field><Field label="Lead rating"><select value={form.leadRating} onChange={(event) => update("leadRating", event.target.value)} className={inputClass}>{RATING_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field><Field label="Pipeline status"><select value={form.status} onChange={(event) => update("status", event.target.value)} className={inputClass}>{STATUS_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field><Field label="Source"><select value={form.source} onChange={(event) => update("source", event.target.value)} className={inputClass}>{SOURCES.map((value) => <option key={value}>{value}</option>)}</select></Field><Field label="Job / project type"><input value={form.jobType} onChange={(event) => update("jobType", event.target.value)} className={inputClass} placeholder="New build, remodel, multifamily..." /></Field><Field label="Estimated project value"><input value={form.estimatedValue} onChange={(event) => update("estimatedValue", event.target.value)} className={inputClass} placeholder="$25,000 or 12,000 sq ft" /></Field><Field label="Decision maker"><input value={form.decisionMaker} onChange={(event) => update("decisionMaker", event.target.value)} className={inputClass} placeholder="Name / role" /></Field><Field label="Customer need / scope" className="sm:col-span-2"><textarea value={form.need} onChange={(event) => update("need", event.target.value)} className={`${inputClass} min-h-24 resize-y`} placeholder="What are they trying to solve? What materials, plans, or takeoff do they need?" /></Field><Field label="Budget"><input value={form.budget} onChange={(event) => update("budget", event.target.value)} className={inputClass} placeholder="Known, range, or not discussed" /></Field><Field label="Buying timeline"><input value={form.timeline} onChange={(event) => update("timeline", event.target.value)} className={inputClass} placeholder="This month, Q2, unknown..." /></Field>
        </div></section>
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"><h2 className="text-lg font-black text-slate-950">Next step</h2><div className="mt-4 grid gap-4 sm:grid-cols-2"><Field label="Next action"><input value={form.nextAction} onChange={(event) => update("nextAction", event.target.value)} className={inputClass} placeholder="Call for plans, send quote, schedule visit..." /></Field><Field label="Next follow-up"><input value={form.nextFollowUp} onChange={(event) => update("nextFollowUp", event.target.value)} className={inputClass} type="date" /></Field><Field label="Last contact"><input value={form.lastContactAt} onChange={(event) => update("lastContactAt", event.target.value)} className={inputClass} type="date" /></Field><Field label="Taken by"><select value={form.takenByName} onChange={(event) => update("takenByName", event.target.value)} className={inputClass}><option value="">Select salesperson...</option>{people.map((person) => <option key={person} value={person}>{person}</option>)}</select></Field><Field label="Notes" className="sm:col-span-2"><textarea value={form.notes} onChange={(event) => update("notes", event.target.value)} className={`${inputClass} min-h-24 resize-y`} placeholder="General context that should stay with this lead..." /></Field></div></section>
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"><h2 className="text-lg font-black text-slate-950">Log an activity</h2><div className="mt-4 grid gap-4 sm:grid-cols-[180px_1fr]"><Field label="Activity type"><select value={form.activityType} onChange={(event) => update("activityType", event.target.value)} className={inputClass}>{ACTIVITY_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field><Field label="What happened"><textarea value={form.activityNote} onChange={(event) => update("activityNote", event.target.value)} className={`${inputClass} min-h-24 resize-y`} placeholder="Log a call, email, meeting, task, or important note..." /></Field></div></section>
      </div>
      <aside className="space-y-4"><div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><h2 className="text-sm font-black text-slate-950">Lead snapshot</h2><div className="mt-4 space-y-3 text-sm font-semibold text-slate-600"><p className="flex items-center gap-2"><UserRound className="h-4 w-4 text-blue-700" />{form.ownerName || "Unassigned"}</p><p className="flex items-center gap-2"><CalendarDays className="h-4 w-4 text-violet-700" />{formatDate(form.nextFollowUp)}</p>{form.phone ? <a href={`tel:${String(form.phone).replace(/\D/g, "")}`} className="flex items-center gap-2 hover:text-blue-700"><Phone className="h-4 w-4" />{form.phone}</a> : null}{form.email ? <a href={`mailto:${form.email}`} className="flex items-center gap-2 hover:text-blue-700"><Mail className="h-4 w-4" />{form.email}</a> : null}</div></div><div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><h2 className="text-sm font-black text-slate-950">Activity timeline</h2>{activityHistory.length ? <div className="mt-4 space-y-4">{[...activityHistory].reverse().slice(0, 12).map((activity) => <div key={activity.id || `${activity.at}-${activity.note}`} className="border-l-2 border-blue-200 pl-3"><p className="text-xs font-black text-slate-800">{labelFor(ACTIVITY_OPTIONS, activity.type)} · {activity.by || "Sales team"}</p><p className="mt-0.5 text-[11px] font-semibold text-slate-500">{formatActivityDate(activity.at)}</p><p className="mt-1 text-sm font-semibold text-slate-700">{activity.note}</p></div>)}</div> : <p className="mt-3 text-sm font-semibold text-slate-500">No activity logged yet.</p>}</div></aside>
      {error ? <p className="rounded-xl bg-red-50 px-3 py-2 text-sm font-bold text-red-700 lg:col-span-2">{error}</p> : null}<div className="flex flex-wrap justify-end gap-3 lg:col-span-2"><button type="button" onClick={onBack} className="rounded-xl border border-slate-200 px-4 py-3 text-sm font-black text-slate-700">Back to leads</button><button type="submit" disabled={isSaving} className="inline-flex items-center gap-2 rounded-xl bg-slate-950 px-5 py-3 text-sm font-black text-white disabled:opacity-50"><Save className="h-4 w-4" />{isSaving ? "Saving..." : "Save lead details"}</button></div>
    </form>
  </PageContainer>;
}
