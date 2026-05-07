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

type ImportMode = "takeoff" | "existingEstimate";

type ExistingEstimateColumnKey =
  | "ignore"
  | "scopeItem"
  | "quantity"
  | "unit"
  | "labor"
  | "material"
  | "equipment"
  | "subcontractor"
  | "totalCost"
  | "sellPrice"
  | "notes";

type ExistingEstimateColumnMap = Record<ExistingEstimateColumnKey, string>;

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
  assemblyTypeSource: "" | "auto" | "mapped" | "manual";
  quantity: number;
  unit: string;
  areaSf: number;
  lengthLf: number;
  volumeCy: number;
  countEa: number;
  notes: string;
  warnings: string[];
};

type ExistingEstimateRow = {
  id: string;
  scopeItem: string;
  quantity: number;
  unit: string;
  labor: number;
  material: number;
  equipment: number;
  subcontractor: number;
  totalCost: number;
  sellPrice: number;
  notes: string;
  warnings: string[];
};

type ThicknessInputs = {
  slabOnGrade: string;
  wall: string;
};

type AssemblyGroup = {
  assemblyType: string;
  label: string;
  rows: ValidatedRow[];
  totalSf: number;
  totalLf: number;
  totalCy: number;
  totalCalculatedCy: number;
  totalEffectiveCy: number;
  totalEa: number;
};

const assemblyTypeOptions = [
  "slab-on-grade",
  "slab-on-deck",
  "elevated slab-on-forms",
  "spread footing",
  "continuous footing",
  "pier",
  "grade beam",
  "CIP wall",
  "column",
  "stair",
  "sidewalk",
  "equipment pad",
  "housekeeping pad",
  "curb",
  "other",
];

const EXCEL_IMPORT_ENABLED = false;
const TAKEOFF_TO_ESTIMATE_STORAGE_KEY = "durata_takeoff_to_estimate";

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

