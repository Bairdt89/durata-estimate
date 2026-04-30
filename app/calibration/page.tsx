"use client";

import { useEffect, useMemo, useState } from "react";

type BidType = "Hard Bid" | "Negotiated" | "Design-Build" | "Budget / ROM";
type JobOutcome = "Won" | "Lost" | "Unknown";

type CalibrationJob = {
  id: string;
  projectName: string;
  bidType: BidType;
  projectSf: number;
  concreteCy: number;
  totalBidAmount: number;
  totalCost: number;
  grossMarginPercent: number;
  outcome: JobOutcome;
  gcName: string;
  notes: string;
  createdAt: string;
};

const STORAGE_KEY = "durata_calibration_jobs";
const bidTypes: BidType[] = ["Hard Bid", "Negotiated", "Design-Build", "Budget / ROM"];
const outcomes: JobOutcome[] = ["Won", "Lost", "Unknown"];

const emptyForm = {
  projectName: "",
  bidType: "Hard Bid" as BidType,
  projectSf: "",
  concreteCy: "",
  totalBidAmount: "",
  totalCost: "",
  grossMarginPercent: "",
  outcome: "Unknown" as JobOutcome,
  gcName: "",
  notes: "",
};

const currency = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});

function numberValue(value: string) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function money(value: number) {
  return currency.format(value);
}

function percent(value: number) {
  return `${value.toFixed(2)}%`;
}

function calculatedValues(job: Pick<CalibrationJob, "projectSf" | "concreteCy" | "totalBidAmount" | "totalCost">) {
  const grossProfit = job.totalBidAmount - job.totalCost;

  return {
    pricePerSf: job.projectSf > 0 ? job.totalBidAmount / job.projectSf : 0,
    pricePerCy: job.concreteCy > 0 ? job.totalBidAmount / job.concreteCy : 0,
    grossProfit,
    actualMargin:
      job.totalBidAmount > 0 ? (grossProfit / job.totalBidAmount) * 100 : 0,
  };
}

function parseSavedJobs(value: string | null) {
  if (!value) {
    return [];
  }

  try {
    const parsed = JSON.parse(value);
    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed.filter((job): job is CalibrationJob => {
      return Boolean(job && typeof job === "object" && typeof job.id === "string");
    });
  } catch {
    return [];
  }
}

