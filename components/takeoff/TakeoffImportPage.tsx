"use client";

import { useMemo, useState } from "react";

type ColumnKey =
  | "ignore"
  | "itemName"
  | "assemblyType"
  | "quantity"
  | "unit"
  | "areaSf"
  | "lengthLf"
  | "volumeCy"
  | "countEa"
  | "notes";

type ColumnMap = Record<ColumnKey, string>;

type PreviewRow = {
  id: string;
  values: Record<string, string>;
};

type ParsedTakeoffFile = {
  headers: string[];
  rows: PreviewRow[];
};

type ValidatedRow = {
  id: string;
  itemName: string;
  assemblyType: string;
  quantity: number;
  unit: string;
  areaSf: number;
  lengthLf: number;
  volumeCy: number;
  countEa: number;
  notes: string;
  warnings: string[];
};

const EXCEL_IMPORT_ENABLED = false;

const columnOptions: { key: ColumnKey; label: string }[] = [
  { key: "ignore", label: "Ignore" },
  { key: "itemName", label: "Item name" },
  { key: "assemblyType", label: "Assembly type" },
  { key: "quantity", label: "Quantity" },
  { key: "unit", label: "Unit" },
  { key: "areaSf", label: "Area SF" },
  { key: "lengthLf", label: "Length LF" },
  { key: "volumeCy", label: "Volume CY" },
  { key: "countEa", label: "Count EA" },
  { key: "notes", label: "Notes" },
];

const emptyColumnMap: ColumnMap = {
  ignore: "",
  itemName: "",
  assemblyType: "",
  quantity: "",
  unit: "",
  areaSf: "",
  lengthLf: "",
  volumeCy: "",
  countEa: "",
  notes: "",
};

const knownAssemblyTypes = new Set([
  "footings",
  "spread footings",
  "continuous footings",
  "slab-on-grade",
  "slab on grade",
  "elevated slab",
  "walls",
  "cip walls",
  "columns",
  "stairs",
  "sidewalks",
  "equipment pads",
  "housekeeping pads",
]);

const allowedFileExtensions = new Set(["csv", "xlsx", "xls"]);
const PENDING_TAKEOFF_STORAGE_KEY = "durata_pending_takeoff_import";

const sampleCsv = [
  "Item Name,Assembly Type,Quantity,Unit,Area SF,Length LF,Volume CY,Count EA,Notes",
  "Slab Area A,slab-on-grade,12500,SF,12500,,,,Main warehouse slab",
  "Continuous Footings,continuous footings,420,LF,,420,38,,Grid lines A-D",
  "Equipment Pads,equipment pads,12,EA,,,6,12,Coordinate anchor bolts",
].join("\n");

const headerPatterns: Record<Exclude<ColumnKey, "ignore">, RegExp[]> = {
  itemName: [
    /\bitem\s*name\b/,
    /\bitem\b/,
    /\bdescription\b/,
    /\bname\b/,
    /\bmark\b/,
    /\bscope\b/,
  ],
  assemblyType: [
    /\bassembly\s*type\b/,
    /\bassembly\b/,
    /\bcategory\b/,
    /\bscope\s*group\b/,
    /\bwork\s*type\b/,
    /\btype\b/,
  ],
  quantity: [/\bquantity\b/, /\bqty\b/, /\btotal\s*qty\b/, /\btotal\b/],
  unit: [/\bunit\b/, /\buom\b/, /\bmeasure\b/],
  areaSf: [
    /\barea\s*sf\b/,
    /\bsquare\s*feet\b/,
    /\bsq\s*ft\b/,
    /\bsqft\b/,
    /\bsf\b/,
    /\barea\b/,
  ],
  lengthLf: [
    /\blength\s*lf\b/,
    /\blinear\s*feet\b/,
    /\blin\s*ft\b/,
    /\blf\b/,
    /\blength\b/,
  ],
  volumeCy: [
    /\bvolume\s*cy\b/,
    /\bcubic\s*yards\b/,
    /\bcu\s*yd\b/,
    /\bcy\b/,
    /\bvolume\b/,
  ],
  countEa: [/\bcount\s*ea\b/, /\beach\b/, /\bea\b/, /\bcount\b/],
  notes: [/\bnotes\b/, /\bnote\b/, /\bcomments\b/, /\bcomment\b/, /\bremarks\b/],
};

