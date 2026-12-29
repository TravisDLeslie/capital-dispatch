import { useMemo, useState } from "react";
import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Filter,
  Mail,
  MessageSquareText,
  Phone,
  Plus,
  Search,
  Send,
  UserRound,
  UsersRound,
  X,
} from "lucide-react";
import Breadcrumbs from "../components/Breadcrumbs";
import PageContainer from "../components/PageContainer";
import { createId } from "../utils/idHelpers";

const STATUS_OPTIONS = [
  ["new", "New"],
  ["contacted", "Contacted"],
  ["qualified", "Qualified"],
  ["proposal", "Proposal / Takeoff"],
  ["won", "Won"],
  ["lost", "Lost"],
];
const TYPE_OPTIONS = [
  ["print-takeoff", "Print / Takeoff"],
  ["quote", "Quote"],
  ["project", "Project"],
  ["general", "General inquiry"],
];
const LEAD_SIZE_OPTIONS = [
  ["unknown", "Not sized yet"],
  ["small", "Small"],
  ["medium", "Medium"],
  ["large", "Large"],
  ["strategic", "Strategic / high value"],
];
const RATING_OPTIONS = [
  ["hot", "Hot"],
  ["warm", "Warm"],
  ["cold", "Cold"],
  ["unqualified", "Unqualified"],
];
const ACTIVITY_OPTIONS = [
  ["note", "Note"],
  ["call", "Phone call"],
  ["email", "Email"],
  ["meeting", "Meeting"],
  ["task", "Task"],
];

const EMPTY_FORM = {
  companyName: "",
  contactName: "",
  phone: "",
  email: "",
  leadType: "print-takeoff",
  leadSize: "unknown",
  leadRating: "warm",
  jobType: "",
  estimatedValue: "",
  decisionMaker: "",
  need: "",
  budget: "",
  timeline: "",
  nextAction: "",
  lastContactAt: "",
  source: "Walk-in / phone",
  status: "new",
  takenByName: "",
  ownerName: "",
  nextFollowUp: "",
  notes: "",
  activityType: "note",
  activityNote: "",
};

function labelFor(options, value) {
  return options.find(([optionValue]) => optionValue === value)?.[1] || value;
}

function formatDate(value) {
  if (!value) return "No follow-up set";
  const date = new Date(`${value}T12:00:00`);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(date);
}

function formatActivityDate(value) {
  const date = new Date(value || 0);
  return Number.isNaN(date.getTime())
    ? ""
    : new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(date);
}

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

function statusClasses(status) {
  return {
    new: "bg-blue-50 text-blue-800 ring-blue-200",
    contacted: "bg-violet-50 text-violet-800 ring-violet-200",
    qualified: "bg-amber-50 text-amber-800 ring-amber-200",
    proposal: "bg-orange-50 text-orange-800 ring-orange-200",
    won: "bg-emerald-50 text-emerald-800 ring-emerald-200",
    lost: "bg-slate-100 text-slate-600 ring-slate-200",
  }[status] || "bg-slate-100 text-slate-700 ring-slate-200";
}

function Field({ label, children, className = "" }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1.5 block text-[10px] font-black uppercase tracking-[0.14em] text-slate-500">{label}</span>
      {children}
    </label>
  );
}

const inputClass = "w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-900 outline-none transition focus:border-blue-400 focus:ring-4 focus:ring-blue-50";

