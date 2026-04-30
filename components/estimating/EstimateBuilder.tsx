"use client";

import { useEffect, useMemo, useState } from "react";
import {
  calculateAssemblyTotals,
  calculateEstimateTotals,
} from "@/lib/calculations/estimate";
import { ProposalPreview } from "@/components/proposal/ProposalPreview";
import { assemblyTemplates } from "@/lib/data/assemblyTemplates";
import { defaultRateLabels, defaultRateTable } from "@/lib/data/defaultRates";
import {
  ESTIMATE_STORAGE_KEY,
  parseSavedEstimates,
  serializeSavedEstimates,
  toSavedEstimate,
} from "@/lib/storage/estimates";
import type {
  AccessoryInputs,
  AccessoryUnitCosts,
  Assembly,
  AssemblyTemplate,
  AssemblyUnitCosts,
  CostCategory,
  DefaultRateTable,
  Estimate,
  EstimateStatus,
  PumpPricingMode,
  PricingMode,
  PumpTruckInputs,
  QuantityField,
  RiskFlag,
  SavedEstimate,
  SlabSubgradeInputs,
  TaxToggles,
} from "@/types/estimate";

const pricingModes: { value: PricingMode; label: string; help: string }[] = [
  {
    value: "selfPerform",
    label: "Self-perform",
    help: "Labor, equipment, material, accessories, and pump costs are carried separately.",
  },
  {
    value: "subcontractedLaborOnly",
    label: "Sub labor/form/equip only",
    help: "Concrete, rebar, accessories, and pump trucks stay separate. Subcontractor is labor/formwork/equipment only.",
  },
  {
    value: "subcontractedTurnkey",
    label: "Subcontracted turnkey",
    help: "Turnkey subcontract amount carries the assembly cost.",
  },
];

const estimateStatuses: EstimateStatus[] = [
  "Draft",
  "Submitted",
  "Awarded",
  "Lost",
];

const blankQuantities = {
  concreteCy: 0,
  rebarTons: 0,
  squareFeet: 0,
  linearFeet: 0,
};

const blankAccessories: AccessoryInputs = {
  vaporBarrierSf: 0,
  rigidInsulationSf: 0,
  weldedWireFabricSf: 0,
  dowelsCount: 0,
  anchorBoltsCount: 0,
  embedsAllowance: 0,
  waterstopLf: 0,
  keywayLf: 0,
  sawcutLf: 0,
  curingCompoundSf: 0,
};

const blankSlabSubgradeInputs: SlabSubgradeInputs = {
  stoneBaseEnabled: false,
  stoneBaseQuantity: 0,
  stoneBaseUnit: "tons",
  stoneBaseUnitCost: 32,
  gradingPrepEnabled: false,
  gradingPrepAllowance: 0,
  compactionProofRollEnabled: false,
  compactionProofRollAllowance: 0,
};

const defaultTaxToggles: TaxToggles = {
  concreteMaterialTaxable: true,
  rebarMaterialTaxable: true,
  accessoriesTaxable: true,
  equipmentTaxable: false,
  subcontractorTaxable: false,
};

const globalRiskLabels = [
  "Unsuitable soils",
  "Undercut",
  "Rock excavation",
  "Dewatering",
  "Vapor barrier",
  "Rigid insulation",
  "Sawcutting",
  "Curing",
  "Waterstop",
  "Keyway",
  "Testing/inspection excluded",
  "Davis-Bacon/certified payroll",
  "Winter conditions",
  "Multiple mobilizations",
  "Pump trucks excluded/included",
  "Anchor bolts/embeds included/excluded",
].map((label) => ({
  id: label.toLowerCase().replaceAll("/", "-").replaceAll(" ", "-"),
  label,
  checked: false,
  note: "",
}));

const quantityFieldLabels: Record<QuantityField, string> = {
  concreteCy: "Concrete CY",
  rebarTons: "Rebar tons",
  squareFeet: "SF",
  linearFeet: "LF",
};

const accessoryFieldLabels: Record<keyof AccessoryInputs, string> = {
  vaporBarrierSf: "Vapor barrier SF",
  rigidInsulationSf: "Rigid insulation SF",
  weldedWireFabricSf: "WWF SF",
  dowelsCount: "Dowels count",
  anchorBoltsCount: "Anchor bolts count",
  embedsAllowance: "Embeds allowance",
  waterstopLf: "Waterstop LF",
  keywayLf: "Keyway LF",
  sawcutLf: "Sawcut LF",
  curingCompoundSf: "Curing compound SF",
};

const accessoryCostLabels: Record<keyof AccessoryUnitCosts, string> = {
  vaporBarrierPerSf: "$/SF vapor barrier",
  rigidInsulationPerSf: "$/SF insulation",
  weldedWireFabricPerSf: "$/SF WWF",
  dowelEach: "$/dowel",
  anchorBoltEach: "$/anchor bolt",
  waterstopPerLf: "$/LF waterstop",
  keywayPerLf: "$/LF keyway",
  sawcutPerLf: "$/LF sawcut",
  curingCompoundPerSf: "$/SF curing",
};

const accessoryInputCostPairs: {
  input: keyof AccessoryInputs;
  cost?: keyof AccessoryUnitCosts;
}[] = [
  { input: "vaporBarrierSf", cost: "vaporBarrierPerSf" },
  { input: "rigidInsulationSf", cost: "rigidInsulationPerSf" },
  { input: "weldedWireFabricSf", cost: "weldedWireFabricPerSf" },
  { input: "dowelsCount", cost: "dowelEach" },
  { input: "anchorBoltsCount", cost: "anchorBoltEach" },
  { input: "embedsAllowance" },
  { input: "waterstopLf", cost: "waterstopPerLf" },
  { input: "keywayLf", cost: "keywayPerLf" },
  { input: "sawcutLf", cost: "sawcutPerLf" },
  { input: "curingCompoundSf", cost: "curingCompoundPerSf" },
];

const costCategoryLabels: Record<CostCategory, string> = {
  concreteMaterial: "Concrete material",
  rebarMaterial: "Rebar material",
  accessories: "Accessories",
  subgradeBase: "Subgrade/base",
  labor: "Labor",
  equipment: "Equipment",
  pumpTrucks: "Pump trucks",
  subcontractor: "Subcontractor",
};

const currency = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});

type TakeoffColumnKey =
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

type TakeoffColumnMap = Record<TakeoffColumnKey, string>;

type TakeoffPreviewRow = {
  id: string;
  values: Record<string, string>;
};

type NormalizedTakeoffRow = {
  id: string;
  itemName: string;
  assemblyType: string;
  templateId: string | null;
  quantity: number;
  unit: string;
  areaSf: number;
  lengthLf: number;
  volumeCy: number;
  countEa: number;
  notes: string;
  warnings: string[];
};

type PendingTakeoffImport = {
  createdAt?: string;
  rows: Array<{
    id?: string;
    itemName?: string;
    assemblyType?: string;
    quantity?: number;
    unit?: string;
    areaSf?: number;
    lengthLf?: number;
    volumeCy?: number;
    countEa?: number;
    notes?: string;
    warnings?: string[];
  }>;
};

type GuardrailWarning = {
  id: string;
  message: string;
};

type ProjectQaStatus = "Ready" | "Needs Review" | "High Risk";

type ProjectQaSummary = {
  status: ProjectQaStatus;
  missingCoreCosts: string[];
  checkedRiskItems: string[];
  proposalReminders: string[];
};

type BidType = "Hard Bid" | "Negotiated" | "Design-Build" | "Budget / ROM";
type BidCompetitiveness =
  | "Must Win"
  | "Competitive"
  | "Standard"
  | "Selective / High Margin";

type CalibrationRecord = {
  id: string;
  projectName: string;
  bidType: BidType;
  totalCost: number;
  totalBid: number;
  grossMarginPercent: number;
  projectSf?: number;
  concreteCy?: number;
};

type HistoricalBidPerformance = {
  avgMargin: number | null;
  minMargin: number | null;
  maxMargin: number | null;
  avgPricePerSf: number | null;
  avgPricePerCy: number | null;
  count: number;
};

const CALIBRATION_RECORD_STORAGE_KEY = "durata_calibration_records";

const bidMarginGuidance: Record<
  BidType,
  { min: number; max: number; midpoint: number }
> = {
  "Hard Bid": { min: 11, max: 14, midpoint: 12.5 },
  Negotiated: { min: 15, max: 18, midpoint: 16.5 },
  "Design-Build": { min: 18.5, max: 26, midpoint: 22.25 },
  "Budget / ROM": { min: 27, max: 35, midpoint: 31 },
};

const bidCompetitivenessAdjustments: Record<
  BidCompetitiveness,
  { low: number; target: number; high: number; label: string }
> = {
  "Must Win": {
    low: -2,
    target: -1.75,
    high: -1.5,
    label: "Shift down 1.5%–2%",
  },
  Competitive: {
    low: -1,
    target: -0.75,
    high: -0.5,
    label: "Shift down 0.5%–1%",
  },
  Standard: {
    low: 0,
    target: 0,
    high: 0,
    label: "No adjustment",
  },
  "Selective / High Margin": {
    low: 1,
    target: 1.5,
    high: 2,
    label: "Shift up 1%–2%",
  },
};

const riskMarginAdjustments: {
  label: string;
  adjustment: number;
  matches: string[];
}[] = [
  {
    label: "Unsuitable soils",
    adjustment: 2,
    matches: ["unsuitable soils"],
  },
  { label: "Undercut", adjustment: 1.5, matches: ["undercut"] },
  {
    label: "Rock excavation",
    adjustment: 2.5,
    matches: ["rock excavation"],
  },
  { label: "Dewatering", adjustment: 2, matches: ["dewatering"] },
  {
    label: "Winter conditions",
    adjustment: 1.5,
    matches: ["winter conditions"],
  },
  {
    label: "Multiple mobilizations",
    adjustment: 1,
    matches: ["multiple mobilizations"],
  },
  {
    label: "Tight schedule / phasing",
    adjustment: 1.5,
    matches: ["tight schedule", "phasing"],
  },
  {
    label: "Davis-Bacon",
    adjustment: 1,
    matches: ["davis-bacon", "davis bacon", "certified payroll"],
  },
];

const takeoffColumnOptions: { key: TakeoffColumnKey; label: string }[] = [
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

const emptyTakeoffColumnMap: TakeoffColumnMap = {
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

const assemblyTypeAliases: Record<string, string> = {
  footing: "continuous-footings",
  footings: "continuous-footings",
  "spread footing": "spread-footings",
  "spread footings": "spread-footings",
  "continuous footing": "continuous-footings",
  "continuous footings": "continuous-footings",
  "strip footing": "continuous-footings",
  "strip footings": "continuous-footings",
  slab: "slab-on-grade",
  "slab on grade": "slab-on-grade",
  "slab-on-grade": "slab-on-grade",
  sog: "slab-on-grade",
  "elevated slab": "elevated-slab",
  "elevated slabs": "elevated-slab",
  wall: "cip-walls",
  walls: "cip-walls",
  "cip wall": "cip-walls",
  "cip walls": "cip-walls",
  column: "columns",
  columns: "columns",
  stair: "stairs",
  stairs: "stairs",
  sidewalk: "sidewalks",
  sidewalks: "sidewalks",
  "site concrete": "sidewalks",
  "equipment pad": "equipment-pads",
  "equipment pads": "equipment-pads",
  "housekeeping pad": "housekeeping-pads",
  "housekeeping pads": "housekeeping-pads",
};

const PENDING_TAKEOFF_STORAGE_KEY = "durata_pending_takeoff_import";

function accessoryCostsFromRates(rates: DefaultRateTable): AccessoryUnitCosts {
  return {
    vaporBarrierPerSf: rates.vaporBarrierPerSf,
    rigidInsulationPerSf: rates.rigidInsulationPerSf,
    weldedWireFabricPerSf: rates.weldedWireFabricPerSf,
    dowelEach: rates.dowelEach,
    anchorBoltEach: rates.anchorBoltEach,
    waterstopPerLf: rates.waterstopPerLf,
    keywayPerLf: rates.keywayPerLf,
    sawcutPerLf: rates.sawcutPerLf,
    curingCompoundPerSf: rates.curingCompoundPerSf,
  };
}

function unitCostsFromTemplate(
  template: AssemblyTemplate,
  rates: DefaultRateTable,
): AssemblyUnitCosts {
  return {
    concretePerCy: template.defaultUnitCosts.concretePerCy ?? rates.concretePerCy,
    rebarPerTon: template.defaultUnitCosts.rebarPerTon ?? rates.rebarPerTon,
    laborRatePerHour:
      template.defaultUnitCosts.laborRatePerHour ?? rates.laborRatePerHour,
    laborHoursPerCy: template.defaultUnitCosts.laborHoursPerCy ?? 1,
    equipment: template.defaultUnitCosts.equipment ?? rates.equipmentAllowance,
    subcontractor: template.defaultUnitCosts.subcontractor ?? 0,
    accessories: {
      ...accessoryCostsFromRates(rates),
      ...template.defaultUnitCosts.accessories,
    },
  };
}

function createClientId(prefix: string) {
  if (typeof document === "undefined") {
    return `${prefix}-draft`;
  }

  return globalThis.crypto?.randomUUID?.() ?? `${prefix}-${Date.now()}`;
}

function clientIsoDate() {
  return new Date().toISOString().slice(0, 10);
}

function clientTimestamp() {
  return new Date().toISOString();
}

function newAssembly(
  template: AssemblyTemplate,
  rates: DefaultRateTable,
  assemblyId = createClientId("assembly"),
): Assembly {
  const assembly: Assembly = {
    id: assemblyId,
    templateId: template.id,
    name: template.name,
    pricingMode: template.defaultPricingMode,
    typicalQuantityFields: template.typicalQuantityFields,
    typicalAccessoryFields: template.typicalAccessoryFields,
    defaultCostCategories: template.defaultCostCategories,
    commonRiskFlags: template.riskFlags,
    quantityInputs: { ...blankQuantities },
    accessoryInputs: { ...blankAccessories },
    slabSubgradeInputs: { ...blankSlabSubgradeInputs },
    autoFillOptions: {
      vaporBarrierSfFromSlabSf: template.id === "slab-on-grade",
      weldedWireFabricSfFromSlabSf: false,
    },
    pourCount: 1,
    pumpTruckInputs: {
      mobilizations: 0,
      costPerMobilization: rates.pumpMobilizationEach,
      tiedToPourCount: false,
    },
    unitCosts: unitCostsFromTemplate(template, rates),
    taxToggles: { ...defaultTaxToggles },
    calculatedTotals: {
      concreteCost: 0,
      rebarCost: 0,
      accessoriesCost: 0,
      subgradeBaseCost: 0,
      laborCost: 0,
      equipmentCost: 0,
      pumpTruckCost: 0,
      subcontractorCost: 0,
      taxableCost: 0,
      taxCost: 0,
      totalCost: 0,
    },
  };

  return {
    ...assembly,
    calculatedTotals: calculateAssemblyTotals(assembly),
  };
}

function applyTemplateToAssembly(
  assembly: Assembly,
  template: AssemblyTemplate,
  rates: DefaultRateTable,
): Assembly {
  return {
    ...assembly,
    templateId: template.id,
    name: template.name,
    pricingMode: template.defaultPricingMode,
    typicalQuantityFields: template.typicalQuantityFields,
    typicalAccessoryFields: template.typicalAccessoryFields,
    defaultCostCategories: template.defaultCostCategories,
    commonRiskFlags: template.riskFlags,
    slabSubgradeInputs:
      template.id === "slab-on-grade"
        ? assembly.slabSubgradeInputs
        : { ...blankSlabSubgradeInputs },
    autoFillOptions: {
      vaporBarrierSfFromSlabSf: template.id === "slab-on-grade",
      weldedWireFabricSfFromSlabSf:
        template.id === "slab-on-grade" &&
        assembly.autoFillOptions.weldedWireFabricSfFromSlabSf,
    },
    unitCosts: unitCostsFromTemplate(template, rates),
    pumpTruckInputs: {
      ...assembly.pumpTruckInputs,
      costPerMobilization: rates.pumpMobilizationEach,
    },
  };
}

function money(value: number) {
  return currency.format(value);
}

function formatSavedDate(value?: string) {
  if (!value) {
    return "Not saved yet";
  }

  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/New_York",
  }).format(new Date(value));
}

