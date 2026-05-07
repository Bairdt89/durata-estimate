import {
  calculateAccessoryLineCost,
  calculateAssemblyTotals,
  calculateEstimateTotals,
  calculatePumpPlacementLineCost,
  calculateRebarLineCost,
  calculateRebarLineTons,
} from "@/lib/calculations/estimate";
import {
  evaluateAssemblyIntelligence,
  expectedAccessoriesForAssembly,
  reinforcementExpectedForAssembly,
} from "@/lib/estimating/assemblyRules";
import type {
  Assembly,
  AssemblyAccessoryType,
  Estimate,
  QuantityCalcMode,
  QuantityCalculatorModes,
} from "@/types/estimate";

export type EstimatingLogicReviewStatus =
  | "Passed"
  | "Needs Review"
  | "Critical Issue";

export type EstimatingLogicReviewCategory =
  | "Formula correctness"
  | "Unit consistency"
  | "Cost inclusion"
  | "Double-counting"
  | "Missing scope"
  | "Manual overrides"
  | "Waste factors";

export type EstimatingLogicReviewItem = {
  id: string;
  category: EstimatingLogicReviewCategory;
  severity: "critical" | "warning" | "suggestion" | "passed";
  message: string;
  assemblyId?: string;
  assemblyName?: string;
  evidence?: string;
  suggestedAction?: string;
};

export type EstimatingLogicReviewAiContext = {
  readonlyMode: true;
  estimateSnapshot: {
    projectName: string;
    pricingRegion: string;
    assemblyCount: number;
    totals: ReturnType<typeof calculateEstimateTotals>;
  };
  assemblies: Array<{
    id: string;
    name: string;
    templateId: string;
    pricingMode: string;
    quantities: Assembly["quantityInputs"];
    unitCosts: Assembly["unitCosts"];
    totals: ReturnType<typeof calculateAssemblyTotals>;
    ruleWarnings: ReturnType<typeof evaluateAssemblyIntelligence>["warnings"];
    manualOverrides: string[];
  }>;
  formulasReviewed: string[];
};

export type EstimatingLogicReviewReport = {
  status: EstimatingLogicReviewStatus;
  criticalIssues: EstimatingLogicReviewItem[];
  warnings: EstimatingLogicReviewItem[];
  suggestions: EstimatingLogicReviewItem[];
  passedChecks: EstimatingLogicReviewItem[];
  aiContext: EstimatingLogicReviewAiContext;
};

const FORMULA_TOLERANCE = 0.1;

export function createEstimatingLogicReview(
  estimate: Estimate,
): EstimatingLogicReviewReport {
  const items: EstimatingLogicReviewItem[] = [];
  const estimateTotals = calculateEstimateTotals(estimate);

  for (const assembly of estimate.assemblies) {
    reviewAssemblyFormulas(assembly, items);
    reviewUnitConsistency(assembly, items);
    reviewCostInclusion(assembly, items);
    reviewDoubleCounting(assembly, items);
    reviewMissingScope(assembly, items, estimate);
    reviewManualOverrides(assembly, items);
    reviewWasteFactors(assembly, items);
  }

  if (estimate.assemblies.length === 0) {
    items.push({
      id: "no-assemblies-review",
      category: "Missing scope",
      severity: "warning",
      message: "No assemblies have been added for review.",
      suggestedAction: "Add assemblies before relying on estimating logic review.",
    });
  }

  if (estimateTotals.totalCost > 0) {
    items.push({
      id: "estimate-total-cost-present",
      category: "Cost inclusion",
      severity: "passed",
      message: "Estimate has a non-zero total cost.",
      evidence: money(estimateTotals.totalCost),
    });
  }

  const criticalIssues = items.filter((item) => item.severity === "critical");
  const warnings = items.filter((item) => item.severity === "warning");
  const suggestions = items.filter((item) => item.severity === "suggestion");
  const passedChecks = items.filter((item) => item.severity === "passed");
  const status: EstimatingLogicReviewStatus =
    criticalIssues.length > 0
      ? "Critical Issue"
      : warnings.length > 0 || suggestions.length > 0
        ? "Needs Review"
        : "Passed";

  return {
    status,
    criticalIssues,
    warnings,
    suggestions,
    passedChecks,
    aiContext: createAiContext(estimate, estimateTotals),
  };
}

