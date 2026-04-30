"use client";

import { useEffect, useMemo, useState } from "react";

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
type EstimateSectionType =
  | "Full Project / Building Concrete"
  | "Site Concrete"
  | "Partial Scope"
  | "Allowance / Equipment / Accessory"
  | "Unknown";

type TotalCandidate = {
  id: string;
  sheetName: string;
  sectionLabel: string;
  level: TotalLevel;
  rowIndex: number;
  columnIndex?: number;
  sourceText: string;
  cost: number | null;
  bid: number | null;
  grossMargin: number | null;
  confidence: number;
};

type CostCandidate = {
  id: string;
  label: string;
  scopeLevel: CandidateGroup;
  sectionLabel: string;
  rowIndex: number;
  value: number;
  confidence: number;
};

type EstimateSectionDetection = {
  id: string;
  sheetName: string;
  sectionName: string;
  level: CandidateGroup;
  sectionType: EstimateSectionType;
  pairingType?: "same-sheet" | "cross-sheet";
  crossSheetMatchType?: "rollup-primary" | "fallback";
  costSheetName?: string;
  bidSheetName?: string;
  bidRowIndex?: number;
  bidColumnIndex?: number;
  alternateBidCandidates?: {
    columnIndex?: number;
    rowIndex: number;
    value: number;
    confidence: number;
  }[];
  startRow: number;
  endRow: number;
  lineItemCount: number;
  directCost: number | null;
  directCostSource?: "detected-total" | "aggregated-line-items";
  directCostWarning?: string;
  directCostBreakdown?: { category: AggregatedCostCategory; value: number }[];
  bid: number | null;
  grossMargin: number | null;
  confidence: "High" | "Medium" | "Low";
  reason: string;
};

type AggregatedCostCategory =
  | "Concrete / Materials"
  | "Rebar"
  | "Formwork"
  | "Labor"
  | "Equipment"
  | "Subcontract";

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
  estimateSections: EstimateSectionDetection[];
  totalCost: number | null;
  totalBid: number | null;
  grossMargin: number | null;
};

type WorkbookState = {
  sheets: SheetData[];
  analyses: SheetAnalysis[];
};

type SheetClassification = {
  name: string;
  type: "Roll-Up / Summary" | "Detail Sheet" | "Comparison / Scratch" | "Unknown";
  priority: "High Priority" | "Normal Priority" | "Ignored by Default" | "Low Priority";
  reason: string;
};

type WorkbookClassification = {
  type:
    | "Final Job Estimate"
    | "Basic Estimate / Pricing Worksheet"
    | "Working / Incomplete Sheet";
  confidence: "High" | "Medium" | "Low";
  reason: string;
};

type AggregatedCostDetection = {
  value: number;
  rowCount: number;
  excludedRowCount: number;
  columnLabels: string[];
  categoryBreakdown: { category: AggregatedCostCategory; value: number }[];
};

type BidType = "Hard Bid" | "Negotiated" | "Design-Build" | "Budget / ROM";