function numberValue(value: string) {
  return Number.isFinite(Number(value)) ? Number(value) : 0;
}

function parseCsv(text: string) {
  const rows: string[][] = [];
  let current = "";
  let row: string[] = [];
  let inQuotes = false;

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    const nextCharacter = text[index + 1];

    if (character === '"' && inQuotes && nextCharacter === '"') {
      current += '"';
      index += 1;
      continue;
    }

    if (character === '"') {
      inQuotes = !inQuotes;
      continue;
    }

    if (character === "," && !inQuotes) {
      row.push(current.trim());
      current = "";
      continue;
    }

    if ((character === "\n" || character === "\r") && !inQuotes) {
      if (character === "\r" && nextCharacter === "\n") {
        index += 1;
      }

      row.push(current.trim());
      if (row.some((cell) => cell !== "")) {
        rows.push(row);
      }
      row = [];
      current = "";
      continue;
    }

    current += character;
  }

  row.push(current.trim());
  if (row.some((cell) => cell !== "")) {
    rows.push(row);
  }

  return rows;
}

function normalizeHeader(value: string, index: number) {
  return value.trim() || `Column ${index + 1}`;
}

function guessTakeoffColumnMap(headers: string[]): TakeoffColumnMap {
  const map = { ...emptyTakeoffColumnMap };

  headers.forEach((header) => {
    const normalized = header.toLowerCase().replace(/[^a-z0-9]+/g, " ");

    if (!map.itemName && /\b(item|name|description|scope)\b/.test(normalized)) {
      map.itemName = header;
    } else if (
      !map.assemblyType &&
      /\b(assembly|type|category|scope group)\b/.test(normalized)
    ) {
      map.assemblyType = header;
    } else if (!map.quantity && /\b(qty|quantity|total)\b/.test(normalized)) {
      map.quantity = header;
    } else if (!map.unit && /\b(unit|uom)\b/.test(normalized)) {
      map.unit = header;
    } else if (!map.areaSf && /\b(area|sf|sq ft|square feet)\b/.test(normalized)) {
      map.areaSf = header;
    } else if (!map.lengthLf && /\b(length|lf|linear feet)\b/.test(normalized)) {
      map.lengthLf = header;
    } else if (!map.volumeCy && /\b(volume|cy|cubic yards)\b/.test(normalized)) {
      map.volumeCy = header;
    } else if (!map.countEa && /\b(count|ea|each)\b/.test(normalized)) {
      map.countEa = header;
    } else if (!map.notes && /\b(note|notes|comment|comments)\b/.test(normalized)) {
      map.notes = header;
    }
  });

  return map;
}

function numericCell(value: string) {
  const cleaned = value.replace(/[$,\s]/g, "");
  return Number.isFinite(Number(cleaned)) ? Number(cleaned) : 0;
}

function getTakeoffCell(
  row: TakeoffPreviewRow,
  columnMap: TakeoffColumnMap,
  field: TakeoffColumnKey,
) {
  const header = columnMap[field];
  return header ? row.values[header] ?? "" : "";
}

function resolveAssemblyTemplateId(value: string) {
  const normalized = value.trim().toLowerCase().replace(/[_-]+/g, " ");

  if (!normalized) {
    return null;
  }

  const directTemplate = assemblyTemplates.find(
    (template) =>
      template.id.toLowerCase() === normalized ||
      template.name.toLowerCase() === normalized,
  );

  return directTemplate?.id ?? assemblyTypeAliases[normalized] ?? null;
}

function normalizeTakeoffRows(
  rows: TakeoffPreviewRow[],
  columnMap: TakeoffColumnMap,
) {
  const itemNameCounts = rows.reduce<Record<string, number>>((counts, row) => {
    const itemName = getTakeoffCell(row, columnMap, "itemName").trim();
    if (itemName) {
      counts[itemName.toLowerCase()] = (counts[itemName.toLowerCase()] ?? 0) + 1;
    }

    return counts;
  }, {});

  return rows.map<NormalizedTakeoffRow>((row) => {
    const itemName = getTakeoffCell(row, columnMap, "itemName").trim();
    const assemblyType = getTakeoffCell(row, columnMap, "assemblyType").trim();
    const unit = getTakeoffCell(row, columnMap, "unit").trim();
    const quantity = numericCell(getTakeoffCell(row, columnMap, "quantity"));
    const explicitAreaSf = numericCell(getTakeoffCell(row, columnMap, "areaSf"));
    const explicitLengthLf = numericCell(getTakeoffCell(row, columnMap, "lengthLf"));
    const explicitVolumeCy = numericCell(getTakeoffCell(row, columnMap, "volumeCy"));
    const explicitCountEa = numericCell(getTakeoffCell(row, columnMap, "countEa"));
    const normalizedUnit = unit.toLowerCase();
    const templateId = resolveAssemblyTemplateId(assemblyType);
    const areaSf =
      explicitAreaSf || (["sf", "sqft", "sq ft"].includes(normalizedUnit) ? quantity : 0);
    const lengthLf =
      explicitLengthLf || (["lf", "lnft", "linear feet"].includes(normalizedUnit) ? quantity : 0);
    const volumeCy =
      explicitVolumeCy || (["cy", "cyd", "cubic yards"].includes(normalizedUnit) ? quantity : 0);
    const countEa =
      explicitCountEa || (["ea", "each", "count"].includes(normalizedUnit) ? quantity : 0);
    const warnings: string[] = [];

    if (!unit && quantity > 0) {
      warnings.push("Missing unit");
    }
    if (!quantity && !areaSf && !lengthLf && !volumeCy && !countEa) {
      warnings.push("Missing quantity");
    }
    if (!templateId) {
      warnings.push("Unknown assembly type");
    }
    if (itemName && itemNameCounts[itemName.toLowerCase()] > 1) {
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
      templateId,
      quantity,
      unit,
      areaSf,
      lengthLf,
      volumeCy,
      countEa,
      notes: getTakeoffCell(row, columnMap, "notes").trim(),
      warnings,
    };
  });
}

function createEstimate({
  today = "",
  now = "",
  estimateId = "estimate-draft",
  assemblyId = "assembly-draft",
}: {
  today?: string;
  now?: string;
  estimateId?: string;
  assemblyId?: string;
} = {}): Estimate {
  return {
    id: estimateId,
    status: "Draft",
    createdAt: now,
    updatedAt: now,
    defaultRates: defaultRateTable,
    projectName: "Durata Phase 1 Estimate",
    location: "",
    date: today,
    preparedFor: "",
    proposalNumber: "",
    drawingDate: "",
    specificationDate: "",
    addendaReviewed: "",
    bidDueDate: "",
    proposalValidDays: 30,
    showDetailedCostBreakdown: false,
    structuralDrawingsOnly: true,
    warrantyYears: 1,
    includePayIfPaid: true,
    includeLiquidatedDamagesClause: true,
    termsVersion: "standard",
    projectSpecificTermNotes: "",
    customQualifications: "",
    projectSquareFeet: 0,
    taxRatePercent: 6,
    overheadPercent: 10,
    profitPercent: 12,
    pumpPricingMode: "project",
    projectPourCount: 1,
    projectPumpTruckInputs: {
      mobilizations: 0,
      costPerMobilization: defaultRateTable.pumpMobilizationEach,
      tiedToPourCount: false,
    },
    assemblies: [newAssembly(assemblyTemplates[0], defaultRateTable, assemblyId)],
    riskFlags: globalRiskLabels,
    costs: {
      labor: 0,
      concreteMaterial: 0,
      rebarMaterial: 0,
      accessories: 0,
      subgradeBase: 0,
      equipment: 0,
      pumpTrucks: 0,
      subcontractor: 0,
      tax: 0,
      overhead: 0,
      profit: 0,
    },
  };
}

function isEstimateStatus(value: unknown): value is EstimateStatus {
  return estimateStatuses.includes(value as EstimateStatus);
}

function isTermsVersion(value: unknown): value is Estimate["termsVersion"] {
  return value === "standard" || value === "fullProtective";
}

function normalizeEstimate(value: unknown): Estimate | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const raw = value as Partial<Estimate>;
  const fallback = createEstimate();
  const defaultRates = {
    ...defaultRateTable,
    ...(raw.defaultRates && typeof raw.defaultRates === "object"
      ? raw.defaultRates
      : {}),
  };

  return {
    ...fallback,
    ...raw,
    id: typeof raw.id === "string" && raw.id ? raw.id : fallback.id,
    status: isEstimateStatus(raw.status) ? raw.status : "Draft",
    createdAt:
      typeof raw.createdAt === "string" && raw.createdAt
        ? raw.createdAt
        : fallback.createdAt,
    updatedAt:
      typeof raw.updatedAt === "string" && raw.updatedAt
        ? raw.updatedAt
        : fallback.updatedAt,
    defaultRates,
    projectName:
      typeof raw.projectName === "string" ? raw.projectName : fallback.projectName,
    location: typeof raw.location === "string" ? raw.location : "",
    date: typeof raw.date === "string" ? raw.date : "",
    termsVersion: isTermsVersion(raw.termsVersion)
      ? raw.termsVersion
      : "standard",
    projectPumpTruckInputs: {
      ...fallback.projectPumpTruckInputs,
      ...(raw.projectPumpTruckInputs &&
      typeof raw.projectPumpTruckInputs === "object"
        ? raw.projectPumpTruckInputs
        : {}),
    },
    assemblies: Array.isArray(raw.assemblies)
      ? raw.assemblies.map((assembly) => ({
          ...assembly,
          calculatedTotals: calculateAssemblyTotals(assembly),
        }))
      : fallback.assemblies,
    riskFlags: Array.isArray(raw.riskFlags) ? raw.riskFlags : fallback.riskFlags,
    costs: {
      ...fallback.costs,
      ...(raw.costs && typeof raw.costs === "object" ? raw.costs : {}),
    },
  };
}

function normalizeSavedEstimate(value: unknown): SavedEstimate | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const raw = value as Partial<SavedEstimate>;
  const estimate = normalizeEstimate(raw.estimate);

  if (!estimate) {
    return null;
  }

  return toSavedEstimate(estimate);
}

function isImportedTakeoffAssembly(assembly: Assembly) {
  return assembly.name.includes("Imported from takeoff");
}

function hasProjectPumpCoverage(estimate: Estimate) {
  if (estimate.pumpPricingMode !== "project") {
    return false;
  }

  const mobilizations = estimate.projectPumpTruckInputs.tiedToPourCount
    ? estimate.projectPourCount
    : estimate.projectPumpTruckInputs.mobilizations;

  return mobilizations > 0 && estimate.projectPumpTruckInputs.costPerMobilization > 0;
}

function getAssemblyGuardrails(
  assembly: Assembly,
  projectPumpCovered: boolean,
): GuardrailWarning[] {
  const warnings: GuardrailWarning[] = [];
  const noAccessories = assembly.calculatedTotals.accessoriesCost <= 0;
  const noPump = assembly.calculatedTotals.pumpTruckCost <= 0 && !projectPumpCovered;
  const noLabor = assembly.calculatedTotals.laborCost <= 0;

  if (noAccessories && noPump && noLabor) {
    warnings.push({
      id: "incomplete-scope",
      message: "Assembly may be incomplete",
    });
  }

  if (assembly.quantityInputs.concreteCy > 50 && noPump) {
    warnings.push({
      id: "pump-likely-required",
      message: "Pump likely required",
    });
  }

  if (
    assembly.templateId === "slab-on-grade" &&
    (assembly.accessoryInputs.vaporBarrierSf <= 0 ||
      assembly.accessoryInputs.curingCompoundSf <= 0)
  ) {
    warnings.push({
      id: "slab-accessories",
      message: "Slab may be missing vapor barrier or curing",
    });
  }

  return warnings;
}

function getProjectQaSummary(
  estimate: Estimate,
  estimateTotals: ReturnType<typeof calculateEstimateTotals>,
  assemblies: Assembly[],
  totalConcreteCy: number,
  projectPumpCovered: boolean,
): ProjectQaSummary {
  const missingCoreCosts: string[] = [];
  const checkedRiskItems = estimate.riskFlags
    .filter((flag) => flag.checked && isProjectQaRiskFlag(flag.label))
    .map((flag) => flag.label);
  const hasAssemblyPumpCost = assemblies.some(
    (assembly) => assembly.calculatedTotals.pumpTruckCost > 0,
  );

  if (estimateTotals.labor <= 0) {
    missingCoreCosts.push("No labor cost carried");
  }

  if (estimateTotals.concreteMaterial <= 0) {
    missingCoreCosts.push("No concrete material cost carried");
  }

  if (estimateTotals.rebarMaterial <= 0) {
    missingCoreCosts.push("No rebar cost carried");
  }

  if (estimateTotals.accessories <= 0) {
    missingCoreCosts.push("No accessories carried");
  }

  if (totalConcreteCy > 50 && !projectPumpCovered && !hasAssemblyPumpCost) {
    missingCoreCosts.push("No pump cost carried where CY is significant");
  }

  const proposalReminders = [
    ...checkedRiskItems.map(
      (risk) => `Add exclusion/qualification for ${risk.toLowerCase()}`,
    ),
    "Verify scope drawings/specs",
    "Verify tax included/excluded",
    "Verify pump allowance",
    "Verify testing/inspection excluded",
  ];
  const status: ProjectQaStatus =
    checkedRiskItems.length >= 3 ||
    missingCoreCosts.some((item) => /labor|concrete material|pump/i.test(item))
      ? "High Risk"
      : checkedRiskItems.length > 0 || missingCoreCosts.length > 0
        ? "Needs Review"
        : "Ready";

  return {
    status,
    missingCoreCosts,
    checkedRiskItems,
    proposalReminders: Array.from(new Set(proposalReminders)),
  };
}

function isProjectQaRiskFlag(label: string) {
  return /\b(unsuitable soils|undercut|rock excavation|dewatering|winter conditions|multiple mobilizations)\b/i.test(
    label,
  );
}

function profitPercentForGrossMargin(
  grossMarginPercent: number,
  overheadPercent: number,
) {
  const targetMargin = grossMarginPercent / 100;
  const overheadMultiplier = 1 + overheadPercent / 100;

  if (targetMargin >= 1 || overheadMultiplier <= 0) {
    return 0;
  }

  const profitMultiplier = 1 / ((1 - targetMargin) * overheadMultiplier);
  return Math.max(0, Math.round((profitMultiplier - 1) * 10000) / 100);
}