function reviewAssemblyFormulas(
  assembly: Assembly,
  items: EstimatingLogicReviewItem[],
) {
  const formula = expectedConcreteFormula(assembly);

  if (!formula) {
    items.push(passed(assembly, "Formula correctness", "No special geometry formula required for this assembly type."));
    return;
  }

  if (!formula.hasInputs) {
    items.push({
      id: `${assembly.id}-formula-inputs-missing`,
      category: "Formula correctness",
      severity: "suggestion",
      assemblyId: assembly.id,
      assemblyName: assembly.name,
      message: `${formula.label} formula is ready, but geometry inputs are incomplete.`,
      evidence: formula.evidence,
      suggestedAction: "Complete geometry inputs or use manual concrete CY intentionally.",
    });
    return;
  }

  if (assembly.quantityCalculator.modes.concreteCy === "manual") {
    items.push({
      id: `${assembly.id}-manual-concrete-formula-review`,
      category: "Manual overrides",
      severity: "suggestion",
      assemblyId: assembly.id,
      assemblyName: assembly.name,
      message: "Manual concrete CY override used. Verify estimator intent.",
      evidence: `${formula.label}: expected ${formatNumber(formula.finalCy)} CY before manual override comparison.`,
    });
    return;
  }

  const delta = Math.abs(assembly.quantityInputs.concreteCy - formula.finalCy);

  if (delta > FORMULA_TOLERANCE) {
    items.push({
      id: `${assembly.id}-concrete-formula-mismatch`,
      category: "Formula correctness",
      severity: "critical",
      assemblyId: assembly.id,
      assemblyName: assembly.name,
      message: "Concrete CY does not match the expected geometry formula.",
      evidence: `${formula.label}; expected ${formatNumber(formula.finalCy)} CY, current ${formatNumber(assembly.quantityInputs.concreteCy)} CY.`,
      suggestedAction: "Review geometry, waste factor, and manual/auto concrete mode before bidding.",
    });
  } else {
    items.push(
      passed(
        assembly,
        "Formula correctness",
        `${formula.label} verified within ${FORMULA_TOLERANCE} CY.`,
        `Current ${formatNumber(assembly.quantityInputs.concreteCy)} CY; expected ${formatNumber(formula.finalCy)} CY.`,
      ),
    );
  }

  const rebarLineTons = sumRebarLineTons(assembly);
  const rebarLineCost = sumRebarLineCost(assembly);

  if (rebarLineTons > 0 && rebarLineCost > 0) {
    items.push(
      passed(
        assembly,
        "Formula correctness",
        "Rebar pounds-to-tons and $/ton extension are present.",
        `${formatNumber(rebarLineTons)} tons from rebar assembly lines.`,
      ),
    );
  }
}