type CalibrationRecord = {
  id: string;
  projectName: string;
  bidType: BidType;
  totalCost: number;
  totalBid: number;
  grossMarginPercent: number;
  notes: string;
  sourceFileName: string;
  sourceTotalLabel: string;
  savedAt: string;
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

const CALIBRATION_STORAGE_KEY = "durata_calibration_records";
const bidTypes: BidType[] = ["Hard Bid", "Negotiated", "Design-Build", "Budget / ROM"];

const emptyCalibrationForm = {
  projectName: "",
  bidType: "Hard Bid" as BidType,
  totalCost: "",
  totalBid: "",
  grossMarginPercent: "",
  notes: "",
};

export default function ExcelReaderPage() {
  const [fileName, setFileName] = useState("");
  const [fileSize, setFileSize] = useState("");
  const [message, setMessage] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [selectedSheets, setSelectedSheets] = useState<string[]>([]);
  const [selectedTotalId, setSelectedTotalId] = useState("");
  const [showHighConfidenceOnly, setShowHighConfidenceOnly] = useState(false);
  const [selectedCostCandidates, setSelectedCostCandidates] = useState<
    CostCandidate[]
  >([]);
  const [selectedEstimateSectionId, setSelectedEstimateSectionId] = useState("");
  const [useOnlyProjectLevelSections, setUseOnlyProjectLevelSections] =
    useState(true);
  const [includeScopeLevelSections, setIncludeScopeLevelSections] =
    useState(false);
  const [scopeMatchWarning, setScopeMatchWarning] = useState("");
  const [calibrationForm, setCalibrationForm] = useState(emptyCalibrationForm);
  const [calibrationRecords, setCalibrationRecords] = useState<CalibrationRecord[]>([]);
  const [calibrationMessage, setCalibrationMessage] = useState("");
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
  const sheetClassifications = useMemo(
    () =>
      workbook.sheets.map((sheet) => ({
        ...classifyWorkbookSheet(sheet),
        name: sheet.name,
      })),
    [workbook.sheets],
  );
  const primaryBidSheet = useMemo(
    () =>
      sheetClassifications.find(
        (sheet) => sheet.type === "Roll-Up / Summary",
      ) ??
      sheetClassifications.find((sheet) => sheet.type === "Detail Sheet") ??
      null,
    [sheetClassifications],
  );
  const workbookSheetAnalysis = useMemo(
    () =>
      workbook.analyses.map((analysis) => {
        const sheet = workbook.sheets.find((item) => item.name === analysis.sheetName);
        const classification = sheet
          ? classifyWorkbookSheet(sheet)
          : classifyWorkbookSheetByAnalysis(analysis);
        const costCandidatesFound = analysis.estimateSections.filter(
          (section) => section.directCost !== null,
        ).length;
        const bidCandidatesFound =
          analysis.totalCandidates.filter((candidate) => candidate.bid !== null)
            .length +
          analysis.estimateSections.filter((section) => section.bid !== null)
            .length;

        return {
          ...classification,
          bidCandidatesFound,
          confidence: getSheetAnalysisConfidence(
            classification,
            costCandidatesFound,
            bidCandidatesFound,
            analysis.markupRows.length,
          ),
          costCandidatesFound,
          markupRowsFound: analysis.markupRows.length,
          rowsScanned: sheet?.rows.length ?? 0,
        };
      }),
    [workbook.analyses, workbook.sheets],
  );
  const autoDetectedSections = useMemo(
    () =>
      workbook.analyses
        .flatMap((analysis) => analysis.estimateSections)
        .sort(
          (first, second) =>
            sectionConfidenceScore(second.confidence) -
              sectionConfidenceScore(first.confidence) ||
            candidateGroupSortValue(second.level) -
              candidateGroupSortValue(first.level),
        ),
    [workbook.analyses],
  );
  const workbookClassification = useMemo(
    () => classifyWorkbookFile(workbook.analyses, workbook.sheets),
    [workbook.analyses, workbook.sheets],
  );
  const visibleEstimateSections = useMemo(
    () => {
      const fullProjectSections = autoDetectedSections.filter(
        (section) => section.sectionType === "Full Project / Building Concrete",
      );
      const siteConcreteSections = autoDetectedSections.filter(
        (section) => section.sectionType === "Site Concrete",
      );

      return autoDetectedSections.filter((section) => {
        const effectiveLevel = getEffectiveSectionLevel(section);

        if (useOnlyProjectLevelSections) {
          if (fullProjectSections.length > 0) {
            return section.sectionType === "Full Project / Building Concrete";
          }

          if (siteConcreteSections.length > 0) {
            return section.sectionType === "Site Concrete";
          }

          return effectiveLevel === "project";
        }

        if (!includeScopeLevelSections && effectiveLevel === "scope") {
          return false;
        }

        return true;
      });
    },
    [autoDetectedSections, includeScopeLevelSections, useOnlyProjectLevelSections],
  );
  const selectedEstimateSection = useMemo(
    () =>
      autoDetectedSections.find(
        (section) => section.id === selectedEstimateSectionId,
      ) ?? null,
    [autoDetectedSections, selectedEstimateSectionId],
  );
  const liveCalibrationMargin = useMemo(() => {
    const cost = numberValue(calibrationForm.totalCost);
    const bid = numberValue(calibrationForm.totalBid);

    return bid > 0 && cost > 0 ? ((bid - cost) / bid) * 100 : null;
  }, [calibrationForm.totalBid, calibrationForm.totalCost]);

  useEffect(() => {
    try {
      setCalibrationRecords(
        parseCalibrationRecords(
          window.localStorage.getItem(CALIBRATION_STORAGE_KEY),
        ),
      );
    } catch {
      setCalibrationRecords([]);
      setCalibrationMessage("Browser storage is unavailable.");
    }
  }, []);

  async function handleFile(file: File | null) {
    if (!file) {
      return;
    }

    const extension = file.name.split(".").pop()?.toLowerCase();

    setFileName(file.name);
    setFileSize(formatFileSize(file.size));
    setSelectedSheets([]);
    setSelectedTotalId("");
    setSelectedEstimateSectionId("");
    setUseOnlyProjectLevelSections(true);
    setIncludeScopeLevelSections(false);
    setShowHighConfidenceOnly(false);
    setSelectedCostCandidates([]);
    setScopeMatchWarning("");
    setCalibrationForm((current) => ({
      ...current,
      projectName: current.projectName || file.name.replace(/\.(xlsx|xls)$/i, ""),
      totalCost: "",
      totalBid: "",
      grossMarginPercent: "",
    }));
    setCalibrationMessage("");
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

      const analyses = addCrossSheetPairings(populatedSheets.map(analyzeSheet));
      const recommendedSection = getRecommendedEstimateSection(analyses);
      const parsedWorkbookClassification = classifyWorkbookFile(
        analyses,
        populatedSheets,
      );

      setWorkbook({
        sheets: populatedSheets,
        analyses,
      });
      setSelectedSheets(populatedSheets.slice(0, 1).map((sheet) => sheet.name));
      if (
        recommendedSection &&
        parsedWorkbookClassification.type === "Final Job Estimate"
      ) {
        applyEstimateSection(recommendedSection, file.name);
      } else if (
        parsedWorkbookClassification.type === "Basic Estimate / Pricing Worksheet"
      ) {
        setCalibrationMessage(
          "Basic pricing worksheet detected. Enter confirmed total cost and bid manually before saving a calibration record.",
        );
      }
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

  function selectTotalCandidate(candidate: TotalCandidate) {
    const costMatch = findNearbyCostCandidatesForCandidate(
      candidate,
      workbook.sheets,
    );
    const directCostCandidates = costMatch.candidates;
    const bestDirectCost = directCostCandidates[0] ?? null;
    const detectedCost =
      candidate.cost ?? (bestDirectCost && bestDirectCost.confidence >= 55
        ? bestDirectCost.value
        : null);
    const detectedBid = candidate.bid;
    const margin =
      candidate.grossMargin ??
      (detectedCost !== null && detectedBid !== null && detectedBid > 0
        ? ((detectedBid - detectedCost) / detectedBid) * 100
        : null);

    setSelectedTotalId(candidate.id);
    setSelectedCostCandidates(directCostCandidates);
    setScopeMatchWarning(costMatch.warning);
    setCalibrationForm((current) => ({
      ...current,
      totalCost: detectedCost !== null ? String(Math.round(detectedCost)) : "",
      totalBid: detectedBid !== null ? String(Math.round(detectedBid)) : "",
      grossMarginPercent: margin !== null ? margin.toFixed(2) : "",
      notes:
        current.notes ||
        `Confirmed from ${formatCandidateTitle(candidate)} on ${candidate.sheetName}, row ${candidate.rowIndex + 1}.`,
    }));
    setCalibrationMessage(
      detectedCost === null
        ? "Cost not detected - manual entry required."
        : "Detected direct cost and total loaded for confirmation.",
    );
  }

  function applyEstimateSection(
    section: EstimateSectionDetection,
    sourceName = fileName,
  ) {
    setSelectedEstimateSectionId(section.id);
    setSelectedTotalId("");
    setSelectedCostCandidates([]);
    setScopeMatchWarning("");
    setCalibrationForm((current) => ({
      ...current,
      projectName:
        current.projectName ||
        (section.sectionName !== "Project Total"
          ? section.sectionName
          : sourceName.replace(/\.(xlsx|xls)$/i, "")),
      totalCost:
        section.directCost !== null ? String(Math.round(section.directCost)) : "",
      totalBid: section.bid !== null ? String(Math.round(section.bid)) : "",
      grossMarginPercent:
        section.grossMargin !== null ? section.grossMargin.toFixed(2) : "",
      notes:
        current.notes ||
        `Auto-detected from ${section.sectionName} on ${section.sheetName}, rows ${section.startRow + 1}-${section.endRow + 1}.`,
    }));
    setCalibrationMessage(
      section.directCost !== null && section.bid !== null
        ? "Auto-detected estimate section loaded for confirmation."
        : "Estimate section detected, but missing cost or bid. Manual entry may be required.",
    );
  }

  function updateCalibrationField<K extends keyof typeof emptyCalibrationForm>(
    field: K,
    value: (typeof emptyCalibrationForm)[K],
  ) {
    setCalibrationForm((current) => ({
      ...current,
      [field]: value,
    }));
  }

  function saveCalibrationRecord() {
    if (!calibrationForm.projectName.trim()) {
      setCalibrationMessage("Enter a project name before saving.");
      return;
    }

    const totalCost = numberValue(calibrationForm.totalCost);
    const totalBid = numberValue(calibrationForm.totalBid);

    if (totalCost <= 0) {
      setCalibrationMessage("Confirmed total cost is required before saving.");
      return;
    }

    if (totalBid <= 0) {
      setCalibrationMessage("Confirmed total bid is required before saving.");
      return;
    }

    const grossMarginPercent =
      calibrationForm.grossMarginPercent.trim() !== ""
        ? numberValue(calibrationForm.grossMarginPercent)
        : totalBid > 0
          ? ((totalBid - totalCost) / totalBid) * 100
          : 0;
    const selectedCandidate =
      summary.candidates.find((candidate) => candidate.id === selectedTotalId) ??
      null;
    const record: CalibrationRecord = {
      id:
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `excel-calibration-${Date.now()}`,
      projectName: calibrationForm.projectName.trim(),
      bidType: calibrationForm.bidType,
      totalCost,
      totalBid,
      grossMarginPercent,
      notes: calibrationForm.notes.trim(),
      sourceFileName: fileName,
      sourceTotalLabel: selectedCandidate
        ? formatCandidateTitle(selectedCandidate)
        : "Manual entry",
      savedAt: new Date().toISOString(),
    };

    try {
      const nextRecords = [record, ...calibrationRecords];
      window.localStorage.setItem(
        CALIBRATION_STORAGE_KEY,
        JSON.stringify(nextRecords),
      );
      setCalibrationRecords(nextRecords);
      setCalibrationMessage("Calibration record saved.");
    } catch {
      setCalibrationMessage("Could not save calibration record in this browser.");
    }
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

      {workbook.sheets.length > 0 ? (
        <section className="rounded-lg border border-concrete-100 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-xl font-semibold text-concrete-900">
                Workbook Classification
              </h2>
              <p className="mt-1 text-sm text-concrete-500">
                The reader classifies the workbook before calibration values are
                used.
              </p>
            </div>
            <span className="rounded-full bg-concrete-100 px-3 py-1 text-xs font-semibold text-concrete-700">
              {workbookClassification.confidence} confidence
            </span>
          </div>
          <div className="mt-4 rounded-lg border border-concrete-100 bg-concrete-50 p-4">
            <p className="text-sm font-semibold text-concrete-900">
              {workbookClassification.type}
            </p>
            <p className="mt-1 text-sm text-concrete-600">
              {workbookClassification.reason}
            </p>
          </div>
          {workbookClassification.type === "Basic Estimate / Pricing Worksheet" ? (
            <div className="mt-4 rounded-lg border border-blue-200 bg-blue-50 p-4">
              <p className="text-sm font-semibold text-blue-950">
                This appears to be a basic estimate/pricing worksheet. It can be
                reviewed for quantities and cost structure, but it does not
                appear to contain a final bid/margin.
              </p>
              <p className="mt-1 text-sm text-blue-900">
                Calibration saving remains manual: confirm both total cost and
                total bid before saving a record.
              </p>
            </div>
          ) : null}
        </section>
      ) : null}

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
                            onChange={() => selectTotalCandidate(candidate)}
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
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold text-concrete-900">
              Detected Workbook Structure
            </h2>
            <p className="mt-1 text-sm text-concrete-500">
              The reader classifies workbook tabs before deciding where final
              bid totals should come from.
            </p>
          </div>
          {primaryBidSheet ? (
            <div className="rounded-md border border-durata-green/20 bg-green-50 p-3 text-sm">
              <p className="font-semibold text-concrete-900">
                Primary Sheet Used for Bid Detection
              </p>
              <p className="mt-1 text-concrete-700">{primaryBidSheet.name}</p>
              <p className="mt-1 text-xs font-semibold text-durata-green">
                {primaryBidSheet.type === "Roll-Up / Summary"
                  ? "Roll-up sheet selected because it contains final project totals."
                  : "No roll-up sheet found; using highest totals from detail sheets."}
              </p>
            </div>
          ) : null}
        </div>

        {sheetClassifications.length > 0 ? (
          <div className="mt-4 grid gap-2">
            {sheetClassifications.map((sheet) => (
              <div
                key={sheet.name}
                className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-concrete-100 bg-concrete-50 p-3 text-sm"
              >
                <div>
                  <p className="font-semibold text-concrete-900">{sheet.name}</p>
                  <p className="mt-1 text-concrete-500">{sheet.reason}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-concrete-700">
                    {sheet.type}
                  </span>
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-semibold ${
                      sheet.priority === "High Priority"
                        ? "bg-emerald-100 text-emerald-800"
                        : sheet.priority === "Ignored by Default"
                          ? "bg-amber-100 text-amber-800"
                          : "bg-white text-concrete-700"
                    }`}
                  >
                    {sheet.priority}
                  </span>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="mt-4 rounded-lg border border-dashed border-concrete-100 bg-concrete-50 p-4 text-sm text-concrete-500">
            Workbook structure will appear after upload.
          </div>
        )}

        {sheetClassifications.length > 0 && !primaryBidSheet ? (
          <p className="mt-3 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm font-semibold text-amber-800">
            If no roll-up sheet exists, results may be less reliable.
          </p>
        ) : null}
        {sheetClassifications.length > 0 &&
        !sheetClassifications.some((sheet) => sheet.type === "Roll-Up / Summary") ? (
          <p className="mt-3 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm font-semibold text-amber-800">
            If no roll-up sheet exists, results may be less reliable.
          </p>
        ) : null}
      </section>

      <section className="rounded-lg border border-concrete-100 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold text-concrete-900">
              Workbook Sheet Analysis
            </h2>
            <p className="mt-1 text-sm text-concrete-500">
              All workbook sheets are analyzed. The selected sheet only controls
              the preview below.
            </p>
          </div>
        </div>

        {workbookSheetAnalysis.length > 0 ? (
          <div className="mt-4 overflow-x-auto rounded-lg border border-concrete-100">
            <table className="w-full min-w-[860px] border-collapse text-left text-sm">
              <thead className="bg-concrete-50">
                <tr>
                  <th className="border-b border-concrete-100 p-3">Sheet name</th>
                  <th className="border-b border-concrete-100 p-3">Sheet type</th>
                  <th className="border-b border-concrete-100 p-3">Rows scanned</th>
                  <th className="border-b border-concrete-100 p-3">
                    Cost candidates
                  </th>
                  <th className="border-b border-concrete-100 p-3">
                    Bid candidates
                  </th>
                  <th className="border-b border-concrete-100 p-3">Markup rows</th>
                  <th className="border-b border-concrete-100 p-3">Confidence</th>
                </tr>
              </thead>
              <tbody>
                {workbookSheetAnalysis.map((sheet) => (
                  <tr key={sheet.name}>
                    <td className="border-b border-concrete-100 p-3 font-semibold text-concrete-900">
                      {sheet.name}
                    </td>
                    <td className="border-b border-concrete-100 p-3 text-concrete-700">
                      {sheet.type}
                    </td>
                    <td className="border-b border-concrete-100 p-3 text-concrete-700">
                      {sheet.rowsScanned}
                    </td>
                    <td className="border-b border-concrete-100 p-3 text-concrete-700">
                      {sheet.costCandidatesFound}
                    </td>
                    <td className="border-b border-concrete-100 p-3 text-concrete-700">
                      {sheet.bidCandidatesFound}
                    </td>
                    <td className="border-b border-concrete-100 p-3 text-concrete-700">
                      {sheet.markupRowsFound}
                    </td>
                    <td className="border-b border-concrete-100 p-3">
                      <span
                        className={`rounded-full px-2 py-1 text-xs font-semibold ${
                          sheet.confidence === "High"
                            ? "bg-emerald-100 text-emerald-800"
                            : sheet.confidence === "Medium"
                              ? "bg-amber-100 text-amber-800"
                              : "bg-concrete-100 text-concrete-700"
                        }`}
                      >
                        {sheet.confidence}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="mt-4 rounded-lg border border-dashed border-concrete-100 bg-concrete-50 p-4 text-sm text-concrete-500">
            Per-sheet analysis will appear after upload.
          </div>
        )}
      </section>

      <section className="rounded-lg border border-concrete-100 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold text-concrete-900">
              Auto-detected Estimate Sections
            </h2>
            <p className="mt-1 text-sm text-concrete-500">
              The reader pairs direct cost, markup rows, and bid totals inside
              the same detected estimate section.
            </p>
            <p className="mt-2 text-sm font-semibold text-amber-700">
              AI-style extraction is a review aid. Confirm before relying on
              values.
            </p>
          </div>
          <div className="flex flex-col gap-2 rounded-lg border border-concrete-100 bg-concrete-50 p-3 text-sm font-semibold text-concrete-700">
            <label className="inline-flex items-center gap-2">
              <input
                checked={useOnlyProjectLevelSections}
                type="checkbox"
                onChange={(event) =>
                  setUseOnlyProjectLevelSections(event.target.checked)
                }
              />
              Use only Project-Level Sections
            </label>
            <label className="inline-flex items-center gap-2">
              <input
                checked={includeScopeLevelSections}
                disabled={useOnlyProjectLevelSections}
                type="checkbox"
                onChange={(event) =>
                  setIncludeScopeLevelSections(event.target.checked)
                }
              />
              Include scope-level sections (advanced)
            </label>
          </div>
        </div>

        {autoDetectedSections.length > 0 ? (
          <div className="mt-4 overflow-x-auto rounded-lg border border-concrete-100">
            <table className="w-full min-w-[920px] border-collapse text-left text-sm">
              <thead className="bg-concrete-50">
                <tr>
                  <th className="border-b border-concrete-100 p-3">
                    Section name
                  </th>
                  <th className="border-b border-concrete-100 p-3">Level</th>
                  <th className="border-b border-concrete-100 p-3">Type</th>
                  <th className="border-b border-concrete-100 p-3">
                    Direct Cost
                  </th>
                  <th className="border-b border-concrete-100 p-3">Bid</th>
                  <th className="border-b border-concrete-100 p-3">
                    Gross Margin
                  </th>
                  <th className="border-b border-concrete-100 p-3">
                    Confidence
                  </th>
                  <th className="border-b border-concrete-100 p-3">Reason</th>
                  <th className="border-b border-concrete-100 p-3">Use</th>
                </tr>
              </thead>
              <tbody>
                {visibleEstimateSections.map((section) => {
                  const effectiveLevel = getEffectiveSectionLevel(section);

                  return (
                    <tr
                      key={section.id}
                      className={
                        selectedEstimateSectionId === section.id
                          ? "bg-emerald-50"
                          : ""
                      }
                    >
                      <td className="border-b border-concrete-100 p-3 font-semibold text-concrete-900">
                        {section.sectionName}
                        {section.pairingType === "cross-sheet" ? (
                          <span className="ml-2 rounded-full bg-blue-50 px-2 py-1 text-xs font-semibold text-blue-700">
                            {section.crossSheetMatchType === "rollup-primary"
                              ? "Detected Final Bid (Bottom-Up)"
                              : "Cross-sheet project match"}
                          </span>
                        ) : null}
                        <span className="mt-1 block text-xs font-normal text-concrete-500">
                          {section.sheetName}, rows {section.startRow + 1}-
                          {section.endRow + 1}
                        </span>
                        {section.pairingType === "cross-sheet" ? (
                          <span className="mt-1 block text-xs font-semibold text-amber-700">
                            Cost and bid come from different sheets - verify alignment.
                          </span>
                        ) : null}
                        {section.crossSheetMatchType === "rollup-primary" &&
                        typeof section.bidRowIndex === "number" ? (
                          <span className="mt-1 block text-xs font-semibold text-blue-700">
                            Bid extracted from row {section.bidRowIndex + 1}
                            {typeof section.bidColumnIndex === "number"
                              ? `, column ${columnLetter(section.bidColumnIndex)}`
                              : ""}{" "}
                            (bottom-region detection)
                          </span>
                        ) : null}
                      </td>
                      <td className="border-b border-concrete-100 p-3 text-concrete-700">
                        {candidateGroupLabel(effectiveLevel)}
                      </td>
                      <td className="border-b border-concrete-100 p-3 text-concrete-700">
                        {section.sectionType}
                      </td>
                      <td className="border-b border-concrete-100 p-3 text-concrete-700">
                        {section.directCost !== null ? (
                          <span>
                            <span>{formatCurrency(section.directCost)}</span>
                            {section.directCostSource ===
                            "aggregated-line-items" ? (
                              <span className="mt-1 block text-xs font-semibold text-amber-700">
                                Filtered Aggregated Cost
                              </span>
                            ) : null}
                          </span>
                        ) : (
                          "Missing"
                        )}
                      </td>
                      <td className="border-b border-concrete-100 p-3 text-concrete-700">
                        {section.bid !== null
                          ? formatCurrency(section.bid)
                          : "Missing"}
                      </td>
                      <td className="border-b border-concrete-100 p-3 text-concrete-700">
                        {section.grossMargin !== null
                          ? `${section.grossMargin.toFixed(2)}%`
                          : "Missing"}
                      </td>
                      <td className="border-b border-concrete-100 p-3">
                        <span
                          className={`rounded-full px-2 py-1 text-xs font-semibold ${
                            section.confidence === "High"
                              ? "bg-emerald-100 text-emerald-800"
                              : section.confidence === "Medium"
                                ? "bg-amber-100 text-amber-800"
                                : "bg-concrete-100 text-concrete-700"
                          }`}
                        >
                          {section.confidence}
                        </span>
                      </td>
                      <td className="border-b border-concrete-100 p-3 text-concrete-700">
                        {section.pairingType === "cross-sheet" ? (
                          <span className="mb-1 block text-xs font-semibold text-blue-700">
                            Likely Final Bid Candidates
                          </span>
                        ) : null}
                        {section.crossSheetMatchType === "rollup-primary" ? (
                          <span className="mb-1 block text-xs font-semibold text-durata-green">
                            Final Project Bid (Bottom-Up Detection)
                          </span>
                        ) : null}
                        {effectiveLevel === "project" && section.level !== "project"
                          ? `${section.reason} Treated as project-level because it appears to represent the full concrete estimate.`
                          : section.reason}
                        {section.directCostWarning ? (
                          <span className="mt-2 block text-xs font-semibold text-amber-700">
                            {section.directCostWarning}
                          </span>
                        ) : null}
                        {section.directCostBreakdown &&
                        section.directCostBreakdown.length > 0 ? (
                          <span className="mt-2 block text-xs text-concrete-500">
                            <span className="font-semibold text-concrete-700">
                              Aggregated Cost Breakdown by Category:
                            </span>{" "}
                            {section.directCostBreakdown
                              .map(
                                (item) =>
                                  `${item.category}: ${formatCurrency(item.value)}`,
                              )
                              .join("; ")}
                          </span>
                        ) : null}
                        {section.alternateBidCandidates &&
                        section.alternateBidCandidates.length > 0 ? (
                          <span className="mt-2 block text-xs text-concrete-500">
                            Other roll-up candidates:{" "}
                            {section.alternateBidCandidates
                              .map(
                                (candidate) =>
                                  `row ${candidate.rowIndex + 1} ${formatCurrency(
                                    candidate.value,
                                  )}${
                                    typeof candidate.columnIndex === "number"
                                      ? ` col ${columnLetter(candidate.columnIndex)}`
                                      : ""
                                  } (${candidate.confidence}%)`,
                              )
                              .join("; ")}
                          </span>
                        ) : null}
                      </td>
                      <td className="border-b border-concrete-100 p-3">
                        <button
                          className="rounded-md border border-concrete-100 px-3 py-2 text-xs font-semibold text-concrete-900 hover:border-durata-green"
                          type="button"
                          onClick={() => applyEstimateSection(section)}
                        >
                          {section.pairingType === "cross-sheet"
                            ? "Use this bid"
                            : "Use"}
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
            Auto-detected estimate sections will appear after a readable
            workbook is uploaded.
          </div>
        )}
      </section>

      <section className="rounded-lg border border-concrete-100 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold text-concrete-900">
              Confirm Calibration Record
            </h2>
        <p className="mt-1 text-sm text-concrete-500">
          Select a detected total above to populate these fields, then
          confirm or override the values before saving.
        </p>
        <p className="mt-2 text-sm font-semibold text-concrete-700">
          For accurate margin, select cost and bid from the same scope level.
        </p>
        {selectedEstimateSection &&
        (getEffectiveSectionLevel(selectedEstimateSection) !== "project" ||
          isPartialSectionType(selectedEstimateSection.sectionType)) ? (
          <p className="mt-2 rounded-md border border-amber-200 bg-amber-50 p-2 text-sm font-semibold text-amber-800">
            {isPartialSectionType(selectedEstimateSection.sectionType)
              ? "Selected section appears to be partial scope and may not represent full job margin."
              : "Selected section is not full project - margin may not represent total job."}
          </p>
        ) : null}
          </div>
          <button
            className="rounded-md bg-durata-green px-4 py-2 text-sm font-semibold text-white hover:bg-concrete-900"
            type="button"
            onClick={saveCalibrationRecord}
          >
            Save Calibration Record
          </button>
        </div>

        <div className="mt-5 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          <label className="text-sm font-semibold text-concrete-700">
            Project name
            <input
              className="mt-1 w-full rounded-md border border-concrete-100 px-3 py-2 text-sm font-normal text-concrete-900"
              value={calibrationForm.projectName}
              onChange={(event) =>
                updateCalibrationField("projectName", event.target.value)
              }
            />
          </label>
          <label className="text-sm font-semibold text-concrete-700">
            Bid type
            <select
              className="mt-1 w-full rounded-md border border-concrete-100 px-3 py-2 text-sm font-normal text-concrete-900"
              value={calibrationForm.bidType}
              onChange={(event) =>
                updateCalibrationField("bidType", event.target.value as BidType)
              }
            >
              {bidTypes.map((bidType) => (
                <option key={bidType} value={bidType}>
                  {bidType}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm font-semibold text-concrete-700">
            Confirmed total cost
            <input
              className="mt-1 w-full rounded-md border border-concrete-100 px-3 py-2 text-sm font-normal text-concrete-900"
              inputMode="decimal"
              value={calibrationForm.totalCost}
              onChange={(event) =>
                updateCalibrationField("totalCost", event.target.value)
              }
            />
            {!calibrationForm.totalCost.trim() ? (
              <span className="mt-1 block text-xs font-semibold text-amber-700">
                Cost not detected - manual entry required
              </span>
            ) : null}
          </label>
          {selectedCostCandidates.length > 0 ? (
            <div className="rounded-md border border-concrete-100 bg-concrete-50 p-3 text-sm md:col-span-2 lg:col-span-3">
              <p className="font-semibold text-concrete-900">
                Detected Direct Cost (linked to selected bid)
              </p>
              <p className="mt-1 text-concrete-500">
                Cost matched from row {selectedCostCandidates[0].rowIndex + 1}{" "}
                relative to selected bid.
              </p>
              <p className="mt-1 text-concrete-500">
                Scope level:{" "}
                {candidateGroupLabel(selectedCostCandidates[0].scopeLevel)} -{" "}
                {selectedCostCandidates[0].sectionLabel}
              </p>
              {scopeMatchWarning ? (
                <p className="mt-2 rounded-md border border-amber-200 bg-amber-50 p-2 text-xs font-semibold text-amber-800">
                  {scopeMatchWarning}
                </p>
              ) : null}
              <div className="mt-2 grid gap-2 md:grid-cols-2">
                {selectedCostCandidates.map((candidate) => (
                  <button
                    key={candidate.id}
                    className="rounded-md border border-durata-green bg-emerald-50 p-2 text-left hover:border-concrete-900"
                    type="button"
                    onClick={() =>
                      updateCalibrationField(
                        "totalCost",
                        String(Math.round(candidate.value)),
                      )
                    }
                  >
                    <span className="block font-semibold text-concrete-900">
                      {formatCurrency(candidate.value)}
                    </span>
                    <span className="mt-1 block text-concrete-500">
                      {candidate.label}, row {candidate.rowIndex + 1} -
                      confidence {candidate.confidence}%
                    </span>
                    <span className="mt-1 block text-xs font-semibold text-durata-green">
                      Matching scope-level cost candidate
                    </span>
                  </button>
                ))}
              </div>
              {selectedCostCandidates[0]?.confidence < 55 ? (
                <p className="mt-2 text-xs font-semibold text-amber-700">
                  Direct cost confidence is low. Confirm manually before saving.
                </p>
              ) : null}
            </div>
          ) : null}
          {scopeMatchWarning && selectedCostCandidates.length === 0 ? (
            <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm font-semibold text-amber-800 md:col-span-2 lg:col-span-3">
              {scopeMatchWarning}
            </div>
          ) : null}
          <label className="text-sm font-semibold text-concrete-700">
            Confirmed total bid
            <input
              className="mt-1 w-full rounded-md border border-concrete-100 px-3 py-2 text-sm font-normal text-concrete-900"
              inputMode="decimal"
              value={calibrationForm.totalBid}
              onChange={(event) =>
                updateCalibrationField("totalBid", event.target.value)
              }
            />
          </label>
          <label className="text-sm font-semibold text-concrete-700">
            Confirmed gross margin %
            <input
              className="mt-1 w-full rounded-md border border-concrete-100 px-3 py-2 text-sm font-normal text-concrete-900"
              inputMode="decimal"
              value={calibrationForm.grossMarginPercent}
              onChange={(event) =>
                updateCalibrationField(
                  "grossMarginPercent",
                  event.target.value,
                )
              }
            />
            <span className="mt-1 block text-xs font-semibold text-concrete-500">
              Live margin:{" "}
              {liveCalibrationMargin !== null
                ? `${liveCalibrationMargin.toFixed(2)}%`
                : "Enter cost and bid"}
            </span>
          </label>
          <label className="text-sm font-semibold text-concrete-700 md:col-span-2 lg:col-span-3">
            Notes
            <textarea
              className="mt-1 min-h-24 w-full rounded-md border border-concrete-100 px-3 py-2 text-sm font-normal text-concrete-900"
              value={calibrationForm.notes}
              onChange={(event) =>
                updateCalibrationField("notes", event.target.value)
              }
            />
          </label>
        </div>

        {calibrationMessage ? (
          <p className="mt-3 text-sm font-semibold text-concrete-700">
            {calibrationMessage}
          </p>
        ) : null}

        <div className="mt-6">
          <h3 className="text-sm font-semibold text-concrete-900">
            Saved Calibration Records
          </h3>
          {calibrationRecords.length > 0 ? (
            <div className="mt-3 overflow-hidden rounded-lg border border-concrete-100">
              <table className="w-full border-collapse text-left text-sm">
                <thead className="bg-concrete-50">
                  <tr>
                    <th className="border-b border-concrete-100 p-3">
                      Project
                    </th>
                    <th className="border-b border-concrete-100 p-3">
                      Bid type
                    </th>
                    <th className="border-b border-concrete-100 p-3">
                      Total cost
                    </th>
                    <th className="border-b border-concrete-100 p-3">
                      Total bid
                    </th>
                    <th className="border-b border-concrete-100 p-3">
                      Margin
                    </th>
                    <th className="border-b border-concrete-100 p-3">
                      Date saved
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {calibrationRecords.map((record) => (
                    <tr key={record.id}>
                      <td className="border-b border-concrete-100 p-3 font-medium text-concrete-900">
                        {record.projectName}
                      </td>
                      <td className="border-b border-concrete-100 p-3 text-concrete-700">
                        {record.bidType}
                      </td>
                      <td className="border-b border-concrete-100 p-3 text-concrete-700">
                        {formatCurrency(record.totalCost)}
                      </td>
                      <td className="border-b border-concrete-100 p-3 text-concrete-700">
                        {formatCurrency(record.totalBid)}
                      </td>
                      <td className="border-b border-concrete-100 p-3 text-concrete-700">
                        {record.grossMarginPercent.toFixed(2)}%
                      </td>
                      <td className="border-b border-concrete-100 p-3 text-concrete-700">
                        {formatDate(record.savedAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="mt-3 rounded-lg border border-dashed border-concrete-100 bg-concrete-50 p-4 text-sm text-concrete-500">
              No calibration records saved from the Excel reader yet.
            </div>
          )}
        </div>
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
    const structuralRollupCandidates =
      classifyWorkbookSheet(sheet).type === "Roll-Up / Summary"
        ? detectStructuralRollupBidCandidates(sheet)
        : [];
    const totalCandidates = [
      ...filterValidTotalCandidates(scoredCandidates, sheet.rows.length),
      ...structuralRollupCandidates,
    ].sort(
      (first, second) =>
        second.confidence - first.confidence ||
        (second.bid ?? 0) - (first.bid ?? 0),
    );
    const estimateSections = detectEstimateSections(sheet);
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
      estimateSections,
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
      estimateSections: [],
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

function detectAggregatedDirectCost(
  rows: CellValue[][],
  columns: CostColumnDetection[],
): AggregatedCostDetection | null {
  if (columns.length === 0) {
    return null;
  }

  const columnLabels = columns.map((column) => column.label);
  const categoryTotals = new Map<AggregatedCostCategory, number>();
  let total = 0;
  let rowCount = 0;
  let excludedRowCount = 0;

  rows.forEach((row) => {
    const text = rowTextValue(row);

    if (
      shouldExcludeAggregatedCostRow(text) ||
      !hasProductionScopeText(text) ||
      !hasLikelyLineItemQuantityAndUnit(row, columns)
    ) {
      excludedRowCount += 1;
      return;
    }

    let rowTotal = 0;

    columns.forEach((column) => {
      const cell = row[column.columnIndex];
      const value = typeof cell === "number" ? cell : 0;

      if (value <= 0) {
        return;
      }

      const category = getAggregatedCostCategory(text, column.type);

      rowTotal += value;
      categoryTotals.set(category, (categoryTotals.get(category) ?? 0) + value);
    });

    if (rowTotal <= 0) {
      excludedRowCount += 1;
      return;
    }

    total += rowTotal;
    rowCount += 1;
  });

  if (total <= 0 || rowCount === 0) {
    return null;
  }

  return {
    value: total,
    rowCount,
    excludedRowCount,
    columnLabels,
    categoryBreakdown: Array.from(categoryTotals.entries()).map(
      ([category, value]) => ({
        category,
        value,
      }),
    ),
  };
}

function shouldExcludeAggregatedCostRow(text: string) {
  return (
    /\b(general\s+conditions|admin|supervision|project\s+management|fees?|tax|insurance|bond|bonds|permit|allowance|total|subtotal|sub-total|sum|markup|mark-up|contingency|oh|o\/h|overhead|profit)\b/i.test(
      text,
    ) ||
    (/\b(mobilization|mob)\b/i.test(text) && !hasProductionScopeText(text)) ||
    (/\blump\s+sum\b/i.test(text) && isLikelyHeaderOrDuplicateRow(text)) ||
    isMarkupRow(text) ||
    isDirectCostSectionRow(text) ||
    isBidSectionRow(text)
  );
}

function hasLikelyLineItemQuantityAndUnit(
  row: CellValue[],
  columns: CostColumnDetection[],
) {
  const text = rowTextValue(row);
  const hasUnit =
    /\b(cy|c\.y\.|sf|s\.f\.|lf|l\.f\.|ea|each|ton|tons|lb|lbs|hr|hrs|hour|hours|ls)\b/i.test(
      text,
    ) || /\blump\s+sum\b/i.test(text);

  if (!hasUnit) {
    return false;
  }

  const costColumnIndexes = new Set(columns.map((column) => column.columnIndex));

  return row.some((cell, columnIndex) => {
    if (costColumnIndexes.has(columnIndex)) {
      return false;
    }

    const value =
      typeof cell === "number" ? cell : parseNumber(String(cell ?? ""));

    return value !== null && Number.isFinite(value) && value > 0;
  });
}

function hasProductionScopeText(text: string) {
  return /\b(concrete|rebar|reinforc|wwf|mesh|form|forming|formwork|excavat|grade|grading|stone|base|subgrade|slab|footing|wall|column|pier|grade\s+beam|curb|sidewalk|finish|finishing|place|placement|pour|pump|sawcut|cure|curing|vapor|insulation|waterstop|keyway|dowel|anchor|embed)\b/i.test(
    text,
  );
}

function isLikelyHeaderOrDuplicateRow(text: string) {
  return /\b(total|subtotal|summary|header|section|duplicate|included|roll[-\s]?up|rollup)\b/i.test(
    text,
  );
}

function getAggregatedCostCategory(
  text: string,
  columnType: CostColumnType,
): AggregatedCostCategory {
  if (/\b(rebar|reinforc|wwf|mesh|dowel)\b/i.test(text)) {
    return "Rebar";
  }

  if (/\b(form|forming|formwork)\b/i.test(text)) {
    return "Formwork";
  }

  if (columnType === "labor" || /\b(labor|place|placement|finish|finishing)\b/i.test(text)) {
    return "Labor";
  }

  if (columnType === "equipment" || /\b(equipment|pump|rental)\b/i.test(text)) {
    return "Equipment";
  }

  if (columnType === "subcontractor" || /\b(subcontract|sub)\b/i.test(text)) {
    return "Subcontract";
  }

  return "Concrete / Materials";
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

function detectEstimateSections(sheet: SheetData) {
  const sections: EstimateSectionDetection[] = [];
  const costColumns = detectCostColumns(sheet.rows);
  let currentSectionName = sheet.name;
  let currentSectionStart = 0;
  let currentDirectCost: { rowIndex: number; value: number } | null = null;
  let currentMarkupRows: number[] = [];
  let currentLineItemCount = 0;

  function pushSection(endRow: number, bid: number | null, bidRowIndex: number) {
    const cost = currentDirectCost?.value ?? null;
    const grossMargin =
      cost !== null && bid !== null && bid > 0 ? ((bid - cost) / bid) * 100 : null;
    const hasCostAboveMarkup =
      currentDirectCost !== null &&
      currentMarkupRows.some((markupRow) => markupRow > currentDirectCost!.rowIndex);
    const hasBidBelowMarkup =
      bid !== null && currentMarkupRows.some((markupRow) => markupRow < bidRowIndex);
    const confidence =
      cost !== null && bid !== null && hasCostAboveMarkup && hasBidBelowMarkup
        ? "High"
        : cost !== null && bid !== null
          ? "Medium"
          : "Low";
    const reason =
      confidence === "High"
        ? "Direct cost is above markup rows and bid is below markup rows in the same section."
        : confidence === "Medium"
          ? "Cost or bid was inferred from nearby rows in the same section."
          : "Direct cost was detected but matching bid was not found in this sheet.";

    sections.push({
      id: `${sheet.name}-${currentSectionStart}-${endRow}-${bid ?? "cost-only"}`,
      sheetName: sheet.name,
      sectionName: currentSectionName || sheet.name,
      level: getScopeLevelFromLabels(currentSectionName, sheet.name),
      sectionType: classifyEstimateSection(
        currentSectionName,
        sheet.name,
        currentLineItemCount,
      ),
      pairingType: "same-sheet",
      costSheetName: sheet.name,
      bidSheetName: bid !== null ? sheet.name : undefined,
      startRow: currentSectionStart,
      endRow,
      lineItemCount: currentLineItemCount,
      directCost: cost,
      directCostSource: cost !== null ? "detected-total" : undefined,
      bid,
      grossMargin,
      confidence,
      reason,
    });
  }

  function resetSection(nextName: string, nextStart: number) {
    currentSectionName = nextName;
    currentSectionStart = nextStart;
    currentDirectCost = null;
    currentMarkupRows = [];
    currentLineItemCount = 0;
  }

  sheet.rows.forEach((row, rowIndex) => {
    const text = rowTextValue(row);
    const numbers = rowNumbers(row);
    const isTitleRow =
      text.length >= 3 &&
      numbers.length === 0 &&
      !isSubtotalRow(text) &&
      !isMarkupRow(text) &&
      !isFinalTotalRow(text);

    if (isTitleRow) {
      if (currentDirectCost) {
        pushSection(Math.max(currentSectionStart, rowIndex - 1), null, rowIndex - 1);
      }
      resetSection(cleanSectionLabel(text), rowIndex);
      return;
    }

    if (
      text.length >= 3 &&
      numbers.length > 0 &&
      !isDirectCostSectionRow(text) &&
      !isMarkupRow(text) &&
      !isBidSectionRow(text)
    ) {
      currentLineItemCount += 1;
    }

    if (isDirectCostSectionRow(text) && numbers.length > 0) {
      currentDirectCost = {
        rowIndex,
        value: Math.max(...numbers),
      };
      return;
    }

    if (isMarkupRow(text)) {
      currentMarkupRows.push(rowIndex);
      return;
    }

    if (isBidSectionRow(text) && numbers.length > 0) {
      const bid = Math.max(...numbers);
      pushSection(rowIndex, bid, rowIndex);
      resetSection(currentSectionName, rowIndex + 1);
    }
  });

  if (currentDirectCost) {
    pushSection(sheet.rows.length - 1, null, sheet.rows.length - 1);
  }

  if (!sections.some((section) => section.directCost !== null)) {
    const aggregatedCost = detectAggregatedDirectCost(sheet.rows, costColumns);
    const detectedBid = findBestSheetBid(sheet);

    if (aggregatedCost) {
      const sanityWarning =
        detectedBid !== null &&
        (aggregatedCost.value < detectedBid * 0.4 ||
          aggregatedCost.value > detectedBid * 0.85)
          ? " Aggregated cost may be incomplete or include non-cost items - verify."
          : "";

      sections.push({
        id: `${sheet.name}-aggregated-direct-cost`,
        sheetName: sheet.name,
        sectionName: "Filtered Aggregated Direct Cost",
        level: getScopeLevelFromLabels(sheet.name, sheet.name),
        sectionType: classifyEstimateSection(
          sheet.name,
          sheet.name,
          aggregatedCost.rowCount,
        ),
        pairingType: "same-sheet",
        costSheetName: sheet.name,
        startRow: 0,
        endRow: Math.max(0, sheet.rows.length - 1),
        lineItemCount: aggregatedCost.rowCount,
        directCost: aggregatedCost.value,
        directCostSource: "aggregated-line-items",
        directCostWarning: `Cost calculated by summing line items - verify accuracy.${sanityWarning}`,
        directCostBreakdown: aggregatedCost.categoryBreakdown,
        bid: null,
        grossMargin: null,
        confidence: "Medium",
        reason: `Filtered Aggregated Direct Cost from ${aggregatedCost.columnLabels.join(
          ", ",
        )} columns because no clean direct cost subtotal was found. Rows included: ${
          aggregatedCost.rowCount
        }; rows excluded: ${aggregatedCost.excludedRowCount}.`,
      });
    }
  }

  return sections;
}

function findBestSheetBid(sheet: SheetData) {
  const bids = sheet.rows
    .map((row, rowIndex) => {
      const text = rowTextValue(row);

      if (!isFinalTotalRow(text) && !isBidSectionRow(text)) {
        return null;
      }

      const numbers = rowNumbers(row);

      if (numbers.length === 0) {
        return null;
      }

      return {
        rowIndex,
        value: Math.max(...numbers),
      };
    })
    .filter(
      (item): item is { rowIndex: number; value: number } =>
        item !== null && item.value > 0,
    )
    .sort(
      (first, second) =>
        second.rowIndex - first.rowIndex || second.value - first.value,
    );

  return bids[0]?.value ?? null;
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
  return getScopeLevelFromLabels(candidate.sectionLabel, candidate.sheetName);
}

function getScopeLevelFromLabels(
  sectionLabel: string,
  sheetName: string,
): CandidateGroup {
  const value = `${sectionLabel} ${sheetName}`.toLowerCase();

  if (/\b(building|bldg|phase|area|level)\b/i.test(value)) {
    return "building";
  }

  if (
    /\b(retaining|wall|slab|footing|foundation|column|stair|sidewalk|pad|curb|scope)\b/i.test(
      sectionLabel,
    ) &&
    !/\b(project|summary|grand|overall)\b/i.test(sheetName)
  ) {
    return "scope";
  }

  if (/\b(project|summary|grand|overall|contract|proposal|total\s+bid)\b/i.test(value)) {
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

function getRecommendedEstimateSection(analyses: SheetAnalysis[]) {
  const sections = analyses
    .flatMap((analysis) => analysis.estimateSections)
    .filter((section) => section.pairingType !== "cross-sheet");

  return sections
    .sort(
      (first, second) =>
        sectionTypeSortValue(second.sectionType) -
          sectionTypeSortValue(first.sectionType) ||
        candidateGroupSortValue(getEffectiveSectionLevel(second)) -
          candidateGroupSortValue(getEffectiveSectionLevel(first)) ||
        sectionConfidenceScore(second.confidence) -
          sectionConfidenceScore(first.confidence) ||
        (second.bid ?? 0) - (first.bid ?? 0),
    )[0];
}

function classifyWorkbookFile(
  analyses: SheetAnalysis[],
  sheets: SheetData[],
): WorkbookClassification {
  if (analyses.length === 0 || sheets.length === 0) {
    return {
      confidence: "Low",
      reason: "No workbook data has been loaded yet.",
      type: "Working / Incomplete Sheet",
    };
  }

  const sheetClassifications = sheets.map((sheet) => classifyWorkbookSheet(sheet));
  const hasRollupOrSummary = sheetClassifications.some(
    (sheet) => sheet.type === "Roll-Up / Summary",
  );
  const allSections = analyses.flatMap((analysis) => analysis.estimateSections);
  const hasFinalBid = analyses.some(
    (analysis) =>
      analysis.finalTotalRows.length > 0 ||
      analysis.totalCandidates.some(
        (candidate) => candidate.level === "final" && candidate.bid !== null,
      ) ||
      analysis.estimateSections.some((section) => section.bid !== null),
  );
  const hasCostBidMarginStructure = allSections.some(
    (section) =>
      section.directCost !== null &&
      section.bid !== null &&
      section.grossMargin !== null,
  );
  const hasEstimateRows = analyses.some(
    (analysis) =>
      analysis.estimateRows.length > 0 || analysis.lineItemRows.length > 0,
  );
  const hasQuantityAndCostStructure = analyses.some(
    (analysis) =>
      analysis.lineItemRows.length > 0 &&
      (analysis.costColumns.length > 0 ||
        analysis.estimateSections.some((section) => section.directCost !== null) ||
        analysis.subtotalRows.length > 0),
  );

  if (hasRollupOrSummary && hasFinalBid && hasCostBidMarginStructure) {
    return {
      confidence: "High",
      reason:
        "Workbook includes a roll-up or summary sheet with final bid, cost, and margin structure.",
      type: "Final Job Estimate",
    };
  }

  if (hasEstimateRows && hasQuantityAndCostStructure) {
    return {
      confidence: hasFinalBid ? "Medium" : "High",
      reason:
        "Workbook includes estimate rows, quantities, units, or cost columns, but no complete final bid and margin structure was confirmed.",
      type: "Basic Estimate / Pricing Worksheet",
    };
  }

  return {
    confidence: "Low",
    reason:
      "Workbook does not contain enough clear scope rows, cost structure, or totals to classify as an estimate worksheet.",
    type: "Working / Incomplete Sheet",
  };
}

function addCrossSheetPairings(analyses: SheetAnalysis[]) {
  const bidCandidates = analyses.flatMap((analysis) =>
    analysis.totalCandidates
      .filter(
        (candidate) =>
          candidate.bid !== null &&
          isCrossSheetBidTotalLabel(candidate.sourceText),
      )
      .map((candidate) => ({
        analysis,
        candidate,
      })),
  );

  if (bidCandidates.length === 0) {
    return analyses;
  }

  const nextAnalyses = analyses.map((analysis) => ({
    ...analysis,
    estimateSections: [...analysis.estimateSections],
  }));

  analyses.forEach((analysis, analysisIndex) => {
    analysis.estimateSections
      .filter(
        (section) =>
          section.directCost !== null &&
          section.bid === null &&
          section.pairingType !== "cross-sheet",
      )
      .forEach((costSection) => {
        const matches = findTopCrossSheetBids(costSection, bidCandidates);

        if (matches.length === 0) {
          return;
        }

        matches.forEach((match, matchIndex) => {
          if (match.candidate.bid === null) {
            return;
          }

          const bid = match.candidate.bid;
          const directCost = costSection.directCost;
          const grossMargin =
            directCost !== null && bid > 0 ? ((bid - directCost) / bid) * 100 : null;
          const aggregatedSanityWarning =
            costSection.directCostSource === "aggregated-line-items" &&
            directCost !== null &&
            bid > 0 &&
            (directCost < bid * 0.4 || directCost > bid * 0.85)
              ? " Aggregated cost may be incomplete or include non-cost items - verify."
              : "";

          nextAnalyses[analysisIndex].estimateSections.push({
            ...costSection,
            id: `${costSection.id}-cross-${match.candidate.id}`,
            sheetName: `${costSection.sheetName} -> ${match.candidate.sheetName}`,
            pairingType: "cross-sheet",
            crossSheetMatchType: match.isPrimaryRollup ? "rollup-primary" : "fallback",
            bidSheetName: match.candidate.sheetName,
            bidRowIndex: match.candidate.rowIndex,
            bidColumnIndex: match.candidate.columnIndex,
            alternateBidCandidates: matches
              .filter((candidate) => candidate !== match)
              .map(({ candidate }) => ({
                confidence: candidate.confidence,
                columnIndex: candidate.columnIndex,
                rowIndex: candidate.rowIndex,
                value: candidate.bid ?? 0,
              })),
            directCost,
            directCostWarning: `${costSection.directCostWarning ?? ""}${aggregatedSanityWarning}`,
            bid,
            grossMargin,
            confidence:
              costSection.directCostSource === "aggregated-line-items"
                ? "Medium"
                : match.confidence,
            reason: `${
              matchIndex === 0
                ? "Multiple valid totals detected. Select the correct final bid. "
                : ""
            }${
              match.isPrimaryRollup
                ? "Likely Final Bid Candidate. Bid selected as largest value in bottom region of roll-up sheet."
                : `Likely Final Bid Candidate. Cost from ${costSection.sheetName.toUpperCase()}, bid from ${match.candidate.sheetName.toUpperCase()} sheet. ${match.reason}`
            }`,
          });
        });
      });
  });

  return nextAnalyses;
}

function findTopCrossSheetBids(
  costSection: EstimateSectionDetection,
  bidCandidates: {
    analysis: SheetAnalysis;
    candidate: TotalCandidate;
  }[],
) {
  const otherSheetCandidates = bidCandidates.filter(
    (item) => item.candidate.sheetName !== costSection.costSheetName,
  );
  const usableSheetCandidates = otherSheetCandidates.filter(
    (item) => classifyWorkbookSheetByAnalysis(item.analysis).type !== "Comparison / Scratch",
  );
  const rollupCandidates = otherSheetCandidates.filter(
    (item) =>
      classifyWorkbookSheetByAnalysis(item.analysis).type === "Roll-Up / Summary" &&
      isPrimaryRollupBidLabel(item.candidate.sourceText),
  );
  const extractedRollupCandidates = extractRollupFinalBidCandidates(
    rollupCandidates,
  );
  const candidatesToScore =
    extractedRollupCandidates.length > 0
      ? extractedRollupCandidates
      : rollupCandidates.length > 0
        ? rollupCandidates
      : usableSheetCandidates.length > 0
        ? usableSheetCandidates
        : otherSheetCandidates;
  const largestBid = Math.max(
    ...candidatesToScore
      .map((item) => item.candidate.bid ?? 0)
      .filter((value) => value > 0),
    0,
  );

  return candidatesToScore
    .map((item) => {
      const isPrimaryRollup =
        extractedRollupCandidates.includes(item) || rollupCandidates.includes(item);
      const score = getCrossSheetMatchScore(
        costSection,
        item.analysis,
        item.candidate,
        largestBid,
        isPrimaryRollup,
      );
      const confidence: EstimateSectionDetection["confidence"] =
        score >= 90 ? "High" : score >= 40 ? "Medium" : "Low";
      const reason =
        isPrimaryRollup
          ? "Cost from detailed sheet, bid from roll-up summary."
          : confidence === "High"
          ? "Summary or roll-up sheet and final total indicate a likely project roll-up."
          : confidence === "Medium"
            ? "Sheet or section names share similar building/project context."
            : "Fallback guess based on the largest available workbook total.";

      return {
        ...item,
        confidence,
        isPrimaryRollup,
        reason,
        score,
      };
    })
    .sort((first, second) => second.score - first.score)
    .slice(0, 3);
}

function getCrossSheetMatchScore(
  costSection: EstimateSectionDetection,
  bidAnalysis: SheetAnalysis,
  bidCandidate: TotalCandidate,
  largestBid: number,
  isPrimaryRollup: boolean,
) {
  let score = 0;
  const bidContext = `${bidCandidate.sheetName} ${bidCandidate.sectionLabel} ${bidCandidate.sourceText}`;
  const sharedTokens = getSharedContextTokens(costSection.sectionName, bidContext);
  const sheetClassification = classifyWorkbookSheetByAnalysis(bidAnalysis);
  const prioritySheet = sheetClassification.type === "Roll-Up / Summary";

  if (isPrimaryRollup) {
    score += 90;
  } else if (prioritySheet) {
    score += 70;
  } else if (
    sheetClassification.type === "Detail Sheet" &&
    hasLargeBottomTotals(bidAnalysis)
  ) {
    score += 25;
  }

  if (isCrossSheetBidTotalLabel(bidCandidate.sourceText)) {
    score += 30;
  }

  if (sharedTokens.some((token) => /\b(bldg|building|phase|area)\b/i.test(token))) {
    score += 35;
  } else if (sharedTokens.length > 0) {
    score += 20;
  }

  if (bidCandidate.bid !== null && largestBid > 0 && bidCandidate.bid === largestBid) {
    score += 45;
  }

  if (isPrimaryRollup && bidCandidate.confidence >= 70) {
    score += 25;
  }

  if (bidCandidate.confidence >= 70) {
    score += 20;
  }

  if (costSection.sectionType === "Full Project / Building Concrete") {
    score += 15;
  }

  return score;
}

function extractRollupFinalBidCandidates(
  candidates: {
    analysis: SheetAnalysis;
    candidate: TotalCandidate;
  }[],
) {
  if (candidates.length === 0) {
    return [];
  }

  const largestBid = Math.max(
    ...candidates.map((item) => item.candidate.bid ?? 0).filter((value) => value > 0),
    0,
  );

  return candidates
    .filter(
      (item) =>
        item.candidate.bid !== null &&
        isPrimaryRollupBidLabel(item.candidate.sourceText) &&
        !isMarkupOnlyTotal(item.candidate.sourceText),
    )
    .map((item) => {
      const nearBottom = item.candidate.confidence >= 70;
      const structuralDetection = /structural detection/i.test(
        item.candidate.sourceText,
      ) || /bottom-up detection/i.test(item.candidate.sourceText);
      const isLargest =
        item.candidate.bid !== null &&
        largestBid > 0 &&
        item.candidate.bid === largestBid;
      const labelScore = isPrimaryRollupBidLabel(item.candidate.sourceText) ? 30 : 0;
      const bottomScore = nearBottom ? 30 : 0;
      const largestScore = isLargest ? 35 : 0;
      const structuralScore = structuralDetection ? 35 : 0;

      return {
        ...item,
        candidate: {
          ...item.candidate,
          confidence: Math.min(
            100,
            Math.max(
              item.candidate.confidence,
              labelScore + bottomScore + largestScore + structuralScore,
            ),
          ),
        },
        rollupScore: labelScore + bottomScore + largestScore + structuralScore,
      };
    })
    .sort(
      (first, second) =>
        second.rollupScore - first.rollupScore ||
        (second.candidate.bid ?? 0) - (first.candidate.bid ?? 0),
    )
    .slice(0, 2)
    .map(({ rollupScore: _rollupScore, ...item }) => item);
}

function detectStructuralRollupBidCandidates(sheet: SheetData): TotalCandidate[] {
  const startRow = Math.max(0, sheet.rows.length - 15);
  const bottomRows = sheet.rows.slice(startRow);
  const columnLabels = getLikelyColumnLabels(sheet.rows);
  const rawCandidates = bottomRows.flatMap((row, offset) => {
    const rowIndex = startRow + offset;
    const rowText = rowTextValue(row);

    const numericCells = row
      .map((cell, columnIndex) => ({
        columnIndex,
        value: typeof cell === "number" ? cell : parseNumber(String(cell ?? "")),
      }))
      .filter(
        (cell): cell is { columnIndex: number; value: number } =>
          cell.value !== null &&
          Number.isFinite(cell.value) &&
          cell.value > 0 &&
          !isTradeCostColumn(columnLabels[cell.columnIndex] ?? ""),
      );

    if (numericCells.length === 0) {
      return [];
    }

    const rightMostNumericColumn = Math.max(
      ...numericCells.map((cell) => cell.columnIndex),
    );
    const textCellCount = row.filter(
      (cell) => typeof cell === "string" && cell.trim().length > 0,
    ).length;
    const minimalTextNearby = textCellCount <= 2;

    return numericCells.map((cell) => {
      const nearBottomScore = rowIndex >= sheet.rows.length - 8 ? 25 : 10;
      const rightAlignedScore =
        cell.columnIndex === rightMostNumericColumn ? 25 : 0;
      const standaloneScore = numericCells.length <= 2 && minimalTextNearby ? 30 : 0;
      const confidence = Math.min(
        100,
        nearBottomScore + rightAlignedScore + standaloneScore + 20,
      );

      return {
        confidence,
        columnIndex: cell.columnIndex,
        rowIndex,
        sectionLabel: rowText || sheet.name,
        sourceText: `Final Project Bid (Bottom-Up Detection) ${rowText}`,
        value: cell.value,
      };
    });
  });
  const largestValue = Math.max(...rawCandidates.map((item) => item.value), 0);

  return rawCandidates
    .map((candidate) => ({
      ...candidate,
      confidence:
        candidate.value === largestValue
          ? Math.min(100, candidate.confidence + 25)
          : candidate.confidence,
    }))
    .sort((first, second) => second.value - first.value || second.confidence - first.confidence)
    .slice(0, 2)
    .map((candidate, index) => ({
      bid: candidate.value,
      columnIndex: candidate.columnIndex,
      confidence: candidate.confidence,
      cost: null,
      grossMargin: null,
      id: `${sheet.name}-structural-rollup-${candidate.rowIndex}-${candidate.columnIndex}-${index}`,
      level: "final",
      rowIndex: candidate.rowIndex,
      sectionLabel: candidate.sectionLabel || "Roll-Up Final Bid Candidate",
      sheetName: sheet.name,
      sourceText: candidate.sourceText,
    }));
}

function getLikelyColumnLabels(rows: CellValue[][]) {
  const labels: Record<number, string> = {};

  rows.slice(0, 30).forEach((row) => {
    row.forEach((cell, columnIndex) => {
      if (typeof cell !== "string") {
        return;
      }

      const value = cell.toLowerCase();

      if (isTradeCostColumn(value) || /\b(total|bid|contract|price)\b/i.test(value)) {
        labels[columnIndex] = value;
      }
    });
  });

  return labels;
}

function isTradeCostColumn(label: string) {
  return /\b(material|labor|equipment|subcontractor|subcontract|rebar|concrete|pump|accessor)\b/i.test(
    label,
  );
}

function classifyWorkbookSheet(sheet: SheetData): SheetClassification {
  const name = sheet.name.toLowerCase();
  const lineItemRows = sheet.rows.filter((row) => {
    const text = rowTextValue(row);
    const numbers = rowNumbers(row);

    return (
      text.length >= 3 &&
      numbers.length > 0 &&
      !isMarkupRow(text) &&
      !isSubtotalRow(text) &&
      !isFinalTotalRow(text)
    );
  }).length;
  const costRows = sheet.rows.filter((row) =>
    isCostTotalRow(rowTextValue(row)),
  ).length;

  if (/\b(comp|compare|comparison|alt|test)\b/i.test(name)) {
    return {
      name: sheet.name,
      priority: "Ignored by Default",
      reason: "Name suggests comparison, alternate, or scratch work.",
      type: "Comparison / Scratch",
    };
  }

  if (/\b(roll[-\s]?up|rollup|summary|totals|project\s+summary)\b/i.test(name)) {
    return {
      name: sheet.name,
      priority: "High Priority",
      reason: "Roll-up sheet selected because it contains final project totals.",
      type: "Roll-Up / Summary",
    };
  }

  if (lineItemRows >= 3 || costRows > 0) {
    return {
      name: sheet.name,
      priority: "Normal Priority",
      reason: "Contains line items, quantities, costs, or estimate detail.",
      type: "Detail Sheet",
    };
  }

  return {
    name: sheet.name,
    priority: "Low Priority",
    reason: "Sheet purpose is unclear from name and detected rows.",
    type: "Unknown",
  };
}

function classifyWorkbookSheetByAnalysis(
  analysis: Pick<SheetAnalysis, "sheetName" | "estimateRows" | "costColumns" | "totalRows">,
): SheetClassification {
  const name = analysis.sheetName.toLowerCase();

  if (/\b(comp|compare|comparison|alt|test)\b/i.test(name)) {
    return {
      name: analysis.sheetName,
      priority: "Ignored by Default",
      reason: "Name suggests comparison, alternate, or scratch work.",
      type: "Comparison / Scratch",
    };
  }

  if (/\b(roll[-\s]?up|rollup|summary|totals|project\s+summary)\b/i.test(name)) {
    return {
      name: analysis.sheetName,
      priority: "High Priority",
      reason: "Roll-up sheet selected because it contains final project totals.",
      type: "Roll-Up / Summary",
    };
  }

  if (
    analysis.estimateRows.length >= 3 ||
    analysis.costColumns.length > 0 ||
    analysis.totalRows.length > 0
  ) {
    return {
      name: analysis.sheetName,
      priority: "Normal Priority",
      reason: "Contains line items, quantities, costs, or estimate detail.",
      type: "Detail Sheet",
    };
  }

  return {
    name: analysis.sheetName,
    priority: "Low Priority",
    reason: "Sheet purpose is unclear from name and detected rows.",
    type: "Unknown",
  };
}

function getSheetAnalysisConfidence(
  classification: SheetClassification,
  costCandidatesFound: number,
  bidCandidatesFound: number,
  markupRowsFound: number,
): EstimateSectionDetection["confidence"] {
  if (
    classification.type === "Roll-Up / Summary" &&
    bidCandidatesFound > 0
  ) {
    return "High";
  }

  if (
    classification.type === "Detail Sheet" &&
    costCandidatesFound > 0 &&
    (markupRowsFound > 0 || bidCandidatesFound > 0)
  ) {
    return "High";
  }

  if (costCandidatesFound > 0 || bidCandidatesFound > 0 || markupRowsFound > 0) {
    return "Medium";
  }

  return "Low";
}

function isPrimaryRollupSheet(sheetName: string) {
  return /\b(roll[-\s]?up|rollup|summary|totals)\b/i.test(sheetName);
}

function isPrimaryRollupBidLabel(text: string) {
  return /\b(total\s+bid|project\s+total|contract\s+value|contract\s+total|grand\s+total|bid\s+total|final\s+roll-up\s+total|final\s+project\s+bid)\b/i.test(
    text,
  );
}

function isPriorityRollupSheet(sheetName: string) {
  return /\b(summary|project\s+summary|roll[-\s]?up|rollup|totals|recap)\b/i.test(
    sheetName,
  );
}

function isCrossSheetBidTotalLabel(text: string) {
  return /\b(total\s+bid|project\s+total|contract\s+total|contract\s+value|grand\s+total|bid\s+total)\b/i.test(
    text,
  );
}

function hasLargeBottomTotals(analysis: SheetAnalysis) {
  const candidates = analysis.totalCandidates.filter(
    (candidate) => candidate.bid !== null && !isMarkupOnlyTotal(candidate.sourceText),
  );

  if (candidates.length === 0) {
    return false;
  }

  const largestBid = Math.max(...candidates.map((candidate) => candidate.bid ?? 0));

  return candidates.some(
    (candidate) =>
      candidate.bid === largestBid &&
      (candidate.confidence >= 55 || candidate.level === "final"),
  );
}

function getEffectiveSectionLevel(section: EstimateSectionDetection): CandidateGroup {
  if (section.sectionType === "Full Project / Building Concrete") {
    return "project";
  }

  if (section.sectionType === "Site Concrete") {
    return "building";
  }

  return section.level;
}

function classifyEstimateSection(
  sectionName: string,
  sheetName: string,
  lineItemCount: number,
): EstimateSectionType {
  const value = `${sectionName} ${sheetName}`.toLowerCase();

  if (
    /\b(pump|rebar|accessor|waterproofing|excavation|allowance|mobilization|mob|equipment|rental|bond|insurance)\b/i.test(
      value,
    )
  ) {
    return "Allowance / Equipment / Accessory";
  }

  if (/\b(site\s+concrete|sidewalk|curb|paving|flatwork|sitework)\b/i.test(value)) {
    return "Site Concrete";
  }

  if (
    /\b(building\s+concrete|building\s+estimate|total\s+concrete|concrete\s+estimate|summary|project\s+total|grand\s+total)\b/i.test(
      value,
    ) &&
    lineItemCount >= 4
  ) {
    return "Full Project / Building Concrete";
  }

  if (
    /\b(retaining|wall|slab|footing|foundation|column|stair|pad|scope)\b/i.test(
      value,
    )
  ) {
    return "Partial Scope";
  }

  if (lineItemCount >= 8 && /\b(concrete|estimate|summary|building)\b/i.test(value)) {
    return "Full Project / Building Concrete";
  }

  return "Unknown";
}

function isPartialSectionType(sectionType: EstimateSectionType) {
  return (
    sectionType === "Partial Scope" ||
    sectionType === "Allowance / Equipment / Accessory" ||
    sectionType === "Unknown"
  );
}

function sectionTypeSortValue(sectionType: EstimateSectionType) {
  if (sectionType === "Full Project / Building Concrete") {
    return 5;
  }

  if (sectionType === "Site Concrete") {
    return 4;
  }

  if (sectionType === "Unknown") {
    return 3;
  }

  if (sectionType === "Partial Scope") {
    return 2;
  }

  return 1;
}

function sectionConfidenceScore(confidence: EstimateSectionDetection["confidence"]) {
  if (confidence === "High") {
    return 3;
  }

  if (confidence === "Medium") {
    return 2;
  }

  return 1;
}

function candidateGroupSortValue(group: CandidateGroup) {
  if (group === "project") {
    return 3;
  }

  if (group === "building") {
    return 2;
  }

  return 1;
}

function getSharedContextTokens(first: string, second: string) {
  const ignored = new Set([
    "the",
    "and",
    "total",
    "bid",
    "cost",
    "concrete",
    "estimate",
    "summary",
    "sheet",
    "project",
    "roll",
    "recap",
  ]);
  const firstTokens = tokenizeContext(first).filter((token) => !ignored.has(token));
  const secondTokens = new Set(
    tokenizeContext(second).filter((token) => !ignored.has(token)),
  );

  return firstTokens.filter((token) => secondTokens.has(token));
}

function tokenizeContext(value: string) {
  return value
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 3);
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
  return /\b(total\s+bid|bid\s+total|project\s+total|contract\s+value|contract\s+amount|contract|proposal\s+amount|proposal|sell\s+price|final\s+total|grand\s+total)\b/i.test(
    text,
  );
}

function isCostTotalRow(text: string) {
  return /\b(direct\s+cost|direct\s+cost\s+subtotal|cost\s+subtotal|subtotal|sub-total|base\s+cost|estimated\s+cost|total\s+cost|cost\s+before\s+markup|cost)\b/i.test(
    text,
  );
}

function isDirectCostSectionRow(text: string) {
  return /\b(direct\s+cost\s+subtotal|direct\s+cost|cost\s+subtotal|base\s+cost)\b/i.test(
    text,
  );
}

function isBidSectionRow(text: string) {
  return /\b(total\s+bid|contract\s+total|bid\s+total|contract\s+amount|total)\b/i.test(
    text,
  );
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

function findNearbyCostCandidatesForCandidate(
  candidate: TotalCandidate,
  sheets: SheetData[],
) {
  const sheet = sheets.find((item) => item.name === candidate.sheetName);

  if (!sheet) {
    return {
      candidates: [],
      warning: "",
    };
  }

  const selectedScopeLevel = getCandidateGroup(candidate);
  const start = Math.max(0, candidate.rowIndex - 18);
  const end = Math.max(0, candidate.rowIndex - 1);
  const markupRows = sheet.rows
    .map((row, rowIndex) => ({ rowIndex, text: rowTextValue(row) }))
    .filter(
      (item) =>
        item.rowIndex >= start &&
        item.rowIndex < candidate.rowIndex &&
        isMarkupRow(item.text),
    )
    .map((item) => item.rowIndex);
  const nearbyRows = sheet.rows
    .slice(start, end + 1)
    .map((row, index) => ({
      distance: Math.abs(candidate.rowIndex - (start + index)),
      row,
      rowIndex: start + index,
      text: rowTextValue(row),
    }))
    .filter((item) => isCostTotalRow(item.text) && !isMarkupOnlyTotal(item.text));

  const allCandidates = nearbyRows
    .map((item) => {
      const numbers = rowNumbers(item.row);
      const value = numbers.length > 0 ? Math.max(...numbers) : null;
      const labelWeight = getCostLabelWeight(item.text);
      const sectionLabel = getRowSectionLabel(sheet, item.rowIndex);
      const scopeLevel = getScopeLevelFromLabels(sectionLabel, sheet.name);
      const rowsAboveBid = candidate.rowIndex - item.rowIndex;
      const closestMarkupBelowCost = markupRows
        .filter((rowIndex) => rowIndex > item.rowIndex)
        .sort((first, second) => first - second)[0];
      const isInExpectedWindow = rowsAboveBid >= 3 && rowsAboveBid <= 8;
      const isBeforeMarkup =
        closestMarkupBelowCost !== undefined &&
        closestMarkupBelowCost - item.rowIndex <= 3;
      const markupProximity = isBeforeMarkup ? 30 : 0;
      const windowWeight = isInExpectedWindow ? 25 : rowsAboveBid > 0 ? 10 : 0;
      const confidence = Math.max(
        0,
        Math.min(100, labelWeight + markupProximity + windowWeight - item.distance),
      );

      return {
        id: `${candidate.id}-cost-${item.rowIndex}`,
        confidence,
        distance: rowsAboveBid,
        label: getCostCandidateLabel(item.text),
        scopeLevel,
        sectionLabel,
        rowIndex: item.rowIndex,
        value,
      };
    })
    .filter(
      (
        item,
      ): item is CostCandidate & {
        distance: number;
      } => item.value !== null && item.distance > 0,
    )
    .sort(
      (first, second) =>
        second.confidence - first.confidence ||
        getCostLabelWeight(second.label) - getCostLabelWeight(first.label) ||
        first.distance - second.distance,
    )
    .map(({ distance: _distance, ...item }) => item);
  const sameScopeCandidates = allCandidates.filter(
    (item) => item.scopeLevel === selectedScopeLevel,
  );

  return {
    candidates: sameScopeCandidates.slice(0, 3),
    warning:
      sameScopeCandidates.length === 0 && allCandidates.length > 0
        ? "Selected total is not in the same scope as detected cost rows. Please select a matching scope-level total."
        : "",
  };
}

function getCostLabelWeight(text: string) {
  if (/\bdirect\s+cost\s+subtotal\b/i.test(text)) {
    return 70;
  }

  if (/\bdirect\s+cost\b/i.test(text)) {
    return 65;
  }

  if (/\bcost\s+before\s+markup\b/i.test(text)) {
    return 60;
  }

  if (/\b(total\s+cost|cost\s+subtotal|base\s+cost|estimated\s+cost)\b/i.test(text)) {
    return 50;
  }

  if (/\bsubtotal|sub-total\b/i.test(text)) {
    return 35;
  }

  if (/\bcost\b/i.test(text)) {
    return 25;
  }

  return 0;
}

function getCostCandidateLabel(text: string) {
  if (/\bdirect\s+cost\s+subtotal\b/i.test(text)) {
    return "Direct Cost Subtotal";
  }

  if (/\bdirect\s+cost\b/i.test(text)) {
    return "Direct Cost";
  }

  if (/\bcost\s+before\s+markup\b/i.test(text)) {
    return "Cost Before Markup";
  }

  if (/\btotal\s+cost\b/i.test(text)) {
    return "Total Cost";
  }

  if (/\bcost\s+subtotal\b/i.test(text)) {
    return "Cost Subtotal";
  }

  if (/\bbase\s+cost\b/i.test(text)) {
    return "Base Cost";
  }

  if (/\bestimated\s+cost\b/i.test(text)) {
    return "Estimated Cost";
  }

  if (/\bsubtotal|sub-total\b/i.test(text)) {
    return "Subtotal";
  }

  return "Cost";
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

function getRowSectionLabel(sheet: SheetData, rowIndex: number) {
  for (let index = rowIndex - 1; index >= 0; index -= 1) {
    const row = sheet.rows[index];
    const text = rowTextValue(row);
    const numbers = rowNumbers(row);

    if (
      text.length >= 3 &&
      numbers.length === 0 &&
      !isSubtotalRow(text) &&
      !isMarkupRow(text) &&
      !isFinalTotalRow(text)
    ) {
      return cleanSectionLabel(text);
    }
  }

  return sheet.name;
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

function formatDate(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleDateString();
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

function numberValue(value: string) {
  const parsed = Number(value.replace(/[$,%\s,]/g, ""));

  return Number.isFinite(parsed) ? parsed : 0;
}

function parseCalibrationRecords(value: string | null) {
  if (!value) {
    return [];
  }

  try {
    const parsed = JSON.parse(value);

    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed.filter((record): record is CalibrationRecord => {
      return Boolean(
        record &&
          typeof record === "object" &&
          typeof record.id === "string" &&
          typeof record.projectName === "string",
      );
    });
  } catch {
    return [];
  }
}
