import Link from "next/link";

export default function DashboardPage() {
  return (
    <main className="space-y-6">
      <section>
        <p className="text-sm font-semibold uppercase tracking-wide text-durata-green">
          Dashboard
        </p>
        <h1 className="mt-2 text-3xl font-semibold text-concrete-900">
          Durata Concrete Estimator
        </h1>
        <p className="mt-2 max-w-3xl text-concrete-500">
          Phase 1 starting point for project setup, concrete assembly entry,
          estimate totals, risk flags, and export-ready summaries.
        </p>
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        <div className="rounded-lg border border-concrete-100 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold">Project Setup</h2>
          <p className="mt-2 text-sm text-concrete-500">
            Enter project basics, tax rate, overhead, profit, and total square
            footage.
          </p>
          <Link className="mt-4 inline-block text-sm font-semibold text-durata-green" href="/project-setup">
            Start setup
          </Link>
        </div>

        <div className="rounded-lg border border-concrete-100 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold">Estimate Builder</h2>
          <p className="mt-2 text-sm text-concrete-500">
            Add concrete assemblies and enter quantities from Bluebeam, STACK,
            or Excel.
          </p>
          <Link className="mt-4 inline-block text-sm font-semibold text-durata-green" href="/estimate-builder">
            Build estimate
          </Link>
        </div>

        <div className="rounded-lg border border-concrete-100 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold">Estimate Summary</h2>
          <p className="mt-2 text-sm text-concrete-500">
            Placeholder totals for cost, sell price, gross margin, and price per
            square foot.
          </p>
        </div>
      </section>
    </main>
  );
}