function reviewUnitConsistency(
  assembly: Assembly,
  items: EstimatingLogicReviewItem[],
) {
  const kind = assemblyKind(assembly);
  const q = assembly.quantityInputs;

  if (kind === "slab" && q.linearFeet > 0 && q.squareFeet <= 0) {
    items.push(warning(assembly, "Unit consistency", "Slab assembly has LF but no SF.", "Verify LF is not being used as slab area."));
  }

  if (kind === "footing" && q.squareFeet > 0 && q.linearFeet <= 0) {
    items.push(warning(assembly, "Unit consistency", "Footing assembly has SF but no LF.", "Footings are typically taken off by LF plus width/depth."));
  }

  if (kind === "wall" && q.linearFeet > 0 && assembly.quantityCalculator.inputs.wallHeightFeet <= 0) {
    items.push(warning(assembly, "Unit consistency", "Wall LF entered without wall height.", "Wall volume and formwork need LF, height, and thickness."));
  }

  const accessoryRolls = (assembly.accessoryLineItems ?? []).filter(
    (line) => line.included && line.unit === "RL" && line.quantityMode === "manual",
  );
  if (accessoryRolls.length > 0) {
    items.push({
      id: `${assembly.id}-rolls-manual-review`,
      category: "Unit consistency",
      severity: "suggestion",
      assemblyId: assembly.id,
      assemblyName: assembly.name,
      message: "Roll-based accessory quantity is manual.",
      evidence: accessoryRolls.map((line) => line.subtype).join(", "),
      suggestedAction: "Verify roll coverage against SF required.",
    });
  }

  items.push(passed(assembly, "Unit consistency", "No unit conflicts found in primary quantity fields."));
}

function reviewCostInclusion(
  assembly: Assembly,
  items: EstimatingLogicReviewItem[],
) {
  const totals = calculateAssemblyTotals(assembly);
  const concreteCy = Math.max(0, assembly.quantityInputs.concreteCy);

  if (concreteCy > 0 && totals.concreteCost <= 0 && assembly.pricingMode !== "subcontractedTurnkey") {
    items.push(critical(assembly, "Cost inclusion", "Concrete volume exists but concrete material cost is zero.", "Verify concrete $/CY and pricing mode."));
  }

  if (reinforcementExpectedForAssembly(assembly) && concreteCy > 0 && totals.rebarCost <= 0) {
    items.push(warning(assembly, "Cost inclusion", "Reinforcement is expected but no rebar cost is carried.", "Add rebar assembly lines or confirm manual rebar is excluded."));
  }

  if (totals.laborCost <= 0 && assembly.pricingMode === "selfPerform" && concreteCy > 0) {
    items.push(warning(assembly, "Cost inclusion", "Self-perform concrete volume has no labor cost.", "Verify labor HRS/CY and labor rate."));
  }

  if (totals.pumpTruckCost <= 0 && concreteCy > 50) {
    items.push(warning(assembly, "Cost inclusion", "Concrete volume is significant but no pump/placement cost is carried.", "Review pump, tailgate, buggy, or no-pump-required decision."));
  }

  if (totals.totalCost > 0) {
    items.push(passed(assembly, "Cost inclusion", "Assembly has non-zero total cost.", money(totals.totalCost)));
  }
}

function reviewDoubleCounting(
  assembly: Assembly,
  items: EstimatingLogicReviewItem[],
) {
  const pumpLegacyCost =
    Math.max(0, assembly.pumpTruckInputs.mobilizations) *
    Math.max(0, assembly.pumpTruckInputs.costPerMobilization);
  const pumpLineCost = (assembly.pumpPlacementLineItems ?? []).reduce(
    (total, line) => total + calculatePumpPlacementLineCost(line),
    0,
  );

  if (pumpLegacyCost > 0 && pumpLineCost > 0) {
    items.push(warning(assembly, "Double-counting", "Pump mobilizations may be carried in two places.", "Review legacy pump inputs and Concrete Placement lines."));
  }

  if (sumRebarLineTons(assembly) > 0 && assembly.quantityInputs.rebarTons > 0) {
    items.push(warning(assembly, "Double-counting", "Rebar has both calculated lines and manual tons entered.", "Confirm whether manual tons are an override or extra scope."));
  }

  const accessoryCost = (assembly.accessoryLineItems ?? []).reduce(
    (total, line) => total + calculateAccessoryLineCost(assembly, line),
    0,
  );
  const legacyAccessoryCost = calculateAssemblyTotals({
    ...assembly,
    accessoryLineItems: [],
  }).accessoriesCost;

  if (accessoryCost > 0 && legacyAccessoryCost > 0) {
    items.push({
      id: `${assembly.id}-accessory-double-entry-review`,
      category: "Double-counting",
      severity: "suggestion",
      assemblyId: assembly.id,
      assemblyName: assembly.name,
      message: "Accessories are carried in both legacy fields and accessory line items.",
      evidence: `Legacy ${money(legacyAccessoryCost)}; line items ${money(accessoryCost)}.`,
      suggestedAction: "Verify these are separate accessory scopes, not duplicates.",
    });
  }

  const equipmentItems =
    (assembly as Assembly & { equipmentLineItems?: Array<{ type: string; quantity: number }> })
      .equipmentLineItems ?? [];
  const duplicateEquipmentTypes = duplicates(
    equipmentItems
      .filter((item) => item.quantity > 0)
      .map((item) => item.type.trim().toLowerCase()),
  );

  if (duplicateEquipmentTypes.length > 0) {
    items.push(warning(assembly, "Double-counting", "Duplicate equipment line types detected.", duplicateEquipmentTypes.join(", ")));
  }
}

