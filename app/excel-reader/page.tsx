"use client";

import { useMemo, useState } from "react";

type DetectionType =
  | "Scope rows"
  | "Subtotal rows"
  | "Total bid amount"
  | "Gross margin"
  | "Cost columns";

const EXCEL_READER_ENABLED = false;

const detectionTypes: DetectionType[] = [
  "Scope rows",
  "Subtotal rows",
  "Total bid amount",
  "Gross margin",
  "Cost columns",
];

const detectionHints = [
  "Rows with item or scope descriptions",
  "Rows with quantities and units",
  "Material, labor, equipment, and subcontractor cost columns",
  "Subtotal and total rows",
  "Markup, profit, overhead, and gross margin references",
];

export default function ExcelReaderPage() {
  const [fileName, setFileName] = useState("");
  const [message, setMessage] = useState("");
  const [selectedSheets, setSelectedSheets] = useState<string[]>([]);

  const sheetNames = useMemo<string[]>(() => {
    if (!EXCEL_READER_ENABLED) {
      return [];
    }

    return [];
  }, []);

  function handleFile(file: File | null) {
    if (!file) {
      return;
    }

    const extension = file.name.split(".").pop()?.toLowerCase();

    setFileName(file.name);
    setSelectedSheets([]);

    if (!["xlsx", "xls"].includes(extension ?? "")) {
      setMessage("Upload an .xlsx or .xls estimate workbook.");
      return;
    }

    if (!EXCEL_READER_ENABLED) {
      setMessage(
        "Excel parsing is currently disabled for stability. The reader UI is ready, but workbook inspection is not active yet.",
      );
      return;
    }

    setMessage("Workbook loaded.");
  }

  function toggleSheet(sheetName: string) {
    setSelectedSheets((current) =>
      current.includes(sheetName)
        ? current.filter((sheet) => sheet !== sheetName)
        : [...current, sheetName],
    );
  }

  return (
    <main className="space-y-6">
      <section className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm font-semibold uppercase tracking-wide text-durata-green">
            Smart Excel Reader
          </p>
          <h1 className="mt-2 text-3xl font-semibold text-concrete-900">
            Smart Excel Estimate Reader
          </h1>
          <p className="mt-2 max-w-3xl text-concrete-500">
            Upload an estimate workbook, inspect sheets, and identify likely
            scope, quantity, cost, subtotal, markup, and margin regions before
            anything is used elsewhere.
          </p>
        </div>

        <label className="inline-flex h-11 cursor-pointer items-center rounded-md bg-durata-green px-4 text-sm font-semibold text-white hover:bg-concrete-900">
          Upload Excel Workbook
          <input
            accept=".xlsx,.xls"
            className="sr-only"
            type="file"
            onChange={(event) => {
              handleFile(event.target.files?.[0] ?? null);
              event.target.value = "";
            }}
          />
        </label>
      </section>

      <section className="grid gap-3 md:grid-cols-2">
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4">
          <p className="text-sm font-semibold text-amber-900">
            AI-style extraction is a review aid only.
          </p>
          <p className="mt-1 text-sm text-amber-800">
            User must confirm extracted values before using them.
          </p>
        </div>
        <div className="rounded-lg border border-concrete-100 bg-white p-4 shadow-sm">
          <p className="text-sm font-semibold text-concrete-900">
            Parser status
          </p>
          <p className="mt-1 text-sm text-concrete-500">
            {EXCEL_READER_ENABLED
              ? "Excel parsing enabled."
              : "Excel parsing disabled behind a stability flag."}
          </p>
          {fileName ? (
            <p className="mt-2 text-sm font-semibold text-concrete-700">
              Selected file: {fileName}
            </p>
          ) : null}
          {message ? (
            <p className="mt-2 text-sm font-semibold text-durata-green">
              {message}
            </p>
          ) : null}
        </div>
      </section>

      <section className="rounded-lg border border-concrete-100 bg-white p-5 shadow-sm">
        <h2 className="text-xl font-semibold text-concrete-900">
          Sheet Selection
        </h2>
        <p className="mt-1 text-sm text-concrete-500">
          Select one or more workbook sheets to inspect once workbook parsing is
          enabled.
        </p>

        {sheetNames.length > 0 ? (
          <div className="mt-4 flex flex-wrap gap-2">
            {sheetNames.map((sheetName) => (
              <button
                key={sheetName}
                className={`rounded-md px-3 py-2 text-sm font-semibold ${
                  selectedSheets.includes(sheetName)
                    ? "bg-durata-green text-white"
                    : "border border-concrete-100 text-concrete-900 hover:bg-concrete-50"
                }`}
                type="button"
                onClick={() => toggleSheet(sheetName)}
              >
                {sheetName}
              </button>
            ))}
          </div>
        ) : (
          <div className="mt-4 rounded-lg border border-dashed border-concrete-100 bg-concrete-50 p-4 text-sm text-concrete-500">
            Sheet names will appear here after Excel parsing is enabled.
          </div>
        )}
      </section>

      <section className="rounded-lg border border-concrete-100 bg-white p-5 shadow-sm">
        <h2 className="text-xl font-semibold text-concrete-900">
          Detection Logic
        </h2>
        <p className="mt-1 text-sm text-concrete-500">
          The reader will look for estimating patterns without assuming all
          workbooks use the same format.
        </p>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {detectionHints.map((hint) => (
            <div
              key={hint}
              className="rounded-md border border-concrete-100 bg-concrete-50 p-3 text-sm font-medium text-concrete-700"
            >
              {hint}
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-lg border border-concrete-100 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold text-concrete-900">
              Sheet Preview
            </h2>
            <p className="mt-1 text-sm text-concrete-500">
              Preview tables will highlight likely estimating regions when
              parsing is active.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {detectionTypes.map((type) => (
              <span
                key={type}
                className="rounded-full bg-concrete-50 px-3 py-1 text-xs font-semibold text-concrete-600"
              >
                {type}
              </span>
            ))}
          </div>
        </div>

        <div className="mt-4 overflow-hidden rounded-lg border border-concrete-100">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="bg-concrete-50">
              <tr>
                <th className="border-b border-concrete-100 p-3">Sheet</th>
                <th className="border-b border-concrete-100 p-3">Preview</th>
                <th className="border-b border-concrete-100 p-3">
                  Likely detections
                </th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="border-b border-concrete-100 p-3 font-medium text-concrete-900">
                  No sheet selected
                </td>
                <td className="border-b border-concrete-100 p-3 text-concrete-500">
                  Workbook rows will preview here.
                </td>
                <td className="border-b border-concrete-100 p-3 text-concrete-500">
                  Detections will be highlighted after parsing is enabled.
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