function bidAmountForGrossMargin(cost: number, grossMarginPercent: number) {
  const margin = grossMarginPercent / 100;

  if (cost <= 0 || margin >= 1) {
    return 0;
  }

  return cost / (1 - margin);
}

function percentOfTotal(value: number, total: number) {
  return total > 0 ? (value / total) * 100 : 0;
}

function getRiskMarginAdjustments(flags: RiskFlag[]) {
  const checkedLabels = flags
    .filter((flag) => flag.checked)
    .map((flag) => flag.label.toLowerCase());

  return riskMarginAdjustments.filter((adjustment) =>
    checkedLabels.some((label) =>
      adjustment.matches.some((match) => label.includes(match)),
    ),
  );
}

function normalizePendingTakeoffImport(value: unknown): PendingTakeoffImport | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const raw = value as Partial<PendingTakeoffImport>;
  if (!Array.isArray(raw.rows)) {
    return null;
  }

  return {
    createdAt: typeof raw.createdAt === "string" ? raw.createdAt : undefined,
    rows: raw.rows.map((row) => {
      const safeRow =
        row && typeof row === "object"
          ? row
          : {};

      return {
        id: typeof safeRow.id === "string" ? safeRow.id : undefined,
        itemName: typeof safeRow.itemName === "string" ? safeRow.itemName : "",
        assemblyType:
          typeof safeRow.assemblyType === "string" ? safeRow.assemblyType : "",
        quantity: typeof safeRow.quantity === "number" ? safeRow.quantity : 0,
        unit: typeof safeRow.unit === "string" ? safeRow.unit : "",
        areaSf: typeof safeRow.areaSf === "number" ? safeRow.areaSf : 0,
        lengthLf: typeof safeRow.lengthLf === "number" ? safeRow.lengthLf : 0,
        volumeCy: typeof safeRow.volumeCy === "number" ? safeRow.volumeCy : 0,
        countEa: typeof safeRow.countEa === "number" ? safeRow.countEa : 0,
        notes: typeof safeRow.notes === "string" ? safeRow.notes : "",
        warnings: Array.isArray(safeRow.warnings) ? safeRow.warnings : [],
      };
    }),
  };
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

    return parsed
      .map((record): CalibrationRecord | null => {
        if (!record || typeof record !== "object") {
          return null;
        }

        const safeRecord = record as Partial<
          CalibrationRecord & {
            totalBidAmount: number;
          }
        >;
        const bidType = safeRecord.bidType;

        if (
          bidType !== "Hard Bid" &&
          bidType !== "Negotiated" &&
          bidType !== "Design-Build" &&
          bidType !== "Budget / ROM"
        ) {
          return null;
        }

        const totalBid =
          typeof safeRecord.totalBid === "number"
            ? safeRecord.totalBid
            : typeof safeRecord.totalBidAmount === "number"
              ? safeRecord.totalBidAmount
              : 0;
        const totalCost =
          typeof safeRecord.totalCost === "number" ? safeRecord.totalCost : 0;
        const grossMarginPercent =
          typeof safeRecord.grossMarginPercent === "number"
            ? safeRecord.grossMarginPercent
            : totalBid > 0
              ? ((totalBid - totalCost) / totalBid) * 100
              : 0;

        return {
          id: typeof safeRecord.id === "string" ? safeRecord.id : `record-${Date.now()}`,
          projectName:
            typeof safeRecord.projectName === "string"
              ? safeRecord.projectName
              : "Calibration record",
          bidType,
          totalCost,
          totalBid,
          grossMarginPercent,
          projectSf:
            typeof safeRecord.projectSf === "number"
              ? safeRecord.projectSf
              : undefined,
          concreteCy:
            typeof safeRecord.concreteCy === "number"
              ? safeRecord.concreteCy
              : undefined,
        };
      })
      .filter((record): record is CalibrationRecord => Boolean(record));
  } catch {
    return [];
  }
}

function getHistoricalBidPerformance(
  records: CalibrationRecord[],
  bidType: BidType,
): HistoricalBidPerformance {
  const matchingRecords = records.filter((record) => record.bidType === bidType);
  const margins = matchingRecords
    .map((record) => record.grossMarginPercent)
    .filter((value) => Number.isFinite(value));
  const pricesPerSf = matchingRecords
    .map((record) =>
      record.projectSf && record.projectSf > 0
        ? record.totalBid / record.projectSf
        : null,
    )
    .filter((value): value is number => value !== null && Number.isFinite(value));
  const pricesPerCy = matchingRecords
    .map((record) =>
      record.concreteCy && record.concreteCy > 0
        ? record.totalBid / record.concreteCy
        : null,
    )
    .filter((value): value is number => value !== null && Number.isFinite(value));

  return {
    avgMargin: average(margins),
    minMargin: margins.length > 0 ? Math.min(...margins) : null,
    maxMargin: margins.length > 0 ? Math.max(...margins) : null,
    avgPricePerSf: average(pricesPerSf),
    avgPricePerCy: average(pricesPerCy),
    count: matchingRecords.length,
  };
}

function average(values: number[]) {
  if (values.length === 0) {
    return null;
  }

  return values.reduce((total, value) => total + value, 0) / values.length;
}

function estimateSnapshot(estimate: Estimate, rates: DefaultRateTable) {
  return JSON.stringify({
    ...estimate,
    defaultRates: rates,
  });
}