function reviewMissingScope(
  assembly: Assembly,
  items: EstimatingLogicReviewItem[],
  estimate: Estimate,
) {
  const intelligence = evaluateAssemblyIntelligence(assembly, {
    projectPumpCovered:
      estimate.projectPumpTruckInputs.mobilizations > 0 ||
      estimate.projectPumpTruckInputs.tiedToPourCount,
    riskFlags: estimate.riskFlags,
  });

  for (const warningItem of intelligence.warnings) {
    const severity =
      warningItem.severity === "critical"
        ? "critical"
        : warningItem.severity === "warning"
          ? "warning"
          : "suggestion";
    items.push({
      id: `${assembly.id}-scope-${warningItem.id}`,
      category: "Missing scope",
      severity,
      assemblyId: assembly.id,
      assemblyName: assembly.name,
      message: warningItem.message,
      suggestedAction: "Estimator must manually confirm scope or update estimate.",
    });
  }

  const expectedAccessories = expectedAccessoriesForAssembly(assembly);
  if (
    expectedAccessories.length > 0 &&
    !expectedAccessories.some((type) => hasIncludedAccessory(assembly, type)) &&
    calculateAssemblyTotals(assembly).accessoriesCost <= 0
  ) {
    items.push(warning(assembly, "Missing scope", "Expected accessories have not been carried or reviewed.", expectedAccessories.join(", ")));
  }
}

function reviewManualOverrides(
  assembly: Assembly,
  items: EstimatingLogicReviewItem[],
) {
  const modes = assembly.quantityCalculator.modes;
  const manualModes = Object.entries(modes).filter(
    ([, mode]) => mode === "manual",
  ) as Array<[keyof QuantityCalculatorModes, QuantityCalcMode]>;

  for (const [field] of manualModes) {
    items.push({
      id: `${assembly.id}-manual-${String(field)}`,
      category: "Manual overrides",
      severity: "suggestion",
      assemblyId: assembly.id,
      assemblyName: assembly.name,
      message: "Manual override used. Verify estimator intent.",
      evidence: String(field),
    });
  }

  for (const line of assembly.accessoryLineItems ?? []) {
    if (line.included && line.quantityMode === "manual") {
      items.push({
        id: `${assembly.id}-manual-accessory-${line.id}`,
        category: "Manual overrides",
        severity: "suggestion",
        assemblyId: assembly.id,
        assemblyName: assembly.name,
        message: "Manual accessory quantity override used. Verify estimator intent.",
        evidence: `${line.type}: ${line.manualQuantity} ${line.unit}`,
      });
    }
  }

  if ((assembly.rebarAssemblyLines ?? []).some((line) => line.included && line.calculationType === "manualTonnage")) {
    items.push({
      id: `${assembly.id}-manual-rebar-tonnage`,
      category: "Manual overrides",
      severity: "suggestion",
      assemblyId: assembly.id,
      assemblyName: assembly.name,
      message: "Manual rebar tonnage override used. Verify estimator intent.",
    });
  }
}

