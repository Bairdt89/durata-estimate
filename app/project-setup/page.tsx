export default function ProjectSetupPage() {
  return (
    <main className="space-y-6">
      <section>
        <p className="text-sm font-semibold uppercase tracking-wide text-durata-green">
          Project Setup
        </p>
        <h1 className="mt-2 text-3xl font-semibold text-concrete-900">
          New Estimate
        </h1>
        <p className="mt-2 max-w-3xl text-concrete-500">
          This placeholder will become the project setup form for client,
          location, bid date, total SF, sales tax, overhead, and profit.
        </p>
      </section>

      <section className="grid gap-4 rounded-lg border border-concrete-100 bg-white p-5 shadow-sm md:grid-cols-2">
        {[
          "Project name",
          "Client",
          "Location",
          "Bid date",
          "Total project SF",
          "Tax / overhead / profit",
        ].map((label) => (
          <label key={label} className="space-y-2 text-sm font-medium text-concrete-900">
            <span>{label}</span>
            <input
              className="h-11 w-full rounded-md border border-concrete-100 px-3 text-sm outline-none focus:border-durata-green"
              placeholder="Placeholder"
            />
          </label>
        ))}
      </section>
    </main>
  );
}