function parseCsv(text: string) {
  const rows: string[][] = [];
  let cell = "";
  let row: string[] = [];
  let inQuotes = false;

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    const nextCharacter = text[index + 1];

    if (character === '"' && inQuotes && nextCharacter === '"') {
      cell += '"';
      index += 1;
      continue;
    }

    if (character === '"') {
      inQuotes = !inQuotes;
      continue;
    }

    if (character === "," && !inQuotes) {
      row.push(cell.trim());
      cell = "";
      continue;
    }

    if ((character === "\n" || character === "\r") && !inQuotes) {
      if (character === "\r" && nextCharacter === "\n") {
        index += 1;
      }

      row.push(cell.trim());
      if (row.some(Boolean)) {
        rows.push(row);
      }
      row = [];
      cell = "";
      continue;
    }

    cell += character;
  }

  row.push(cell.trim());
  if (row.some(Boolean)) {
    rows.push(row);
  }

  return rows;
}

function rowsFromTable(table: string[][]): ParsedTakeoffFile {
  const [headerRow, ...dataRows] = table;

  if (!headerRow || dataRows.length === 0) {
    throw new Error("File is empty.");
  }

  const headers = headerRow.map(normalizeHeader);
  const rows = dataRows
    .filter((dataRow) => dataRow.some((cell) => cell.trim() !== ""))
    .map<PreviewRow>((dataRow, rowIndex) => ({
      id: `takeoff-row-${rowIndex + 1}`,
      values: headers.reduce<Record<string, string>>(
        (values, header, cellIndex) => {
          values[header] = dataRow[cellIndex]?.trim() ?? "";
          return values;
        },
        {},
      ),
    }));

  if (rows.length === 0) {
    throw new Error("File is empty.");
  }

  return { headers, rows };
}

async function parseTakeoffFile(file: File): Promise<ParsedTakeoffFile> {
  const extension = file.name.split(".").pop()?.toLowerCase();

  if (!extension || !allowedFileExtensions.has(extension)) {
    throw new Error("Invalid file type. Upload a CSV, XLSX, or XLS file.");
  }

  if (file.size === 0) {
    throw new Error("File is empty.");
  }

  if (extension === "xlsx" || extension === "xls") {
    if (!EXCEL_IMPORT_ENABLED) {
      throw new Error("Excel import is temporarily disabled. Please export CSV.");
    }

    try {
      throw new Error("Excel import is temporarily disabled. Please export CSV.");
    } catch (error) {
      if (error instanceof Error) {
        throw error;
      }

      throw new Error("Excel parsing failed.");
    }
  }

  return rowsFromTable(parseCsv(await file.text()));
}

function normalizeHeader(value: string, index: number) {
  return value.trim() || `Column ${index + 1}`;
}

function guessColumnMap(headers: string[]): ColumnMap {
  const next = { ...emptyColumnMap };

  headers.forEach((header) => {
    const normalized = header.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

    for (const key of Object.keys(headerPatterns) as Exclude<ColumnKey, "ignore">[]) {
      if (!next[key] && headerPatterns[key].some((pattern) => pattern.test(normalized))) {
        next[key] = header;
        break;
      }
    }
  });

  return next;
}