function reviewWasteFactors(
  assembly: Assembly,
  items: EstimatingLogicReviewItem[],
) {
  const wasteFactors = assembly.quantityCalculator.wasteFactors;
  const relevantFields: Array<keyof typeof wasteFactors> = [
    "concreteCy",
    "rebarTons",
    "vaporBarrierSf",
    "weldedWireFabricSf",
    "sawcutLf",
    "expansionJointLf",
    "waterstopLf",
  ];

  for (const field of relevantFields) {
    if (wasteFactors[field] === 0) {
      items.push({
        id: `${assembly.id}-zero-waste-${String(field)}`,
        category: "Waste factors",
        severity: "suggestion",
        assemblyId: assembly.id,
        assemblyName: assembly.name,
        message: "No waste factor applied.",
        evidence: String(field),
        suggestedAction: "Verify zero waste is intentional.",
      });
    }
  }

  const concreteWaste = wasteFactors.concreteCy ?? defaultConcreteWastePercent(assembly);
  if (concreteWaste > 0 && assembly.quantityInputs.concreteCy > 0) {
    items.push(passed(assembly, "Waste factors", "Concrete waste factor reviewed.", `${concreteWaste}%`));
  }
}

function expectedConcreteFormula(assembly: Assembly) {
  const id = assembly.templateId;
  const input = assembly.quantityCalculator.inputs;
  const wastePercent =
    assembly.quantityCalculator.wasteFactors.concreteCy ??
    defaultConcreteWastePercent(assembly);
  const withWaste = (baseCy: number) => round(baseCy * (1 + wastePercent / 100));

  if (id.includes("footing")) {
    const lf = assembly.quantityInputs.linearFeet;
    const width = input.footingWidthInches;
    const depth = input.footingDepthInches;
    const baseCy = round((lf * width * depth) / 144 / 27);
    return {
      label: "Length LF x width inches x depth inches / 144 / 27",
      hasInputs: lf > 0 && width > 0 && depth > 0,
      baseCy,
      finalCy: withWaste(baseCy),
      evidence: `LF ${lf}, width ${width} in, depth ${depth} in, waste ${wastePercent}%.`,
    };
  }

  if (["slab-on-grade", "slab-on-deck", "elevated-slab"].includes(id)) {
    const sf = assembly.quantityInputs.squareFeet;
    const thickness = input.slabThicknessInches;
    const baseCy = round((sf * thickness) / 324);
    return {
      label: "Slab SF x thickness inches / 324",
      hasInputs: sf > 0 && thickness > 0,
      baseCy,
      finalCy: withWaste(baseCy),
      evidence: `SF ${sf}, thickness ${thickness} in, waste ${wastePercent}%.`,
    };
  }

  if (id === "cip-walls") {
    const lf = assembly.quantityInputs.linearFeet;
    const height = input.wallHeightFeet;
    const thickness = input.wallThicknessInches;
    const baseCy = round((lf * height * thickness) / 12 / 27);
    return {
      label: "Wall LF x height FT x thickness inches / 12 / 27",
      hasInputs: lf > 0 && height > 0 && thickness > 0,
      baseCy,
      finalCy: withWaste(baseCy),
      evidence: `LF ${lf}, height ${height} ft, thickness ${thickness} in, waste ${wastePercent}%.`,
    };
  }

  if (id === "columns") {
    const count = input.pierColumnCount;
    const height = input.pierColumnHeightFeet;
    const width = input.pierColumnWidthInches;
    const depth = input.pierColumnDepthInches;
    const baseCy = round((count * height * width * depth) / 144 / 27);
    return {
      label: "Column count x height FT x width inches x depth inches / 144 / 27",
      hasInputs: count > 0 && height > 0 && width > 0 && depth > 0,
      baseCy,
      finalCy: withWaste(baseCy),
      evidence: `Count ${count}, height ${height} ft, width ${width} in, depth ${depth} in.`,
    };
  }

  if (id === "concrete-piers") {
    const count = input.pierColumnCount;
    const height = input.pierColumnHeightFeet;
    const diameter = input.diameterInches;
    const width = input.pierColumnWidthInches;
    const depth = input.pierColumnDepthInches;
    const areaSf =
      diameter > 0
        ? Math.PI * Math.pow(diameter / 24, 2)
        : (width * depth) / 144;
    const baseCy = round((count * areaSf * height) / 27);
    return {
      label: diameter > 0
        ? "Pier count x circular area x height / 27"
        : "Pier count x width inches x depth inches / 144 x height / 27",
      hasInputs: count > 0 && height > 0 && (diameter > 0 || (width > 0 && depth > 0)),
      baseCy,
      finalCy: withWaste(baseCy),
      evidence: `Count ${count}, height ${height} ft.`,
    };
  }

  if (id === "sidewalks") {
    const width = input.sidewalkWidthFeet;
    const length = input.sidewalkLengthFeet;
    const thickness = input.sidewalkThicknessInches;
    const baseCy = round((width * length * thickness) / 12 / 27);
    return {
      label: "Sidewalk width FT x length FT x thickness inches / 12 / 27",
      hasInputs: width > 0 && length > 0 && thickness > 0,
      baseCy,
      finalCy: withWaste(baseCy),
      evidence: `Width ${width} ft, length ${length} ft, thickness ${thickness} in.`,
    };
  }

  if (id === "equipment-pads" || id === "housekeeping-pads") {
    const length = input.equipmentPadLengthFeet;
    const width = input.equipmentPadWidthFeet;
    const thickness = input.equipmentPadThicknessInches;
    const baseCy = round((length * width * thickness) / 12 / 27);
    return {
      label: "Pad length FT x width FT x thickness inches / 12 / 27",
      hasInputs: length > 0 && width > 0 && thickness > 0,
      baseCy,
      finalCy: withWaste(baseCy),
      evidence: `Length ${length} ft, width ${width} ft, thickness ${thickness} in.`,
    };
  }

  if (id === "stairs") {
    const rise = input.stairOverallRiseFeet;
    const run = input.stairOverallRunFeet;
    const width = input.stairTreadWidthFeet;
    const baseCy = round((rise * run * width * 0.5) / 27);
    return {
      label: "Approx stair triangular prism: rise FT x run FT x width FT x 0.5 / 27",
      hasInputs: rise > 0 && run > 0 && width > 0,
      baseCy,
      finalCy: withWaste(baseCy),
      evidence: `Rise ${rise} ft, run ${run} ft, width ${width} ft.`,
    };
  }

  return null;
}

