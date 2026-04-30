"use client";

import { useMemo, useState } from "react";

type CellValue = string | number | null;

type SheetData = {
  name: string;
  rows: CellValue[][];
};

type CostColumnType = "labor" | "material" | "equipment" | "subcontractor";

type CostColumnDetection = {
  type: CostColumnType;
  columnIndex: number;
  label: string;
};

type TotalLevel = "subtotal" | "markup" | "final";
type CandidateGroup = "scope" | "building" | "project";

type TotalCandidate = {
  id: string;
  sheetName: string;
  sectionLabel: string;
  level: TotalLevel;
  rowIndex: number;
  sourceText: string;
  cost: number | null;
  bid: number | null;
  grossMargin: number | null;
  confidence: number;
};

type SheetAnalysis = {
  sheetName: string;
  lineItemRows: number[];
  estimateRows: number[];
  totalRows: number[];
  subtotalRows: number[];
  markupRows: number[];
  finalTotalRows: number[];
  costColumns: CostColumnDetection[];
  totalCandidates: TotalCandidate[];
  totalCost: number | null;
  totalBid: number | null;
  grossMargin: number | null;
};

type WorkbookState = {
  sheets: SheetData[];
  analyses: SheetAnalysis[];
};

type DetectionType =
  | "Scope rows"
  | "Quantity/unit rows"
  | "Subtotal rows"
  | "Total bid amount"
  | "Gross margin"
  | "Cost columns";