export function EstimateBuilder() {
  const [rates, setRates] = useState<DefaultRateTable>(defaultRateTable);
  const [selectedTemplateId, setSelectedTemplateId] = useState(
    assemblyTemplates[0].id,
  );
  const [showProposal, setShowProposal] = useState(false);
  const [savedEstimates, setSavedEstimates] = useState<SavedEstimate[]>([]);
  const [calibrationRecords, setCalibrationRecords] = useState<
    CalibrationRecord[]
  >([]);
  const [saveMessage, setSaveMessage] = useState("");
  const [storageReady, setStorageReady] = useState(false);
  const [lastSavedSnapshot, setLastSavedSnapshot] = useState("");
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [pendingTakeoffImport, setPendingTakeoffImport] =
    useState<PendingTakeoffImport | null>(null);
  const [takeoffImportMessage, setTakeoffImportMessage] = useState("");
  const [unlockAllImportedQuantities, setUnlockAllImportedQuantities] =
    useState(false);
  const [unlockedImportedAssemblies, setUnlockedImportedAssemblies] = useState<
    Record<string, boolean>
  >({});
  const [lowPriceThresholds, setLowPriceThresholds] = useState({
    perSf: 8,
    perCy: 450,
  });
  const [bidType, setBidType] = useState<BidType>("Hard Bid");
  const [bidCompetitiveness, setBidCompetitiveness] =
    useState<BidCompetitiveness>("Standard");
  const [estimate, setEstimate] = useState<Estimate>(() => createEstimate());

  const currentSnapshot = useMemo(
    () => estimateSnapshot(estimate, rates),
    [estimate, rates],
  );

  useEffect(() => {
    const now = clientTimestamp();
    const nextEstimate = createEstimate({
      today: clientIsoDate(),
      now,
      estimateId: createClientId("estimate"),
      assemblyId: createClientId("assembly"),
    });
    let rawSavedEstimates: string | null = null;

    try {
      rawSavedEstimates =
        globalThis.localStorage?.getItem(ESTIMATE_STORAGE_KEY) ?? null;
    } catch {
      rawSavedEstimates = null;
    }

    const normalizedSavedEstimates = parseSavedEstimates(rawSavedEstimates)
      .map(normalizeSavedEstimate)
      .filter((item): item is SavedEstimate => Boolean(item));

    setEstimate(nextEstimate);
    setRates(nextEstimate.defaultRates);
    setSavedEstimates(normalizedSavedEstimates);
    setLastSavedSnapshot(estimateSnapshot(nextEstimate, nextEstimate.defaultRates));
    setStorageReady(true);

    try {
      const rawPendingTakeoff = globalThis.localStorage?.getItem(
        PENDING_TAKEOFF_STORAGE_KEY,
      );
      if (rawPendingTakeoff) {
        setPendingTakeoffImport(
          normalizePendingTakeoffImport(JSON.parse(rawPendingTakeoff)),
        );
      }
    } catch {
      setTakeoffImportMessage("Imported takeoff data could not be read.");
    }

    try {
      setCalibrationRecords(
        parseCalibrationRecords(
          globalThis.localStorage?.getItem(CALIBRATION_RECORD_STORAGE_KEY) ??
            null,
        ),
      );
    } catch {
      setCalibrationRecords([]);
    }
  }, []);

  useEffect(() => {
    if (!storageReady) {
      return;
    }

    try {
      globalThis.localStorage?.setItem(
        ESTIMATE_STORAGE_KEY,
        serializeSavedEstimates(savedEstimates),
      );
    } catch {
      setSaveMessage("Browser storage is unavailable. Estimate was not saved.");
    }
  }, [savedEstimates, storageReady]);

  useEffect(() => {
    if (!lastSavedSnapshot) {
      return;
    }

    setHasUnsavedChanges(currentSnapshot !== lastSavedSnapshot);
  }, [currentSnapshot, lastSavedSnapshot]);

  useEffect(() => {
    if (!hasUnsavedChanges) {
      return;
    }

    function warnBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }

    window.addEventListener("beforeunload", warnBeforeUnload);

    return () => {
      window.removeEventListener("beforeunload", warnBeforeUnload);
    };
  }, [hasUnsavedChanges]);

  const estimateTotals = useMemo(
    () => calculateEstimateTotals(estimate),
    [estimate],
  );

  const assembliesWithTotals = useMemo(
    () =>
      estimate.assemblies.map((assembly) => ({
        ...assembly,
        calculatedTotals: calculateAssemblyTotals(assembly),
      })),
    [estimate.assemblies],
  );

  const totalConcreteCy = assembliesWithTotals.reduce(
    (total, assembly) => total + assembly.quantityInputs.concreteCy,
    0,
  );
  const pricePerCy =
    totalConcreteCy > 0 ? estimateTotals.sellPrice / totalConcreteCy : null;
  const projectPumpCovered = hasProjectPumpCoverage(estimate);
  const assemblyGuardrails = useMemo(
    () =>
      assembliesWithTotals.reduce<Record<string, GuardrailWarning[]>>(
        (warnings, assembly) => ({
          ...warnings,
          [assembly.id]: getAssemblyGuardrails(assembly, projectPumpCovered),
        }),
        {},
      ),
    [assembliesWithTotals, projectPumpCovered],
  );
  const estimateGuardrails = useMemo(() => {
    const warnings: GuardrailWarning[] = [];

    if (
      estimateTotals.pricePerSf !== null &&
      lowPriceThresholds.perSf > 0 &&
      estimateTotals.pricePerSf < lowPriceThresholds.perSf
    ) {
      warnings.push({
        id: "low-price-sf",
        message: "Price appears low – verify labor, accessories, and scope",
      });
    }
    if (
      pricePerCy !== null &&
      lowPriceThresholds.perCy > 0 &&
      pricePerCy < lowPriceThresholds.perCy
    ) {
      warnings.push({
        id: "low-price-cy",
        message: "Price appears low – verify labor, accessories, and scope",
      });
    }

    assembliesWithTotals.forEach((assembly) => {
      assemblyGuardrails[assembly.id]?.forEach((warning) => {
        warnings.push({
          id: `${assembly.id}-${warning.id}`,
          message: `${assembly.name}: ${warning.message}`,
        });
      });
    });

    return warnings;
  }, [
    assembliesWithTotals,
    assemblyGuardrails,
    estimateTotals.pricePerSf,
    lowPriceThresholds.perCy,
    lowPriceThresholds.perSf,
    pricePerCy,
  ]);
  const projectQaSummary = useMemo(
    () =>
      getProjectQaSummary(
        estimate,
        estimateTotals,
        assembliesWithTotals,
        totalConcreteCy,
        projectPumpCovered,
      ),
    [
      assembliesWithTotals,
      estimate,
      estimateTotals,
      projectPumpCovered,
      totalConcreteCy,
    ],
  );
  const selectedBidGuidance = bidMarginGuidance[bidType];
  const historicalBidPerformance = useMemo(
    () => getHistoricalBidPerformance(calibrationRecords, bidType),
    [bidType, calibrationRecords],
  );
  const hasEnoughHistoricalRecords = historicalBidPerformance.count >= 5;
  const hasHistoricalMarginGuidance =
    hasEnoughHistoricalRecords &&
    historicalBidPerformance.avgMargin !== null &&
    historicalBidPerformance.minMargin !== null &&
    historicalBidPerformance.maxMargin !== null;
  const historicalMarginGuidance = hasHistoricalMarginGuidance
    ? {
        min: historicalBidPerformance.minMargin ?? 0,
        max: historicalBidPerformance.maxMargin ?? 0,
        midpoint: historicalBidPerformance.avgMargin ?? 0,
      }
    : null;
  const activeRiskMarginAdjustments = getRiskMarginAdjustments(estimate.riskFlags);
  const totalRiskMarginAdjustment = activeRiskMarginAdjustments.reduce(
    (total, adjustment) => total + adjustment.adjustment,
    0,
  );
  const riskAdjustedBidGuidance = {
    min: selectedBidGuidance.min + totalRiskMarginAdjustment,
    max: selectedBidGuidance.max + totalRiskMarginAdjustment,
    midpoint: selectedBidGuidance.midpoint + totalRiskMarginAdjustment,
  };
  const effectiveBidGuidance = historicalMarginGuidance ?? riskAdjustedBidGuidance;
  const historicalMarginComparison =
    !hasHistoricalMarginGuidance
      ? ""
      : estimateTotals.grossMarginPercent > effectiveBidGuidance.max
        ? "Above your historical range - verify competitiveness"
        : estimateTotals.grossMarginPercent < effectiveBidGuidance.min
          ? "Below your historical range - verify scope/risk coverage"
          : "Within historical range";
  const recommendedBidRange = {
    low: bidAmountForGrossMargin(
      estimateTotals.totalCost,
      effectiveBidGuidance.min,
    ),
    target: bidAmountForGrossMargin(
      estimateTotals.totalCost,
      effectiveBidGuidance.midpoint,
    ),
    high: bidAmountForGrossMargin(
      estimateTotals.totalCost,
      effectiveBidGuidance.max,
    ),
  };
  const competitivenessAdjustment =
    bidCompetitivenessAdjustments[bidCompetitiveness];
  const competitivenessAdjustedBidGuidance = {
    low: Math.max(0, riskAdjustedBidGuidance.min + competitivenessAdjustment.low),
    target: Math.max(
      0,
      riskAdjustedBidGuidance.midpoint + competitivenessAdjustment.target,
    ),
    high: Math.max(0, riskAdjustedBidGuidance.max + competitivenessAdjustment.high),
  };
  const competitivenessAdjustedBidRange = {
    low: bidAmountForGrossMargin(
      estimateTotals.totalCost,
      competitivenessAdjustedBidGuidance.low,
    ),
    target: bidAmountForGrossMargin(
      estimateTotals.totalCost,
      competitivenessAdjustedBidGuidance.target,
    ),
    high: bidAmountForGrossMargin(
      estimateTotals.totalCost,
      competitivenessAdjustedBidGuidance.high,
    ),
  };
  const bidMarginMessage =
    estimateTotals.grossMarginPercent < effectiveBidGuidance.min
      ? hasHistoricalMarginGuidance
        ? "Margin below your historical range - verify scope and risk coverage"
        : "Margin below recommended range for this bid type"
      : estimateTotals.grossMarginPercent > effectiveBidGuidance.max
        ? hasHistoricalMarginGuidance
          ? "Margin above your historical range - verify competitiveness"
          : "Margin above typical range (verify competitiveness)"
        : "";
  const bidCostDrivers = [
    {
      label: "High labor cost",
      percent: percentOfTotal(estimateTotals.labor, estimateTotals.totalCost),
      flagged: percentOfTotal(estimateTotals.labor, estimateTotals.totalCost) > 35,
    },
    {
      label: "High accessory cost",
      percent: percentOfTotal(estimateTotals.accessories, estimateTotals.totalCost),
      flagged:
        percentOfTotal(estimateTotals.accessories, estimateTotals.totalCost) > 10,
    },
    {
      label: "High equipment cost",
      percent: percentOfTotal(estimateTotals.equipment, estimateTotals.totalCost),
      flagged:
        percentOfTotal(estimateTotals.equipment, estimateTotals.totalCost) > 10,
    },
    {
      label: "High subcontractor cost",
      percent: percentOfTotal(estimateTotals.subcontractor, estimateTotals.totalCost),
      flagged:
        percentOfTotal(estimateTotals.subcontractor, estimateTotals.totalCost) > 45,
    },
    {
      label: "Excessive contingency / markup",
      percent: estimate.profitPercent,
      flagged:
        estimate.profitPercent >
        profitPercentForGrossMargin(
          effectiveBidGuidance.max,
          estimate.overheadPercent,
        ),
    },
  ];
  const topBidCostDrivers = bidCostDrivers
    .filter((driver) => driver.flagged)
    .sort((left, right) => right.percent - left.percent)
    .slice(0, 2);

  function updateEstimateField(
    field: keyof Pick<
      Estimate,
      | "projectName"
      | "location"
      | "date"
      | "preparedFor"
      | "proposalNumber"
      | "drawingDate"
      | "specificationDate"
      | "addendaReviewed"
      | "bidDueDate"
      | "projectSpecificTermNotes"
      | "termsVersion"
      | "customQualifications"
      | "projectSquareFeet"
      | "taxRatePercent"
      | "overheadPercent"
      | "profitPercent"
      | "projectPourCount"
      | "proposalValidDays"
      | "warrantyYears"
    >,
    value: string,
  ) {
    setHasUnsavedChanges(true);
    setEstimate((current) => ({
      ...current,
      [field]:
        [
          "projectName",
          "location",
          "date",
          "preparedFor",
          "proposalNumber",
          "drawingDate",
          "specificationDate",
          "addendaReviewed",
          "bidDueDate",
          "projectSpecificTermNotes",
          "termsVersion",
          "customQualifications",
        ].includes(field)
          ? value
          : numberValue(value),
    }));
  }

  function updateEstimateToggle(
    field: keyof Pick<
      Estimate,
      | "showDetailedCostBreakdown"
      | "structuralDrawingsOnly"
      | "includePayIfPaid"
      | "includeLiquidatedDamagesClause"
    >,
    checked: boolean,
  ) {
    setHasUnsavedChanges(true);
    setEstimate((current) => ({
      ...current,
      [field]: checked,
    }));
  }

  function updatePumpPricingMode(value: PumpPricingMode) {
    setHasUnsavedChanges(true);
    setEstimate((current) => ({
      ...current,
      pumpPricingMode: value,
    }));
  }

  function updateProjectPump(field: keyof PumpTruckInputs, value: string | boolean) {
    setHasUnsavedChanges(true);
    setEstimate((current) => ({
      ...current,
      projectPumpTruckInputs: {
        ...current.projectPumpTruckInputs,
        [field]: typeof value === "boolean" ? value : numberValue(value),
      },
    }));
  }

  function updateQuantityInput(
    assemblyId: string,
    field: QuantityField,
    value: string,
  ) {
    const nextValue = numberValue(value);

    updateAssembly(assemblyId, (current) => ({
      ...current,
      quantityInputs: {
        ...current.quantityInputs,
        [field]: nextValue,
      },
      accessoryInputs:
        field === "squareFeet"
          ? {
              ...current.accessoryInputs,
              vaporBarrierSf: current.autoFillOptions.vaporBarrierSfFromSlabSf
                ? nextValue
                : current.accessoryInputs.vaporBarrierSf,
              weldedWireFabricSf: current.autoFillOptions
                .weldedWireFabricSfFromSlabSf
                ? nextValue
                : current.accessoryInputs.weldedWireFabricSf,
            }
          : current.accessoryInputs,
    }));
  }

  function updateAssembly(
    assemblyId: string,
    updater: (assembly: Assembly) => Assembly,
  ) {
    setHasUnsavedChanges(true);
    setEstimate((current) => ({
      ...current,
      assemblies: current.assemblies.map((assembly) => {
        if (assembly.id !== assemblyId) {
          return assembly;
        }

        const updated = updater(assembly);
        return {
          ...updated,
          calculatedTotals: calculateAssemblyTotals(updated),
        };
      }),
    }));
  }

  function updateRiskFlag(
    flagId: string,
    field: "checked" | "note",
    value: boolean | string,
  ) {
    setHasUnsavedChanges(true);
    setEstimate((current) => ({
      ...current,
      riskFlags: current.riskFlags.map((flag) =>
        flag.id === flagId
          ? field === "checked"
            ? { ...flag, checked: Boolean(value) }
            : { ...flag, note: String(value) }
          : flag,
      ),
    }));
  }

  function addAssembly() {
    const template =
      assemblyTemplates.find((item) => item.id === selectedTemplateId) ??
      assemblyTemplates[0];

    setHasUnsavedChanges(true);
    setEstimate((current) => ({
      ...current,
      assemblies: [...current.assemblies, newAssembly(template, rates)],
    }));
  }

  function removeAssembly(assemblyId: string) {
    setHasUnsavedChanges(true);
    setUnlockedImportedAssemblies((current) => {
      const next = { ...current };
      delete next[assemblyId];
      return next;
    });
    setEstimate((current) => ({
      ...current,
      assemblies: current.assemblies.filter(
        (assembly) => assembly.id !== assemblyId,
      ),
    }));
  }

  function updateRate(field: keyof DefaultRateTable, value: string) {
    const nextValue = numberValue(value);

    setHasUnsavedChanges(true);
    setRates((current) => ({
      ...current,
      [field]: nextValue,
    }));
    setEstimate((current) => ({
      ...current,
      defaultRates: {
        ...current.defaultRates,
        [field]: nextValue,
      },
    }));
  }

  function isImportedQuantityLocked(assembly: Assembly, field: QuantityField) {
    if (!isImportedTakeoffAssembly(assembly)) {
      return false;
    }

    if (unlockAllImportedQuantities || unlockedImportedAssemblies[assembly.id]) {
      return false;
    }

    return assembly.quantityInputs[field] > 0;
  }

  function assemblyFromTakeoffRow(row: PendingTakeoffImport["rows"][number]) {
    const templateId = resolveAssemblyTemplateId(row.assemblyType ?? "");
    const template =
      assemblyTemplates.find((item) => item.id === templateId) ??
      assemblyTemplates[0];
    const assembly = newAssembly(template, rates);
    const itemName = row.itemName?.trim();
    const notes = row.notes?.trim();
    const countEa = typeof row.countEa === "number" && Number.isFinite(row.countEa)
      ? row.countEa
      : 0;
    const quantity = typeof row.quantity === "number" && Number.isFinite(row.quantity)
      ? row.quantity
      : 0;
    const normalizedUnit = row.unit?.trim().toLowerCase() ?? "";
    const rawAreaSf = typeof row.areaSf === "number" && Number.isFinite(row.areaSf)
      ? row.areaSf
      : 0;
    const rawLengthLf = typeof row.lengthLf === "number" && Number.isFinite(row.lengthLf)
      ? row.lengthLf
      : 0;
    const areaSf = rawAreaSf || (normalizedUnit === "sf" ? quantity : 0);
    const lengthLf = rawLengthLf || (normalizedUnit === "lf" ? quantity : 0);
    const volumeCy = typeof row.volumeCy === "number" && Number.isFinite(row.volumeCy)
      ? row.volumeCy
      : 0;
    const mappedQuantities = {
      ...assembly.quantityInputs,
      concreteCy:
        template.id === "slab-on-grade" || template.id === "cip-walls"
          ? volumeCy
          : assembly.quantityInputs.concreteCy,
      squareFeet:
        template.id === "slab-on-grade" || template.id === "cip-walls"
          ? areaSf
          : assembly.quantityInputs.squareFeet,
      linearFeet:
        template.id === "continuous-footings"
          ? lengthLf
          : assembly.quantityInputs.linearFeet,
    };
    const visibleQuantityFields = [...assembly.typicalQuantityFields];
    const ensureVisibleQuantityField = (field: QuantityField) => {
      if (!visibleQuantityFields.includes(field)) {
        visibleQuantityFields.push(field);
      }
    };

    if (template.id === "slab-on-grade") {
      ensureVisibleQuantityField("squareFeet");
    }
    if (template.id === "continuous-footings") {
      ensureVisibleQuantityField("linearFeet");
    }
    if (template.id === "cip-walls") {
      ensureVisibleQuantityField("squareFeet");
    }

    const nextAccessoryInputs = {
      ...assembly.accessoryInputs,
      dowelsCount: template.typicalAccessoryFields.includes("dowelsCount")
        ? countEa
        : assembly.accessoryInputs.dowelsCount,
      anchorBoltsCount: template.typicalAccessoryFields.includes("anchorBoltsCount")
        ? countEa
        : assembly.accessoryInputs.anchorBoltsCount,
      vaporBarrierSf:
        template.id === "slab-on-grade" &&
        template.typicalAccessoryFields.includes("vaporBarrierSf")
          ? areaSf
          : assembly.accessoryInputs.vaporBarrierSf,
      weldedWireFabricSf:
        template.id === "slab-on-grade" &&
        template.typicalAccessoryFields.includes("weldedWireFabricSf")
          ? areaSf
          : assembly.accessoryInputs.weldedWireFabricSf,
      curingCompoundSf:
        template.typicalAccessoryFields.includes("curingCompoundSf")
          ? areaSf
          : assembly.accessoryInputs.curingCompoundSf,
    };
    console.debug("Takeoff import mapped assembly", {
      assemblyType: row.assemblyType,
      templateId: template.id,
      visibleInputs: {
        squareFeet: visibleQuantityFields.includes("squareFeet")
          ? mappedQuantities.squareFeet
          : undefined,
        linearFeet: visibleQuantityFields.includes("linearFeet")
          ? mappedQuantities.linearFeet
          : undefined,
        concreteCy: visibleQuantityFields.includes("concreteCy")
          ? mappedQuantities.concreteCy
          : undefined,
      },
      sfMapped: mappedQuantities.squareFeet,
      lfMapped: mappedQuantities.linearFeet,
      cyCalculated: mappedQuantities.concreteCy,
    });
    const importedAssembly = {
      ...assembly,
      name: [itemName || template.name, notes].filter(Boolean).join(" - "),
      typicalQuantityFields: visibleQuantityFields,
      quantityInputs: mappedQuantities,
      accessoryInputs: nextAccessoryInputs,
    };

    return {
      ...importedAssembly,
      calculatedTotals: calculateAssemblyTotals(importedAssembly),
    };
  }

  function isStarterAssembly(assembly: Assembly, assemblyCount: number) {
    return (
      assemblyCount === 1 &&
      assembly.templateId === assemblyTemplates[0].id &&
      assembly.name === assemblyTemplates[0].name &&
      assembly.quantityInputs.concreteCy === 0 &&
      assembly.quantityInputs.rebarTons === 0 &&
      assembly.quantityInputs.squareFeet === 0 &&
      assembly.quantityInputs.linearFeet === 0
    );
  }

  function addPendingTakeoffToEstimate() {
    if (!pendingTakeoffImport || pendingTakeoffImport.rows.length === 0) {
      setTakeoffImportMessage("No imported takeoff rows are ready.");
      return;
    }

    try {
      const importedAssemblies = pendingTakeoffImport.rows.map(assemblyFromTakeoffRow);

      setHasUnsavedChanges(true);
      setEstimate((current) => ({
        ...current,
        assemblies:
          current.assemblies.length === 1 &&
          isStarterAssembly(current.assemblies[0], current.assemblies.length)
            ? importedAssemblies
            : [...current.assemblies, ...importedAssemblies],
      }));
      globalThis.localStorage?.removeItem(PENDING_TAKEOFF_STORAGE_KEY);
      setPendingTakeoffImport(null);
      setTakeoffImportMessage(
        "Takeoff data imported into this estimate",
      );
    } catch {
      setTakeoffImportMessage(
        "Could not add imported takeoff data. The estimate was not changed.",
      );
    }
  }

  function dismissPendingTakeoffImport() {
    try {
      globalThis.localStorage?.removeItem(PENDING_TAKEOFF_STORAGE_KEY);
    } catch {
      // Ignore storage cleanup errors; dismissing should still clear the banner.
    }

    setPendingTakeoffImport(null);
    setTakeoffImportMessage("Takeoff import dismissed.");
  }

  function persistEstimate(nextEstimate: Estimate, message: string) {
    const saved = toSavedEstimate(nextEstimate);
    const nextSavedEstimates = [
      saved,
      ...savedEstimates.filter((item) => item.id !== nextEstimate.id),
    ];

    setEstimate(nextEstimate);
    setSavedEstimates(nextSavedEstimates);
    setLastSavedSnapshot(estimateSnapshot(nextEstimate, nextEstimate.defaultRates));
    setHasUnsavedChanges(false);
    setSaveMessage(message);
  }

  function saveCurrentEstimate() {
    const nextEstimate = {
      ...estimate,
      defaultRates: rates,
      updatedAt: clientTimestamp(),
    };

    persistEstimate(nextEstimate, "Estimate saved.");
  }

  function canDiscardUnsavedChanges() {
    if (!hasUnsavedChanges) {
      return true;
    }

    return globalThis.confirm(
      "This estimate has unsaved changes. Continue without saving them?",
    );
  }

  function openEstimate(savedEstimate: SavedEstimate) {
    if (!canDiscardUnsavedChanges()) {
      return;
    }

    const normalizedEstimate =
      normalizeEstimate(savedEstimate.estimate) ?? createEstimate();
    const normalizedRates = normalizedEstimate.defaultRates ?? defaultRateTable;

    setEstimate(normalizedEstimate);
    setRates(normalizedRates);
    setLastSavedSnapshot(estimateSnapshot(normalizedEstimate, normalizedRates));
    setHasUnsavedChanges(false);
    setSaveMessage(`Opened ${savedEstimate.projectName || "saved estimate"}.`);
  }

  function duplicateEstimate(savedEstimate: SavedEstimate) {
    if (!canDiscardUnsavedChanges()) {
      return;
    }

    const now = clientTimestamp();
    const duplicate = {
      ...savedEstimate.estimate,
      id: createClientId("estimate"),
      status: "Draft" as EstimateStatus,
      projectName: `${savedEstimate.estimate.projectName || "Estimate"} Copy`,
      createdAt: now,
      updatedAt: now,
      defaultRates: savedEstimate.estimate.defaultRates ?? defaultRateTable,
    };

    const saved = toSavedEstimate(duplicate);
    const nextSavedEstimates = [saved, ...savedEstimates];

    setEstimate(duplicate);
    setRates(duplicate.defaultRates);
    setSavedEstimates(nextSavedEstimates);
    setLastSavedSnapshot(estimateSnapshot(duplicate, duplicate.defaultRates));
    setHasUnsavedChanges(false);
    setSaveMessage("Estimate duplicated.");
  }

  function deleteEstimate(estimateId: string) {
    if (estimate.id === estimateId && !canDiscardUnsavedChanges()) {
      return;
    }

    const nextSavedEstimates = savedEstimates.filter(
      (item) => item.id !== estimateId,
    );

    setSavedEstimates(nextSavedEstimates);

    if (estimate.id === estimateId) {
      const now = clientTimestamp();
      const nextEstimate = createEstimate({
        today: clientIsoDate(),
        now,
        estimateId: createClientId("estimate"),
        assemblyId: createClientId("assembly"),
      });
      setEstimate(nextEstimate);
      setRates(defaultRateTable);
      setLastSavedSnapshot(estimateSnapshot(nextEstimate, defaultRateTable));
      setHasUnsavedChanges(false);
    }

    setSaveMessage("Estimate deleted.");
  }

  function startNewEstimate() {
    if (!canDiscardUnsavedChanges()) {
      return;
    }

    const now = clientTimestamp();
    const nextEstimate = createEstimate({
      today: clientIsoDate(),
      now,
      estimateId: createClientId("estimate"),
      assemblyId: createClientId("assembly"),
    });
    setEstimate(nextEstimate);
    setRates(nextEstimate.defaultRates);
    setLastSavedSnapshot(estimateSnapshot(nextEstimate, nextEstimate.defaultRates));
    setHasUnsavedChanges(false);
    setSaveMessage("Started a new draft estimate.");
  }

  function updateStatus(status: EstimateStatus) {
    const nextEstimate = {
      ...estimate,
      status,
      defaultRates: rates,
      updatedAt: clientTimestamp(),
    };

    persistEstimate(nextEstimate, `Status updated to ${status}.`);
  }

  function applyMidpointMargin() {
    const nextProfitPercent = profitPercentForGrossMargin(
      selectedBidGuidance.midpoint,
      estimate.overheadPercent,
    );

    updateEstimateField("profitPercent", String(nextProfitPercent));
  }

  function applyRiskAdjustedMargin() {
    const nextProfitPercent = profitPercentForGrossMargin(
      riskAdjustedBidGuidance.midpoint,
      estimate.overheadPercent,
    );

    updateEstimateField("profitPercent", String(nextProfitPercent));
  }

  if (showProposal) {
    return (
      <ProposalPreview
        estimate={{
          ...estimate,
          assemblies: assembliesWithTotals,
        }}
        totals={estimateTotals}
        onBack={() => setShowProposal(false)}
      />
    );
  }

  return (
    <main className="space-y-6">
      <section className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm font-semibold uppercase tracking-wide text-durata-green">
            Estimate Builder
          </p>
          <h1 className="mt-2 text-3xl font-semibold text-concrete-900">
            Concrete Assemblies
          </h1>
          <p className="mt-2 max-w-3xl text-concrete-500">
            Build each scope item as self-performed, subcontracted labor/formwork/equipment,
            or subcontracted turnkey while keeping material, pump, tax, and markup visible.
          </p>
        </div>
        <div className="space-y-2">
          {projectQaSummary.status !== "Ready" ? (
            <p className="max-w-xs rounded-md border border-amber-200 bg-amber-50 p-2 text-xs font-semibold text-amber-800">
              QA status is {projectQaSummary.status}. Proposal can still be
              generated, but review flagged scope and risk items first.
            </p>
          ) : null}
          <button
            className="rounded-md bg-durata-green px-4 py-2 text-sm font-semibold text-white hover:bg-concrete-900"
            type="button"
            onClick={() => setShowProposal(true)}
          >
            Generate Proposal
          </button>
        </div>
      </section>

      {pendingTakeoffImport ? (
        <section className="rounded-lg border border-durata-green/30 bg-green-50 p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-concrete-900">
                Takeoff data is ready to import.
              </p>
              <p className="mt-1 text-sm text-concrete-600">
                {pendingTakeoffImport.rows.length} grouped takeoff assemblies are waiting.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                className="rounded-md bg-durata-green px-4 py-2 text-sm font-semibold text-white hover:bg-concrete-900"
                type="button"
                onClick={addPendingTakeoffToEstimate}
              >
                Import
              </button>
              <button
                className="rounded-md border border-concrete-100 bg-white px-4 py-2 text-sm font-semibold text-concrete-900 hover:bg-concrete-50"
                type="button"
                onClick={dismissPendingTakeoffImport}
              >
                Dismiss
              </button>
            </div>
          </div>
        </section>
      ) : null}

      {takeoffImportMessage ? (
        <p className="rounded-lg border border-concrete-100 bg-white p-3 text-sm font-semibold text-concrete-700 shadow-sm">
          {takeoffImportMessage}
        </p>
      ) : null}

      <section className="rounded-lg border border-concrete-100 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold text-concrete-900">
              Saved Estimates
            </h2>
            <p className="mt-1 text-sm text-concrete-500">
              Save this estimate locally in your browser, reopen it later, or
              duplicate it as a new draft.
            </p>
            <p className="mt-2 text-xs text-concrete-500">
              Last modified: {formatSavedDate(estimate.updatedAt)}
              {hasUnsavedChanges ? (
                <span className="ml-2 font-semibold text-amber-700">
                  Unsaved changes
                </span>
              ) : null}
            </p>
            {saveMessage ? (
              <p className="mt-2 text-sm font-semibold text-durata-green">
                {saveMessage}
              </p>
            ) : null}
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <label className="space-y-2 text-sm font-medium text-concrete-900">
              <span>Status</span>
              <select
                className="h-11 rounded-md border border-concrete-100 px-3 text-sm outline-none focus:border-durata-green"
                value={estimate.status}
                onChange={(event) =>
                  updateStatus(event.target.value as EstimateStatus)
                }
              >
                {estimateStatuses.map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}
              </select>
            </label>
            <button
              className="h-11 rounded-md border border-concrete-100 px-4 text-sm font-semibold text-concrete-900 hover:bg-concrete-50"
              type="button"
              onClick={startNewEstimate}
            >
              New
            </button>
            <button
              className="h-11 rounded-md bg-durata-green px-4 text-sm font-semibold text-white hover:bg-concrete-900"
              type="button"
              onClick={saveCurrentEstimate}
            >
              Save Estimate
            </button>
          </div>
        </div>

        {savedEstimates.length > 0 ? (
          <div className="mt-5 overflow-hidden rounded-lg border border-concrete-100">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="bg-concrete-50">
                <tr>
                  <th className="border-b border-concrete-100 p-3">Project</th>
                  <th className="border-b border-concrete-100 p-3">Status</th>
                  <th className="border-b border-concrete-100 p-3">Updated</th>
                  <th className="border-b border-concrete-100 p-3 text-right">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {savedEstimates.map((savedEstimate) => (
                  <tr key={savedEstimate.id}>
                    <td className="border-b border-concrete-100 p-3">
                      <p className="font-semibold text-concrete-900">
                        {savedEstimate.projectName || "Untitled Estimate"}
                      </p>
                      {savedEstimate.location ? (
                        <p className="text-xs text-concrete-500">
                          {savedEstimate.location}
                        </p>
                      ) : null}
                    </td>
                    <td className="border-b border-concrete-100 p-3">
                      {savedEstimate.status}
                    </td>
                    <td className="border-b border-concrete-100 p-3 text-concrete-500">
                      {formatSavedDate(savedEstimate.updatedAt)}
                    </td>
                    <td className="border-b border-concrete-100 p-3">
                      <div className="flex justify-end gap-2">
                        <button
                          className="rounded-md border border-concrete-100 px-3 py-2 text-xs font-semibold text-concrete-900 hover:bg-concrete-50"
                          type="button"
                          onClick={() => openEstimate(savedEstimate)}
                        >
                          Open
                        </button>
                        <button
                          className="rounded-md border border-concrete-100 px-3 py-2 text-xs font-semibold text-concrete-900 hover:bg-concrete-50"
                          type="button"
                          onClick={() => duplicateEstimate(savedEstimate)}
                        >
                          Duplicate
                        </button>
                        <button
                          className="rounded-md border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50"
                          type="button"
                          onClick={() => deleteEstimate(savedEstimate.id)}
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="mt-5 rounded-lg border border-dashed border-concrete-100 bg-concrete-50 p-4 text-sm text-concrete-500">
            No saved estimates yet. Click Save to store the current estimate in
            this browser.
          </div>
        )}
      </section>

      <section className="grid gap-4 rounded-lg border border-concrete-100 bg-white p-5 shadow-sm lg:grid-cols-4">
        <TextInput
          label="Project name"
          value={estimate.projectName}
          onChange={(value) => updateEstimateField("projectName", value)}
        />
        <TextInput
          label="Location"
          value={estimate.location}
          onChange={(value) => updateEstimateField("location", value)}
        />
        <TextInput
          label="Date"
          type="date"
          value={estimate.date}
          onChange={(value) => updateEstimateField("date", value)}
        />
        <NumberInput
          label="Project SF"
          value={estimate.projectSquareFeet}
          onChange={(value) => updateEstimateField("projectSquareFeet", value)}
        />
        <NumberInput
          label="Tax %"
          value={estimate.taxRatePercent}
          onChange={(value) => updateEstimateField("taxRatePercent", value)}
        />
        <NumberInput
          label="Overhead %"
          value={estimate.overheadPercent}
          onChange={(value) => updateEstimateField("overheadPercent", value)}
        />
        <NumberInput
          label="Profit %"
          value={estimate.profitPercent}
          onChange={(value) => updateEstimateField("profitPercent", value)}
        />
        <NumberInput
          label="Project pours"
          value={estimate.projectPourCount}
          onChange={(value) => updateEstimateField("projectPourCount", value)}
        />
        <NumberInput
          label="Low $/SF warning"
          value={lowPriceThresholds.perSf}
          onChange={(value) =>
            setLowPriceThresholds((current) => ({
              ...current,
              perSf: numberValue(value),
            }))
          }
        />
        <NumberInput
          label="Low $/CY warning"
          value={lowPriceThresholds.perCy}
          onChange={(value) =>
            setLowPriceThresholds((current) => ({
              ...current,
              perCy: numberValue(value),
            }))
          }
        />
      </section>

      <section className="grid gap-4 rounded-lg border border-concrete-100 bg-white p-5 shadow-sm lg:grid-cols-4">
        <TextInput
          label="Prepared for / GC"
          value={estimate.preparedFor}
          onChange={(value) => updateEstimateField("preparedFor", value)}
        />
        <TextInput
          label="Proposal number"
          value={estimate.proposalNumber}
          onChange={(value) => updateEstimateField("proposalNumber", value)}
        />
        <TextInput
          label="Drawing date"
          type="date"
          value={estimate.drawingDate}
          onChange={(value) => updateEstimateField("drawingDate", value)}
        />
        <TextInput
          label="Specification date"
          type="date"
          value={estimate.specificationDate}
          onChange={(value) => updateEstimateField("specificationDate", value)}
        />
        <TextInput
          label="Addenda reviewed"
          value={estimate.addendaReviewed}
          onChange={(value) => updateEstimateField("addendaReviewed", value)}
        />
        <TextInput
          label="Bid due date"
          type="date"
          value={estimate.bidDueDate}
          onChange={(value) => updateEstimateField("bidDueDate", value)}
        />
        <NumberInput
          label="Proposal valid days"
          value={estimate.proposalValidDays}
          onChange={(value) => updateEstimateField("proposalValidDays", value)}
        />
        <NumberInput
          label="Warranty years"
          value={estimate.warrantyYears}
          onChange={(value) => updateEstimateField("warrantyYears", value)}
        />
        <label className="space-y-2 text-sm font-medium text-concrete-900">
          <span>Terms Version</span>
          <select
            className="h-11 w-full rounded-md border border-concrete-100 px-3 text-sm outline-none focus:border-durata-green"
            value={estimate.termsVersion}
            onChange={(event) =>
              updateEstimateField("termsVersion", event.target.value)
            }
          >
            <option value="standard">Standard Terms</option>
            <option value="fullProtective">Full Protective Terms</option>
          </select>
        </label>
        <div className="space-y-3 rounded-md border border-concrete-100 bg-concrete-50 p-3">
          <Checkbox
            label="Show detailed cost breakdown"
            checked={estimate.showDetailedCostBreakdown}
            onChange={(checked) =>
              updateEstimateToggle("showDetailedCostBreakdown", checked)
            }
          />
          <Checkbox
            label="Structural drawings only"
            checked={estimate.structuralDrawingsOnly}
            onChange={(checked) =>
              updateEstimateToggle("structuralDrawingsOnly", checked)
            }
          />
          <Checkbox
            label="Include pay-if-paid language"
            checked={estimate.includePayIfPaid}
            onChange={(checked) =>
              updateEstimateToggle("includePayIfPaid", checked)
            }
          />
          <Checkbox
            label="Include LD clause language"
            checked={estimate.includeLiquidatedDamagesClause}
            onChange={(checked) =>
              updateEstimateToggle("includeLiquidatedDamagesClause", checked)
            }
          />
        </div>
        <label className="space-y-2 text-sm font-medium text-concrete-900 lg:col-span-2">
          <span>Notes / custom qualifications</span>
          <textarea
            className="min-h-24 w-full rounded-md border border-concrete-100 px-3 py-2 text-sm outline-none focus:border-durata-green"
            value={estimate.customQualifications}
            onChange={(event) =>
              updateEstimateField("customQualifications", event.target.value)
            }
          />
        </label>
        <label className="space-y-2 text-sm font-medium text-concrete-900 lg:col-span-2">
          <span>Project-specific term notes</span>
          <textarea
            className="min-h-24 w-full rounded-md border border-concrete-100 px-3 py-2 text-sm outline-none focus:border-durata-green"
            value={estimate.projectSpecificTermNotes}
            onChange={(event) =>
              updateEstimateField("projectSpecificTermNotes", event.target.value)
            }
          />
        </label>
      </section>

      <ProjectPumpPanel
        mode={estimate.pumpPricingMode}
        projectPourCount={estimate.projectPourCount}
        pumpInputs={estimate.projectPumpTruckInputs}
        onModeChange={updatePumpPricingMode}
        onPumpChange={updateProjectPump}
      />

      <RateTableEditor rates={rates} onChange={updateRate} />

      <section className="grid gap-4 lg:grid-cols-4">
        <SummaryCard label="Total cost" value={money(estimateTotals.totalCost)} />
        <SummaryCard label="Sell price" value={money(estimateTotals.sellPrice)} strong />
        <SummaryCard label="Gross margin" value={`${estimateTotals.grossMarginPercent.toFixed(2)}%`} />
        <SummaryCard
          label={`Price per SF${
            estimateTotals.pricePerSfSource === "slab"
              ? " (slab SF)"
              : estimateTotals.pricePerSfSource === "project"
                ? " (project SF)"
                : ""
          }`}
          value={estimateTotals.pricePerSf === null ? "N/A" : money(estimateTotals.pricePerSf)}
        />
      </section>

      <section className="rounded-lg border border-concrete-100 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold text-concrete-900">
              Bid Strategy Margin Guidance
            </h2>
            <p className="mt-1 text-sm text-concrete-500">
              Guidance only. Final margin depends on competition, scope clarity,
              schedule risk, and market conditions.
            </p>
          </div>
          <button
            className="rounded-md bg-durata-green px-4 py-2 text-sm font-semibold text-white hover:bg-concrete-900"
            type="button"
            onClick={applyMidpointMargin}
          >
            Apply Midpoint Margin
          </button>
          <button
            className="rounded-md border border-durata-green px-4 py-2 text-sm font-semibold text-durata-green hover:bg-green-50"
            type="button"
            onClick={applyRiskAdjustedMargin}
          >
            Apply Risk-Adjusted Margin
          </button>
          <button
            className="rounded-md border border-concrete-100 px-4 py-2 text-sm font-semibold text-concrete-900 hover:bg-concrete-50"
            type="button"
            onClick={applyRiskAdjustedMargin}
          >
            Set Estimate to Target Bid
          </button>
        </div>
        <div className="mt-4 grid gap-3 md:grid-cols-4">
          <label className="space-y-2 text-sm font-medium text-concrete-900">
            <span>Bid Type</span>
            <select
              className="h-11 w-full rounded-md border border-concrete-100 px-3 text-sm font-semibold text-concrete-900 outline-none focus:border-durata-green"
              value={bidType}
              onChange={(event) => setBidType(event.target.value as BidType)}
            >
              {Object.keys(bidMarginGuidance).map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-2 text-sm font-medium text-concrete-900">
            <span>Bid Competitiveness</span>
            <select
              className="h-11 w-full rounded-md border border-concrete-100 px-3 text-sm font-semibold text-concrete-900 outline-none focus:border-durata-green"
              value={bidCompetitiveness}
              onChange={(event) =>
                setBidCompetitiveness(event.target.value as BidCompetitiveness)
              }
            >
              {Object.keys(bidCompetitivenessAdjustments).map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>
          <SummaryCard
            label="Current gross margin"
            value={`${estimateTotals.grossMarginPercent.toFixed(2)}%`}
          />
          <SummaryCard
            label={
              hasHistoricalMarginGuidance
                ? "Based on your past jobs"
                : "Base recommended range"
            }
            value={
              hasHistoricalMarginGuidance
                ? `${effectiveBidGuidance.min.toFixed(
                    1,
                  )}% to ${effectiveBidGuidance.max.toFixed(1)}%`
                : `${selectedBidGuidance.min}% to ${selectedBidGuidance.max}%`
            }
          />
          <SummaryCard
            label={
              hasHistoricalMarginGuidance
                ? "Your average"
                : "Adjusted recommended range"
            }
            value={
              hasHistoricalMarginGuidance
                ? `${effectiveBidGuidance.midpoint.toFixed(1)}%`
                : `${riskAdjustedBidGuidance.min}% to ${riskAdjustedBidGuidance.max}%`
            }
          />
          <SummaryCard
            label={
              hasHistoricalMarginGuidance
                ? "Static risk midpoint"
                : "Risk-adjusted midpoint"
            }
            value={`${riskAdjustedBidGuidance.midpoint}%`}
          />
          <SummaryCard
            label="Base midpoint"
            value={`${selectedBidGuidance.midpoint}%`}
          />
          {historicalBidPerformance.count > 0 && !hasEnoughHistoricalRecords ? (
            <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm font-semibold text-amber-800 md:col-span-4">
              Limited historical data. Using starter Durata margin ranges.
            </div>
          ) : null}
        </div>
        <div className="mt-4 rounded-md border border-concrete-100 bg-concrete-50 p-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-concrete-900">
                {hasEnoughHistoricalRecords
                  ? "Historical Performance Based on Your Jobs"
                  : "Reference Records"}
              </p>
              <p className="mt-1 text-xs font-medium text-concrete-600">
                {historicalBidPerformance.count > 0
                  ? `${bidType}: ${historicalBidPerformance.count} ${
                      historicalBidPerformance.count === 1 ? "job" : "jobs"
                    }`
                  : "No historical data yet"}
              </p>
            </div>
            {historicalMarginComparison ? (
              <p
                className={`rounded-full px-3 py-1 text-xs font-semibold ${
                  historicalMarginComparison.startsWith("Above")
                    ? "bg-emerald-100 text-emerald-800"
                    : historicalMarginComparison.startsWith("Below")
                      ? "bg-amber-100 text-amber-800"
                      : "bg-concrete-100 text-concrete-700"
                }`}
              >
                {historicalMarginComparison}
              </p>
            ) : null}
          </div>
          <div className="mt-3 grid gap-3 md:grid-cols-4">
            <div className="rounded-md bg-white p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-concrete-500">
                Avg Margin
              </p>
              <p className="mt-1 text-lg font-semibold text-concrete-900">
                {historicalBidPerformance.avgMargin === null
                  ? "N/A"
                  : `${historicalBidPerformance.avgMargin.toFixed(1)}%`}
              </p>
            </div>
            <div className="rounded-md bg-white p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-concrete-500">
                Range
              </p>
              <p className="mt-1 text-lg font-semibold text-concrete-900">
                {historicalBidPerformance.minMargin === null ||
                historicalBidPerformance.maxMargin === null
                  ? "N/A"
                  : `${historicalBidPerformance.minMargin.toFixed(
                      1,
                    )}% – ${historicalBidPerformance.maxMargin.toFixed(1)}%`}
              </p>
            </div>
            <div className="rounded-md bg-white p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-concrete-500">
                Avg $/SF
              </p>
              <p className="mt-1 text-lg font-semibold text-concrete-900">
                {historicalBidPerformance.avgPricePerSf === null
                  ? "N/A"
                  : money(historicalBidPerformance.avgPricePerSf)}
              </p>
            </div>
            <div className="rounded-md bg-white p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-concrete-500">
                Avg $/CY
              </p>
              <p className="mt-1 text-lg font-semibold text-concrete-900">
                {historicalBidPerformance.avgPricePerCy === null
                  ? "N/A"
                  : money(historicalBidPerformance.avgPricePerCy)}
              </p>
            </div>
          </div>
          <p className="mt-2 text-xs text-concrete-500">
            Advisory only. Historical records adjust recommendation ranges for
            comparison and do not change estimate pricing.
          </p>
        </div>
        {activeRiskMarginAdjustments.length > 0 ? (
          <div className="mt-4 rounded-md border border-durata-green/20 bg-green-50 p-3 text-sm text-concrete-700">
            <p className="font-semibold text-concrete-900">
              Adjusted for risk factors
            </p>
            <p className="mt-1">
              Total advisory adjustment: +{totalRiskMarginAdjustment.toFixed(1)}%
            </p>
            <ul className="mt-2 flex flex-wrap gap-2">
              {activeRiskMarginAdjustments.map((adjustment) => (
                <li
                  key={adjustment.label}
                  className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-concrete-700"
                >
                  {adjustment.label} +{adjustment.adjustment}%
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <div className="mt-4 rounded-md border border-concrete-100 bg-concrete-50 p-3">
          <p className="text-sm font-semibold text-concrete-900">
            Recommended Bid Range
          </p>
          <div className="mt-3 grid gap-3 md:grid-cols-3">
            <div className="rounded-md bg-white p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-concrete-500">
                Low
              </p>
              <p className="mt-1 text-lg font-semibold text-concrete-900">
                {money(recommendedBidRange.low)}
              </p>
              <p className="mt-1 text-xs text-concrete-500">
                Low = aggressive / higher risk of loss
              </p>
            </div>
            <div className="rounded-md bg-white p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-concrete-500">
                Target
              </p>
              <p className="mt-1 text-lg font-semibold text-concrete-900">
                {money(recommendedBidRange.target)}
              </p>
              <p className="mt-1 text-xs text-concrete-500">
                Target = balanced / expected outcome
              </p>
            </div>
            <div className="rounded-md bg-white p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-concrete-500">
                High
              </p>
              <p className="mt-1 text-lg font-semibold text-concrete-900">
                {money(recommendedBidRange.high)}
              </p>
              <p className="mt-1 text-xs text-concrete-500">
                High = safer / may reduce win probability
              </p>
            </div>
          </div>
        </div>
        <div className="mt-4 rounded-md border border-durata-green/20 bg-green-50 p-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-concrete-900">
                Adjusted Bid Range (with competitiveness)
              </p>
              <p className="mt-1 text-xs font-medium text-concrete-600">
                {bidCompetitiveness}: {competitivenessAdjustment.label}
              </p>
            </div>
            <p className="max-w-xl text-xs text-concrete-600">
              Competitiveness adjustment reflects bidding strategy, not cost
              changes.
            </p>
          </div>
          <div className="mt-3 grid gap-3 md:grid-cols-3">
            <div className="rounded-md bg-white p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-concrete-500">
                Low
              </p>
              <p className="mt-1 text-lg font-semibold text-concrete-900">
                {money(competitivenessAdjustedBidRange.low)}
              </p>
            </div>
            <div className="rounded-md bg-white p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-concrete-500">
                Target
              </p>
              <p className="mt-1 text-lg font-semibold text-concrete-900">
                {money(competitivenessAdjustedBidRange.target)}
              </p>
            </div>
            <div className="rounded-md bg-white p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-concrete-500">
                High
              </p>
              <p className="mt-1 text-lg font-semibold text-concrete-900">
                {money(competitivenessAdjustedBidRange.high)}
              </p>
            </div>
          </div>
        </div>
        {bidMarginMessage ? (
          <div className="mt-4 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
            <p className="font-semibold">{bidMarginMessage}</p>
            {estimateTotals.grossMarginPercent > riskAdjustedBidGuidance.max ? (
              <div className="mt-2 space-y-2">
                <p className="font-semibold">
                  Margin appears high due to:{" "}
                  {topBidCostDrivers.length > 0
                    ? topBidCostDrivers.map((driver) => driver.label).join(", ")
                    : "pricing above the selected bid type range"}
                </p>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
                  {bidCostDrivers.map((driver) => (
                    <div
                      key={driver.label}
                      className={`rounded-md border p-2 ${
                        driver.flagged
                          ? "border-amber-300 bg-white"
                          : "border-amber-100 bg-amber-50"
                      }`}
                    >
                      <p className="text-xs font-semibold">{driver.label}</p>
                      <p className="mt-1 font-semibold">
                        {driver.percent.toFixed(1)}%
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
            {estimateTotals.grossMarginPercent < riskAdjustedBidGuidance.min ? (
              <p className="mt-2 font-medium">
                Suggested checks: confirm missing scope, verify labor rates, and
                make sure accessories and pump costs are carried.
              </p>
            ) : null}
          </div>
        ) : null}
      </section>

      <section className="grid gap-4 lg:grid-cols-3">
        <div className="rounded-lg border border-concrete-100 bg-white p-5 shadow-sm lg:col-span-2">
          <h2 className="text-xl font-semibold text-concrete-900">
            Estimate Summary
          </h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <MiniTotal label="Concrete material" value={estimateTotals.concreteMaterial} />
            <MiniTotal label="Rebar material" value={estimateTotals.rebarMaterial} />
            <MiniTotal label="Accessories" value={estimateTotals.accessories} />
            <MiniTotal label="Subgrade/base" value={estimateTotals.subgradeBase} />
            <MiniTotal label="Labor" value={estimateTotals.labor} />
            <MiniTotal label="Equipment" value={estimateTotals.equipment} />
            <MiniTotal label="Pump trucks" value={estimateTotals.pumpTrucks} />
            <MiniTotal label="Subcontractor" value={estimateTotals.subcontractor} />
            <MiniTotal label="Tax" value={estimateTotals.tax} />
            <MiniTotal label="Overhead" value={estimateTotals.overhead} />
            <MiniTotal label="Profit" value={estimateTotals.profit} />
            <MiniTotal label="Gross profit" value={estimateTotals.grossProfit} />
          </div>
          {estimateGuardrails.length > 0 ? (
            <div className="mt-4 rounded-md border border-amber-200 bg-amber-50 p-3">
              <p className="text-sm font-semibold text-amber-900">
                Estimate guardrails
              </p>
              <ul className="mt-2 space-y-1 text-sm font-medium text-amber-800">
                {estimateGuardrails.map((warning) => (
                  <li key={warning.id}>{warning.message}</li>
                ))}
              </ul>
            </div>
          ) : null}
          <div className="mt-4 rounded-md border border-concrete-100 bg-concrete-50 p-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-concrete-900">
                  Project Review / QA
                </p>
                <p className="mt-1 text-xs text-concrete-500">
                  Advisory checklist before proposal review.
                </p>
              </div>
              <span
                className={`rounded-full px-3 py-1 text-xs font-semibold ${
                  projectQaSummary.status === "Ready"
                    ? "bg-emerald-100 text-emerald-800"
                    : projectQaSummary.status === "Needs Review"
                      ? "bg-amber-100 text-amber-800"
                      : "bg-red-100 text-red-800"
                }`}
              >
                {projectQaSummary.status}
              </span>
            </div>
            <div className="mt-3 grid gap-3 md:grid-cols-3">
              <div className="rounded-md bg-white p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-concrete-500">
                  Missing core costs
                </p>
                {projectQaSummary.missingCoreCosts.length > 0 ? (
                  <ul className="mt-2 space-y-1 text-sm font-medium text-amber-800">
                    {projectQaSummary.missingCoreCosts.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-sm font-medium text-emerald-700">
                    No core cost gaps flagged
                  </p>
                )}
              </div>
              <div className="rounded-md bg-white p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-concrete-500">
                  Risk items checked
                </p>
                {projectQaSummary.checkedRiskItems.length > 0 ? (
                  <ul className="mt-2 space-y-1 text-sm font-medium text-amber-800">
                    {projectQaSummary.checkedRiskItems.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-sm font-medium text-emerald-700">
                    No major risk items checked
                  </p>
                )}
              </div>
              <div className="rounded-md bg-white p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-concrete-500">
                  Proposal reminders
                </p>
                <ul className="mt-2 space-y-1 text-sm font-medium text-concrete-700">
                  {projectQaSummary.proposalReminders.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </div>

        <RiskChecklist
          flags={estimate.riskFlags}
          onChange={updateRiskFlag}
        />
      </section>

      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-xl font-semibold text-concrete-900">
            Assemblies
          </h2>
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex h-11 items-center gap-2 rounded-md border border-concrete-100 px-3 text-sm font-semibold text-concrete-900">
              <input
                checked={unlockAllImportedQuantities}
                className="h-4 w-4 accent-durata-green"
                type="checkbox"
                onChange={(event) =>
                  setUnlockAllImportedQuantities(event.target.checked)
                }
              />
              Unlock all imported quantities
            </label>
            <label className="space-y-2 text-sm font-medium text-concrete-900">
              <span>Assembly template</span>
              <select
                className="h-11 min-w-56 rounded-md border border-concrete-100 bg-white px-3 text-sm font-semibold text-concrete-900 outline-none focus:border-durata-green"
                value={selectedTemplateId}
                onChange={(event) => setSelectedTemplateId(event.target.value)}
              >
                {assemblyTemplates.map((template) => (
                  <option key={template.id} value={template.id}>
                    {template.name}
                  </option>
                ))}
              </select>
            </label>
            <button
              className="h-11 rounded-md bg-durata-green px-4 text-sm font-semibold text-white hover:bg-concrete-900"
              type="button"
              onClick={addAssembly}
            >
              Add assembly
            </button>
          </div>
        </div>

        {assembliesWithTotals.map((assembly, index) => (
          <article
            key={assembly.id}
            className={`rounded-lg border p-5 shadow-sm ${
              assemblyGuardrails[assembly.id]?.length
                ? "border-amber-200 bg-amber-50"
                : "border-concrete-100 bg-white"
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold uppercase tracking-wide text-concrete-500">
                  Assembly {index + 1}
                  {isImportedTakeoffAssembly(assembly) ? (
                    <span className="ml-2 rounded-full bg-durata-green/10 px-2 py-1 text-xs font-semibold normal-case tracking-normal text-durata-green">
                      Imported
                    </span>
                  ) : null}
                </p>
                {isImportedTakeoffAssembly(assembly) ? (
                  <div className="mt-1 flex flex-wrap items-center gap-3">
                    <p className="text-sm font-semibold text-concrete-600">
                      Quantities imported from takeoff
                    </p>
                    <label className="flex items-center gap-2 text-sm font-semibold text-concrete-700">
                      <input
                        checked={Boolean(unlockedImportedAssemblies[assembly.id])}
                        className="h-4 w-4 accent-durata-green"
                        disabled={unlockAllImportedQuantities}
                        type="checkbox"
                        onChange={(event) =>
                          setUnlockedImportedAssemblies((current) => ({
                            ...current,
                            [assembly.id]: event.target.checked,
                          }))
                        }
                      />
                      Unlock quantities
                    </label>
                  </div>
                ) : null}
                <div className="mt-3 grid gap-3 lg:grid-cols-2">
                  <label className="space-y-2 text-sm font-medium text-concrete-900">
                    <span>Assembly type</span>
                    <select
                      className="h-11 w-full rounded-md border border-concrete-100 px-3 text-sm font-semibold text-concrete-900 outline-none focus:border-durata-green"
                      value={assembly.templateId}
                      onChange={(event) =>
                        updateAssembly(assembly.id, (current) => {
                          const template =
                            assemblyTemplates.find(
                              (item) => item.id === event.target.value,
                            ) ?? assemblyTemplates[0];

                          return applyTemplateToAssembly(current, template, rates);
                        })
                      }
                    >
                      {assemblyTemplates.map((template) => (
                        <option key={template.id} value={template.id}>
                          {template.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="space-y-2 text-sm font-medium text-concrete-900">
                    <span>Pricing mode</span>
                    <select
                      className="h-11 w-full rounded-md border border-concrete-100 px-3 text-sm font-semibold text-concrete-900 outline-none focus:border-durata-green"
                      value={assembly.pricingMode}
                      onChange={(event) =>
                        updateAssembly(assembly.id, (current) => ({
                          ...current,
                          pricingMode: event.target.value as PricingMode,
                        }))
                      }
                    >
                      {pricingModes.map((mode) => (
                        <option key={mode.value} value={mode.value}>
                          {mode.label}
                        </option>
                      ))}
                    </select>
                    <p className="text-xs font-normal text-concrete-500">
                      {pricingModes.find((mode) => mode.value === assembly.pricingMode)?.help}
                    </p>
                  </label>
                </div>
                {assemblyGuardrails[assembly.id]?.length ? (
                  <div className="mt-3 rounded-md border border-amber-200 bg-white/70 p-3">
                    <p className="text-sm font-semibold text-amber-900">
                      Assembly guardrails
                    </p>
                    <ul className="mt-1 space-y-1 text-sm font-medium text-amber-800">
                      {assemblyGuardrails[assembly.id].map((warning) => (
                        <li key={warning.id}>{warning.message}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>

              <div className="text-right">
                <p className="text-sm text-concrete-500">Assembly total</p>
                <p className="text-2xl font-semibold text-concrete-900">
                  {money(assembly.calculatedTotals.totalCost)}
                </p>
                {estimate.assemblies.length > 1 ? (
                  <button
                    className="mt-2 text-sm font-semibold text-red-700"
                    type="button"
                    onClick={() => removeAssembly(assembly.id)}
                  >
                    Remove
                  </button>
                ) : null}
              </div>
            </div>

            <div className="mt-5 grid gap-5 xl:grid-cols-2">
              <InputPanel title="Quantity Inputs">
                {assembly.typicalQuantityFields.map((field) => (
                  <NumberInput
                    key={field}
                    label={quantityFieldLabels[field]}
                    imported={isImportedQuantityLocked(assembly, field)}
                    readOnly={isImportedQuantityLocked(assembly, field)}
                    value={assembly.quantityInputs[field]}
                    onChange={(value) =>
                      updateQuantityInput(assembly.id, field, value)
                    }
                  />
                ))}
                <NumberInput
                  label="Number of pours"
                  value={assembly.pourCount}
                  onChange={(value) =>
                    updateAssembly(assembly.id, (current) => ({
                      ...current,
                      pourCount: numberValue(value),
                    }))
                  }
                />
              </InputPanel>

              <InputPanel title="Unit Costs">
                <NumberInput
                  label="$/CY concrete"
                  value={assembly.unitCosts.concretePerCy}
                  disabled={assembly.pricingMode === "subcontractedTurnkey"}
                  onChange={(value) =>
                    updateAssembly(assembly.id, (current) => ({
                      ...current,
                      unitCosts: {
                        ...current.unitCosts,
                        concretePerCy: numberValue(value),
                      },
                    }))
                  }
                />
                <NumberInput
                  label="$/ton rebar"
                  value={assembly.unitCosts.rebarPerTon}
                  disabled={assembly.pricingMode === "subcontractedTurnkey"}
                  onChange={(value) =>
                    updateAssembly(assembly.id, (current) => ({
                      ...current,
                      unitCosts: {
                        ...current.unitCosts,
                        rebarPerTon: numberValue(value),
                      },
                    }))
                  }
                />
                <NumberInput
                  label="Labor $/HR"
                  value={assembly.unitCosts.laborRatePerHour}
                  disabled={assembly.pricingMode !== "selfPerform"}
                  onChange={(value) =>
                    updateAssembly(assembly.id, (current) => ({
                      ...current,
                      unitCosts: {
                        ...current.unitCosts,
                        laborRatePerHour: numberValue(value),
                      },
                    }))
                  }
                />
                <NumberInput
                  label="Labor HRS/CY"
                  value={assembly.unitCosts.laborHoursPerCy}
                  disabled={assembly.pricingMode !== "selfPerform"}
                  onChange={(value) =>
                    updateAssembly(assembly.id, (current) => ({
                      ...current,
                      unitCosts: {
                        ...current.unitCosts,
                        laborHoursPerCy: numberValue(value),
                      },
                    }))
                  }
                />
                <NumberInput
                  label="Equipment"
                  value={assembly.unitCosts.equipment}
                  disabled={assembly.pricingMode !== "selfPerform"}
                  onChange={(value) =>
                    updateAssembly(assembly.id, (current) => ({
                      ...current,
                      unitCosts: {
                        ...current.unitCosts,
                        equipment: numberValue(value),
                      },
                    }))
                  }
                />
                <NumberInput
                  label={
                    assembly.pricingMode === "subcontractedTurnkey"
                      ? "Turnkey subcontract"
                      : "Sub labor/form/equip"
                  }
                  value={assembly.unitCosts.subcontractor}
                  disabled={assembly.pricingMode === "selfPerform"}
                  onChange={(value) =>
                    updateAssembly(assembly.id, (current) => ({
                      ...current,
                      unitCosts: {
                        ...current.unitCosts,
                        subcontractor: numberValue(value),
                      },
                    }))
                  }
                />
              </InputPanel>
            </div>

            <div className="mt-5 grid gap-5 xl:grid-cols-2">
              <AccessoryInputsPanel assembly={assembly} updateAssembly={updateAssembly} />
              <PumpAndTaxPanel
                assembly={assembly}
                pumpPricingMode={estimate.pumpPricingMode}
                updateAssembly={updateAssembly}
              />
            </div>

            {assembly.templateId === "slab-on-grade" ? (
              <div className="mt-5">
                <SlabOptionsPanel
                  assembly={assembly}
                  updateAssembly={updateAssembly}
                />
              </div>
            ) : null}

            <div className="mt-5 grid gap-3 border-t border-concrete-100 pt-4 lg:grid-cols-2">
              <TagList
                label="Default cost categories"
                values={assembly.defaultCostCategories.map(
                  (category) => costCategoryLabels[category],
                )}
              />
              <TagList label="Common template risk flags" values={assembly.commonRiskFlags} />
            </div>

            <div className="mt-5 grid gap-3 border-t border-concrete-100 pt-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
              <MiniTotal label="Concrete" value={assembly.calculatedTotals.concreteCost} />
              <MiniTotal label="Rebar" value={assembly.calculatedTotals.rebarCost} />
              <MiniTotal label="Accessories" value={assembly.calculatedTotals.accessoriesCost} />
              <MiniTotal label="Labor" value={assembly.calculatedTotals.laborCost} />
              <MiniTotal label="Equipment" value={assembly.calculatedTotals.equipmentCost} />
              <MiniTotal label="Pump" value={assembly.calculatedTotals.pumpTruckCost} />
              <MiniTotal label="Subcontractor" value={assembly.calculatedTotals.subcontractorCost} />
            </div>
          </article>
        ))}
      </section>
    </main>
  );
}

function AccessoryInputsPanel({
  assembly,
  updateAssembly,
}: {
  assembly: Assembly;
  updateAssembly: (assemblyId: string, updater: (assembly: Assembly) => Assembly) => void;
}) {
  const disabled = assembly.pricingMode === "subcontractedTurnkey";

  function updateInput(field: keyof AccessoryInputs, value: string) {
    updateAssembly(assembly.id, (current) => ({
      ...current,
      accessoryInputs: {
        ...current.accessoryInputs,
        [field]: numberValue(value),
      },
    }));
  }

  function updateCost(field: keyof AccessoryUnitCosts, value: string) {
    updateAssembly(assembly.id, (current) => ({
      ...current,
      unitCosts: {
        ...current.unitCosts,
        accessories: {
          ...current.unitCosts.accessories,
          [field]: numberValue(value),
        },
      },
    }));
  }

  return (
    <InputPanel title="Accessories">
      {accessoryInputCostPairs
        .filter((pair) => assembly.typicalAccessoryFields.includes(pair.input))
        .flatMap((pair) => {
          const input = (
            <NumberInput
              key={pair.input}
              label={accessoryFieldLabels[pair.input]}
              value={assembly.accessoryInputs[pair.input]}
              disabled={disabled}
              onChange={(value) => updateInput(pair.input, value)}
            />
          );

          if (!pair.cost) {
            return [input];
          }

          const cost = pair.cost;

          return [
            input,
            <NumberInput
              key={cost}
              label={accessoryCostLabels[cost]}
              value={assembly.unitCosts.accessories[cost]}
              disabled={disabled}
              onChange={(value) => updateCost(cost, value)}
            />,
          ];
        })}
    </InputPanel>
  );
}

function PumpAndTaxPanel({
  assembly,
  pumpPricingMode,
  updateAssembly,
}: {
  assembly: Assembly;
  pumpPricingMode: PumpPricingMode;
  updateAssembly: (assemblyId: string, updater: (assembly: Assembly) => Assembly) => void;
}) {
  const turnkey = assembly.pricingMode === "subcontractedTurnkey";
  const projectPumpMode = pumpPricingMode === "project";

  function updatePump(field: keyof PumpTruckInputs, value: string | boolean) {
    updateAssembly(assembly.id, (current) => ({
      ...current,
      pumpTruckInputs: {
        ...current.pumpTruckInputs,
        [field]: typeof value === "boolean" ? value : numberValue(value),
      },
    }));
  }

  function updateTax(field: keyof TaxToggles, checked: boolean) {
    updateAssembly(assembly.id, (current) => ({
      ...current,
      taxToggles: {
        ...current.taxToggles,
        [field]: checked,
      },
    }));
  }

  return (
    <div className="space-y-5">
      <InputPanel title="Pump Trucks">
        <NumberInput label="Pump mobilizations" value={assembly.pumpTruckInputs.mobilizations} disabled={turnkey || projectPumpMode || assembly.pumpTruckInputs.tiedToPourCount} onChange={(value) => updatePump("mobilizations", value)} />
        <NumberInput label="Cost per pump mob" value={assembly.pumpTruckInputs.costPerMobilization} disabled={turnkey || projectPumpMode} onChange={(value) => updatePump("costPerMobilization", value)} />
        <Checkbox label="Tie pump mobilizations to pour count" checked={assembly.pumpTruckInputs.tiedToPourCount} disabled={turnkey || projectPumpMode} onChange={(checked) => updatePump("tiedToPourCount", checked)} />
        <div className="rounded-md border border-concrete-100 bg-concrete-50 p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-concrete-500">
            Total pump cost
          </p>
          <p className="mt-1 text-lg font-semibold text-concrete-900">
            {money(assembly.calculatedTotals.pumpTruckCost)}
          </p>
        </div>
      </InputPanel>
      {projectPumpMode ? (
        <p className="text-sm text-concrete-500">
          Project-level pump pricing is active, so this assembly pump cost is
          not included in the estimate total.
        </p>
      ) : null}

      <div className="rounded-lg border border-concrete-100 bg-concrete-50 p-4">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-durata-green">
          Sales Tax Toggles
        </h3>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <Checkbox label="Concrete material taxable" checked={assembly.taxToggles.concreteMaterialTaxable} disabled={turnkey} onChange={(checked) => updateTax("concreteMaterialTaxable", checked)} />
          <Checkbox label="Rebar material taxable" checked={assembly.taxToggles.rebarMaterialTaxable} disabled={turnkey} onChange={(checked) => updateTax("rebarMaterialTaxable", checked)} />
          <Checkbox label="Accessories taxable" checked={assembly.taxToggles.accessoriesTaxable} disabled={turnkey} onChange={(checked) => updateTax("accessoriesTaxable", checked)} />
          <Checkbox label="Equipment taxable" checked={assembly.taxToggles.equipmentTaxable} onChange={(checked) => updateTax("equipmentTaxable", checked)} />
          <Checkbox label="Subcontractor taxable" checked={assembly.taxToggles.subcontractorTaxable} onChange={(checked) => updateTax("subcontractorTaxable", checked)} />
        </div>
      </div>
    </div>
  );
}

function SlabOptionsPanel({
  assembly,
  updateAssembly,
}: {
  assembly: Assembly;
  updateAssembly: (assemblyId: string, updater: (assembly: Assembly) => Assembly) => void;
}) {
  function updateSubgrade(
    field: keyof SlabSubgradeInputs,
    value: string | boolean,
  ) {
    updateAssembly(assembly.id, (current) => ({
      ...current,
      slabSubgradeInputs: {
        ...current.slabSubgradeInputs,
        [field]: typeof value === "boolean" ? value : numberValue(value),
      },
    }));
  }

  function updateStoneUnit(value: "CY" | "tons") {
    updateAssembly(assembly.id, (current) => ({
      ...current,
      slabSubgradeInputs: {
        ...current.slabSubgradeInputs,
        stoneBaseUnit: value,
      },
    }));
  }

  function updateAutoFill(
    field: "vaporBarrierSfFromSlabSf" | "weldedWireFabricSfFromSlabSf",
    checked: boolean,
  ) {
    updateAssembly(assembly.id, (current) => ({
      ...current,
      autoFillOptions: {
        ...current.autoFillOptions,
        [field]: checked,
      },
      accessoryInputs: {
        ...current.accessoryInputs,
        vaporBarrierSf:
          field === "vaporBarrierSfFromSlabSf" && checked
            ? current.quantityInputs.squareFeet
            : current.accessoryInputs.vaporBarrierSf,
        weldedWireFabricSf:
          field === "weldedWireFabricSfFromSlabSf" && checked
            ? current.quantityInputs.squareFeet
            : current.accessoryInputs.weldedWireFabricSf,
      },
    }));
  }

  return (
    <div className="rounded-lg border border-concrete-100 bg-concrete-50 p-4">
      <h3 className="text-sm font-semibold uppercase tracking-wide text-durata-green">
        Slab-On-Grade Options
      </h3>
      <div className="mt-3 grid gap-4 xl:grid-cols-3">
        <div className="space-y-3 rounded-md border border-concrete-100 bg-white p-3">
          <Checkbox
            label="Include stone base"
            checked={assembly.slabSubgradeInputs.stoneBaseEnabled}
            onChange={(checked) => updateSubgrade("stoneBaseEnabled", checked)}
          />
          <div className="grid gap-3 sm:grid-cols-3">
            <NumberInput
              label="Stone qty"
              value={assembly.slabSubgradeInputs.stoneBaseQuantity}
              disabled={!assembly.slabSubgradeInputs.stoneBaseEnabled}
              onChange={(value) => updateSubgrade("stoneBaseQuantity", value)}
            />
            <label className="space-y-2 text-sm font-medium text-concrete-900">
              <span>Unit</span>
              <select
                className="h-11 w-full rounded-md border border-concrete-100 px-3 text-sm outline-none focus:border-durata-green disabled:bg-concrete-100"
                disabled={!assembly.slabSubgradeInputs.stoneBaseEnabled}
                value={assembly.slabSubgradeInputs.stoneBaseUnit}
                onChange={(event) => updateStoneUnit(event.target.value as "CY" | "tons")}
              >
                <option value="tons">tons</option>
                <option value="CY">CY</option>
              </select>
            </label>
            <NumberInput
              label="Stone unit cost"
              value={assembly.slabSubgradeInputs.stoneBaseUnitCost}
              disabled={!assembly.slabSubgradeInputs.stoneBaseEnabled}
              onChange={(value) => updateSubgrade("stoneBaseUnitCost", value)}
            />
          </div>
        </div>

        <div className="space-y-3 rounded-md border border-concrete-100 bg-white p-3">
          <Checkbox
            label="Include grading/prep allowance"
            checked={assembly.slabSubgradeInputs.gradingPrepEnabled}
            onChange={(checked) => updateSubgrade("gradingPrepEnabled", checked)}
          />
          <NumberInput
            label="Grading/prep allowance"
            value={assembly.slabSubgradeInputs.gradingPrepAllowance}
            disabled={!assembly.slabSubgradeInputs.gradingPrepEnabled}
            onChange={(value) => updateSubgrade("gradingPrepAllowance", value)}
          />
          <Checkbox
            label="Include compaction/proof roll"
            checked={assembly.slabSubgradeInputs.compactionProofRollEnabled}
            onChange={(checked) =>
              updateSubgrade("compactionProofRollEnabled", checked)
            }
          />
          <NumberInput
            label="Compaction/proof roll allowance"
            value={assembly.slabSubgradeInputs.compactionProofRollAllowance}
            disabled={!assembly.slabSubgradeInputs.compactionProofRollEnabled}
            onChange={(value) =>
              updateSubgrade("compactionProofRollAllowance", value)
            }
          />
        </div>

        <div className="space-y-3 rounded-md border border-concrete-100 bg-white p-3">
          <Checkbox
            label="Auto-fill vapor barrier SF from slab SF"
            checked={assembly.autoFillOptions.vaporBarrierSfFromSlabSf}
            onChange={(checked) =>
              updateAutoFill("vaporBarrierSfFromSlabSf", checked)
            }
          />
          <Checkbox
            label="Auto-fill WWF SF from slab SF"
            checked={assembly.autoFillOptions.weldedWireFabricSfFromSlabSf}
            onChange={(checked) =>
              updateAutoFill("weldedWireFabricSfFromSlabSf", checked)
            }
          />
          <MiniTotal
            label="Subgrade/base"
            value={assembly.calculatedTotals.subgradeBaseCost}
          />
        </div>
      </div>
    </div>
  );
}

function TakeoffImportPanel({
  headers,
  rows,
  columnMap,
  importableCount,
  message,
  onFileSelected,
  onColumnMapChange,
  onAddRows,
}: {
  headers: string[];
  rows: NormalizedTakeoffRow[];
  columnMap: TakeoffColumnMap;
  importableCount: number;
  message: string;
  onFileSelected: (file: File | null) => void;
  onColumnMapChange: (field: TakeoffColumnKey, header: string) => void;
  onAddRows: () => void;
}) {
  const previewRows = rows.slice(0, 10);
  const warningCount = rows.reduce((total, row) => total + row.warnings.length, 0);

  return (
    <section className="rounded-lg border border-concrete-100 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm font-semibold uppercase tracking-wide text-durata-green">
            Takeoff Import
          </p>
          <h2 className="mt-1 text-xl font-semibold text-concrete-900">
            CSV Measurements
          </h2>
          <p className="mt-1 max-w-3xl text-sm text-concrete-500">
            Import a CSV exported from Bluebeam, STACK, PlanSwift, or Excel,
            map the columns, preview warnings, then add valid rows as estimate
            assemblies.
          </p>
        </div>
        <label className="inline-flex h-11 cursor-pointer items-center rounded-md bg-durata-green px-4 text-sm font-semibold text-white hover:bg-concrete-900">
          Upload CSV
          <input
            accept=".csv,text/csv"
            className="sr-only"
            type="file"
            onChange={(event) => {
              onFileSelected(event.target.files?.[0] ?? null);
              event.target.value = "";
            }}
          />
        </label>
      </div>

      {message ? (
        <p className="mt-3 text-sm font-semibold text-concrete-700">{message}</p>
      ) : null}

      {headers.length > 0 ? (
        <div className="mt-5 space-y-5">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {takeoffColumnOptions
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
                      onColumnMapChange(option.key, event.target.value)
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

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-concrete-100 bg-concrete-50 p-3 text-sm">
            <p className="text-concrete-600">
              {rows.length} rows loaded. {importableCount} rows are ready to add.
              {warningCount > 0 ? ` ${warningCount} warnings found.` : ""}
            </p>
            <button
              className="rounded-md bg-concrete-900 px-4 py-2 text-sm font-semibold text-white hover:bg-durata-green disabled:cursor-not-allowed disabled:bg-concrete-300"
              disabled={importableCount === 0}
              type="button"
              onClick={onAddRows}
            >
              Add Imported Rows
            </button>
          </div>

          <div className="overflow-hidden rounded-lg border border-concrete-100">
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
                {previewRows.map((row) => (
                  <tr key={row.id}>
                    <td className="border-b border-concrete-100 p-3 font-medium text-concrete-900">
                      {row.itemName || "Unnamed item"}
                    </td>
                    <td className="border-b border-concrete-100 p-3 text-concrete-600">
                      {row.assemblyType || "Not mapped"}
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
          {rows.length > previewRows.length ? (
            <p className="text-xs text-concrete-500">
              Showing first {previewRows.length} rows for preview.
            </p>
          ) : null}
        </div>
      ) : (
        <div className="mt-5 rounded-lg border border-dashed border-concrete-100 bg-concrete-50 p-4 text-sm text-concrete-500">
          No CSV loaded yet.
        </div>
      )}
    </section>
  );
}

function RiskChecklist({
  flags,
  onChange,
}: {
  flags: RiskFlag[];
  onChange: (flagId: string, field: "checked" | "note", value: boolean | string) => void;
}) {
  const activeCount = flags.filter((flag) => flag.checked).length;

  return (
    <div className="rounded-lg border border-concrete-100 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xl font-semibold text-concrete-900">Risk Checklist</h2>
        <span className="rounded-full bg-concrete-50 px-3 py-1 text-xs font-semibold text-concrete-500">
          {activeCount} flagged
        </span>
      </div>
      <div className="mt-4 space-y-3">
        {flags.map((flag) => (
          <div key={flag.id} className="space-y-2 rounded-md border border-concrete-100 p-3">
            <Checkbox
              label={flag.label}
              checked={flag.checked}
              onChange={(checked) => onChange(flag.id, "checked", checked)}
            />
            {flag.checked ? (
              <input
                className="h-10 w-full rounded-md border border-concrete-100 px-3 text-sm outline-none focus:border-durata-green"
                placeholder="Note or exclusion language"
                value={flag.note}
                onChange={(event) => onChange(flag.id, "note", event.target.value)}
              />
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}

function ProjectPumpPanel({
  mode,
  projectPourCount,
  pumpInputs,
  onModeChange,
  onPumpChange,
}: {
  mode: PumpPricingMode;
  projectPourCount: number;
  pumpInputs: PumpTruckInputs;
  onModeChange: (mode: PumpPricingMode) => void;
  onPumpChange: (field: keyof PumpTruckInputs, value: string | boolean) => void;
}) {
  const mobilizations = pumpInputs.tiedToPourCount
    ? projectPourCount
    : pumpInputs.mobilizations;

  return (
    <section className="rounded-lg border border-concrete-100 bg-white p-5 shadow-sm">
      <div className="grid gap-4 lg:grid-cols-4">
        <label className="space-y-2 text-sm font-medium text-concrete-900">
          <span>Pump truck pricing</span>
          <select
            className="h-11 w-full rounded-md border border-concrete-100 px-3 text-sm font-semibold text-concrete-900 outline-none focus:border-durata-green"
            value={mode}
            onChange={(event) => onModeChange(event.target.value as PumpPricingMode)}
          >
            <option value="project">Project level</option>
            <option value="assembly">Per assembly</option>
          </select>
        </label>
        <NumberInput
          label="Project pump mobilizations"
          value={pumpInputs.mobilizations}
          disabled={mode !== "project" || pumpInputs.tiedToPourCount}
          onChange={(value) => onPumpChange("mobilizations", value)}
        />
        <NumberInput
          label="Cost per pump mob"
          value={pumpInputs.costPerMobilization}
          disabled={mode !== "project"}
          onChange={(value) => onPumpChange("costPerMobilization", value)}
        />
        <div className="rounded-md border border-concrete-100 bg-concrete-50 p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-concrete-500">
            Project pump total
          </p>
          <p className="mt-1 text-lg font-semibold text-concrete-900">
            {mode === "project"
              ? money(mobilizations * pumpInputs.costPerMobilization)
              : "Not counted here"}
          </p>
        </div>
      </div>
      <div className="mt-3">
        <Checkbox
          label="Tie project pump mobilizations to project pour count"
          checked={pumpInputs.tiedToPourCount}
          disabled={mode !== "project"}
          onChange={(checked) => onPumpChange("tiedToPourCount", checked)}
        />
      </div>
      {mode === "project" ? (
        <p className="mt-3 text-sm text-concrete-500">
          Assembly pump inputs are disabled while project-level pump pricing is
          active, which prevents accidental double counting.
        </p>
      ) : null}
    </section>
  );
}

function RateTableEditor({
  rates,
  onChange,
}: {
  rates: DefaultRateTable;
  onChange: (field: keyof DefaultRateTable, value: string) => void;
}) {
  return (
    <section className="rounded-lg border border-concrete-100 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-concrete-900">
            Default Rate Table
          </h2>
          <p className="mt-1 text-sm text-concrete-500">
            These editable defaults are used when you add a new assembly from a
            template.
          </p>
        </div>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {defaultRateLabels.map((rate) => (
          <label
            key={rate.key}
            className="space-y-2 text-sm font-medium text-concrete-900"
          >
            <span>
              {rate.label} <span className="text-concrete-500">{rate.unit}</span>
            </span>
            <input
              className="h-11 w-full rounded-md border border-concrete-100 px-3 text-sm outline-none focus:border-durata-green"
              min="0"
              step="0.01"
              type="number"
              value={rates[rate.key]}
              onChange={(event) => onChange(rate.key, event.target.value)}
            />
          </label>
        ))}
      </div>
    </section>
  );
}

function TagList({ label, values }: { label: string; values: string[] }) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-wide text-concrete-500">
        {label}
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        {values.map((value) => (
          <span
            key={value}
            className="rounded-full bg-concrete-50 px-3 py-1 text-xs font-semibold text-concrete-500"
          >
            {value}
          </span>
        ))}
      </div>
    </div>
  );
}

function InputPanel({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-lg border border-concrete-100 bg-concrete-50 p-4">
      <h3 className="text-sm font-semibold uppercase tracking-wide text-durata-green">
        {title}
      </h3>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">{children}</div>
    </div>
  );
}

function TextInput({
  label,
  value,
  onChange,
  type = "text",
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
}) {
  return (
    <label className="space-y-2 text-sm font-medium text-concrete-900">
      <span>{label}</span>
      <input
        className="h-11 w-full rounded-md border border-concrete-100 px-3 text-sm outline-none focus:border-durata-green"
        type={type}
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
  disabled = false,
  readOnly = false,
  imported = false,
}: {
  label: string;
  value: number;
  onChange: (value: string) => void;
  disabled?: boolean;
  readOnly?: boolean;
  imported?: boolean;
}) {
  return (
    <label className="space-y-2 text-sm font-medium text-concrete-900">
      <span className="flex items-center gap-2">
        {label}
        {imported ? (
          <span className="rounded-full bg-durata-green/10 px-2 py-0.5 text-xs font-semibold text-durata-green">
            Imported
          </span>
        ) : null}
      </span>
      <input
        className="h-11 w-full rounded-md border border-concrete-100 px-3 text-sm outline-none focus:border-durata-green read-only:bg-concrete-50 read-only:text-concrete-600 disabled:bg-concrete-100 disabled:text-concrete-500"
        disabled={disabled}
        min="0"
        readOnly={readOnly}
        step="0.01"
        type="number"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

function Checkbox({
  label,
  checked,
  onChange,
  disabled = false,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className="flex items-center gap-2 text-sm font-medium text-concrete-900">
      <input
        className="h-4 w-4 accent-durata-green"
        checked={checked}
        disabled={disabled}
        type="checkbox"
        onChange={(event) => onChange(event.target.checked)}
      />
      <span>{label}</span>
    </label>
  );
}

function SummaryCard({
  label,
  value,
  strong = false,
}: {
  label: string;
  value: string;
  strong?: boolean;
}) {
  return (
    <div className="rounded-lg border border-concrete-100 bg-white p-4 shadow-sm">
      <p className="text-sm text-concrete-500">{label}</p>
      <p
        className={`mt-1 text-2xl font-semibold ${
          strong ? "text-durata-green" : "text-concrete-900"
        }`}
      >
        {value}
      </p>
    </div>
  );
}

function MiniTotal({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-wide text-concrete-500">
        {label}
      </p>
      <p className="mt-1 text-base font-semibold text-concrete-900">
        {money(value)}
      </p>
    </div>
  );
}