function csvEscape(value: string | number) {
  const stringValue = String(value ?? "");

  if (/[",\n\r]/.test(stringValue)) {
    return `"${stringValue.replaceAll('"', '""')}"`;
  }

  return stringValue;
}

function normalizedRowsToCsv(rows: ValidatedRow[]) {
  const headers = [
    "itemName",
    "assemblyType",
    "quantity",
    "unit",
    "areaSf",
    "lengthLf",
    "volumeCy",
    "countEa",
    "notes",
    "warnings",
  ];
  const data = rows.map((row) => [
    row.itemName,
    row.assemblyType,
    row.quantity,
    row.unit,
    row.areaSf,
    row.lengthLf,
    row.volumeCy,
    row.countEa,
    row.notes,
    row.warnings.join("; "),
  ]);

  return [headers, ...data]
    .map((row) => row.map(csvEscape).join(","))
    .join("\n");
}

function numericValue(value: string) {
  const cleaned = value.replace(/[$,\s]/g, "");
  return Number.isFinite(Number(cleaned)) ? Number(cleaned) : 0;
}

function getCell(row: PreviewRow, columnMap: ColumnMap, key: ColumnKey) {
  const header = columnMap[key];
  return header ? row.values[header] ?? "" : "";
}

function validateRows(rows: PreviewRow[], columnMap: ColumnMap): ValidatedRow[] {
  const itemCounts = rows.reduce<Record<string, number>>((counts, row) => {
    const itemName = getCell(row, columnMap, "itemName").trim().toLowerCase();
    if (itemName) {
      counts[itemName] = (counts[itemName] ?? 0) + 1;
    }
    return counts;
  }, {});

  return rows.map((row) => {
    const itemName = getCell(row, columnMap, "itemName").trim();
    const assemblyType = getCell(row, columnMap, "assemblyType").trim();
    const unit = getCell(row, columnMap, "unit").trim();
    const quantity = numericValue(getCell(row, columnMap, "quantity"));
    const normalizedUnit = unit.toLowerCase();
    const areaSf =
      numericValue(getCell(row, columnMap, "areaSf")) ||
      (["sf", "sqft", "sq ft"].includes(normalizedUnit) ? quantity : 0);
    const lengthLf =
      numericValue(getCell(row, columnMap, "lengthLf")) ||
      (["lf", "lnft", "linear feet"].includes(normalizedUnit) ? quantity : 0);
    const volumeCy =
      numericValue(getCell(row, columnMap, "volumeCy")) ||
      (["cy", "cyd", "cubic yards"].includes(normalizedUnit) ? quantity : 0);
    const countEa =
      numericValue(getCell(row, columnMap, "countEa")) ||
      (["ea", "each", "count"].includes(normalizedUnit) ? quantity : 0);
    const warnings: string[] = [];

    if (!unit && quantity > 0) {
      warnings.push("Missing unit");
    }
    if (!quantity && !areaSf && !lengthLf && !volumeCy && !countEa) {
      warnings.push("Missing quantity");
    }
    if (assemblyType && !knownAssemblyTypes.has(assemblyType.toLowerCase())) {
      warnings.push("Unknown assembly type");
    }
    if (!assemblyType) {
      warnings.push("Missing assembly type");
    }
    if (itemName && itemCounts[itemName.toLowerCase()] > 1) {
      warnings.push("Duplicate item name");
    }
    if (
      (volumeCy > 0 && volumeCy < 0.1) ||
      areaSf > 100000 ||
      lengthLf > 10000 ||
      volumeCy > 5000 ||
      countEa > 10000
    ) {
      warnings.push("Quantity looks unusually high or low");
    }

    return {
      id: row.id,
      itemName,
      assemblyType,
      quantity,
      unit,
      areaSf,
      lengthLf,
      volumeCy,
      countEa,
      notes: getCell(row, columnMap, "notes").trim(),
      warnings,
    };
  });
}

export function TakeoffImportPage() {
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<PreviewRow[]>([]);
  const [columnMap, setColumnMap] = useState<ColumnMap>(emptyColumnMap);
  const [message, setMessage] = useState("");
  const [copyMessage, setCopyMessage] = useState("");
  const [sendMessage, setSendMessage] = useState("");

  const validatedRows = useMemo(
    () => validateRows(rows, columnMap),
    [rows, columnMap],
  );

  const warningCount = validatedRows.reduce(
    (total, row) => total + row.warnings.length,
    0,
  );
  const hasNormalizedRows = validatedRows.length > 0;

  async function handleFile(file: File | null) {
    if (!file) {
      return;
    }

    try {
      const parsed = await parseTakeoffFile(file);

      setHeaders(parsed.headers);
      setRows(parsed.rows);
      setColumnMap(guessColumnMap(parsed.headers));
      setMessage(`Loaded ${parsed.rows.length} rows.`);
      setCopyMessage("");
      setSendMessage("");
    } catch (error) {
      setHeaders([]);
      setRows([]);
      setColumnMap(emptyColumnMap);
      setMessage(
        error instanceof Error ? error.message : "Parsing failed.",
      );
    }
  }

  function updateColumnMap(key: ColumnKey, header: string) {
    setColumnMap((current) => {
      const next = { ...current };

      (Object.keys(next) as ColumnKey[]).forEach((currentKey) => {
        if (currentKey !== "ignore" && currentKey !== key && next[currentKey] === header) {
          next[currentKey] = "";
        }
      });

      next[key] = header;
      return next;
    });
  }

  function downloadSampleCsv() {
    const url = URL.createObjectURL(
      new Blob([sampleCsv], { type: "text/csv;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "durata-takeoff-import-sample.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  async function copyNormalizedRows() {
    if (validatedRows.length === 0) {
      setCopyMessage("No normalized rows to copy yet.");
      return;
    }

    const csv = normalizedRowsToCsv(validatedRows);

    try {
      await navigator.clipboard.writeText(csv);
      setCopyMessage("Normalized rows copied as CSV.");
    } catch {
      setCopyMessage("Clipboard copy failed. Select and copy from the preview.");
    }
  }

  function sendToNewEstimate() {
    if (validatedRows.length === 0) {
      setSendMessage("No normalized rows are ready to send.");
      return;
    }

    try {
      localStorage.setItem(
        PENDING_TAKEOFF_STORAGE_KEY,
        JSON.stringify({
          createdAt: new Date().toISOString(),
          rows: validatedRows,
        }),
      );
      setSendMessage(
        "Takeoff rows are ready. Open the Estimate Builder to add them.",
      );
    } catch {
      setSendMessage("Could not save pending takeoff rows in this browser.");
    }
  }

  return (
    <main className="space-y-6">
      <section className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm font-semibold uppercase tracking-wide text-durata-green">
            Takeoff Import
          </p>
          <h1 className="mt-2 text-3xl font-semibold text-concrete-900">
            Takeoff File Preview
          </h1>
          <p className="mt-2 max-w-3xl text-concrete-500">
            For now, export your Bluebeam or Excel takeoff as CSV, then upload
            the CSV here. Excel upload is temporarily disabled.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <button
            className="h-11 rounded-md border border-concrete-100 px-4 text-sm font-semibold text-concrete-900 hover:bg-concrete-50"
            type="button"
            onClick={downloadSampleCsv}
          >
            Download Sample CSV
          </button>
          <label className="inline-flex h-11 cursor-pointer items-center rounded-md bg-durata-green px-4 text-sm font-semibold text-white hover:bg-concrete-900">
            Upload CSV
            <input
              accept=".csv,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
              className="sr-only"
              type="file"
              onChange={(event) => {
                handleFile(event.target.files?.[0] ?? null);
                event.target.value = "";
              }}
            />
          </label>
          <span className="inline-flex h-11 items-center rounded-md border border-concrete-100 bg-concrete-50 px-4 text-sm font-semibold text-concrete-500">
            Excel disabled
          </span>
        </div>
      </section>

      <section className="rounded-lg border border-concrete-100 bg-concrete-50 p-5">
        <h2 className="text-lg font-semibold text-concrete-900">
          Import Instructions
        </h2>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-concrete-600">
          <li>Export Bluebeam, STACK, PlanSwift, or Excel takeoff data as CSV.</li>
          <li>Upload the CSV here and confirm the detected column mapping.</li>
          <li>Review row warnings before using the normalized data elsewhere.</li>
        </ol>
        <p className="mt-3 text-sm font-semibold text-concrete-700">
          Excel `.xlsx` and `.xls` parsing is temporarily disabled. Use CSV for
          this import screen.
        </p>
      </section>

      <section className="rounded-lg border border-concrete-100 bg-white p-5 shadow-sm">
        <h2 className="text-xl font-semibold text-concrete-900">
          Column Mapping
        </h2>
        {message ? (
          <p className="mt-2 text-sm font-semibold text-concrete-700">{message}</p>
        ) : null}
        {headers.length > 0 ? (
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {columnOptions
              .filter((option) => option.key !== "ignore")
              .map((option) => (
                <label
                  key={option.key}
                  className="space-y-2 text-sm font-medium text-concrete-900"
                >
                  <span>{option.label}</span>
                  <select
                    className="h-11 w-full rounded-md border border-concrete-100 px-3 text-sm outline-none focus:border-durata-green"
                    value={columnMap[option.key]}
                    onChange={(event) =>
                      updateColumnMap(option.key, event.target.value)
                    }
                  >
                    <option value="">Not mapped</option>
                    {headers.map((header) => (
                      <option key={header} value={header}>
                        {header}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
          </div>
        ) : (
          <p className="mt-4 text-sm text-concrete-500">
            No CSV loaded yet.
          </p>
        )}
      </section>

      <section className="rounded-lg border border-concrete-100 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-semibold text-concrete-900">
            Preview Rows
          </h2>
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm text-concrete-500">
              {validatedRows.length} rows, {warningCount} warnings
            </p>
            <button
              className="rounded-md border border-concrete-100 px-3 py-2 text-xs font-semibold text-concrete-900 hover:bg-concrete-50 disabled:cursor-not-allowed disabled:text-concrete-400"
              disabled={!hasNormalizedRows}
              type="button"
              onClick={copyNormalizedRows}
            >
              Copy Normalized Rows
            </button>
            <button
              className="rounded-md bg-durata-green px-3 py-2 text-xs font-semibold text-white hover:bg-concrete-900 disabled:cursor-not-allowed disabled:bg-concrete-300"
              disabled={!hasNormalizedRows}
              type="button"
              onClick={sendToNewEstimate}
            >
              Send to New Estimate
            </button>
          </div>
        </div>
        {copyMessage ? (
          <p className="mt-2 text-sm font-semibold text-concrete-700">
            {copyMessage}
          </p>
        ) : null}
        {sendMessage ? (
          <p className="mt-2 text-sm font-semibold text-concrete-700">
            {sendMessage}
          </p>
        ) : null}

        {validatedRows.length > 0 ? (
          <div className="mt-4 overflow-hidden rounded-lg border border-concrete-100">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="bg-concrete-50">
                <tr>
                  <th className="border-b border-concrete-100 p-3">Item</th>
                  <th className="border-b border-concrete-100 p-3">Assembly</th>
                  <th className="border-b border-concrete-100 p-3">Qty</th>
                  <th className="border-b border-concrete-100 p-3">Unit</th>
                  <th className="border-b border-concrete-100 p-3">Mapped Qty</th>
                  <th className="border-b border-concrete-100 p-3">Warnings</th>
                </tr>
              </thead>
              <tbody>
                {validatedRows.slice(0, 25).map((row) => (
                  <tr key={row.id}>
                    <td className="border-b border-concrete-100 p-3 font-medium text-concrete-900">
                      {row.itemName || "Unnamed item"}
                    </td>
                    <td className="border-b border-concrete-100 p-3 text-concrete-600">
                      {row.assemblyType || "-"}
                    </td>
                    <td className="border-b border-concrete-100 p-3 text-concrete-600">
                      {row.quantity || "-"}
                    </td>
                    <td className="border-b border-concrete-100 p-3 text-concrete-600">
                      {row.unit || "-"}
                    </td>
                    <td className="border-b border-concrete-100 p-3 text-concrete-600">
                      {[
                        row.volumeCy ? `${row.volumeCy} CY` : "",
                        row.areaSf ? `${row.areaSf} SF` : "",
                        row.lengthLf ? `${row.lengthLf} LF` : "",
                        row.countEa ? `${row.countEa} EA` : "",
                      ]
                        .filter(Boolean)
                        .join(", ") || "-"}
                    </td>
                    <td className="border-b border-concrete-100 p-3">
                      {row.warnings.length > 0 ? (
                        <span className="text-xs font-semibold text-amber-700">
                          {row.warnings.join("; ")}
                        </span>
                      ) : (
                        <span className="text-xs font-semibold text-durata-green">
                          Ready
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="mt-4 rounded-lg border border-dashed border-concrete-100 bg-concrete-50 p-4 text-sm text-concrete-500">
            Uploaded rows will preview here.
          </div>
        )}
      </section>
    </main>
  );
}