const detectionTypes: DetectionType[] = [
  "Scope rows",
  "Quantity/unit rows",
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
  const [fileSize, setFileSize] = useState("");
  const [message, setMessage] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [selectedSheets, setSelectedSheets] = useState<string[]>([]);
  const [selectedTotalId, setSelectedTotalId] = useState("");
  const [showHighConfidenceOnly, setShowHighConfidenceOnly] = useState(false);
  const [workbook, setWorkbook] = useState<WorkbookState>({
    sheets: [],
    analyses: [],
  });

  const sheetNames = useMemo(
    () => workbook.sheets.map((sheet) => sheet.name),
    [workbook.sheets],
  );

  const selectedSheetData = useMemo(() => {
    const activeNames =
      selectedSheets.length > 0 ? selectedSheets : sheetNames.slice(0, 1);

    return activeNames
      .map((name) => {
        const sheet = workbook.sheets.find((item) => item.name === name);
        const analysis = workbook.analyses.find(
          (item) => item.sheetName === name,
        );

        if (!sheet || !analysis) {
          return null;
        }

        return { sheet, analysis };
      })
      .filter(Boolean) as { sheet: SheetData; analysis: SheetAnalysis }[];
  }, [selectedSheets, sheetNames, workbook]);

  const summary = useMemo(
    () => summarizeWorkbook(workbook.analyses, selectedTotalId),
    [selectedTotalId, workbook.analyses],
  );
  const visibleTotalCandidates = useMemo(() => {
    if (!showHighConfidenceOnly) {
      return summary.candidates;
    }

    return summary.candidates.filter((candidate) => candidate.confidence >= 70);
  }, [showHighConfidenceOnly, summary.candidates]);

  async function handleFile(file: File | null) {
    if (!file) {
      return;
    }

    const extension = file.name.split(".").pop()?.toLowerCase();

    setFileName(file.name);
    setFileSize(formatFileSize(file.size));
    setSelectedSheets([]);
    setSelectedTotalId("");
    setShowHighConfidenceOnly(false);
    setWorkbook({ sheets: [], analyses: [] });
    setMessage("");

    if (!["xlsx", "xls"].includes(extension ?? "")) {
      setMessage("Upload an .xlsx or .xls estimate workbook.");
      return;
    }

    if (extension === "xls") {
      setMessage(
        "Legacy .xls files are not readable in this safe browser-only reader yet. Save the workbook as .xlsx and upload it again.",
      );
      return;
    }

    try {
      setIsLoading(true);
      const parsedSheets = await parseXlsxWorkbook(file);
      const populatedSheets = parsedSheets.filter((sheet) =>
        sheet.rows.some((row) => row.some((cell) => cell !== null && cell !== "")),
      );

      if (populatedSheets.length === 0) {
        setMessage("No readable worksheet data was found in this workbook.");
        return;
      }

      setWorkbook({
        sheets: populatedSheets,
        analyses: populatedSheets.map(analyzeSheet),
      });
      setSelectedSheets(populatedSheets.slice(0, 1).map((sheet) => sheet.name));
      setMessage(
        `Workbook loaded. ${populatedSheets.length} sheet${
          populatedSheets.length === 1 ? "" : "s"
        } ready for review.`,
      );
    } catch (error) {
      console.error("Excel reader failed:", error);
      setMessage(
        "Unable to inspect this workbook safely. Confirm it is a valid .xlsx file and try again.",
      );
    } finally {
      setIsLoading(false);
    }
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
          {isLoading ? "Reading Workbook..." : "Upload Excel Workbook"}
          <input
            accept=".xlsx,.xls"
            className="sr-only"
            disabled={isLoading}
            type="file"
            onChange={(event) => {
              void handleFile(event.target.files?.[0] ?? null);
              event.target.value = "";
            }}
          />
        </label>
      </section>

      <section className="grid gap-3 md:grid-cols-2">
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4">
          <p className="text-sm font-semibold text-amber-900">
            AI detection only - verify before use.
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
            Safe browser-only .xlsx inspection is active. This page does not
            modify estimate data.
          </p>
          {fileName ? (
            <div className="mt-3 rounded-md bg-concrete-50 p-3 text-sm text-concrete-700">
              <p className="font-semibold">Selected file: {fileName}</p>
              {fileSize ? <p className="mt-1">File size: {fileSize}</p> : null}
            </div>
          ) : null}
          {message ? (
            <p className="mt-2 text-sm font-semibold text-concrete-700">
              {message}
            </p>
          ) : null}
        </div>
      </section>

      <section className="rounded-lg border border-concrete-100 bg-white p-5 shadow-sm">
        <h2 className="text-xl font-semibold text-concrete-900">
          Detected Estimate Summary
        </h2>
        <p className="mt-1 text-sm text-concrete-500">
          Review these detected values against the workbook before relying on
          them. Cost and bid values are only compared when they are selected
          from the same detected section.
        </p>
        {summary.candidates.length > 1 ? (
          <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-4">
            <p className="text-sm font-semibold text-amber-900">
              Multiple final totals detected - verify selection.
            </p>
            <p className="mt-1 text-sm text-amber-800">
              Do not assume one worksheet total is the project total. Select the
              section total that should be used for the summary.
            </p>
          </div>
        ) : null}
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          <SummaryMetric
            label="Total Cost"
            value={
              summary.totalCost !== null
                ? formatCurrency(summary.totalCost)
                : summary.requiresSelection
                  ? "Select total"
                  : "Not detected"
            }
          />
          <SummaryMetric
            label="Total Bid"
            value={
              summary.totalBid !== null
                ? formatCurrency(summary.totalBid)
                : summary.requiresSelection
                  ? "Select total"
                  : "Not detected"
            }
          />
          <SummaryMetric
            label="Gross Margin"
            value={
              summary.grossMargin !== null
                ? `${summary.grossMargin.toFixed(1)}%`
                : "Not detected"
            }
          />
        </div>
        {summary.candidates.length > 0 ? (
          <div className="mt-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-semibold text-concrete-900">
                Filtered totals (likely final values)
              </h3>
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 text-sm font-semibold text-concrete-700">
                  <input
                    checked={showHighConfidenceOnly}
                    type="checkbox"
                    onChange={(event) =>
                      setShowHighConfidenceOnly(event.target.checked)
                    }
                  />
                  Show only high-confidence totals
                </label>
                {summary.recommendedCandidate ? (
                  <span className="rounded-full bg-durata-green px-3 py-1 text-xs font-semibold text-white">
                    Recommended:{" "}
                    {candidateGroupLabel(
                      getCandidateGroup(summary.recommendedCandidate),
                    )}
                  </span>
                ) : null}
              </div>
            </div>
            {showHighConfidenceOnly && visibleTotalCandidates.length === 0 ? (
              <div className="mt-3 rounded-lg border border-concrete-100 bg-concrete-50 p-3 text-sm text-concrete-500">
                No high-confidence totals found. Turn off the filter to review
                all detected candidates.
              </div>
            ) : null}
            <div className="mt-3 space-y-4">
              {getGroupedCandidates(visibleTotalCandidates).map((group) => (
                <div key={group.group}>
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-concrete-500">
                    {candidateGroupLabel(group.group)}
                  </h4>
                  <div className="mt-2 grid gap-2">
                    {group.candidates.map((candidate) => {
                      const isRecommended =
                        summary.recommendedCandidate?.id === candidate.id;
                      const warnings = getCandidateWarnings(candidate);

                      return (
                        <label
                          key={candidate.id}
                          className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm ${
                            selectedTotalId === candidate.id
                              ? "border-durata-green bg-emerald-50"
                              : isRecommended
                                ? "border-durata-green bg-durata-green/5"
                                : "border-concrete-100 bg-white hover:bg-concrete-50"
                          }`}
                        >
                          <input
                            checked={selectedTotalId === candidate.id}
                            className="mt-1"
                            name="selectedTotal"
                            type="radio"
                            onChange={() => setSelectedTotalId(candidate.id)}
                          />
                          <span className="min-w-0 flex-1">
                            <span className="flex flex-wrap items-center gap-2 font-semibold text-concrete-900">
                              {formatCandidateTitle(candidate)}
                              {isRecommended ? (
                                <span className="rounded-full bg-durata-green px-2 py-0.5 text-xs text-white">
                                  Most likely project total
                                </span>
                              ) : null}
                              <span className="rounded-full bg-concrete-100 px-2 py-0.5 text-xs text-concrete-700">
                                Confidence: {candidate.confidence}%
                              </span>
                            </span>
                            <span className="mt-1 block text-concrete-500">
                              {candidate.sheetName}, row {candidate.rowIndex + 1} -{" "}
                              {titleCase(candidate.level)}
                            </span>
                            <span className="mt-1 block text-concrete-500">
                              {getCandidateExplanation(candidate)}
                            </span>
                            <span className="mt-2 block text-concrete-700">
                              Cost:{" "}
                              {candidate.cost !== null
                                ? formatCurrency(candidate.cost)
                                : "Not detected"}{" "}
                              | Bid:{" "}
                              {candidate.bid !== null
                                ? formatCurrency(candidate.bid)
                                : "Not detected"}
                            </span>
                            {warnings.length > 0 ? (
                              <span className="mt-2 block text-amber-700">
                                {warnings.join(" ")}
                              </span>
                            ) : null}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </section>

      <section className="rounded-lg border border-concrete-100 bg-white p-5 shadow-sm">
        <h2 className="text-xl font-semibold text-concrete-900">
          Sheet Selection
        </h2>
        <p className="mt-1 text-sm text-concrete-500">
          Select one or more workbook sheets to inspect.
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
            Sheet names will appear here after a readable .xlsx workbook is
            uploaded.
          </div>
        )}
      </section>

      <section className="rounded-lg border border-concrete-100 bg-white p-5 shadow-sm">
        <h2 className="text-xl font-semibold text-concrete-900">
          Detection Logic
        </h2>
        <p className="mt-1 text-sm text-concrete-500">
          The reader looks for estimating patterns without assuming all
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
              Preview tables highlight likely estimating regions, total rows,
              and detected cost columns.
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

        {selectedSheetData.length > 0 ? (
          <div className="mt-4 space-y-5">
            {selectedSheetData.map(({ sheet, analysis }) => (
              <SheetPreview
                key={sheet.name}
                analysis={analysis}
                sheet={sheet}
              />
            ))}
          </div>
        ) : (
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
                    {fileName || "No workbook selected"}
                  </td>
                  <td className="border-b border-concrete-100 p-3 text-concrete-500">
                    Workbook rows will preview here once a readable workbook is
                    uploaded.
                  </td>
                  <td className="border-b border-concrete-100 p-3 text-concrete-500">
                    Scope rows, cost columns, subtotals, total bid amount, and
                    margin values will be highlighted after parsing.
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}

function SummaryMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-concrete-100 bg-concrete-50 p-4">
      <p className="text-sm font-semibold text-concrete-500">{label}</p>
      <p className="mt-2 text-2xl font-semibold text-concrete-900">{value}</p>
    </div>
  );
}

function SheetPreview({
  analysis,
  sheet,
}: {
  analysis: SheetAnalysis;
  sheet: SheetData;
}) {
  const previewRows = sheet.rows.slice(0, 40);
  const columnCount = Math.min(
    12,
    Math.max(1, ...previewRows.map((row) => row.length)),
  );

  return (
    <div className="rounded-lg border border-concrete-100">
      <div className="border-b border-concrete-100 bg-concrete-50 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-semibold text-concrete-900">
              {sheet.name}
            </h3>
            <p className="mt-1 text-sm text-concrete-500">
              {analysis.lineItemRows.length} line items,{" "}
              {analysis.subtotalRows.length} subtotals,{" "}
              {analysis.markupRows.length} markup rows,{" "}
              {analysis.finalTotalRows.length} final totals,{" "}
              {analysis.costColumns.length} cost columns detected.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {analysis.costColumns.length > 0 ? (
              analysis.costColumns.map((column) => (
                <span
                  key={`${column.type}-${column.columnIndex}`}
                  className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-concrete-700"
                >
                  {column.label}: {columnLetter(column.columnIndex)}
                </span>
              ))
            ) : (
              <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-concrete-500">
                No cost columns detected
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="grid gap-3 border-b border-concrete-100 p-4 md:grid-cols-3">
        <SummaryMetric
          label="Detected Total Cost"
          value={
            analysis.totalCost !== null
              ? formatCurrency(analysis.totalCost)
              : "Not detected"
          }
        />
        <SummaryMetric
          label="Detected Total Bid"
          value={
            analysis.totalBid !== null
              ? formatCurrency(analysis.totalBid)
              : "Not detected"
          }
        />
        <SummaryMetric
          label="Detected Gross Margin"
          value={
            analysis.grossMargin !== null
              ? `${analysis.grossMargin.toFixed(1)}%`
              : "Not detected"
          }
        />
      </div>

      {analysis.totalCandidates.length > 0 ? (
        <div className="border-b border-concrete-100 p-4">
          <h4 className="text-sm font-semibold text-concrete-900">
            Filtered totals (likely final values)
          </h4>
          <p className="mt-1 text-sm text-concrete-500">
            Markup, overhead, profit, contingency, bonds, and insurance rows are
            excluded from this list.
          </p>
          <div className="mt-3 grid gap-2">
            {analysis.totalCandidates.map((candidate) => (
              <div
                key={candidate.id}
                className="rounded-md border border-concrete-100 bg-white p-3 text-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold text-concrete-900">
                    {formatCandidateTitle(candidate)}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <span className="rounded-full bg-concrete-50 px-2 py-1 text-xs font-semibold text-concrete-600">
                      {candidateGroupLabel(getCandidateGroup(candidate))} - row{" "}
                      {candidate.rowIndex + 1}
                    </span>
                    <span className="rounded-full bg-concrete-50 px-2 py-1 text-xs font-semibold text-concrete-600">
                      Confidence: {candidate.confidence}%
                    </span>
                  </div>
                </div>
                <p className="mt-1 text-concrete-500">
                  {getCandidateExplanation(candidate)}
                </p>
                <p className="mt-2 text-concrete-700">
                  Cost:{" "}
                  {candidate.cost !== null
                    ? formatCurrency(candidate.cost)
                    : "Not detected"}{" "}
                  | Bid:{" "}
                  {candidate.bid !== null
                    ? formatCurrency(candidate.bid)
                    : "Not detected"}{" "}
                  | Margin:{" "}
                  {candidate.grossMargin !== null
                    ? `${candidate.grossMargin.toFixed(1)}%`
                    : "Select matching cost and bid"}
                </p>
                {getCandidateWarnings(candidate).length > 0 ? (
                  <p className="mt-2 text-amber-700">
                    {getCandidateWarnings(candidate).join(" ")}
                  </p>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] border-collapse text-left text-xs">
          <thead className="bg-concrete-50">
            <tr>
              <th className="border-b border-concrete-100 p-2 text-concrete-500">
                Row
              </th>
              {Array.from({ length: columnCount }).map((_, index) => (
                <th
                  key={index}
                  className={`border-b border-concrete-100 p-2 text-concrete-500 ${
                    analysis.costColumns.some(
                      (column) => column.columnIndex === index,
                    )
                      ? "bg-emerald-50"
                      : ""
                  }`}
                >
                  {columnLetter(index)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {previewRows.map((row, rowIndex) => {
              const isLineItemRow = analysis.lineItemRows.includes(rowIndex);
              const isSubtotalRow = analysis.subtotalRows.includes(rowIndex);
              const isMarkupRow = analysis.markupRows.includes(rowIndex);
              const isFinalTotalRow = analysis.finalTotalRows.includes(rowIndex);

              return (
                <tr
                  key={rowIndex}
                  className={
                    isFinalTotalRow
                      ? "bg-amber-50"
                      : isMarkupRow
                        ? "bg-violet-50"
                        : isSubtotalRow
                          ? "bg-yellow-50"
                          : isLineItemRow
                        ? "bg-emerald-50/60"
                        : ""
                  }
                >
                  <td className="border-b border-concrete-100 p-2 font-semibold text-concrete-500">
                    {rowIndex + 1}
                  </td>
                  {Array.from({ length: columnCount }).map((_, columnIndex) => (
                    <td
                      key={columnIndex}
                      className={`max-w-[220px] truncate border-b border-concrete-100 p-2 text-concrete-700 ${
                        analysis.costColumns.some(
                          (column) => column.columnIndex === columnIndex,
                        )
                          ? "bg-emerald-50"
                          : ""
                      }`}
                      title={formatCell(row[columnIndex])}
                    >
                      {formatCell(row[columnIndex])}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

async function parseXlsxWorkbook(file: File): Promise<SheetData[]> {
  const buffer = await file.arrayBuffer();
  const entries = await readZipEntries(buffer);
  const workbookXml = entries.get("xl/workbook.xml");
  const workbookRelsXml = entries.get("xl/_rels/workbook.xml.rels");

  if (!workbookXml || !workbookRelsXml) {
    throw new Error("Workbook metadata was not found.");
  }

  const workbookDoc = parseXml(workbookXml);
  const relsDoc = parseXml(workbookRelsXml);
  const sharedStrings = parseSharedStrings(entries.get("xl/sharedStrings.xml"));
  const relTargets = new Map<string, string>();

  getElements(relsDoc, "Relationship").forEach((relationship) => {
    const id = relationship.getAttribute("Id");
    const target = relationship.getAttribute("Target");

    if (id && target) {
      relTargets.set(id, target.replace(/^\/?xl\//, ""));
    }
  });

  return getElements(workbookDoc, "sheet").map((sheet, index) => {
    const name = sheet.getAttribute("name") || `Sheet ${index + 1}`;
    const relId =
      sheet.getAttribute("r:id") ||
      sheet.getAttribute("id") ||
      sheet.getAttributeNS(
        "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
        "id",
      );
    const target = relId ? relTargets.get(relId) : null;
    const normalizedTarget = target
      ? `xl/${target.replace(/^\//, "")}`
      : `xl/worksheets/sheet${index + 1}.xml`;
    const sheetXml = entries.get(normalizedTarget);

    return {
      name,
      rows: sheetXml ? parseSheetRows(sheetXml, sharedStrings) : [],
    };
  });
}

async function readZipEntries(buffer: ArrayBuffer) {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const entries = new Map<string, string>();
  const decoder = new TextDecoder();
  const eocdOffset = findEndOfCentralDirectory(view);

  if (eocdOffset < 0) {
    throw new Error("Invalid .xlsx zip container.");
  }

  const centralDirectoryOffset = view.getUint32(eocdOffset + 16, true);
  const centralDirectoryEntries = view.getUint16(eocdOffset + 10, true);
  let offset = centralDirectoryOffset;

  for (let index = 0; index < centralDirectoryEntries; index += 1) {
    if (view.getUint32(offset, true) !== 0x02014b50) {
      break;
    }

    const compressionMethod = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const fileNameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const localHeaderOffset = view.getUint32(offset + 42, true);
    const fileName = decoder.decode(
      bytes.slice(offset + 46, offset + 46 + fileNameLength),
    );

    const localFileNameLength = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLength = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localFileNameLength + localExtraLength;
    const compressedData = bytes.slice(dataStart, dataStart + compressedSize);
    const text = await inflateZipEntry(compressedData, compressionMethod);

    entries.set(fileName, text);
    offset += 46 + fileNameLength + extraLength + commentLength;
  }

  return entries;
}

function findEndOfCentralDirectory(view: DataView) {
  for (let offset = view.byteLength - 22; offset >= 0; offset -= 1) {
    if (view.getUint32(offset, true) === 0x06054b50) {
      return offset;
    }
  }

  return -1;
}

async function inflateZipEntry(data: Uint8Array, compressionMethod: number) {
  const decoder = new TextDecoder();

  if (compressionMethod === 0) {
    return decoder.decode(data);
  }

  if (compressionMethod !== 8) {
    throw new Error("Unsupported workbook compression.");
  }

  const blobPart = data.buffer.slice(
    data.byteOffset,
    data.byteOffset + data.byteLength,
  ) as ArrayBuffer;
  const stream = new Blob([blobPart]).stream().pipeThrough(
    new DecompressionStream("deflate-raw" as CompressionFormat),
  );
  const inflated = await new Response(stream).arrayBuffer();

  return decoder.decode(inflated);
}

function parseXml(xml: string) {
  const doc = new DOMParser().parseFromString(xml, "application/xml");

  if (doc.querySelector("parsererror")) {
    throw new Error("Unable to parse workbook XML.");
  }

  return doc;
}

function parseSharedStrings(xml?: string) {
  if (!xml) {
    return [];
  }

  const doc = parseXml(xml);

  return getElements(doc, "si").map((item) =>
    getElements(item, "t")
      .map((text) => text.textContent ?? "")
      .join(""),
  );
}

function parseSheetRows(xml: string, sharedStrings: string[]) {
  const doc = parseXml(xml);
  const rows: CellValue[][] = [];

  getElements(doc, "row").forEach((rowElement) => {
    const row: CellValue[] = [];

    getElements(rowElement, "c").forEach((cell) => {
      const reference = cell.getAttribute("r") || "";
      const columnIndex = columnIndexFromReference(reference);
      row[columnIndex] = parseCellValue(cell, sharedStrings);
    });

    rows.push(row.map((cell) => cell ?? null));
  });

  return rows;
}

function parseCellValue(cell: Element, sharedStrings: string[]) {
  const type = cell.getAttribute("t");
  const value = getElements(cell, "v")[0]?.textContent ?? "";

  if (type === "s") {
    return sharedStrings[Number(value)] ?? "";
  }

  if (type === "inlineStr") {
    return getElements(cell, "t")
      .map((text) => text.textContent ?? "")
      .join("");
  }

  const numeric = parseNumber(value);

  if (numeric !== null) {
    return numeric;
  }

  return value;
}

function analyzeSheet(sheet: SheetData): SheetAnalysis {
  try {
    const lineItemRows: number[] = [];
    const estimateRows: number[] = [];
    const totalRows: number[] = [];
    const subtotalRows: number[] = [];
    const markupRows: number[] = [];
    const finalTotalRows: number[] = [];
    const costColumns = detectCostColumns(sheet.rows);
    const rawCandidates: TotalCandidate[] = [];
    let currentSection = sheet.name;

    sheet.rows.forEach((row, rowIndex) => {
      const rowText = rowTextValue(row);
      const numbers = rowNumbers(row);
      const hasDescription = row.some(
        (cell) => typeof cell === "string" && cell.trim().length >= 3,
      );
      const hasEstimateShape = hasDescription && numbers.length > 0;
      const hasSubtotalLanguage = isSubtotalRow(rowText);
      const hasMarkupLanguage = isMarkupRow(rowText);
      const hasFinalTotalLanguage = isFinalTotalRow(rowText);
      const hasTotalLanguage =
        hasSubtotalLanguage || hasMarkupLanguage || hasFinalTotalLanguage;

      if (
        hasDescription &&
        numbers.length === 0 &&
        rowText.length >= 3 &&
        !hasTotalLanguage
      ) {
        currentSection = cleanSectionLabel(rowText);
      }

      if (hasEstimateShape && !hasTotalLanguage && !hasMarkupLanguage) {
        lineItemRows.push(rowIndex);
        estimateRows.push(rowIndex);
      }

      if (hasTotalLanguage) {
        totalRows.push(rowIndex);
      }

      if (hasSubtotalLanguage) {
        subtotalRows.push(rowIndex);
      }

      if (hasMarkupLanguage) {
        markupRows.push(rowIndex);
      }

      if (hasFinalTotalLanguage) {
        finalTotalRows.push(rowIndex);
      }

      if (numbers.length > 0) {
        const rowMax = Math.max(...numbers);
        const sectionLabel = getCandidateSectionLabel(
          rowText,
          currentSection,
          sheet.name,
        );

        if (hasSubtotalLanguage || hasFinalTotalLanguage) {
          rawCandidates.push({
            id: `${sheet.name}-${rowIndex}`,
            sheetName: sheet.name,
            sectionLabel,
            level: hasFinalTotalLanguage ? "final" : "subtotal",
            rowIndex,
            sourceText: rowText,
            cost: isCostTotalRow(rowText) || hasSubtotalLanguage ? rowMax : null,
            bid: isBidTotalRow(rowText) || hasFinalTotalLanguage ? rowMax : null,
            grossMargin: detectMarginFromNumbers(rowText, numbers),
            confidence: 0,
          });
        } else if (hasMarkupLanguage) {
          rawCandidates.push({
            id: `${sheet.name}-${rowIndex}`,
            sheetName: sheet.name,
            sectionLabel,
            level: "markup",
            rowIndex,
            sourceText: rowText,
            cost: null,
            bid: null,
            grossMargin: detectMarginFromNumbers(rowText, numbers),
            confidence: 0,
          });
        }
      }
    });

    const scoredCandidates = mergeTotalCandidates(rawCandidates).map(
      (candidate) => ({
        ...candidate,
        confidence: calculateCandidateConfidence(
          candidate,
          sheet.rows.length,
          markupRows,
          totalRows,
        ),
      }),
    );
    const totalCandidates = filterValidTotalCandidates(
      scoredCandidates,
      sheet.rows.length,
    );
    const preferredCandidate = choosePreferredCandidate(totalCandidates);

    return {
      sheetName: sheet.name,
      lineItemRows,
      estimateRows,
      totalRows,
      subtotalRows,
      markupRows,
      finalTotalRows,
      costColumns,
      totalCandidates,
      totalCost: preferredCandidate?.cost ?? null,
      totalBid: preferredCandidate?.bid ?? null,
      grossMargin: preferredCandidate?.grossMargin ?? null,
    };
  } catch (error) {
    console.error("Sheet analysis failed:", error);
    return {
      sheetName: sheet.name,
      lineItemRows: [],
      estimateRows: [],
      totalRows: [],
      subtotalRows: [],
      markupRows: [],
      finalTotalRows: [],
      costColumns: [],
      totalCandidates: [],
      totalCost: null,
      totalBid: null,
      grossMargin: null,
    };
  }
}

function detectCostColumns(rows: CellValue[][]): CostColumnDetection[] {
  const detected = new Map<CostColumnType, CostColumnDetection>();

  rows.slice(0, 30).forEach((row) => {
    row.forEach((cell, columnIndex) => {
      if (typeof cell !== "string") {
        return;
      }

      const value = cell.toLowerCase();
      const type = getCostColumnType(value);

      if (type && !detected.has(type)) {
        detected.set(type, {
          type,
          columnIndex,
          label: titleCase(type),
        });
      }
    });
  });

  return Array.from(detected.values());
}

function getCostColumnType(value: string): CostColumnType | null {
  if (/\blabor|manhours|man\s*hours\b/.test(value)) {
    return "labor";
  }

  if (/\bmaterial|concrete|rebar\b/.test(value)) {
    return "material";
  }

  if (/\bequipment|pump|rental\b/.test(value)) {
    return "equipment";
  }

  if (/\bsubcontract|sub\b/.test(value)) {
    return "subcontractor";
  }

  return null;
}

function detectColumnTotal(rows: CellValue[][], columns: CostColumnDetection[]) {
  const columnIndexes = columns.map((column) => column.columnIndex);

  if (columnIndexes.length === 0) {
    return null;
  }

  return rows.reduce((sum, row) => {
    const rowSum = columnIndexes.reduce((columnSum, columnIndex) => {
      const value = typeof row[columnIndex] === "number" ? row[columnIndex] : 0;
      return columnSum + value;
    }, 0);

    return sum + rowSum;
  }, 0);
}

function summarizeWorkbook(analyses: SheetAnalysis[], selectedTotalId: string) {
  const candidates = analyses
    .flatMap((analysis) => analysis.totalCandidates)
    .sort(
      (first, second) =>
        second.confidence - first.confidence ||
        candidateRank(second) - candidateRank(first),
    );
  const recommendedCandidate = candidates[0] ?? null;
  const selectedCandidate =
    candidates.find((candidate) => candidate.id === selectedTotalId) ?? null;
  const totalCost = selectedCandidate?.cost ?? null;
  const totalBid = selectedCandidate?.bid ?? null;
  const calculatedMargin =
    selectedCandidate?.grossMargin ??
    (totalCost !== null && totalBid !== null && totalBid > 0
      ? ((totalBid - totalCost) / totalBid) * 100
      : null);

  return {
    candidates,
    recommendedCandidate,
    requiresSelection: candidates.length > 0 && !selectedCandidate,
    totalCost,
    totalBid,
    grossMargin: calculatedMargin,
  };
}

function mergeTotalCandidates(candidates: TotalCandidate[]) {
  const bySection = new Map<string, TotalCandidate>();

  candidates.forEach((candidate) => {
    const key = `${candidate.sheetName}-${candidate.sectionLabel}-${candidate.level}`;
    const existing = bySection.get(key);

    if (!existing) {
      bySection.set(key, candidate);
      return;
    }

    const cost = candidate.cost ?? existing.cost;
    const bid = candidate.bid ?? existing.bid;
    const grossMargin =
      candidate.grossMargin ??
      existing.grossMargin ??
      (cost !== null && bid !== null && bid > 0
        ? ((bid - cost) / bid) * 100
        : null);

    bySection.set(key, {
      ...existing,
      cost,
      bid,
      grossMargin,
      confidence: Math.max(existing.confidence, candidate.confidence),
      sourceText: `${existing.sourceText} ${candidate.sourceText}`.trim(),
    });
  });

  return Array.from(bySection.values()).map((candidate) => ({
    ...candidate,
    grossMargin:
      candidate.grossMargin ??
      (candidate.cost !== null && candidate.bid !== null && candidate.bid > 0
        ? ((candidate.bid - candidate.cost) / candidate.bid) * 100
        : null),
  }));
}

function choosePreferredCandidate(candidates: TotalCandidate[]) {
  return (
    [...candidates].sort(
      (first, second) =>
        second.confidence - first.confidence ||
        candidateRank(second) - candidateRank(first),
    )[0] ??
    candidates.find(
      (candidate) =>
        candidate.level === "final" &&
        candidate.cost !== null &&
        candidate.bid !== null,
    ) ??
    candidates.find(
      (candidate) => candidate.cost !== null && candidate.bid !== null,
    ) ??
    candidates.find((candidate) => candidate.level === "final") ??
    candidates[0]
  );
}

function calculateCandidateConfidence(
  candidate: TotalCandidate,
  rowCount: number,
  markupRows: number[],
  totalRows: number[],
) {
  let score = 0;

  if (/\b(total\s+bid|contract)\b/i.test(candidate.sourceText)) {
    score += 30;
  }

  if (rowCount > 0 && candidate.rowIndex >= rowCount * 0.75) {
    score += 25;
  }

  if (markupRows.some((rowIndex) => rowIndex < candidate.rowIndex)) {
    score += 20;
  }

  if (candidate.cost !== null && candidate.bid !== null) {
    score += 15;
  }

  if (/\bsummary\b/i.test(candidate.sheetName)) {
    score += 10;
  }

  if (getCandidateGroup(candidate) === "scope") {
    score -= 20;
  }

  if (totalRows.some((rowIndex) => rowIndex > candidate.rowIndex)) {
    score -= 15;
  }

  return Math.max(0, Math.min(100, score));
}

function filterValidTotalCandidates(
  candidates: TotalCandidate[],
  rowCount: number,
) {
  const nonMarkupCandidates = candidates.filter(
    (candidate) =>
      candidate.level !== "markup" && !isMarkupOnlyTotal(candidate.sourceText),
  );

  const values = nonMarkupCandidates
    .map(getCandidateValue)
    .filter((value): value is number => value !== null);
  const largestValues = [...values]
    .sort((first, second) => second - first)
    .slice(0, Math.max(3, Math.ceil(values.length * 0.25)));

  return nonMarkupCandidates
    .filter((candidate) => {
      const value = getCandidateValue(candidate);
      const nearBottom = rowCount > 0 && candidate.rowIndex >= rowCount * 0.6;
      const onSummarySheet = /\bsummary\b/i.test(candidate.sheetName);
      const isLargeValue =
        value !== null &&
        (largestValues.includes(value) ||
          value >= Math.max(...values, 0) * 0.75);
      const followedByLargerTotal = nonMarkupCandidates.some((other) => {
        const otherValue = getCandidateValue(other);

        return (
          other.rowIndex > candidate.rowIndex &&
          otherValue !== null &&
          value !== null &&
          otherValue > value
        );
      });

      return (
        (nearBottom || onSummarySheet) &&
        isLargeValue &&
        !followedByLargerTotal
      );
    })
    .sort(
      (first, second) =>
        second.confidence - first.confidence ||
        candidateRank(second) - candidateRank(first),
    )
    .slice(0, 3);
}

function isMarkupOnlyTotal(text: string) {
  return /\b(markup|mark-up|oh|o\/h|overhead|profit|contingency|bond|bonds|insurance)\b/i.test(
    text,
  );
}

function getCandidateValue(candidate: TotalCandidate) {
  return candidate.bid ?? candidate.cost;
}

function getGroupedCandidates(candidates: TotalCandidate[]) {
  const groups: { group: CandidateGroup; candidates: TotalCandidate[] }[] = [
    { group: "project", candidates: [] },
    { group: "building", candidates: [] },
    { group: "scope", candidates: [] },
  ];

  candidates.forEach((candidate) => {
    const group = getCandidateGroup(candidate);
    groups.find((item) => item.group === group)?.candidates.push(candidate);
  });

  return groups.filter((group) => group.candidates.length > 0);
}

function getCandidateGroup(candidate: TotalCandidate): CandidateGroup {
  const value = `${candidate.sectionLabel} ${candidate.sheetName}`.toLowerCase();

  if (/\b(building|bldg|phase|area|level)\b/i.test(value)) {
    return "building";
  }

  if (
    /\b(retaining|wall|slab|footing|foundation|column|stair|sidewalk|pad|curb|scope)\b/i.test(
      candidate.sectionLabel,
    ) &&
    !/\b(project|summary|grand|overall)\b/i.test(candidate.sheetName)
  ) {
    return "scope";
  }

  if (
    candidate.level === "final" ||
    /\b(project|summary|grand|overall|contract|proposal|total\s+bid)\b/i.test(
      value,
    )
  ) {
    return "project";
  }

  return "scope";
}

function candidateRank(candidate: TotalCandidate) {
  const groupWeight = {
    project: 300,
    building: 200,
    scope: 100,
  }[getCandidateGroup(candidate)];
  const completenessWeight =
    candidate.cost !== null && candidate.bid !== null
      ? 30
      : candidate.bid !== null
        ? 20
        : candidate.cost !== null
          ? 10
          : 0;
  const levelWeight =
    candidate.level === "final" ? 3 : candidate.level === "subtotal" ? 2 : 1;

  return groupWeight + completenessWeight + levelWeight;
}

function candidateGroupLabel(group: CandidateGroup) {
  if (group === "project") {
    return "Project Total";
  }

  if (group === "building") {
    return "Building Level";
  }

  return "Line Item / Scope Level";
}

function formatCandidateTitle(candidate: TotalCandidate) {
  const group = getCandidateGroup(candidate);
  const label =
    candidate.sectionLabel && candidate.sectionLabel !== "Project Total"
      ? candidate.sectionLabel
      : candidate.sheetName;

  if (group === "project") {
    return `Project Total (${label})`;
  }

  if (group === "building") {
    return `Building Total (${label})`;
  }

  return `Scope Total (${label})`;
}

function getCandidateExplanation(candidate: TotalCandidate) {
  const group = getCandidateGroup(candidate);

  if (group === "project") {
    return "This appears to be the final project total based on position and structure.";
  }

  if (group === "building") {
    return "This appears to be a building or phase total, not necessarily the overall project total.";
  }

  return "This appears to be a scope or line-item section total.";
}

function getCandidateWarnings(candidate: TotalCandidate) {
  const warnings: string[] = [];

  if (candidate.cost === null && candidate.bid !== null) {
    warnings.push("Cost is missing but bid exists.");
  }

  if (candidate.grossMargin === null) {
    warnings.push("Margin cannot be calculated from this candidate.");
  }

  return warnings;
}

function isSubtotalRow(text: string) {
  return /\b(subtotal|sub-total|direct\s+cost|total\s+cost|cost\s+total|estimate\s+cost)\b/i.test(
    text,
  );
}

function isMarkupRow(text: string) {
  return /\b(oh|o\/h|overhead|profit|fee|contingency|bond|bonds|insurance|markup|mark-up)\b/i.test(
    text,
  );
}

function isFinalTotalRow(text: string) {
  return /\b(total\s+bid|bid\s+total|contract\s+amount|contract|proposal\s+amount|proposal|sell\s+price|final\s+total|grand\s+total)\b/i.test(
    text,
  );
}

function isCostTotalRow(text: string) {
  return /\b(cost|direct|subtotal|sub-total|estimate)\b/i.test(text);
}

function isBidTotalRow(text: string) {
  return /\b(bid|contract|proposal|sell|price|grand|final)\b/i.test(text);
}

function detectMarginFromNumbers(text: string, numbers: number[]) {
  if (!/\b(gross\s+margin|margin|profit|markup|mark-up)\b/i.test(text)) {
    return null;
  }

  return numbers.find((number) => number > 0 && number <= 100) ?? null;
}

function getCandidateSectionLabel(
  rowText: string,
  currentSection: string,
  sheetName: string,
) {
  const cleaned = cleanSectionLabel(
    rowText
      .replace(/\b(total\s+bid|bid\s+total|contract\s+amount|contract|proposal\s+amount|proposal|sell\s+price|final\s+total|grand\s+total)\b/gi, "")
      .replace(/\b(subtotal|sub-total|direct\s+cost|total\s+cost|cost\s+total|estimate\s+cost)\b/gi, "")
      .replace(/\b(oh|o\/h|overhead|profit|fee|contingency|bond|bonds|insurance|markup|mark-up)\b/gi, ""),
  );

  return cleaned || currentSection || sheetName;
}

function cleanSectionLabel(value: string) {
  const words = value
    .replace(/[$,%\d.,()]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  return words || "Project Total";
}

function rowTextValue(row: CellValue[]) {
  return row
    .filter((cell): cell is string => typeof cell === "string")
    .join(" ")
    .trim();
}

function rowNumbers(row: CellValue[]) {
  return row
    .map((cell) => (typeof cell === "number" ? cell : parseNumber(String(cell ?? ""))))
    .filter((value): value is number => value !== null && Number.isFinite(value));
}

function maxDetected(current: number | null, candidate: number) {
  return current === null ? candidate : Math.max(current, candidate);
}

function getElements(parent: Document | Element, localName: string) {
  return Array.from(parent.getElementsByTagName("*")).filter(
    (element) => element.localName === localName,
  );
}

function parseNumber(value: string) {
  if (!value) {
    return null;
  }

  const cleaned = value.replace(/[$,%\s,]/g, "");
  const parsed = Number(cleaned);

  return Number.isFinite(parsed) ? parsed : null;
}

function columnIndexFromReference(reference: string) {
  const letters = reference.match(/[A-Z]+/i)?.[0]?.toUpperCase() ?? "A";

  return letters.split("").reduce((total, letter) => {
    return total * 26 + (letter.charCodeAt(0) - 64);
  }, 0) - 1;
}

function columnLetter(index: number) {
  let value = index + 1;
  let label = "";

  while (value > 0) {
    const remainder = (value - 1) % 26;
    label = String.fromCharCode(65 + remainder) + label;
    value = Math.floor((value - 1) / 26);
  }

  return label;
}

function formatCell(value: CellValue) {
  if (value === null || value === undefined) {
    return "";
  }

  if (typeof value === "number") {
    return Number.isInteger(value) ? String(value) : value.toFixed(2);
  }

  return value;
}

function formatCurrency(value: number) {
  return new Intl.NumberFormat("en-US", {
    currency: "USD",
    maximumFractionDigits: 0,
    style: "currency",
  }).format(value);
}

function formatFileSize(size: number) {
  if (!Number.isFinite(size) || size <= 0) {
    return "0 KB";
  }

  const kilobytes = size / 1024;

  if (kilobytes < 1024) {
    return `${kilobytes.toFixed(1)} KB`;
  }

  return `${(kilobytes / 1024).toFixed(2)} MB`;
}

function titleCase(value: string) {
  return value.slice(0, 1).toUpperCase() + value.slice(1);
}