function createAiContext(
  estimate: Estimate,
  totals: ReturnType<typeof calculateEstimateTotals>,
): EstimatingLogicReviewAiContext {
  return {
    readonlyMode: true,
    estimateSnapshot: {
      projectName: estimate.projectName,
      pricingRegion:
        estimate.manualPricingRegionOverride ||
        estimate.detectedPricingRegion ||
        "Not selected",
      assemblyCount: estimate.assemblies.length,
      totals,
    },
    assemblies: estimate.assemblies.map((assembly) => ({
      id: assembly.id,
      name: assembly.name,
      templateId: assembly.templateId,
      pricingMode: assembly.pricingMode,
      quantities: assembly.quantityInputs,
      unitCosts: assembly.unitCosts,
      totals: calculateAssemblyTotals(assembly),
      ruleWarnings: evaluateAssemblyIntelligence(assembly, {
        riskFlags: estimate.riskFlags,
      }).warnings,
      manualOverrides: listManualOverrides(assembly),
    })),
    formulasReviewed: [
      "Footing: LF x width inches x depth inches / 144 / 27",
      "Slab: SF x thickness inches / 324",
      "Wall: LF x height FT x thickness inches / 12 / 27",
      "Column/pier: plan area x height / 27",
      "Stair: approximate triangular prism",
      "Rebar: total pounds / 2000 = tons",
      "Waste: base quantity x (1 + waste %)",
    ],
  };
}