export default function SalesLeadsPage({
  leads = [],
  users = [],
  currentUser = null,
  onSaveLead,
  onPageChange,
}) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("open");
  const [ownerFilter, setOwnerFilter] = useState("all");
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingLead, setEditingLead] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const [handoffLead, setHandoffLead] = useState(null);
  const [handoffForm, setHandoffForm] = useState({
    nextOwner: "",
    leadSize: "unknown",
    followUp: "",
    info: "",
  });
  const [isHandoffSaving, setIsHandoffSaving] = useState(false);
  const [handoffError, setHandoffError] = useState("");
  const [isDetailsOpen, setIsDetailsOpen] = useState(false);
  const [detailsLead, setDetailsLead] = useState(null);
  const [detailsForm, setDetailsForm] = useState(EMPTY_FORM);
  const [isDetailsSaving, setIsDetailsSaving] = useState(false);
  const [detailsError, setDetailsError] = useState("");

  const people = useMemo(() => {
    const names = [currentUser, ...users]
      .map(getPersonName)
      .filter(Boolean);
    return [...new Set(names)].sort((a, b) => a.localeCompare(b));
  }, [currentUser, users]);

  const safeLeads = useMemo(
    () => (Array.isArray(leads) ? leads : []),
    [leads],
  );
  const filteredLeads = useMemo(() => {
    const query = search.trim().toLowerCase();
    return safeLeads.filter((lead) => {
      const matchesSearch = !query || [
        lead.companyName,
        lead.contactName,
        lead.phone,
        lead.email,
        lead.ownerName,
        lead.notes,
      ].some((value) => String(value || "").toLowerCase().includes(query));
      const matchesStatus = statusFilter === "all" ||
        (statusFilter === "open" ? !["won", "lost"].includes(lead.status) : lead.status === statusFilter);
      const matchesOwner = ownerFilter === "all" || (lead.ownerName || "Unassigned") === ownerFilter;
      return matchesSearch && matchesStatus && matchesOwner;
    });
  }, [safeLeads, search, statusFilter, ownerFilter]);

  const openCount = safeLeads.filter((lead) => !["won", "lost"].includes(lead.status)).length;
  const takeoffCount = safeLeads.filter((lead) => lead.leadType === "print-takeoff" && !["won", "lost"].includes(lead.status)).length;
  const followUpCount = safeLeads.filter((lead) => lead.nextFollowUp && lead.nextFollowUp <= new Date().toISOString().slice(0, 10) && !["won", "lost"].includes(lead.status)).length;
  const wonCount = safeLeads.filter((lead) => lead.status === "won").length;

  function openNewLead() {
    setEditingLead(null);
    const actorName = getPersonName(currentUser);
    setForm({ ...EMPTY_FORM, takenByName: actorName, ownerName: actorName });
    setError("");
    setIsFormOpen(true);
  }

  function openEditLead(lead) {
    setDetailsLead(lead);
    setDetailsForm({
      ...EMPTY_FORM,
      ...lead,
      takenByName: lead.createdByName || getPersonName(currentUser),
      phone: formatPhone(lead.phone),
      activityType: "note",
      activityNote: "",
    });
    setDetailsError("");
    setIsDetailsOpen(true);
  }

  function updateForm(field, value) {
    setForm((currentForm) => ({ ...currentForm, [field]: value }));
  }

  function updateDetails(field, value) {
    setDetailsForm((currentForm) => ({ ...currentForm, [field]: value }));
  }

  async function submitLead(event) {
    event.preventDefault();
    if (!form.companyName.trim() && !form.contactName.trim()) {
      setError("Add a company or contact name before saving the lead.");
      return;
    }
    setIsSaving(true);
    setError("");
    const now = new Date().toISOString();
    const actorName = getPersonName(currentUser) || "Sales team";
    const takenByName = form.takenByName || actorName;
    const takenByUser = users.find((person) => getPersonName(person) === takenByName);
    const activityNote = String(form.activityNote || "").trim();
    const savedForm = { ...form };
    delete savedForm.activityType;
    delete savedForm.activityNote;
    const previousActivities = Array.isArray(editingLead?.activityHistory) ? editingLead.activityHistory : [];
    const lead = {
      ...(editingLead || {}),
      ...savedForm,
      id: editingLead?.id || createId(),
      companyName: form.companyName.trim(),
      contactName: form.contactName.trim(),
      phone: formatPhone(form.phone),
      createdByName: takenByName,
      createdById: editingLead?.createdById || takenByUser?.id || takenByUser?.uid || (takenByName === actorName ? currentUser?.id || currentUser?.uid || "" : ""),
      assignmentHistory: Array.isArray(editingLead?.assignmentHistory) ? editingLead.assignmentHistory : [],
      activityHistory: activityNote
        ? [...previousActivities, { id: createId(), type: form.activityType || "note", note: activityNote, by: actorName, at: now }]
        : previousActivities,
      createdAt: editingLead?.createdAt || now,
    };
    try {
      await onSaveLead(lead);
      setIsFormOpen(false);
    } catch (saveError) {
      setError(saveError?.message || "The lead could not be saved.");
    } finally {
      setIsSaving(false);
    }
  }

  async function submitLeadDetails(event) {
    event.preventDefault();
    if (!detailsLead) return;
    setIsDetailsSaving(true);
    setDetailsError("");
    const now = new Date().toISOString();
    const actorName = getPersonName(currentUser) || "Sales team";
    const takenByName = detailsForm.takenByName || detailsLead.createdByName || actorName;
    const takenByUser = users.find((person) => getPersonName(person) === takenByName);
    const activityNote = String(detailsForm.activityNote || "").trim();
    const savedDetails = { ...detailsForm };
    delete savedDetails.activityType;
    delete savedDetails.activityNote;
    const previousActivities = Array.isArray(detailsLead.activityHistory) ? detailsLead.activityHistory : [];
    try {
      await onSaveLead({
        ...detailsLead,
        ...savedDetails,
        id: detailsLead.id,
        companyName: String(detailsForm.companyName || "").trim(),
        contactName: String(detailsForm.contactName || "").trim(),
        phone: formatPhone(detailsForm.phone),
        createdByName: takenByName,
        createdById: detailsLead.createdById || takenByUser?.id || takenByUser?.uid || (takenByName === actorName ? currentUser?.id || currentUser?.uid || "" : ""),
        activityHistory: activityNote
          ? [...previousActivities, { id: createId(), type: detailsForm.activityType || "note", note: activityNote, by: actorName, at: now }]
          : previousActivities,
      });
      setIsDetailsOpen(false);
      setDetailsLead(null);
    } catch (saveError) {
      setDetailsError(saveError?.message || "The lead details could not be saved.");
    } finally {
      setIsDetailsSaving(false);
    }
  }

  function openHandoff(lead, nextOwner) {
    if (!nextOwner || nextOwner === lead.ownerName) return;
    setHandoffLead(lead);
    setHandoffForm({
      nextOwner,
      leadSize: lead.leadSize || "unknown",
      followUp: lead.nextFollowUp || "",
      info: lead.handoffNotes || lead.notes || "",
    });
    setHandoffError("");
  }

  function updateHandoff(field, value) {
    setHandoffForm((currentForm) => ({ ...currentForm, [field]: value }));
  }

  async function submitHandoff(event) {
    event.preventDefault();
    if (!handoffLead || !handoffForm.nextOwner) return;
    setIsHandoffSaving(true);
    setHandoffError("");
    const actorName = getPersonName(currentUser) || "Sales team";
    const history = Array.isArray(handoffLead.assignmentHistory) ? handoffLead.assignmentHistory : [];
    const handoffInfo = handoffForm.info.trim();
    try {
      await onSaveLead({
        ...handoffLead,
        ownerName: handoffForm.nextOwner,
        leadSize: handoffForm.leadSize,
        nextFollowUp: handoffForm.followUp,
        handoffNotes: handoffInfo,
        assignmentHistory: [
          ...history,
          {
            from: handoffLead.ownerName || "Unassigned",
            to: handoffForm.nextOwner,
            by: actorName,
            leadSize: handoffForm.leadSize,
            followUp: handoffForm.followUp,
            info: handoffInfo,
            at: new Date().toISOString(),
          },
        ],
      });
      setHandoffLead(null);
    } catch (saveError) {
      setHandoffError(saveError?.message || "The lead could not be sent.");
    } finally {
      setIsHandoffSaving(false);
    }
  }

  return (
    <PageContainer>
      <Breadcrumbs items={[{ label: "Sales", onClick: () => onPageChange?.("sales") }, { label: "Leads" }]} />
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-black uppercase tracking-[0.2em] text-[#FC2C38]">Sales CRM</p>
          <h1 className="mt-2 text-3xl font-black tracking-tight text-slate-950 sm:text-4xl">Leads</h1>
          <p className="mt-2 max-w-2xl text-base font-semibold leading-6 text-slate-500">Capture every opportunity, assign the next owner, and keep print/takeoff work moving from first contact to quote.</p>
        </div>
        <button type="button" onClick={openNewLead} className="inline-flex items-center gap-2 rounded-xl bg-[#FC2C38] px-4 py-3 text-sm font-black text-white shadow-lg shadow-red-200 transition hover:bg-red-700"><Plus className="h-5 w-5" /> New lead</button>
      </div>

      <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          [UsersRound, "Open leads", openCount, "Active pipeline", "dispatch"],
          [ClipboardList, "Print / takeoff", takeoffCount, "Needs estimating", "warning"],
          [CalendarDays, "Follow-up due", followUpCount, "Today or overdue", "schedule"],
          [CheckCircle2, "Won", wonCount, "Closed successfully", "success"],
        ].map(([Icon, label, value, note, tone]) => (
          <div key={label} className={`rounded-2xl border p-4 ${tone === "dispatch" ? "border-blue-200 bg-blue-50/60" : tone === "warning" ? "border-amber-200 bg-amber-50/70" : tone === "schedule" ? "border-violet-200 bg-violet-50/60" : "border-emerald-200 bg-emerald-50/60"}`}>
            <Icon className="h-5 w-5 text-slate-700" /><p className="mt-3 text-[10px] font-black uppercase tracking-[0.14em] text-slate-500">{label}</p><p className="mt-1 text-3xl font-black text-slate-950">{value}</p><p className="text-xs font-bold text-slate-500">{note}</p>
          </div>
        ))}
      </div>

      <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4">
        <div className="grid gap-3 lg:grid-cols-[1fr_180px_180px]">
          <label className="relative block"><Search className="absolute left-3 top-3 h-5 w-5 text-slate-400" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search company, contact, phone, owner..." className={`${inputClass} pl-10`} /></label>
          <label className="relative block"><Filter className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" /><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className={`${inputClass} pl-9`}><option value="open">Open leads</option><option value="all">All statuses</option>{STATUS_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <select value={ownerFilter} onChange={(event) => setOwnerFilter(event.target.value)} className={inputClass}><option value="all">All owners</option>{people.map((person) => <option key={person} value={person}>{person}</option>)}</select>
        </div>
      </div>

      <div className="mt-4 space-y-3">
        {filteredLeads.length === 0 ? <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center"><UsersRound className="mx-auto h-10 w-10 text-slate-300" /><h2 className="mt-3 text-xl font-black text-slate-900">No leads match this view</h2><p className="mt-1 text-sm font-semibold text-slate-500">Create a lead when a customer calls, walks in, or asks for a print/takeoff.</p></div> : filteredLeads.map((lead) => {
          const latestTransfer = Array.isArray(lead.assignmentHistory) ? lead.assignmentHistory.at(-1) : null;
          return <article key={lead.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <button type="button" onClick={() => openEditLead(lead)} className="min-w-0 text-left"><div className="flex flex-wrap items-center gap-2"><h2 className="truncate text-xl font-black text-slate-950">{lead.companyName || lead.contactName || "Unnamed lead"}</h2><span className={`rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.1em] ring-1 ${statusClasses(lead.status)}`}>{labelFor(STATUS_OPTIONS, lead.status)}</span><span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.1em] text-slate-600">{labelFor(TYPE_OPTIONS, lead.leadType)}</span>{lead.leadSize && lead.leadSize !== "unknown" ? <span className="rounded-full bg-amber-50 px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.1em] text-amber-800 ring-1 ring-amber-200">{labelFor(LEAD_SIZE_OPTIONS, lead.leadSize)} lead</span> : null}<span className={`rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.1em] ${lead.leadRating === "hot" ? "bg-red-50 text-red-700" : lead.leadRating === "cold" ? "bg-sky-50 text-sky-700" : "bg-yellow-50 text-yellow-700"}`}>{labelFor(RATING_OPTIONS, lead.leadRating || "warm")}</span></div><p className="mt-1 text-sm font-semibold text-slate-500">{lead.contactName || "No contact named"}{lead.source ? ` · ${lead.source}` : ""}{lead.nextAction ? ` · Next: ${lead.nextAction}` : ""}</p></button>
              <button type="button" onClick={() => openEditLead(lead)} className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-black text-slate-700 hover:border-blue-300 hover:bg-blue-50">Open lead <ArrowRight className="ml-1 inline h-4 w-4" /></button>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1.2fr]">
              <div className="rounded-xl bg-slate-50 p-3"><p className="text-[10px] font-black uppercase tracking-[0.12em] text-slate-400">Current owner</p><div className="mt-1 flex items-center gap-2"><UserRound className="h-4 w-4 text-blue-700" /><span className="min-w-0 flex-1 truncate text-sm font-black text-slate-900">{lead.ownerName || "Unassigned"}</span></div><label className="mt-3 block"><span className="mb-1 block text-[10px] font-black uppercase tracking-[0.12em] text-slate-400">Send lead to</span><select value="" onChange={(event) => openHandoff(lead, event.target.value)} className={`${inputClass} py-2 text-xs`}><option value="">Choose salesperson...</option>{people.filter((person) => person !== lead.ownerName).map((person) => <option key={person} value={person}>{person}</option>)}</select></label>{latestTransfer ? <p className="mt-2 text-[11px] font-semibold text-slate-500">Given to {latestTransfer.to} by {latestTransfer.by}</p> : <p className="mt-2 text-[11px] font-semibold text-slate-500">Taken by {lead.createdByName || "Sales team"}</p>}</div>
              <div className="rounded-xl bg-slate-50 p-3"><p className="text-[10px] font-black uppercase tracking-[0.12em] text-slate-400">Next follow-up</p><p className="mt-1 flex items-center gap-2 text-sm font-black text-slate-900"><CalendarDays className="h-4 w-4 text-violet-700" />{formatDate(lead.nextFollowUp)}</p><p className="mt-2 line-clamp-2 text-[11px] font-semibold text-slate-500">{lead.handoffNotes || lead.notes || "No notes yet"}</p></div>
              <div className="flex flex-wrap items-center gap-3 px-1 text-sm font-semibold text-slate-600"><a href={lead.phone ? `tel:${String(lead.phone).replace(/\D/g, "")}` : undefined} className="inline-flex items-center gap-1.5 hover:text-blue-700"><Phone className="h-4 w-4" />{lead.phone || "No phone"}</a>{lead.email ? <a href={`mailto:${lead.email}`} className="inline-flex items-center gap-1.5 hover:text-blue-700"><Mail className="h-4 w-4" />Email</a> : null}<span className="inline-flex items-center gap-1.5"><MessageSquareText className="h-4 w-4" />{Array.isArray(lead.assignmentHistory) ? lead.assignmentHistory.length : 0} transfers</span></div>
            </div>
          </article>;
        })}
      </div>

      {isFormOpen ? <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/50 px-4 py-6"><div className="mx-auto max-w-3xl rounded-3xl bg-white shadow-2xl"><div className="flex items-start justify-between border-b border-slate-200 p-5 sm:p-7"><div><p className="text-xs font-black uppercase tracking-[0.16em] text-[#FC2C38]">Sales CRM</p><h2 className="mt-1 text-2xl font-black text-slate-950">{editingLead ? "Edit lead" : "New lead"}</h2></div><button type="button" onClick={() => setIsFormOpen(false)} className="rounded-full border border-slate-200 p-2 text-slate-500 hover:bg-slate-50"><X className="h-5 w-5" /></button></div><form onSubmit={submitLead} className="p-5 sm:p-7"><div className="grid gap-4 sm:grid-cols-2"><Field label="Company / project"><input value={form.companyName} onChange={(event) => updateForm("companyName", event.target.value)} className={inputClass} placeholder="Leslie Construction" /></Field><Field label="Contact name"><input value={form.contactName} onChange={(event) => updateForm("contactName", event.target.value)} className={inputClass} placeholder="Shane Smith" /></Field><Field label="Phone"><input value={form.phone} onChange={(event) => updateForm("phone", formatPhone(event.target.value))} className={inputClass} type="tel" inputMode="tel" placeholder="(208) 284-6163" /></Field><Field label="Email"><input value={form.email} onChange={(event) => updateForm("email", event.target.value)} className={inputClass} type="email" /></Field><Field label="Lead type"><select value={form.leadType} onChange={(event) => updateForm("leadType", event.target.value)} className={inputClass}>{TYPE_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field><Field label="Lead size"><select value={form.leadSize} onChange={(event) => updateForm("leadSize", event.target.value)} className={inputClass}>{LEAD_SIZE_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field><Field label="Source"><select value={form.source} onChange={(event) => updateForm("source", event.target.value)} className={inputClass}>{["Walk-in / phone", "Referral", "Website", "Existing customer", "Jobsite", "Other"].map((value) => <option key={value}>{value}</option>)}</select></Field><Field label="Pipeline status"><select value={form.status} onChange={(event) => updateForm("status", event.target.value)} className={inputClass}>{STATUS_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field><Field label="Taken by"><select value={form.takenByName} onChange={(event) => setForm((currentForm) => ({ ...currentForm, takenByName: event.target.value, ...(editingLead ? {} : { ownerName: event.target.value }) }))} className={inputClass}><option value="">Select salesperson...</option>{people.map((person) => <option key={person} value={person}>{person}</option>)}</select></Field><Field label="Current owner"><div className="flex min-h-[42px] items-center rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-black text-slate-900">{form.ownerName || "Unassigned"}</div></Field><Field label="Next follow-up"><input value={form.nextFollowUp} onChange={(event) => updateForm("nextFollowUp", event.target.value)} className={inputClass} type="date" /></Field><Field label="Notes" className="sm:col-span-2"><textarea value={form.notes} onChange={(event) => updateForm("notes", event.target.value)} className={`${inputClass} min-h-24 resize-y`} placeholder="Scope, plans received, takeoff details, promised call back..." /></Field></div>{error ? <p className="mt-4 rounded-xl bg-red-50 px-3 py-2 text-sm font-bold text-red-700">{error}</p> : null}<p className="mt-4 text-xs font-semibold text-slate-500">Save the lead first, then use “Send lead to” on the card to add handoff details for the next salesperson.</p><div className="mt-6 flex flex-wrap justify-end gap-3"><button type="button" onClick={() => setIsFormOpen(false)} className="rounded-xl border border-slate-200 px-4 py-3 text-sm font-black text-slate-700">Cancel</button><button type="submit" disabled={isSaving} className="rounded-xl bg-slate-950 px-5 py-3 text-sm font-black text-white disabled:opacity-50">{isSaving ? "Saving..." : editingLead ? "Save changes" : "Create lead"}</button></div></form></div></div> : null}

      {handoffLead ? <div className="fixed inset-0 z-[60] overflow-y-auto bg-slate-950/60 px-4 py-6"><div className="mx-auto max-w-xl rounded-3xl bg-white shadow-2xl"><div className="flex items-start justify-between border-b border-slate-200 p-5 sm:p-7"><div><p className="text-xs font-black uppercase tracking-[0.16em] text-blue-700">Lead handoff</p><h2 className="mt-1 text-2xl font-black text-slate-950">Send to {handoffForm.nextOwner}</h2><p className="mt-1 text-sm font-semibold text-slate-500">{handoffLead.companyName || handoffLead.contactName || "Unnamed lead"}</p></div><button type="button" onClick={() => setHandoffLead(null)} className="rounded-full border border-slate-200 p-2 text-slate-500 hover:bg-slate-50"><X className="h-5 w-5" /></button></div><form onSubmit={submitHandoff} className="p-5 sm:p-7"><div className="grid gap-4 sm:grid-cols-2"><Field label="Lead size"><select value={handoffForm.leadSize} onChange={(event) => updateHandoff("leadSize", event.target.value)} className={inputClass}>{LEAD_SIZE_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field><Field label="Next follow-up"><input value={handoffForm.followUp} onChange={(event) => updateHandoff("followUp", event.target.value)} className={inputClass} type="date" /></Field><Field label="Info for recipient" className="sm:col-span-2"><textarea value={handoffForm.info} onChange={(event) => updateHandoff("info", event.target.value)} className={`${inputClass} min-h-32 resize-y`} placeholder="What does the next salesperson need to know? Scope, customer timing, plans, budget, or promised next step..." /></Field></div>{handoffError ? <p className="mt-4 rounded-xl bg-red-50 px-3 py-2 text-sm font-bold text-red-700">{handoffError}</p> : null}<p className="mt-4 text-xs font-semibold text-slate-500">This handoff will update the owner and keep the size, follow-up, and notes in the lead history.</p><div className="mt-6 flex flex-wrap justify-end gap-3"><button type="button" onClick={() => setHandoffLead(null)} className="rounded-xl border border-slate-200 px-4 py-3 text-sm font-black text-slate-700">Cancel</button><button type="submit" disabled={isHandoffSaving} className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-5 py-3 text-sm font-black text-white disabled:opacity-50"><Send className="h-4 w-4" />{isHandoffSaving ? "Sending..." : `Send to ${handoffForm.nextOwner}`}</button></div></form></div></div> : null}
      {isDetailsOpen && detailsLead ? <div className="fixed inset-0 z-[55] overflow-y-auto bg-slate-950/60 px-4 py-6"><div className="mx-auto max-w-5xl rounded-3xl bg-white shadow-2xl"><div className="flex items-start justify-between border-b border-slate-200 p-5 sm:p-7"><div><p className="text-xs font-black uppercase tracking-[0.16em] text-blue-700">Lead workspace</p><h2 className="mt-1 text-2xl font-black text-slate-950">{detailsLead.companyName || detailsLead.contactName || "Lead details"}</h2><p className="mt-1 text-sm font-semibold text-slate-500">A complete record for qualification, next steps, and handoff.</p></div><button type="button" onClick={() => setIsDetailsOpen(false)} className="rounded-full border border-slate-200 p-2 text-slate-500 hover:bg-slate-50"><X className="h-5 w-5" /></button></div><form onSubmit={submitLeadDetails} className="p-5 sm:p-7"><div className="grid gap-6 lg:grid-cols-[1.25fr_0.75fr]"><div className="space-y-6"><section><h3 className="text-lg font-black text-slate-950">Lead details</h3><p className="mt-1 text-sm font-semibold text-slate-500">Keep the customer, project, and qualification information together.</p><div className="mt-4 grid gap-4 sm:grid-cols-2"><Field label="Company / project"><input value={detailsForm.companyName} onChange={(event) => updateDetails("companyName", event.target.value)} className={inputClass} /></Field><Field label="Contact name"><input value={detailsForm.contactName} onChange={(event) => updateDetails("contactName", event.target.value)} className={inputClass} /></Field><Field label="Phone"><input value={detailsForm.phone} onChange={(event) => updateDetails("phone", formatPhone(event.target.value))} className={inputClass} type="tel" inputMode="tel" placeholder="(208) 284-6163" /></Field><Field label="Email"><input value={detailsForm.email} onChange={(event) => updateDetails("email", event.target.value)} className={inputClass} type="email" /></Field><Field label="Lead type"><select value={detailsForm.leadType} onChange={(event) => updateDetails("leadType", event.target.value)} className={inputClass}>{TYPE_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field><Field label="Lead size"><select value={detailsForm.leadSize} onChange={(event) => updateDetails("leadSize", event.target.value)} className={inputClass}>{LEAD_SIZE_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field><Field label="Lead rating"><select value={detailsForm.leadRating} onChange={(event) => updateDetails("leadRating", event.target.value)} className={inputClass}>{RATING_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field><Field label="Pipeline status"><select value={detailsForm.status} onChange={(event) => updateDetails("status", event.target.value)} className={inputClass}>{STATUS_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field><Field label="Source"><select value={detailsForm.source} onChange={(event) => updateDetails("source", event.target.value)} className={inputClass}>{["Walk-in / phone", "Referral", "Website", "Existing customer", "Jobsite", "Other"].map((value) => <option key={value}>{value}</option>)}</select></Field><Field label="Job / project type"><input value={detailsForm.jobType} onChange={(event) => updateDetails("jobType", event.target.value)} className={inputClass} placeholder="New build, remodel, multifamily..." /></Field><Field label="Estimated project value"><input value={detailsForm.estimatedValue} onChange={(event) => updateDetails("estimatedValue", event.target.value)} className={inputClass} placeholder="$25,000 or 12,000 sq ft" /></Field><Field label="Decision maker"><input value={detailsForm.decisionMaker} onChange={(event) => updateDetails("decisionMaker", event.target.value)} className={inputClass} placeholder="Name / role" /></Field><Field label="Customer need / scope" className="sm:col-span-2"><textarea value={detailsForm.need} onChange={(event) => updateDetails("need", event.target.value)} className={`${inputClass} min-h-24 resize-y`} placeholder="What are they trying to solve? What materials, plans, or takeoff do they need?" /></Field><Field label="Budget"><input value={detailsForm.budget} onChange={(event) => updateDetails("budget", event.target.value)} className={inputClass} placeholder="Known, range, or not discussed" /></Field><Field label="Buying timeline"><input value={detailsForm.timeline} onChange={(event) => updateDetails("timeline", event.target.value)} className={inputClass} placeholder="This month, Q2, unknown..." /></Field></div></section><section><h3 className="text-lg font-black text-slate-950">Next step</h3><div className="mt-4 grid gap-4 sm:grid-cols-2"><Field label="Next action"><input value={detailsForm.nextAction} onChange={(event) => updateDetails("nextAction", event.target.value)} className={inputClass} placeholder="Call for plans, send quote, schedule visit..." /></Field><Field label="Next follow-up"><input value={detailsForm.nextFollowUp} onChange={(event) => updateDetails("nextFollowUp", event.target.value)} className={inputClass} type="date" /></Field><Field label="Last contact"><input value={detailsForm.lastContactAt} onChange={(event) => updateDetails("lastContactAt", event.target.value)} className={inputClass} type="date" /></Field><Field label="Taken by"><select value={detailsForm.takenByName} onChange={(event) => updateDetails("takenByName", event.target.value)} className={inputClass}><option value="">Select salesperson...</option>{people.map((person) => <option key={person} value={person}>{person}</option>)}</select></Field><Field label="Notes" className="sm:col-span-2"><textarea value={detailsForm.notes} onChange={(event) => updateDetails("notes", event.target.value)} className={`${inputClass} min-h-24 resize-y`} placeholder="General context that should stay with this lead..." /></Field></div></section><section><h3 className="text-lg font-black text-slate-950">Log an activity</h3><div className="mt-4 grid gap-4 sm:grid-cols-[180px_1fr]"><Field label="Activity type"><select value={detailsForm.activityType} onChange={(event) => updateDetails("activityType", event.target.value)} className={inputClass}>{ACTIVITY_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field><Field label="What happened"><textarea value={detailsForm.activityNote} onChange={(event) => updateDetails("activityNote", event.target.value)} className={`${inputClass} min-h-24 resize-y`} placeholder="Log a call, email, meeting, task, or important note..." /></Field></div></section></div><aside className="space-y-4"><div className="rounded-2xl border border-blue-100 bg-blue-50/70 p-4"><p className="text-[10px] font-black uppercase tracking-[0.14em] text-blue-700">Current owner</p><p className="mt-1 text-lg font-black text-slate-950">{detailsLead.ownerName || "Unassigned"}</p><p className="mt-2 text-xs font-semibold text-slate-600">Taken by {detailsLead.createdByName || "Sales team"}</p><p className="mt-1 text-xs font-semibold text-slate-600">Use the lead card’s “Send lead to” action for a guided handoff.</p></div><div className="rounded-2xl border border-slate-200 bg-slate-50 p-4"><h3 className="text-sm font-black text-slate-950">Activity timeline</h3>{Array.isArray(detailsLead.activityHistory) && detailsLead.activityHistory.length ? <div className="mt-3 space-y-3">{[...detailsLead.activityHistory].reverse().slice(0, 8).map((activity) => <div key={activity.id || `${activity.at}-${activity.note}`} className="border-l-2 border-blue-200 pl-3"><p className="text-xs font-black text-slate-800">{labelFor(ACTIVITY_OPTIONS, activity.type)} · {activity.by || "Sales team"}</p><p className="mt-0.5 text-[11px] font-semibold text-slate-500">{formatActivityDate(activity.at)}</p><p className="mt-1 text-sm font-semibold text-slate-700">{activity.note}</p></div>)}</div> : <p className="mt-3 text-sm font-semibold text-slate-500">No activity logged yet.</p>}</div></aside></div>{detailsError ? <p className="mt-6 rounded-xl bg-red-50 px-3 py-2 text-sm font-bold text-red-700">{detailsError}</p> : null}<div className="mt-7 flex flex-wrap justify-end gap-3"><button type="button" onClick={() => setIsDetailsOpen(false)} className="rounded-xl border border-slate-200 px-4 py-3 text-sm font-black text-slate-700">Close</button><button type="submit" disabled={isDetailsSaving} className="rounded-xl bg-slate-950 px-5 py-3 text-sm font-black text-white disabled:opacity-50">{isDetailsSaving ? "Saving..." : "Save lead details"}</button></div></form></div></div> : null}
    </PageContainer>
  );
}