const existingEstimateColumnOptions: {
  key: ExistingEstimateColumnKey;
  label: string;
}[] = [
  { key: "ignore", label: "Ignore" },
  { key: "scopeItem", label: "Scope / Item" },
  { key: "quantity", label: "Quantity" },
  { key: "unit", label: "Unit" },
  { key: "labor", label: "Labor" },
  { key: "material", label: "Material" },
  { key: "equipment", label: "Equipment" },
  { key: "subcontractor", label: "Subcontractor" },
  { key: "totalCost", label: "Total Cost" },
  { key: "sellPrice", label: "Sell Price" },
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

const emptyExistingEstimateColumnMap: ExistingEstimateColumnMap = {
  ignore: "",
  scopeItem: "",
  quantity: "",
  unit: "",
  labor: "",
  material: "",
  equipment: "",
  subcontractor: "",
  totalCost: "",
  sellPrice: "",
  notes: "",
};

const knownAssemblyTypes = new Set([
  ...assemblyTypeOptions,
  "footings",
  "spread footings",
  "continuous footings",
  "isolated footing",
  "isolated footings",
  "strip footing",
  "strip footings",
  "wall footing",
  "wall footings",
  "slab-on-grade",
  "slab on grade",
  "sog",
  "slab-on-deck",
  "slab on deck",
  "sod",
  "deck slab",
  "elevated slab",
  "elevated slab-on-forms",
  "slab on forms",
  "walls",
  "cip wall",
  "cip walls",
  "columns",
  "stairs",
  "sidewalks",
  "equipment pads",
  "housekeeping pads",
  "curbs",
]);

const allowedFileExtensions = new Set(["csv", "xlsx", "xls"]);

const sampleCsv = [
  "Item Name,Assembly Type,Quantity,Unit,Area SF,Length LF,Volume CY,Count EA,Notes",
  "Slab Area A,slab-on-grade,12500,SF,12500,,,,Main warehouse slab",
  "Continuous Footings,continuous footings,420,LF,,420,38,,Grid lines A-D",
  "Equipment Pads,equipment pads,12,EA,,,6,12,Coordinate anchor bolts",
].join("\n");

const assemblyLabels: Record<string, string> = {
  "slab-on-grade": "Slab-on-Grade",
  "slab-on-deck": "Slab-on-Deck",
  "elevated slab-on-forms": "Elevated Slab-on-Forms",
  "elevated slab": "Elevated Slab-on-Forms",
  "spread footing": "Spread Footings",
  "continuous footing": "Continuous Footings",
  pier: "Piers",
  "grade beam": "Grade Beams",
  "CIP wall": "CIP Walls",
  column: "Columns",
  stair: "Stairs",
  sidewalk: "Sidewalks",
  "equipment pad": "Equipment Pads",
  "housekeeping pad": "Housekeeping Pads",
  curb: "Curbs",
  other: "Other",
  unclassified: "Unclassified",
};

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

const existingEstimateHeaderPatterns: Record<
  Exclude<ExistingEstimateColumnKey, "ignore">,
  RegExp[]
> = {
  scopeItem: [
    /\bscope\s*item\b/,
    /\bscope\b/,
    /\bitem\s*name\b/,
    /\bitem\b/,
    /\bdescription\b/,
    /\bwork\s*item\b/,
  ],
  quantity: [/\bquantity\b/, /\bqty\b/, /\btakeoff\b/],
  unit: [/\bunit\b/, /\buom\b/, /\bmeasure\b/],
  labor: [/\blabor\b/, /\blabour\b/, /\bmanpower\b/],
  material: [/\bmaterial\b/, /\bmaterials\b/, /\bmat\b/],
  equipment: [/\bequipment\b/, /\bequip\b/],
  subcontractor: [/\bsubcontractor\b/, /\bsubcontract\b/, /\bsub\b/],
  totalCost: [
    /\btotal\s*cost\b/,
    /\bcost\s*total\b/,
    /\bdirect\s*cost\b/,
    /\bestimate\s*cost\b/,
  ],
  sellPrice: [
    /\bsell\s*price\b/,
    /\bbid\s*price\b/,
    /\bproposal\s*price\b/,
    /\bcontract\s*price\b/,
    /\bprice\b/,
  ],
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

function guessExistingEstimateColumnMap(headers: string[]): ExistingEstimateColumnMap {
  const next = { ...emptyExistingEstimateColumnMap };

  headers.forEach((header) => {
    const normalized = header.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

    for (const key of Object.keys(
      existingEstimateHeaderPatterns,
    ) as Exclude<ExistingEstimateColumnKey, "ignore">[]) {
      if (
        !next[key] &&
        existingEstimateHeaderPatterns[key].some((pattern) =>
          pattern.test(normalized),
        )
      ) {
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

function formatQuantity(value: number) {
  return value.toLocaleString(undefined, {
    maximumFractionDigits: 2,
  });
}

function getAssemblyLabel(assemblyType: string) {
  return assemblyLabels[assemblyType] ?? assemblyType;
}

function thicknessValue(value: string) {
  const thickness = Number(value);
  return Number.isFinite(thickness) && thickness > 0 ? thickness : 0;
}

function calculatedCyFromSf(row: ValidatedRow, thicknessInputs?: ThicknessInputs) {
  if (!thicknessInputs || !row.areaSf || row.volumeCy) {
    return 0;
  }

  const thickness =
    row.assemblyType === "slab-on-grade"
      ? thicknessValue(thicknessInputs.slabOnGrade)
      : row.assemblyType === "CIP wall"
        ? thicknessValue(thicknessInputs.wall)
        : 0;

  return thickness ? (row.areaSf * thickness) / 324 : 0;
}

function summarizeRows(rows: ValidatedRow[], thicknessInputs?: ThicknessInputs) {
  return rows.reduce(
    (totals, row) => ({
      totalSf: totals.totalSf + row.areaSf,
      totalLf: totals.totalLf + row.lengthLf,
      totalCy: totals.totalCy + row.volumeCy,
      totalCalculatedCy:
        totals.totalCalculatedCy + calculatedCyFromSf(row, thicknessInputs),
      totalEffectiveCy:
        totals.totalEffectiveCy +
        (row.volumeCy || calculatedCyFromSf(row, thicknessInputs)),
      totalEa: totals.totalEa + row.countEa,
    }),
    {
      totalSf: 0,
      totalLf: 0,
      totalCy: 0,
      totalCalculatedCy: 0,
      totalEffectiveCy: 0,
      totalEa: 0,
    },
  );
}

function MiniSummary({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md bg-concrete-50 p-3">
      <p className="text-xs font-semibold uppercase text-concrete-500">
        {label}
      </p>
      <p className="mt-1 font-semibold text-concrete-900">{value}</p>
    </div>
  );
}

function getPrimaryQuantity(row: ValidatedRow, thicknessInputs?: ThicknessInputs) {
  if (row.areaSf) {
    const calculatedCy = calculatedCyFromSf(row, thicknessInputs);

    return calculatedCy
      ? `${formatQuantity(row.areaSf)} SF / ${formatQuantity(calculatedCy)} CY`
      : `${formatQuantity(row.areaSf)} SF`;
  }
  if (row.lengthLf) {
    return `${formatQuantity(row.lengthLf)} LF`;
  }
  if (row.volumeCy) {
    return `${formatQuantity(row.volumeCy)} CY`;
  }
  if (row.countEa) {
    return `${formatQuantity(row.countEa)} EA`;
  }
  if (row.quantity && row.unit) {
    return `${formatQuantity(row.quantity)} ${row.unit.toUpperCase()}`;
  }

  return "-";
}

function getGroupPrimaryTotal(group: AssemblyGroup) {
  if (group.assemblyType.includes("slab") && group.totalSf) {
    return group.totalCalculatedCy
      ? `${formatQuantity(group.totalSf)} SF / ${formatQuantity(group.totalEffectiveCy)} CY`
      : `${formatQuantity(group.totalSf)} SF / CY not calculated (enter thickness)`;
  }
  if (group.assemblyType.includes("footing") && group.totalLf) {
    return `${formatQuantity(group.totalLf)} LF`;
  }
  if (group.assemblyType === "CIP wall") {
    if (group.totalSf) {
      return group.totalCalculatedCy
        ? `${formatQuantity(group.totalSf)} SF / ${formatQuantity(group.totalEffectiveCy)} CY`
        : `${formatQuantity(group.totalSf)} SF / CY not calculated (enter thickness)`;
    }
    if (group.totalEffectiveCy) {
      return `${formatQuantity(group.totalEffectiveCy)} CY`;
    }
  }
  if (group.totalEffectiveCy) {
    return `${formatQuantity(group.totalEffectiveCy)} CY`;
  }
  if (group.totalSf) {
    return `${formatQuantity(group.totalSf)} SF`;
  }
  if (group.totalLf) {
    return `${formatQuantity(group.totalLf)} LF`;
  }
  if (group.totalEa) {
    return `${formatQuantity(group.totalEa)} EA`;
  }

  return "-";
}

function groupRowsByAssembly(
  rows: ValidatedRow[],
  thicknessInputs?: ThicknessInputs,
): AssemblyGroup[] {
  const groups = new Map<string, ValidatedRow[]>();

  rows.forEach((row) => {
    const assemblyType = row.assemblyType || "unclassified";
    groups.set(assemblyType, [...(groups.get(assemblyType) ?? []), row]);
  });

  return Array.from(groups.entries()).map(([assemblyType, groupRows]) => ({
    assemblyType,
    label: getAssemblyLabel(assemblyType),
    rows: groupRows,
    ...summarizeRows(groupRows, thicknessInputs),
  }));
}

function rowsForEstimateImport(groups: AssemblyGroup[]) {
  return groups
    .filter((group) =>
      ["slab-on-grade", "continuous footing", "CIP wall"].includes(
        group.assemblyType,
      ),
    )
    .map((group) => {
      const sourceItems = group.rows
        .map((row) => [row.itemName, row.notes].filter(Boolean).join(": "))
        .filter(Boolean);
      const volumeCy =
        group.assemblyType === "continuous footing" ? 0 : group.totalEffectiveCy;

      return {
        id: `takeoff-import-${group.assemblyType}`,
        itemName: group.label,
        assemblyType: group.assemblyType,
        quantity:
          group.totalSf || group.totalLf || volumeCy || group.totalEa,
        unit: group.totalSf
          ? "SF"
          : group.totalLf
            ? "LF"
            : volumeCy
              ? "CY"
              : group.totalEa
                ? "EA"
                : "",
        areaSf: group.totalSf,
        lengthLf: group.totalLf,
        volumeCy,
        countEa: group.totalEa,
        notes: [
          `Imported from takeoff (${group.rows.length} rows)`,
          sourceItems.length ? `Items: ${sourceItems.join("; ")}` : "",
        ]
          .filter(Boolean)
          .join(" | "),
        warnings: group.rows.flatMap((row) => row.warnings),
      };
    });
}

function numericValue(value: string) {
  const cleaned = value.replace(/[$,\s]/g, "");
  return Number.isFinite(Number(cleaned)) ? Number(cleaned) : 0;
}

function getCell(row: PreviewRow, columnMap: ColumnMap, key: ColumnKey) {
  const header = columnMap[key];
  return header ? row.values[header] ?? "" : "";
}

function getExistingEstimateCell(
  row: PreviewRow,
  columnMap: ExistingEstimateColumnMap,
  key: ExistingEstimateColumnKey,
) {
  const header = columnMap[key];
  return header ? row.values[header] ?? "" : "";
}

function normalizeExistingEstimateRows(
  rows: PreviewRow[],
  columnMap: ExistingEstimateColumnMap,
): ExistingEstimateRow[] {
  return rows.map((row) => {
    const scopeItem = getExistingEstimateCell(row, columnMap, "scopeItem").trim();
    const quantity = numericValue(
      getExistingEstimateCell(row, columnMap, "quantity"),
    );
    const unit = getExistingEstimateCell(row, columnMap, "unit").trim();
    const labor = numericValue(getExistingEstimateCell(row, columnMap, "labor"));
    const material = numericValue(
      getExistingEstimateCell(row, columnMap, "material"),
    );
    const equipment = numericValue(
      getExistingEstimateCell(row, columnMap, "equipment"),
    );
    const subcontractor = numericValue(
      getExistingEstimateCell(row, columnMap, "subcontractor"),
    );
    const explicitTotalCost = numericValue(
      getExistingEstimateCell(row, columnMap, "totalCost"),
    );
    const totalCost =
      explicitTotalCost || labor + material + equipment + subcontractor;
    const sellPrice = numericValue(
      getExistingEstimateCell(row, columnMap, "sellPrice"),
    );
    const warnings: string[] = [];

    if (!scopeItem) {
      warnings.push("Missing scope / item");
    }
    if (!quantity) {
      warnings.push("Missing quantity");
    }
    if (!unit && quantity > 0) {
      warnings.push("Missing unit");
    }
    if (!totalCost && !sellPrice) {
      warnings.push("Missing cost or sell price");
    }

    return {
      id: row.id,
      scopeItem,
      quantity,
      unit,
      labor,
      material,
      equipment,
      subcontractor,
      totalCost,
      sellPrice,
      notes: getExistingEstimateCell(row, columnMap, "notes").trim(),
      warnings,
    };
  });
}

function normalizeAssemblyType(value: string) {
  const normalized = value.trim().toLowerCase();

  if (!normalized) {
    return "";
  }
  if (
    normalized.includes("slab on deck") ||
    normalized.includes("slab-on-deck") ||
    normalized.includes("deck slab") ||
    normalized === "sod"
  ) {
    return "slab-on-deck";
  }
  if (normalized.includes("elevated") && normalized.includes("slab")) {
    return "elevated slab-on-forms";
  }
  if (
    normalized.includes("slab on grade") ||
    normalized.includes("slab-on-grade") ||
    normalized === "sog" ||
    normalized.includes("slab")
  ) {
    return "slab-on-grade";
  }
  if (
    normalized.includes("spread footing") ||
    normalized.includes("isolated footing")
  ) {
    return "spread footing";
  }
  if (
    normalized.includes("continuous footing") ||
    normalized.includes("strip footing") ||
    normalized.includes("wall footing")
  ) {
    return "continuous footing";
  }
  if (normalized.includes("footing")) {
    return "continuous footing";
  }
  if (normalized.includes("drilled pier") || normalized.includes("pier")) {
    return "pier";
  }
  if (normalized.includes("grade beam")) {
    return "grade beam";
  }
  if (normalized.includes("wall")) {
    return "CIP wall";
  }
  if (normalized.includes("column")) {
    return "column";
  }
  if (normalized.includes("stair")) {
    return "stair";
  }
  if (normalized.includes("sidewalk")) {
    return "sidewalk";
  }
  if (normalized.includes("equipment") && normalized.includes("pad")) {
    return "equipment pad";
  }
  if (normalized.includes("housekeeping") && normalized.includes("pad")) {
    return "housekeeping pad";
  }
  if (normalized.includes("curb")) {
    return "curb";
  }

  return value.trim();
}

function detectAssemblyType(itemName: string) {
  const normalized = itemName.toLowerCase();

  if (
    normalized.includes("slab on deck") ||
    normalized.includes("deck slab") ||
    normalized.includes("sod")
  ) {
    return "slab-on-deck";
  }
  if (normalized.includes("elevated slab")) {
    return "elevated slab-on-forms";
  }
  if (
    normalized.includes("slab on grade") ||
    normalized.includes("sog") ||
    normalized.includes("slab")
  ) {
    return "slab-on-grade";
  }
  if (
    normalized.includes("spread footing") ||
    normalized.includes("isolated footing")
  ) {
    return "spread footing";
  }
  if (
    normalized.includes("continuous footing") ||
    normalized.includes("strip footing") ||
    normalized.includes("wall footing")
  ) {
    return "continuous footing";
  }
  if (normalized.includes("footing")) {
    return "continuous footing";
  }
  if (normalized.includes("drilled pier") || normalized.includes("pier")) {
    return "pier";
  }
  if (normalized.includes("grade beam")) {
    return "grade beam";
  }
  if (normalized.includes("wall")) {
    return "CIP wall";
  }
  if (normalized.includes("column")) {
    return "column";
  }
  if (normalized.includes("stair")) {
    return "stair";
  }
  if (normalized.includes("sidewalk")) {
    return "sidewalk";
  }
  if (normalized.includes("equipment pad")) {
    return "equipment pad";
  }
  if (normalized.includes("housekeeping pad")) {
    return "housekeeping pad";
  }
  if (normalized.includes("curb")) {
    return "curb";
  }

  return "";
}

function getComparableQuantity(row: ValidatedRow) {
  return row.volumeCy || row.areaSf || row.lengthLf || row.countEa || row.quantity;
}

function validateRows(
  rows: PreviewRow[],
  columnMap: ColumnMap,
  assemblyOverrides: Record<string, string>,
): ValidatedRow[] {
  const validatedRows = rows.map((row) => {
    const itemName = getCell(row, columnMap, "itemName").trim();
    const mappedAssemblyType = normalizeAssemblyType(
      getCell(row, columnMap, "assemblyType"),
    );
    const detectedAssemblyType = detectAssemblyType(itemName);
    const manualAssemblyType = assemblyOverrides[row.id] ?? "";
    const assemblyType =
      manualAssemblyType || mappedAssemblyType || detectedAssemblyType;
    const assemblyTypeSource: ValidatedRow["assemblyTypeSource"] = manualAssemblyType
      ? "manual"
      : mappedAssemblyType
        ? "mapped"
        : detectedAssemblyType
          ? "auto"
          : "";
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
    if (assemblyType === "slab-on-grade" && normalizedUnit === "lf") {
      warnings.push("Slab should not be LF");
    }
    if (assemblyType.includes("footing") && normalizedUnit === "sf") {
      warnings.push("Footing should not be SF");
    }
    if (assemblyType === "CIP wall" && normalizedUnit === "lf") {
      warnings.push("Wall should not be LF");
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
      assemblyTypeSource,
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

  const duplicateCounts = validatedRows.reduce<Record<string, number>>(
    (counts, row) => {
      const key = `${row.itemName.trim().toLowerCase()}|${row.assemblyType}`;

      if (row.itemName && row.assemblyType) {
        counts[key] = (counts[key] ?? 0) + 1;
      }

      return counts;
    },
    {},
  );

  const assemblyStats = validatedRows.reduce<
    Record<string, { count: number; total: number }>
  >((stats, row) => {
    const quantity = getComparableQuantity(row);

    if (row.assemblyType && quantity > 0) {
      const current = stats[row.assemblyType] ?? { count: 0, total: 0 };
      stats[row.assemblyType] = {
        count: current.count + 1,
        total: current.total + quantity,
      };
    }

    return stats;
  }, {});

  return validatedRows.map((row) => {
    const duplicateKey = `${row.itemName.trim().toLowerCase()}|${row.assemblyType}`;
    const quantity = getComparableQuantity(row);
    const assemblyStat = assemblyStats[row.assemblyType];
    const average =
      assemblyStat && assemblyStat.count > 0
        ? assemblyStat.total / assemblyStat.count
        : 0;
    const warnings = [...row.warnings];

    if (duplicateCounts[duplicateKey] > 1) {
      warnings.push("Possible duplicate item");
    }
    if (
      assemblyStat &&
      assemblyStat.count > 1 &&
      average > 0 &&
      quantity > 0 &&
      (quantity > average * 3 || quantity < average * 0.3)
    ) {
      warnings.push("Check quantity - possible outlier");
    }

    return {
      ...row,
      warnings,
    };
  });
}

export function TakeoffImportPage() {
  const [importMode, setImportMode] = useState<ImportMode>("takeoff");
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<PreviewRow[]>([]);
  const [columnMap, setColumnMap] = useState<ColumnMap>(emptyColumnMap);
  const [existingEstimateColumnMap, setExistingEstimateColumnMap] =
    useState<ExistingEstimateColumnMap>(emptyExistingEstimateColumnMap);
  const [assemblyOverrides, setAssemblyOverrides] = useState<Record<string, string>>({});
  const [thicknessInputs, setThicknessInputs] = useState<ThicknessInputs>({
    slabOnGrade: "",
    wall: "",
  });
  const [message, setMessage] = useState("");
  const [copyMessage, setCopyMessage] = useState("");

  const validatedRows = useMemo(
    () => validateRows(rows, columnMap, assemblyOverrides),
    [rows, columnMap, assemblyOverrides],
  );
  const assemblyGroups = useMemo(
    () => groupRowsByAssembly(validatedRows, thicknessInputs),
    [validatedRows, thicknessInputs],
  );
  const takeoffTotals = useMemo(
    () => summarizeRows(validatedRows, thicknessInputs),
    [validatedRows, thicknessInputs],
  );
  const existingEstimateRows = useMemo(
    () => normalizeExistingEstimateRows(rows, existingEstimateColumnMap),
    [rows, existingEstimateColumnMap],
  );
  const existingEstimateTotals = useMemo(
    () =>
      existingEstimateRows.reduce(
        (totals, row) => ({
          labor: totals.labor + row.labor,
          material: totals.material + row.material,
          equipment: totals.equipment + row.equipment,
          subcontractor: totals.subcontractor + row.subcontractor,
          totalCost: totals.totalCost + row.totalCost,
          sellPrice: totals.sellPrice + row.sellPrice,
          warnings: totals.warnings + row.warnings.length,
        }),
        {
          labor: 0,
          material: 0,
          equipment: 0,
          subcontractor: 0,
          totalCost: 0,
          sellPrice: 0,
          warnings: 0,
        },
      ),
    [existingEstimateRows],
  );
  const slabRows = validatedRows.filter((row) =>
    row.assemblyType.includes("slab"),
  );
  const wallRows = validatedRows.filter((row) => row.assemblyType === "CIP wall");
  const slabTotals = summarizeRows(slabRows, thicknessInputs);
  const wallTotals = summarizeRows(wallRows, thicknessInputs);
  const slabThicknessEntered = thicknessValue(thicknessInputs.slabOnGrade) > 0;
  const wallThicknessEntered = thicknessValue(thicknessInputs.wall) > 0;

  const warningCount = validatedRows.reduce(
    (total, row) => total + row.warnings.length,
    0,
  );
  const hasNormalizedRows = validatedRows.length > 0;
  const hasExistingEstimateRows = existingEstimateRows.length > 0;

  async function handleFile(file: File | null) {
    if (!file) {
      return;
    }

    try {
      const parsed = await parseTakeoffFile(file);

      setHeaders(parsed.headers);
      setRows(parsed.rows);
      setColumnMap(guessColumnMap(parsed.headers));
      setExistingEstimateColumnMap(guessExistingEstimateColumnMap(parsed.headers));
      setAssemblyOverrides({});
      setMessage(`Loaded ${parsed.rows.length} rows.`);
      setCopyMessage("");
    } catch (error) {
      setHeaders([]);
      setRows([]);
      setColumnMap(emptyColumnMap);
      setExistingEstimateColumnMap(emptyExistingEstimateColumnMap);
      setAssemblyOverrides({});
      setMessage(
        error instanceof Error ? error.message : "Parsing failed.",
      );
    }
  }

  function updateColumnMap(key: ColumnKey, header: string) {
    if (key === "assemblyType") {
      setAssemblyOverrides({});
    }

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

  function updateExistingEstimateColumnMap(
    key: ExistingEstimateColumnKey,
    header: string,
  ) {
    setExistingEstimateColumnMap((current) => {
      const next = { ...current };

      (Object.keys(next) as ExistingEstimateColumnKey[]).forEach((currentKey) => {
        if (currentKey !== "ignore" && currentKey !== key && next[currentKey] === header) {
          next[currentKey] = "";
        }
      });

      next[key] = header;
      return next;
    });
  }

  function updateAssemblyOverride(rowId: string, assemblyType: string) {
    setAssemblyOverrides((current) => ({
      ...current,
      [rowId]: assemblyType,
    }));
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

  function createEstimateFromTakeoff() {
    const rowsForEstimate = rowsForEstimateImport(assemblyGroups);

    if (rowsForEstimate.length === 0) {
      setCopyMessage(
        "No slab-on-grade, continuous footing, or CIP wall rows are ready for estimate import.",
      );
      return;
    }

    try {
      window.localStorage.setItem(
        TAKEOFF_TO_ESTIMATE_STORAGE_KEY,
        JSON.stringify({
          createdAt: new Date().toISOString(),
          rows: rowsForEstimate,
        }),
      );
      setCopyMessage("Takeoff data transferred successfully");
      window.setTimeout(() => {
        window.location.assign("/estimate-builder");
      }, 500);
    } catch {
      setCopyMessage(
        "Could not prepare takeoff data for the estimate builder.",
      );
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
              accept=".csv,text/csv"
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
        <div className="mt-4 flex flex-wrap gap-2">
          {[
            { value: "takeoff", label: "Takeoff CSV" },
            { value: "existingEstimate", label: "Existing Estimate CSV" },
          ].map((mode) => (
            <button
              key={mode.value}
              className={`rounded-md px-4 py-2 text-sm font-semibold ${
                importMode === mode.value
                  ? "bg-durata-green text-white"
                  : "border border-concrete-100 bg-white text-concrete-900 hover:bg-concrete-50"
              }`}
              type="button"
              onClick={() => {
                setImportMode(mode.value as ImportMode);
                setCopyMessage("");
              }}
            >
              {mode.label}
            </button>
          ))}
        </div>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-concrete-600">
          {importMode === "takeoff" ? (
            <>
              <li>Export Bluebeam, STACK, PlanSwift, or Excel takeoff data as CSV.</li>
              <li>Upload the CSV here and confirm the detected column mapping.</li>
              <li>Review row warnings before using the normalized data elsewhere.</li>
            </>
          ) : (
            <>
              <li>Export an existing estimate as CSV.</li>
              <li>Map scope, quantity, cost, sell price, and notes columns.</li>
              <li>Preview and summarize only. Conversion to assemblies is not enabled yet.</li>
            </>
          )}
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
            {importMode === "takeoff"
              ? columnOptions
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
                  ))
              : existingEstimateColumnOptions
                  .filter((option) => option.key !== "ignore")
                  .map((option) => (
                    <label
                      key={option.key}
                      className="space-y-2 text-sm font-medium text-concrete-900"
                    >
                      <span>{option.label}</span>
                      <select
                        className="h-11 w-full rounded-md border border-concrete-100 px-3 text-sm outline-none focus:border-durata-green"
                        value={existingEstimateColumnMap[option.key]}
                        onChange={(event) =>
                          updateExistingEstimateColumnMap(
                            option.key,
                            event.target.value,
                          )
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

      {importMode === "takeoff" && validatedRows.length > 0 ? (
        <section className="rounded-lg border border-concrete-100 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-xl font-semibold text-concrete-900">
                Assembly Summary
              </h2>
              <p className="mt-1 text-sm text-concrete-500">
                Grouped takeoff quantities by concrete assembly type.
              </p>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <label className="space-y-2 text-sm font-medium text-concrete-900">
                  <span>Slab-on-grade thickness (inches)</span>
                  <input
                    className="h-11 w-full rounded-md border border-concrete-100 px-3 text-sm outline-none focus:border-durata-green"
                    min="0"
                    step="0.25"
                    type="number"
                    value={thicknessInputs.slabOnGrade}
                    onChange={(event) =>
                      setThicknessInputs((current) => ({
                        ...current,
                        slabOnGrade: event.target.value,
                      }))
                    }
                  />
                </label>
                <label className="space-y-2 text-sm font-medium text-concrete-900">
                  <span>Wall thickness (inches)</span>
                  <input
                    className="h-11 w-full rounded-md border border-concrete-100 px-3 text-sm outline-none focus:border-durata-green"
                    min="0"
                    step="0.25"
                    type="number"
                    value={thicknessInputs.wall}
                    onChange={(event) =>
                      setThicknessInputs((current) => ({
                        ...current,
                        wall: event.target.value,
                      }))
                    }
                  />
                </label>
              </div>
              {takeoffTotals.totalCalculatedCy > 0 ? (
                <p className="mt-3 text-sm font-semibold text-concrete-700">
                  Thickness conversion adds{" "}
                  {formatQuantity(takeoffTotals.totalCalculatedCy)} CY from SF
                  takeoff rows without imported CY.
                </p>
              ) : null}
            </div>
            <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
              <div className="rounded-md bg-concrete-50 p-3">
                <p className="text-xs font-semibold uppercase text-concrete-500">
                  Total Slab SF
                </p>
                <p className="mt-1 font-semibold text-concrete-900">
                  {formatQuantity(
                    validatedRows
                      .filter((row) => row.assemblyType.includes("slab"))
                      .reduce((total, row) => total + row.areaSf, 0),
                  )}
                </p>
              </div>
              <div className="rounded-md bg-concrete-50 p-3">
                <p className="text-xs font-semibold uppercase text-concrete-500">
                  Slab CY
                </p>
                <p className="mt-1 font-semibold text-concrete-900">
                  {slabTotals.totalEffectiveCy
                    ? formatQuantity(slabTotals.totalEffectiveCy)
                    : slabRows.length > 0 && !slabThicknessEntered
                      ? "CY not calculated (enter thickness)"
                      : "0"}
                </p>
              </div>
              <div className="rounded-md bg-concrete-50 p-3">
                <p className="text-xs font-semibold uppercase text-concrete-500">
                  Total Footing LF
                </p>
                <p className="mt-1 font-semibold text-concrete-900">
                  {formatQuantity(
                    validatedRows
                      .filter((row) => row.assemblyType.includes("footing"))
                      .reduce((total, row) => total + row.lengthLf, 0),
                  )}
                </p>
              </div>
              <div className="rounded-md bg-concrete-50 p-3">
                <p className="text-xs font-semibold uppercase text-concrete-500">
                  Total Wall SF
                </p>
                <p className="mt-1 font-semibold text-concrete-900">
                  {formatQuantity(
                    validatedRows
                      .filter((row) => row.assemblyType === "CIP wall")
                      .reduce((total, row) => total + row.areaSf, 0),
                  )}
                </p>
              </div>
              <div className="rounded-md bg-concrete-50 p-3">
                <p className="text-xs font-semibold uppercase text-concrete-500">
                  Wall CY
                </p>
                <p className="mt-1 font-semibold text-concrete-900">
                  {wallTotals.totalEffectiveCy
                    ? formatQuantity(wallTotals.totalEffectiveCy)
                    : wallRows.length > 0 && !wallThicknessEntered
                      ? "CY not calculated (enter thickness)"
                      : "0"}
                </p>
              </div>
              <div className="rounded-md bg-concrete-50 p-3">
                <p className="text-xs font-semibold uppercase text-concrete-500">
                  Total CY
                </p>
                <p className="mt-1 font-semibold text-concrete-900">
                  {formatQuantity(takeoffTotals.totalEffectiveCy)}
                </p>
              </div>
              <div className="rounded-md bg-concrete-50 p-3">
                <p className="text-xs font-semibold uppercase text-concrete-500">
                  Warnings
                </p>
                <p className="mt-1 font-semibold text-concrete-900">
                  {warningCount}
                </p>
              </div>
            </div>
          </div>

          <div className="mt-5 space-y-4">
            {assemblyGroups.map((group) => (
              <div
                key={group.assemblyType}
                className="rounded-lg border border-concrete-100"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-concrete-100 bg-concrete-50 px-4 py-3">
                  <h3 className="font-semibold text-concrete-900">
                    {group.label}
                  </h3>
                  <span className="text-sm font-semibold text-concrete-600">
                    {getGroupPrimaryTotal(group)}
                  </span>
                </div>
                <div className="divide-y divide-concrete-100">
                  {group.rows.map((row) => (
                    <div
                      key={row.id}
                      className="grid gap-2 px-4 py-3 text-sm sm:grid-cols-[1fr_auto]"
                    >
                      <span className="font-medium text-concrete-900">
                        {row.itemName || "Unnamed item"}
                      </span>
                      <span className="text-concrete-600">
                        {getPrimaryQuantity(row, thicknessInputs)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {importMode === "existingEstimate" && existingEstimateRows.length > 0 ? (
        <section className="rounded-lg border border-concrete-100 bg-white p-5 shadow-sm">
          <h2 className="text-xl font-semibold text-concrete-900">
            Existing Estimate Summary
          </h2>
          <p className="mt-1 text-sm text-concrete-500">
            Preview only. Existing estimate rows are not converted to assemblies yet.
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
            <MiniSummary label="Rows" value={String(existingEstimateRows.length)} />
            <MiniSummary label="Labor" value={`$${formatQuantity(existingEstimateTotals.labor)}`} />
            <MiniSummary label="Material" value={`$${formatQuantity(existingEstimateTotals.material)}`} />
            <MiniSummary label="Equipment" value={`$${formatQuantity(existingEstimateTotals.equipment)}`} />
            <MiniSummary label="Subcontractor" value={`$${formatQuantity(existingEstimateTotals.subcontractor)}`} />
            <MiniSummary label="Total Cost" value={`$${formatQuantity(existingEstimateTotals.totalCost)}`} />
            <MiniSummary label="Sell Price" value={`$${formatQuantity(existingEstimateTotals.sellPrice)}`} />
            <MiniSummary label="Warnings" value={String(existingEstimateTotals.warnings)} />
          </div>
        </section>
      ) : null}

      <section className="rounded-lg border border-concrete-100 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-semibold text-concrete-900">
            Preview Rows
          </h2>
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm text-concrete-500">
              {importMode === "takeoff"
                ? `${validatedRows.length} rows, ${warningCount} warnings`
                : `${existingEstimateRows.length} rows, ${existingEstimateTotals.warnings} warnings`}
            </p>
            {importMode === "takeoff" ? (
              <>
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
                  onClick={createEstimateFromTakeoff}
                >
                  Create New Estimate from Takeoff
                </button>
              </>
            ) : null}
          </div>
        </div>
        {copyMessage ? (
          <p className="mt-2 text-sm font-semibold text-concrete-700">
            {copyMessage}
          </p>
        ) : null}

        {importMode === "takeoff" && validatedRows.length > 0 ? (
          <div className="mt-4 overflow-hidden rounded-lg border border-concrete-100">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="bg-concrete-50">
                <tr>
                  <th className="border-b border-concrete-100 p-3">Item</th>
                  <th className="border-b border-concrete-100 p-3">Assembly Type</th>
                  <th className="border-b border-concrete-100 p-3">Qty</th>
                  <th className="border-b border-concrete-100 p-3">Unit</th>
                  <th className="border-b border-concrete-100 p-3">Mapped Qty</th>
                  <th className="border-b border-concrete-100 p-3">Warnings</th>
                </tr>
              </thead>
              <tbody>
                {validatedRows.slice(0, 25).map((row) => (
                  <tr
                    key={row.id}
                    className={row.warnings.length > 0 ? "bg-red-50" : ""}
                  >
                    <td className="border-b border-concrete-100 p-3 font-medium text-concrete-900">
                      {row.itemName || "Unnamed item"}
                    </td>
                    <td className="border-b border-concrete-100 p-3">
                      <div className="space-y-1">
                        <select
                          className="h-10 w-full min-w-36 rounded-md border border-concrete-100 bg-white px-2 text-sm text-concrete-900 outline-none focus:border-durata-green"
                          value={row.assemblyType}
                          onChange={(event) =>
                            updateAssemblyOverride(row.id, event.target.value)
                          }
                        >
                          <option value="">Unclassified</option>
                          {assemblyTypeOptions.map((assemblyType) => (
                            <option key={assemblyType} value={assemblyType}>
                              {assemblyType}
                            </option>
                          ))}
                        </select>
                        {row.assemblyTypeSource === "manual" ? (
                          <span className="text-xs font-semibold text-concrete-500">
                            manual
                          </span>
                        ) : null}
                      </div>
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
                        <div className="space-y-1">
                          <span className="block text-xs font-semibold text-red-700">
                            Warning
                          </span>
                          <span className="block text-xs font-semibold text-amber-700">
                            {row.warnings.join("; ")}
                          </span>
                        </div>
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
        ) : importMode === "existingEstimate" && existingEstimateRows.length > 0 ? (
          <div className="mt-4 overflow-hidden rounded-lg border border-concrete-100">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="bg-concrete-50">
                <tr>
                  <th className="border-b border-concrete-100 p-3">Scope / Item</th>
                  <th className="border-b border-concrete-100 p-3">Qty</th>
                  <th className="border-b border-concrete-100 p-3">Unit</th>
                  <th className="border-b border-concrete-100 p-3">Labor</th>
                  <th className="border-b border-concrete-100 p-3">Material</th>
                  <th className="border-b border-concrete-100 p-3">Equipment</th>
                  <th className="border-b border-concrete-100 p-3">Subcontractor</th>
                  <th className="border-b border-concrete-100 p-3">Total Cost</th>
                  <th className="border-b border-concrete-100 p-3">Sell Price</th>
                  <th className="border-b border-concrete-100 p-3">Warnings</th>
                </tr>
              </thead>
              <tbody>
                {existingEstimateRows.slice(0, 25).map((row) => (
                  <tr
                    key={row.id}
                    className={row.warnings.length > 0 ? "bg-red-50" : ""}
                  >
                    <td className="border-b border-concrete-100 p-3 font-medium text-concrete-900">
                      {row.scopeItem || "Unnamed item"}
                      {row.notes ? (
                        <p className="mt-1 text-xs font-normal text-concrete-500">
                          {row.notes}
                        </p>
                      ) : null}
                    </td>
                    <td className="border-b border-concrete-100 p-3 text-concrete-600">
                      {row.quantity || "-"}
                    </td>
                    <td className="border-b border-concrete-100 p-3 text-concrete-600">
                      {row.unit || "-"}
                    </td>
                    <td className="border-b border-concrete-100 p-3 text-concrete-600">
                      ${formatQuantity(row.labor)}
                    </td>
                    <td className="border-b border-concrete-100 p-3 text-concrete-600">
                      ${formatQuantity(row.material)}
                    </td>
                    <td className="border-b border-concrete-100 p-3 text-concrete-600">
                      ${formatQuantity(row.equipment)}
                    </td>
                    <td className="border-b border-concrete-100 p-3 text-concrete-600">
                      ${formatQuantity(row.subcontractor)}
                    </td>
                    <td className="border-b border-concrete-100 p-3 text-concrete-600">
                      ${formatQuantity(row.totalCost)}
                    </td>
                    <td className="border-b border-concrete-100 p-3 text-concrete-600">
                      ${formatQuantity(row.sellPrice)}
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