function listManualOverrides(assembly: Assembly) {
  const overrides = Object.entries(assembly.quantityCalculator.modes)
    .filter(([, mode]) => mode === "manual")
    .map(([key]) => key);

  if ((assembly.rebarAssemblyLines ?? []).some((line) => line.included && line.calculationType === "manualTonnage")) {
    overrides.push("rebar manual tonnage");
  }

  if ((assembly.accessoryLineItems ?? []).some((line) => line.included && line.quantityMode === "manual")) {
    overrides.push("manual accessory quantities");
  }

  return overrides;
}

function defaultConcreteWastePercent(assembly: Assembly) {
  if (assembly.templateId === "slab-on-grade") return 3;
  return 5;
}

function assemblyKind(assembly: Assembly) {
  const text = `${assembly.templateId} ${assembly.name}`.toLowerCase();
  if (text.includes("footing")) return "footing";
  if (text.includes("wall")) return "wall";
  if (text.includes("slab") || text.includes("sidewalk") || text.includes("pad")) return "slab";
  if (text.includes("column") || text.includes("pier")) return "vertical";
  return "other";
}

function hasIncludedAccessory(assembly: Assembly, type: AssemblyAccessoryType) {
  return (assembly.accessoryLineItems ?? []).some(
    (line) => line.included && line.type === type,
  );
}

function sumRebarLineTons(assembly: Assembly) {
  return (assembly.rebarAssemblyLines ?? []).reduce(
    (total, line) => total + calculateRebarLineTons(assembly, line),
    0,
  );
}

function sumRebarLineCost(assembly: Assembly) {
  return (assembly.rebarAssemblyLines ?? []).reduce(
    (total, line) => total + calculateRebarLineCost(assembly, line),
    0,
  );
}

function duplicates(values: string[]) {
  const seen = new Set<string>();
  const duplicateValues = new Set<string>();
  for (const value of values) {
    if (seen.has(value)) duplicateValues.add(value);
    seen.add(value);
  }
  return Array.from(duplicateValues);
}

function critical(
  assembly: Assembly,
  category: EstimatingLogicReviewCategory,
  message: string,
  suggestedAction?: string,
): EstimatingLogicReviewItem {
  return {
    id: `${assembly.id}-${slug(message)}`,
    category,
    severity: "critical",
    assemblyId: assembly.id,
    assemblyName: assembly.name,
    message,
    suggestedAction,
  };
}

function warning(
  assembly: Assembly,
  category: EstimatingLogicReviewCategory,
  message: string,
  suggestedAction?: string,
): EstimatingLogicReviewItem {
  return {
    id: `${assembly.id}-${slug(message)}`,
    category,
    severity: "warning",
    assemblyId: assembly.id,
    assemblyName: assembly.name,
    message,
    suggestedAction,
  };
}

function passed(
  assembly: Assembly,
  category: EstimatingLogicReviewCategory,
  message: string,
  evidence?: string,
): EstimatingLogicReviewItem {
  return {
    id: `${assembly.id}-${slug(message)}`,
    category,
    severity: "passed",
    assemblyId: assembly.id,
    assemblyName: assembly.name,
    message,
    evidence,
  };
}

function slug(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}

function round(value: number) {
  return Math.round(value * 100) / 100;
}

function formatNumber(value: number) {
  return value.toLocaleString("en-US", {
    maximumFractionDigits: 2,
    minimumFractionDigits: 0,
  });
}

function money(value: number) {
  return value.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  });
}