export default function CalibrationPage() {
  const [form, setForm] = useState(emptyForm);
  const [jobs, setJobs] = useState<CalibrationJob[]>([]);
  const [message, setMessage] = useState("");

  const previewJob = useMemo(
    () => ({
      projectSf: numberValue(form.projectSf),
      concreteCy: numberValue(form.concreteCy),
      totalBidAmount: numberValue(form.totalBidAmount),
      totalCost: numberValue(form.totalCost),
    }),
    [form.concreteCy, form.projectSf, form.totalBidAmount, form.totalCost],
  );
  const preview = calculatedValues(previewJob);

  useEffect(() => {
    try {
      setJobs(parseSavedJobs(window.localStorage.getItem(STORAGE_KEY)));
    } catch {
      setJobs([]);
      setMessage("Browser storage is unavailable.");
    }
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(jobs));
    } catch {
      if (jobs.length > 0) {
        setMessage("Could not save calibration jobs in this browser.");
      }
    }
  }, [jobs]);

  function updateField<K extends keyof typeof emptyForm>(
    field: K,
    value: (typeof emptyForm)[K],
  ) {
    setForm((current) => ({
      ...current,
      [field]: value,
    }));
  }

  function saveJob() {
    if (!form.projectName.trim()) {
      setMessage("Enter a project name before saving.");
      return;
    }

    const job: CalibrationJob = {
      id:
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `calibration-${Date.now()}`,
      projectName: form.projectName.trim(),
      bidType: form.bidType,
      projectSf: numberValue(form.projectSf),
      concreteCy: numberValue(form.concreteCy),
      totalBidAmount: numberValue(form.totalBidAmount),
      totalCost: numberValue(form.totalCost),
      grossMarginPercent: numberValue(form.grossMarginPercent),
      outcome: form.outcome,
      gcName: form.gcName.trim(),
      notes: form.notes.trim(),
      createdAt: new Date().toISOString(),
    };

    setJobs((current) => [job, ...current]);
    setForm(emptyForm);
    setMessage("Calibration job saved.");
  }

  function deleteJob(jobId: string) {
    setJobs((current) => current.filter((job) => job.id !== jobId));
    setMessage("Calibration job deleted.");
  }

  return (
    <main className="space-y-6">
      <section>
        <p className="text-sm font-semibold uppercase tracking-wide text-durata-green">
          Historical Calibration
        </p>
        <h1 className="mt-2 text-3xl font-semibold text-concrete-900">
          Historical Job Calibration
        </h1>
        <p className="mt-2 max-w-3xl text-concrete-500">
          Track real Durata bid history so future recommendations can be
          compared against actual wins, losses, cost, margin, and GC behavior.
        </p>
      </section>

      <section className="rounded-lg border border-concrete-100 bg-white p-5 shadow-sm">
        <h2 className="text-xl font-semibold text-concrete-900">
          Calibration Job
        </h2>
        {message ? (
          <p className="mt-2 text-sm font-semibold text-durata-green">
            {message}
          </p>
        ) : null}

        <div className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <TextInput
            label="Project name"
            value={form.projectName}
            onChange={(value) => updateField("projectName", value)}
          />
          <SelectInput
            label="Bid type"
            value={form.bidType}
            options={bidTypes}
            onChange={(value) => updateField("bidType", value as BidType)}
          />
          <NumberInput
            label="Project SF"
            value={form.projectSf}
            onChange={(value) => updateField("projectSf", value)}
          />
          <NumberInput
            label="Concrete CY"
            value={form.concreteCy}
            onChange={(value) => updateField("concreteCy", value)}
          />
          <NumberInput
            label="Total bid amount"
            value={form.totalBidAmount}
            onChange={(value) => updateField("totalBidAmount", value)}
          />
          <NumberInput
            label="Total cost"
            value={form.totalCost}
            onChange={(value) => updateField("totalCost", value)}
          />
          <NumberInput
            label="Gross margin %"
            value={form.grossMarginPercent}
            onChange={(value) => updateField("grossMarginPercent", value)}
          />
          <SelectInput
            label="Won / Lost / Unknown"
            value={form.outcome}
            options={outcomes}
            onChange={(value) => updateField("outcome", value as JobOutcome)}
          />
          <TextInput
            label="GC name"
            value={form.gcName}
            onChange={(value) => updateField("gcName", value)}
          />
          <label className="space-y-2 text-sm font-medium text-concrete-900 lg:col-span-3">
            <span>Notes</span>
            <textarea
              className="min-h-24 w-full rounded-md border border-concrete-100 px-3 py-2 text-sm outline-none focus:border-durata-green"
              value={form.notes}
              onChange={(event) => updateField("notes", event.target.value)}
            />
          </label>
        </div>

        <div className="mt-5 grid gap-3 md:grid-cols-4">
          <MiniTotal label="$/SF" value={money(preview.pricePerSf)} />
          <MiniTotal label="$/CY" value={money(preview.pricePerCy)} />
          <MiniTotal label="Gross profit" value={money(preview.grossProfit)} />
          <MiniTotal label="Actual margin" value={percent(preview.actualMargin)} />
        </div>

        <button
          className="mt-5 rounded-md bg-durata-green px-4 py-2 text-sm font-semibold text-white hover:bg-concrete-900"
          type="button"
          onClick={saveJob}
        >
          Save Calibration Job
        </button>
      </section>

      <section className="rounded-lg border border-concrete-100 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold text-concrete-900">
              Saved Calibration Jobs
            </h2>
            <p className="mt-1 text-sm text-concrete-500">
              Stored locally in this browser for future comparison.
            </p>
          </div>
          <p className="text-sm font-semibold text-concrete-500">
            {jobs.length} jobs
          </p>
        </div>

        {jobs.length > 0 ? (
          <div className="mt-4 overflow-hidden rounded-lg border border-concrete-100">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="bg-concrete-50">
                <tr>
                  <th className="border-b border-concrete-100 p-3">Project</th>
                  <th className="border-b border-concrete-100 p-3">Bid type</th>
                  <th className="border-b border-concrete-100 p-3">GC</th>
                  <th className="border-b border-concrete-100 p-3">Outcome</th>
                  <th className="border-b border-concrete-100 p-3">$/SF</th>
                  <th className="border-b border-concrete-100 p-3">$/CY</th>
                  <th className="border-b border-concrete-100 p-3">Bid</th>
                  <th className="border-b border-concrete-100 p-3">Cost</th>
                  <th className="border-b border-concrete-100 p-3">Actual margin</th>
                  <th className="border-b border-concrete-100 p-3">Action</th>
                </tr>
              </thead>
              <tbody>
                {jobs.map((job) => {
                  const calculated = calculatedValues(job);

                  return (
                    <tr key={job.id}>
                      <td className="border-b border-concrete-100 p-3 font-medium text-concrete-900">
                        {job.projectName}
                        {job.notes ? (
                          <p className="mt-1 text-xs font-normal text-concrete-500">
                            {job.notes}
                          </p>
                        ) : null}
                      </td>
                      <td className="border-b border-concrete-100 p-3 text-concrete-600">
                        {job.bidType}
                      </td>
                      <td className="border-b border-concrete-100 p-3 text-concrete-600">
                        {job.gcName || "-"}
                      </td>
                      <td className="border-b border-concrete-100 p-3 text-concrete-600">
                        {job.outcome}
                      </td>
                      <td className="border-b border-concrete-100 p-3 text-concrete-600">
                        {money(calculated.pricePerSf)}
                      </td>
                      <td className="border-b border-concrete-100 p-3 text-concrete-600">
                        {money(calculated.pricePerCy)}
                      </td>
                      <td className="border-b border-concrete-100 p-3 text-concrete-600">
                        {money(job.totalBidAmount)}
                      </td>
                      <td className="border-b border-concrete-100 p-3 text-concrete-600">
                        {money(job.totalCost)}
                      </td>
                      <td className="border-b border-concrete-100 p-3 text-concrete-600">
                        {percent(calculated.actualMargin)}
                      </td>
                      <td className="border-b border-concrete-100 p-3">
                        <button
                          className="text-sm font-semibold text-red-700"
                          type="button"
                          onClick={() => deleteJob(job.id)}
                        >
                          Delete
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="mt-4 rounded-lg border border-dashed border-concrete-100 bg-concrete-50 p-4 text-sm text-concrete-500">
            Saved calibration jobs will appear here.
          </div>
        )}
      </section>
    </main>
  );
}

function TextInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="space-y-2 text-sm font-medium text-concrete-900">
      <span>{label}</span>
      <input
        className="h-11 w-full rounded-md border border-concrete-100 px-3 text-sm outline-none focus:border-durata-green"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

function NumberInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="space-y-2 text-sm font-medium text-concrete-900">
      <span>{label}</span>
      <input
        className="h-11 w-full rounded-md border border-concrete-100 px-3 text-sm outline-none focus:border-durata-green"
        min="0"
        step="0.01"
        type="number"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

function SelectInput({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
}) {
  return (
    <label className="space-y-2 text-sm font-medium text-concrete-900">
      <span>{label}</span>
      <select
        className="h-11 w-full rounded-md border border-concrete-100 bg-white px-3 text-sm outline-none focus:border-durata-green"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </label>
  );
}

function MiniTotal({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-concrete-100 bg-concrete-50 p-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-concrete-500">
        {label}
      </p>
      <p className="mt-1 text-lg font-semibold text-concrete-900">{value}</p>
    </div>
  );
}
