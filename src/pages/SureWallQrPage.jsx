import { useEffect } from "react";
import {
  ArrowLeft, ArrowRight, CheckCircle2, CircleAlert, Drill,
  ExternalLink, Hammer, PackageCheck, Phone,
  ShieldCheck, Sparkles, Target, Wrench,
} from "lucide-react";
import capitalLumberLogo from "../assets/logo-black-text.svg";
import { SURE_WALL_OVERVIEW_URL, sureWallProducts } from "../data/sureWallProducts";

function setPageMetadata(title, description) {
  document.title = title;
  document.querySelector('meta[name="description"]')?.setAttribute("content", description);
}

function GuideHeader() {
  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
        <a href="/qr/sure-wall" aria-label="Capital Lumber Sure Wall guide">
          <img src={capitalLumberLogo} alt="Capital Lumber" className="h-8 w-auto" />
        </a>
        <span className="rounded-full bg-slate-950 px-3 py-1.5 text-[10px] font-black uppercase tracking-[0.16em] text-white">
          In-store product guide
        </span>
      </div>
    </header>
  );
}

function GuideFooter() {
  return (
    <footer className="mt-10 border-t border-slate-200 bg-white">
      <div className="mx-auto max-w-6xl px-4 py-7 text-center sm:px-6">
        <p className="text-xs font-semibold leading-5 text-slate-500">
          Published capacities depend on the exact anchor size, base material, wall thickness,
          load direction and installation. Confirm the package instructions and applicable
          technical data before installation. Light-duty anchors are for nonstructural attachments.
        </p>
        <p className="mt-3 text-[11px] font-bold text-slate-400">
          Sure Wall™ is a trademark of Simpson Strong-Tie Company, Inc. Product information is
          summarized for in-store selection assistance.
        </p>
      </div>
    </footer>
  );
}

function HelpCard() {
  return (
    <section className="mt-6 overflow-hidden rounded-3xl bg-[#ef2937] text-white shadow-lg">
      <div className="grid gap-5 p-5 sm:p-7 md:grid-cols-[1fr_auto] md:items-center">
        <div>
          <p className="text-xs font-black uppercase tracking-[0.18em] text-white/70">Still deciding?</p>
          <h2 className="mt-2 text-2xl font-black tracking-tight">Ask the Capital Lumber counter team.</h2>
          <p className="mt-2 max-w-xl text-sm font-bold leading-6 text-white/85">
            Tell us what you are hanging, how much it weighs and what the wall is made of.
            We’ll help you choose the right anchor.
          </p>
        </div>
        <a href="tel:+12083435481" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-white px-5 py-3 text-sm font-black text-slate-950">
          <Phone className="h-5 w-5" /> 208-343-5481
        </a>
      </div>
    </section>
  );
}

function Hero({ product }) {
  if (product) {
    return (
      <section className="overflow-hidden bg-slate-950 text-white">
        <div className="mx-auto grid max-w-6xl md:grid-cols-[1fr_0.82fr] md:items-stretch">
          <div className="px-4 py-9 sm:px-6 sm:py-14 md:pr-10">
            <a href="/qr/sure-wall" className="inline-flex items-center gap-2 text-xs font-black uppercase tracking-[0.14em] text-white/70">
              <ArrowLeft className="h-4 w-4" /> All Sure Wall anchors
            </a>
            <div className="mt-7 max-w-3xl">
              <p className="text-sm font-black uppercase tracking-[0.2em] text-[#ff3946]">
                Simpson Strong-Tie Sure Wall™ {product.shortName}
              </p>
              <h1 className="mt-3 text-4xl font-black leading-[0.96] tracking-[-0.045em] sm:text-6xl">
                {product.name}
              </h1>
              <p className="mt-5 max-w-2xl text-lg font-bold leading-7 text-slate-200 sm:text-xl">
                {product.solution}
              </p>
            </div>
          </div>
          <div className="relative flex min-h-72 items-center justify-center overflow-hidden bg-gradient-to-br from-white via-slate-50 to-slate-200 p-8 sm:min-h-96 sm:p-12 md:min-h-full">
            <div className="absolute left-5 top-5 rounded-full bg-slate-950 px-3 py-1.5 text-[10px] font-black uppercase tracking-[0.16em] text-white">
              Product shown
            </div>
            <img
              src={product.image}
              alt={product.imageAlt}
              className="max-h-72 w-full object-contain drop-shadow-[0_18px_24px_rgba(15,23,42,0.22)] sm:max-h-80 md:max-h-[26rem]"
            />
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="relative overflow-hidden bg-slate-950 text-white">
      <img src="/qr-products/sure-wall-hero.jpg" alt="Sure Wall anchors used throughout a home" className="absolute inset-0 h-full w-full object-cover opacity-30" />
      <div className="absolute inset-0 bg-gradient-to-r from-slate-950 via-slate-950/92 to-slate-950/40" />
      <div className="relative mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-16">
        <div className="max-w-3xl">
          <p className="text-sm font-black uppercase tracking-[0.2em] text-[#ff3946]">
            Simpson Strong-Tie Sure Wall™
          </p>
          <h1 className="mt-3 text-4xl font-black leading-[0.96] tracking-[-0.045em] sm:text-6xl lg:text-7xl">
            The right anchor for the wall in front of you.
          </h1>
          <p className="mt-5 max-w-2xl text-lg font-bold leading-7 text-slate-200 sm:text-xl">
            Start with the wall material, then match the anchor to what you are hanging. Tap any product for its solution and installation guide.
          </p>
        </div>
      </div>
    </section>
  );
}

function ProductCard({ product }) {
  return (
    <a href={`/qr/sure-wall/${product.slug}`} className="group flex h-full flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-1 hover:border-slate-400 hover:shadow-lg">
      <div className="relative flex h-44 items-center justify-center bg-gradient-to-br from-white to-slate-100 p-6">
        <span className="absolute left-4 top-4 rounded-xl bg-slate-950 px-3 py-2 text-sm font-black text-white">{product.shortName}</span>
        <ArrowRight className="absolute right-4 top-5 h-5 w-5 text-slate-400 transition group-hover:translate-x-1 group-hover:text-[#ef2937]" />
        <img src={product.image} alt="" className="max-h-32 w-full object-contain drop-shadow-md" />
      </div>
      <div className="flex flex-1 flex-col p-5">
        <h3 className="text-xl font-black leading-tight">{product.name}</h3>
        <p className="mt-2 flex-1 text-sm font-semibold leading-6 text-slate-600">{product.solution}</p>
        <div className="mt-5 grid grid-cols-2 gap-2">
          <div className="rounded-xl bg-emerald-50 p-3">
            <p className="text-[9px] font-black uppercase tracking-[0.14em] text-emerald-700">Capacity</p>
            <p className="mt-1 text-sm font-black text-emerald-950">{product.capacity}</p>
          </div>
          <div className="rounded-xl bg-slate-100 p-3">
            <p className="text-[9px] font-black uppercase tracking-[0.14em] text-slate-500">Install</p>
            <p className="mt-1 text-sm font-black text-slate-900">{product.installLabel}</p>
          </div>
        </div>
        <p className="mt-4 text-xs font-bold leading-5 text-slate-500">Best for: {product.bestFor.join(" · ")}</p>
      </div>
    </a>
  );
}

function SureWallOverview() {
  useEffect(() => {
    setPageMetadata(
      "Sure Wall Anchor Guide | Capital Lumber",
      "Compare Sure Wall anchors by wall material, project and installation method.",
    );
  }, []);
  return (
    <main className="min-h-screen bg-[#f3f2ee] text-slate-950">
      <GuideHeader /><Hero />
      <div className="mx-auto max-w-6xl px-4 py-7 sm:px-6 sm:py-10">
        <section className="mb-7 grid overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm md:grid-cols-[320px_1fr]">
          <img
            src="/qr-products/sure-wall-assortment.png"
            alt="Assortment of Sure Wall light-duty anchors"
            className="h-full min-h-64 w-full object-cover"
          />
          <div className="flex flex-col justify-center p-6 sm:p-8">
            <p className="text-xs font-black uppercase tracking-[0.18em] text-[#e11d2e]">One line. Different jobs.</p>
            <h2 className="mt-2 text-3xl font-black tracking-tight">Start with the wall—not the anchor.</h2>
            <p className="mt-3 max-w-xl text-sm font-semibold leading-6 text-slate-600">
              Drywall, concrete, brick and hollow block hold fasteners differently. Pick the wall material first, then match the product to the weight and fixture.
            </p>
          </div>
        </section>
        <section className="grid gap-3 md:grid-cols-3">
          <div className="rounded-2xl border border-blue-200 bg-blue-50 p-5">
            <Sparkles className="h-6 w-6 text-blue-700" />
            <p className="mt-3 text-xs font-black uppercase tracking-[0.16em] text-blue-700">Fast and light</p>
            <p className="mt-1 font-black text-blue-950">SDA or HWDA</p>
            <p className="mt-1 text-sm font-semibold leading-5 text-blue-900/70">Quick installs for decor, hooks and lighter fixtures.</p>
          </div>
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
            <Wrench className="h-6 w-6 text-amber-700" />
            <p className="mt-3 text-xs font-black uppercase tracking-[0.16em] text-amber-700">Multiple materials</p>
            <p className="mt-1 font-black text-amber-950">X1 or TU</p>
            <p className="mt-1 text-sm font-semibold leading-5 text-amber-900/70">Nylon plugs for drywall, concrete, brick or block.</p>
          </div>
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
            <Target className="h-6 w-6 text-emerald-700" />
            <p className="mt-3 text-xs font-black uppercase tracking-[0.16em] text-emerald-700">More holding power</p>
            <p className="mt-1 font-black text-emerald-950">HWA, SDT, SDST or ST</p>
            <p className="mt-1 text-sm font-semibold leading-5 text-emerald-900/70">Back-of-wall support for mirrors, shelving and larger fixtures.</p>
          </div>
        </section>
        <section className="mt-9">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-black uppercase tracking-[0.18em] text-[#e11d2e]">Compare the line</p>
              <h2 className="mt-2 text-3xl font-black tracking-tight">What are you trying to hang?</h2>
            </div>
            <p className="max-w-md text-sm font-semibold leading-6 text-slate-500">Capacities shown are published maximums, not a one-size-fits-all rating. Open a product to see the important limits.</p>
          </div>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {sureWallProducts.map((product) => <ProductCard key={product.slug} product={product} />)}
          </div>
        </section>
        <HelpCard />
        <a href={SURE_WALL_OVERVIEW_URL} target="_blank" rel="noreferrer" className="mt-5 inline-flex min-h-12 w-full items-center justify-between rounded-2xl border border-slate-300 bg-white px-4 py-3 text-sm font-black text-slate-800 sm:w-auto sm:min-w-80">
          Simpson Strong-Tie product information <ExternalLink className="h-5 w-5" />
        </a>
      </div>
      <GuideFooter />
    </main>
  );
}

function StepIcon({ index }) {
  const Icon = [Drill, Wrench, Hammer][index] || CheckCircle2;
  return <Icon className="h-5 w-5" aria-hidden="true" />;
}

function ProductDetail({ product }) {
  useEffect(() => {
    setPageMetadata(
      `Sure Wall ${product.shortName} | Capital Lumber`,
      `${product.name}: ${product.solution}`,
    );
  }, [product]);
  return (
    <main className="min-h-screen bg-[#f3f2ee] text-slate-950">
      <GuideHeader /><Hero product={product} />
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-10">
        <section className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
            <p className="text-[10px] font-black uppercase tracking-[0.16em] text-emerald-700">Published capacity</p>
            <p className="mt-1 text-2xl font-black text-emerald-950">{product.capacity}</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <p className="text-[10px] font-black uppercase tracking-[0.16em] text-slate-500">Works in</p>
            <p className="mt-1 text-xl font-black leading-7">{product.material}</p>
          </div>
          <div className="rounded-2xl border border-blue-200 bg-blue-50 p-4">
            <p className="text-[10px] font-black uppercase tracking-[0.16em] text-blue-700">Installation</p>
            <p className="mt-1 text-xl font-black leading-7 text-blue-950">{product.installLabel}</p>
          </div>
        </section>
        <section className="mt-6 grid gap-6 lg:grid-cols-[1.05fr_0.95fr]">
          <article className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
            <p className="text-xs font-black uppercase tracking-[0.18em] text-[#e11d2e]">The solution</p>
            <h2 className="mt-2 text-2xl font-black tracking-tight">Choose this anchor when...</h2>
            <ul className="mt-5 space-y-3">
              {product.chooseWhen.map((reason) => (
                <li key={reason} className="flex gap-3"><CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" /><span className="font-bold text-slate-700">{reason}</span></li>
              ))}
            </ul>
            <div className="mt-6 rounded-2xl bg-slate-950 p-5 text-white">
              <div className="flex items-center gap-3"><ShieldCheck className="h-6 w-6 text-[#ff3946]" /><p className="font-black">How it holds</p></div>
              <p className="mt-2 text-sm font-semibold leading-6 text-slate-300">{product.whyItWorks}</p>
            </div>
          </article>
          <article className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
            <p className="text-xs font-black uppercase tracking-[0.18em] text-[#e11d2e]">Good for</p>
            <div className="mt-4 grid gap-3">
              {product.bestFor.map((application) => (
                <div key={application} className="flex items-center gap-3 rounded-2xl bg-slate-100 px-4 py-3.5"><PackageCheck className="h-5 w-5 text-slate-700" /><span className="font-black text-slate-800">{application}</span></div>
              ))}
            </div>
            <div className="mt-5 flex gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-amber-950"><CircleAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" /><p className="text-sm font-bold leading-5">{product.caution}</p></div>
          </article>
        </section>
        <section className="mt-6 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
          <p className="text-xs font-black uppercase tracking-[0.18em] text-[#e11d2e]">Installation overview</p>
          <h2 className="mt-2 text-2xl font-black tracking-tight">Three simple steps</h2>
          <div className="mt-5 grid gap-4 md:grid-cols-3">
            {product.steps.map(([title, text], index) => (
              <div key={title} className="rounded-2xl bg-slate-100 p-4">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-950 text-white"><StepIcon index={index} /></div>
                <p className="mt-4 text-xs font-black uppercase tracking-[0.16em] text-[#e11d2e]">Step {index + 1}</p>
                <h3 className="mt-1 text-lg font-black">{title}</h3>
                <p className="mt-2 text-sm font-semibold leading-6 text-slate-600">{text}</p>
              </div>
            ))}
          </div>
          <p className="mt-4 text-xs font-bold leading-5 text-slate-500">This is a selection overview. Always follow the complete instructions printed on the product package.</p>
        </section>
        <HelpCard />
        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          <a href="/qr/sure-wall" className="inline-flex min-h-12 items-center justify-between rounded-2xl border border-slate-300 bg-white px-4 py-3 text-sm font-black text-slate-800">Compare all Sure Wall anchors <ArrowRight className="h-5 w-5" /></a>
          <a href={product.officialUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-12 items-center justify-between rounded-2xl border border-slate-300 bg-white px-4 py-3 text-sm font-black text-slate-800">Official product information <ExternalLink className="h-5 w-5" /></a>
        </div>
      </div>
      <GuideFooter />
    </main>
  );
}

export default function SureWallQrPage() {
  const slug = window.location.pathname.split("/").filter(Boolean)[2] || "";
  const product = sureWallProducts.find((candidate) => candidate.slug === slug);
  return product ? <ProductDetail product={product} /> : <SureWallOverview />;
}
