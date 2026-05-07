import {
  calculateAccessoryLineCost,
  calculateAccessoryLineFinalQuantity,
  calculateAssemblyTotals,
  calculateAssemblyFormworkSf,
  calculateFootingStepConcreteCy,
  calculateFootingStepFormworkSf,
  calculateFootingStepLaborHours,
  calculatePumpPlacementLineCost,
  calculateRebarLinePounds,
  calculateRebarLineTons,
  calculateFootingSideFormworkSf,
} from "@/lib/calculations/estimate";
import type {
  Assembly,
  AssemblyAccessoryType,
  PricingMode,
  RiskFlag,
} from "@/types/estimate";

export type RuleAssemblyId =
  | "spread-footings"
  | "continuous-footings"
  | "slab-on-grade"
  | "cip-walls"
  | "slab-on-deck"
  | "elevated-slab";

export type AssemblyRuleWarning = {
  id: string;
  message: string;
  severity: "info" | "warning" | "critical";
  confidence?: number;
  why?: string;
  typicalRange?: string;
};

export type ProductionAssumption = {
  label: string;
  value: string;
};

export type LaborModifierHook = {
  id: string;
  label: string;
  trigger: string;
  defaultAdjustmentPercent: number;
};

export type AssemblyBenchmarkRange = {
  id: string;
  label: string;
  value: number | null;
  unit: string;
  low: number;
  high: number;
  status: "low" | "normal" | "high" | "not-applicable";
  note: string;
};

export type SeniorEstimatorReviewItem = {
  id: string;
  severity: "critical" | "warning" | "info" | "passed";
  message: string;
  confidence: number;
  why: string;
  typicalRange?: string;
};

export type AssemblyQaReviewResult = {
  assemblyId: string;
  assemblyName: string;
  assemblyType: string;
  status: "Passed" | "Needs Review" | "Critical Issue";
  benchmarks: AssemblyBenchmarkRange[];
  reviewItems: SeniorEstimatorReviewItem[];
  comments: string[];
};

export type AssemblyAiReviewObject = {
  assemblyId: string;
  assemblyName: string;
  assemblyType: string;
  geometry: Record<string, number | string>;
  rebar: {
    totalPounds: number;
    totalTons: number;
    lbsPerCy: number | null;
    lines: Array<Record<string, number | string | boolean>>;
  };
  accessories: {
    totalCost: number;
    costPerCy: number | null;
    lines: Array<Record<string, number | string | boolean>>;
  };
  equipment: {
    pumpMobilizations: number;
    pumpCost: number;
    equipmentCost: number;
    placementLines: Array<Record<string, number | string>>;
  };
  laborAssumptions: {
    hoursPerCy: number;
    estimatedHours: number;
    laborCost: number;
    modifierHooks: LaborModifierHook[];
  };
  productionEstimate: ProductionEstimate;
  warnings: AssemblyRuleWarning[];
  benchmarkMetrics: AssemblyBenchmarkRange[];
};

export type ProductionEstimate = {
  crewSize: number;
  primaryProductionRate: number;
  primaryProductionUnit: string;
  productionDays: number;
  pourDurationDays: number;
  setupStripHours: number;
  supervisionHours: number;
  derivedLaborHours: number;
  derivedHoursPerCy: number | null;
  equipmentDurationDays: number;
  scheduleBasis: string[];
  sanityWarnings: AssemblyRuleWarning[];
};

export type AssemblyRuleConfig = {
  id: RuleAssemblyId;
  label: string;
  geometryLogic: string[];
  defaultAccessories: AssemblyAccessoryType[];
  reinforcementAssumptions: string[];
  laborAssumptions: string[];
  productionAssumptions: ProductionAssumption[];
  formworkAssumptions: string[];
  pumpAssumptions: string[];
  placementLogic: string[];
  qaRules: string[];
  warningTriggers: string[];
};

export type AssemblyWorkflowIntelligence = {
  recommendedAccessories: Array<{
    label: string;
    reason: string;
    selected: boolean;
  }>;
  formworkRecommendation: string;
  placementRecommendation: string;
  hiddenBeginnerDetails: string[];
};

export type AssemblyIntelligenceResult = {
  rule: AssemblyRuleConfig | null;
  expectedAccessories: AssemblyAccessoryType[];
  reinforcementExpected: boolean;
  formworkExpected: boolean;
  pumpRecommended: boolean;
  placementReviewRecommended: boolean;
  productionAssumptions: ProductionAssumption[];
  laborModifierHooks: LaborModifierHook[];
  badges: string[];
  qaNotes: string[];
  warnings: AssemblyRuleWarning[];
  calculatedImpacts: {
    formworkSf: number;
    footingStepConcreteCy: number;
    footingStepFormworkSf: number;
    footingStepLaborHours: number;
  };
};

const concreteSlabAccessories: AssemblyAccessoryType[] = [
  "vaporBarrier",
  "wwfWireMesh",
  "sawcutting",
  "jointSystem",
  "curingCompound",
];

export const assemblyRules: Record<RuleAssemblyId, AssemblyRuleConfig> = {
  "spread-footings": {
    id: "spread-footings",
    label: "Spread footings",
    geometryLogic: ["Length LF x width inches x depth inches drives concrete CY."],
    defaultAccessories: ["dowels", "reinforcementAccessory", "formworkAccessory"],
    reinforcementAssumptions: ["Typical footing reinforcing starts around 25-40 lb/CY."],
    laborAssumptions: ["Base footing placement is usually 1.0-1.4 HRS/CY before difficulty modifiers."],
    productionAssumptions: [
      { label: "Footing production", value: "150-300 LF/day" },
      { label: "Rebar production", value: "2-4 tons/day" },
    ],
    formworkAssumptions: ["Earth formed unless size, access, or drawings require forms."],
    pumpAssumptions: ["Pump or direct chute depends on access; multiple pours usually mean multiple mobilizations."],
    placementLogic: ["Review pump mobilizations when pours exceed one."],
    qaRules: ["Require formwork method when footing is larger than a shallow earth-formed run."],
    warningTriggers: ["Depth over 16 inches", "Footing steps", "Multiple pours"],
  },
  "continuous-footings": {
    id: "continuous-footings",
    label: "Continuous footings",
    geometryLogic: ["Length LF, width inches, and depth inches drive concrete CY."],
    defaultAccessories: ["dowels", "reinforcementAccessory", "formworkAccessory", "keyway"],
    reinforcementAssumptions: ["Continuous bars, dowels, and supports are normally reviewed."],
    laborAssumptions: ["Base continuous footing placement is usually 1.0-1.4 HRS/CY."],
    productionAssumptions: [
      { label: "Footing production", value: "200-400 LF/day" },
      { label: "Rebar production", value: "2-4 tons/day" },
    ],
    formworkAssumptions: ["Earth formed where soils allow; formed sides add labor and materials."],
    pumpAssumptions: ["Pump is likely on larger CY or restricted access pours."],
    placementLogic: ["Tie pump review to pour count and access."],
    qaRules: ["Review formwork method, steps, dowels, and pump costs."],
    warningTriggers: ["Depth over 16 inches", "Footing steps", "Multiple pours"],
  },
  "slab-on-grade": {
    id: "slab-on-grade",
    label: "Slab-on-grade",
    geometryLogic: ["Slab SF and thickness drive concrete CY."],
    defaultAccessories: concreteSlabAccessories,
    reinforcementAssumptions: ["WWF, fiber, or rebar should be explicitly selected or excluded."],
    laborAssumptions: ["Base slab placement is usually 0.6-0.9 HRS/CY before thickness/access modifiers."],
    productionAssumptions: [
      { label: "Slab placement", value: "8,000-15,000 SF/day" },
      { label: "Sawcut layout", value: "Review joint spacing before bid" },
    ],
    formworkAssumptions: ["Edge forms and bulkheads should be reviewed; no elevated shoring by default."],
    pumpAssumptions: ["Pump, tailgate, buggy, or telebelt should match access and pour size."],
    placementLogic: ["Recommend vapor barrier, sawcutting, curing, and reinforcement whenever slab SF exists."],
    qaRules: ["No vapor barrier warning applies only to slab assemblies."],
    warningTriggers: ["Thickness over 6 inches", "Rigid insulation", "No sawcut/cure/reinforcement"],
  },
  "cip-walls": {
    id: "cip-walls",
    label: "CIP walls",
    geometryLogic: ["Wall LF, height, and thickness drive concrete CY and two-face formwork SF."],
    defaultAccessories: ["waterstop", "keyway", "chamferStrip", "formworkAccessory"],
    reinforcementAssumptions: ["Vertical and horizontal bars should be reviewed by spacing and mats."],
    laborAssumptions: ["Walls generally start around 2.0+ HRS/CY before height/finish modifiers."],
    productionAssumptions: [
      { label: "Wall forming", value: "600-1,200 SF/day" },
      { label: "Wall placement", value: "40-80 CY/day" },
    ],
    formworkAssumptions: ["Two-face forms, ties, chamfer, bracing, and finish expectations should be reviewed."],
    pumpAssumptions: ["Pump and hose handling are commonly required."],
    placementLogic: ["Waterstop selection should trigger keyway review."],
    qaRules: ["Waterstop/keyway warnings apply only when wall/pit conditions indicate they are expected."],
    warningTriggers: ["Wall height over 10 feet", "Waterstop without keyway", "Architectural finish"],
  },
  "slab-on-deck": {
    id: "slab-on-deck",
    label: "Slab-on-Deck",
    geometryLogic: ["Deck slab SF and thickness drive CY; no vapor barrier by default."],
    defaultAccessories: ["wwfWireMesh", "curingCompound", "jointSystem"],
    reinforcementAssumptions: ["WWF, fiber, or deck reinforcing should be reviewed."],
    laborAssumptions: ["Elevated placement labor should be carried above slab-on-grade productivity."],
    productionAssumptions: [
      { label: "Deck placement", value: "6,000-12,000 SF/day" },
      { label: "Rebar/mesh production", value: "Coordinate with deck access" },
    ],
    formworkAssumptions: ["Do not carry elevated slab formwork/shoring by default; deck support is by others unless included."],
    pumpAssumptions: ["Pump is normally recommended for elevated deck placement."],
    placementLogic: ["Recommend pump and elevated placement review."],
    qaRules: ["No vapor barrier warning on slab-on-deck unless manually selected as scope."],
    warningTriggers: ["No pump/placement decision", "No reinforcement carried"],
  },
  "elevated-slab": {
    id: "elevated-slab",
    label: "Elevated Slab-on-Forms",
    geometryLogic: ["SF and thickness drive CY; formwork and shoring are separate scope drivers."],
    defaultAccessories: ["reinforcementAccessory", "formworkAccessory", "curingCompound"],
    reinforcementAssumptions: ["Reinforcement should be reviewed by deck/slab design and shoring sequence."],
    laborAssumptions: ["Elevated work increases labor difficulty and coordination time."],
    productionAssumptions: [
      { label: "Elevated slab placement", value: "4,000-8,000 SF/day" },
      { label: "Shoring/forming review", value: "Required before bid" },
    ],
    formworkAssumptions: ["Require formwork method and shoring review."],
    pumpAssumptions: ["Pump or crane/placement review is normally required."],
    placementLogic: ["Recommend pump and crane/placement review."],
    qaRules: ["Require shoring/formwork review before bid."],
    warningTriggers: ["No formwork method", "No shoring/equipment carried", "No pump/placement decision"],
  },
};

export function getAssemblyRule(assembly: Assembly) {
  const id = normalizeRuleId(assembly.templateId);
  return id ? assemblyRules[id] : null;
}

export function evaluateAssemblyIntelligence(
  assembly: Assembly,
  options: {
    projectPumpCovered?: boolean;
    riskFlags?: RiskFlag[];
  } = {},
): AssemblyIntelligenceResult {
  const rule = getAssemblyRule(assembly);
  const warnings: AssemblyRuleWarning[] = [];
  const badges: string[] = [pricingModeBadge(assembly.pricingMode)];
  const qaNotes: string[] = [];
  const laborModifierHooks = laborHooksForAssembly(assembly, options.riskFlags ?? []);
  const formworkMethod = formworkMethodForAssembly(assembly);
  const concreteCy = Math.max(0, assembly.quantityInputs.concreteCy);
  const rebarTons = assemblyRebarTonsCarried(assembly);
  const lbsPerCy = concreteCy > 0 ? (rebarTons * 2000) / concreteCy : 0;
  const expectedAccessories = expectedAccessoriesForAssembly(assembly, rule);
  const formworkExpected = isFormworkExpected(assembly);
  const pumpRecommended = isPumpRecommended(assembly);
  const placementReviewRecommended =
    pumpRecommended || assembly.templateId === "elevated-slab";
  const hasPlacementDecision = assemblyHasPlacementDecision(assembly);
  const productionEstimate = createProductionEstimate(assembly);
  const footingStepConcreteCy = calculateFootingStepConcreteCy(assembly);
  const footingStepFormworkSf = calculateFootingStepFormworkSf(assembly);
  const footingStepLaborHours = calculateFootingStepLaborHours(assembly);
  const concreteCyPerPour =
    assembly.pourCount > 0 ? concreteCy / Math.max(1, assembly.pourCount) : concreteCy;

  if (formworkMethod) {
    badges.push(formworkMethod.toUpperCase().replace(/([A-Z])/g, " $1").trim());
  }

  if (lbsPerCy > 60) {
    badges.push("HEAVY REBAR");
  }

  for (const hook of laborModifierHooks) {
    if (/winter/i.test(hook.id)) badges.push("WINTER CONDITIONS");
    if (/davis/i.test(hook.id)) badges.push("DAVIS-BACON");
  }

  if (assembly.pricingMode === "subcontractedLaborOnly") {
    addWarning(warnings, "material-scope-excluded-by-pricing-mode", "Material scope excluded by pricing mode", "warning", 95, "This pricing mode is intended for subcontracted labor/formwork/equipment only, not materials.");
  }

  warnings.push(...productionEstimate.sanityWarnings);

  if (concreteCy > 0 && assembly.pricingMode === "selfPerform") {
    const laborTarget = suggestedLaborHoursPerCy(assembly, {
      formworkMethod,
      lbsPerCy,
      footingStepLaborHours,
    });
    if (assembly.unitCosts.laborHoursPerCy < laborTarget.low) {
      addWarning(
        warnings,
        "labor-production-light-for-assembly",
        "Labor HRS/CY appears light for this assembly setup",
        "warning",
        82,
        laborTarget.why,
        `${laborTarget.low}-${laborTarget.high} HRS/CY suggested for this condition.`,
      );
    }
    if (assembly.unitCosts.laborHoursPerCy > laborTarget.high) {
      addWarning(
        warnings,
        "labor-production-heavy-for-assembly",
        "Labor HRS/CY appears heavy for this assembly setup",
        "info",
        70,
        laborTarget.why,
        `${laborTarget.low}-${laborTarget.high} HRS/CY suggested for this condition.`,
      );
    }

    const currentLaborHours = concreteCy * assembly.unitCosts.laborHoursPerCy;
    if (
      productionEstimate.derivedLaborHours > 0 &&
      currentLaborHours < productionEstimate.derivedLaborHours * 0.75
    ) {
      addWarning(
        warnings,
        "production-labor-compressed",
        "Labor appears compressed versus production-based estimate",
        "warning",
        85,
        "The superintendent-style production model estimates more crew hours than the current HRS/CY input carries.",
        `${productionEstimate.derivedLaborHours.toFixed(1)} production hours estimated.`,
      );
    }
    if (
      productionEstimate.derivedLaborHours > 0 &&
      currentLaborHours > productionEstimate.derivedLaborHours * 1.75
    ) {
      addWarning(
        warnings,
        "production-labor-heavy",
        "Labor appears heavy versus production-based estimate",
        "info",
        70,
        "This may be intentional for phasing, access, finish quality, or crew inefficiency.",
        `${productionEstimate.derivedLaborHours.toFixed(1)} production hours estimated.`,
      );
    }
  }

  if (formworkExpected && !formworkMethod) {
    addWarning(warnings, "formwork-method-missing", "Formwork method not defined", "critical", 90, "This assembly geometry usually requires an explicit forming decision.");
  }

  if (rebarTons > 0 && !hasAccessoryType(assembly, "reinforcementAccessory")) {
    addWarning(
      warnings,
      "rebar-no-reinforcement-accessories",
      "Rebar is carried but no reinforcement accessories are selected",
      "warning",
      85,
      "Tie wire, chairs, bolsters, dobies, baskets, or caps should be selected when they are part of the installed reinforcing scope.",
    );
  }

  if (
    formworkMethod &&
    formworkMethod !== "earthFormed" &&
    !hasAccessoryType(assembly, "formworkAccessory")
  ) {
    addWarning(
      warnings,
      "formed-concrete-no-formwork-accessories",
      "Formed concrete has no formwork accessories selected",
      "warning",
      85,
      "Formed work usually needs release, ties, stakes, lumber, fasteners, or form consumables unless carried elsewhere.",
    );
  }

  const missingExpectedAccessories = expectedAccessories.filter(
    (type) => !hasAccessoryType(assembly, type),
  );
  if (concreteCy > 0 && missingExpectedAccessories.length > 0) {
    addWarning(
      warnings,
      "suggested-accessories-not-selected",
      `Suggested accessories not selected: ${missingExpectedAccessories
        .map(accessoryTypeLabel)
        .join(", ")}`,
      "info",
      70,
      "These items are suggestions only and are not included in cost until the estimator selects or applies them.",
    );
  }

  if (
    concreteCy > 0 &&
    rebarTons > 0 &&
    lbsPerCy < (isWall(assembly) ? 35 : 20)
  ) {
    addWarning(
      warnings,
      "rebar-density-light",
      `Rebar tonnage appears light for this concrete volume (${footingRebarModeLabel(assembly)})`,
      "warning",
      75,
      "Low lb/CY may be correct for lightly reinforced work, but confirm the rebar assembly lines match the drawings.",
      isWall(assembly)
        ? "Typical wall reinforcing often starts around 45 lb/CY."
        : "Typical footing reinforcing often starts around 25 lb/CY.",
    );
  }

  if (isFooting(assembly) && assembly.quantityCalculator.inputs.footingDepthInches > 16) {
    addWarning(warnings, "deep-footing-labor-risk", "Footing depth over 16 inches - review labor, forming, and excavation risk", "warning", 80, "Deep footings usually slow placement and increase forming/excavation exposure.", "Typical footing depth: 8-16 in unless detailed otherwise.");
    qaNotes.push("Deep footing condition increases labor difficulty and excavation risk.");
  }

  if (isFooting(assembly) && footingStepConcreteCy > 0) {
    addWarning(warnings, "footing-steps-detected", "Footing steps detected - concrete, formwork, and labor adjustments should be reviewed", "info", 90, "Steps add stop/start labor, face forming, and coordination beyond straight footing runs.");
    if (footingStepLaborHours <= 0) {
      addWarning(warnings, "footing-steps-no-labor", "Footing steps exist but no added step labor is carried", "warning", 85, "Stepped footings usually require extra layout, forming, and placement time.");
    }
  }

  if (isFooting(assembly) && assembly.pourCount > 1 && !hasPlacementDecision) {
    addWarning(warnings, "multiple-footing-pours-pump-review", "Multiple footing pours - review pump mobilizations", "warning", 85, "Multiple pours often mean multiple setup/mobilization events.");
  }
  if (isFooting(assembly) && assembly.pourCount > pumpMobilizationsCarried(assembly)) {
    addWarning(
      warnings,
      "footing-pours-exceed-pump-mobs",
      "Footing pour count exceeds pump mobilizations",
      "warning",
      85,
      "This may be correct if one setup covers multiple pours, but it should be intentional.",
      "Do not force one pump per pour; confirm pump plan with schedule and access.",
    );
  }
  if (isFooting(assembly) && formworkMethod && formworkMethod !== "earthFormed") {
    if (!hasAccessorySubtype(assembly, "formRelease")) {
      addWarning(warnings, "formed-footing-no-form-release", "Footing is formed but no form release selected", "warning", 85, "Formed concrete normally needs release agent for stripping and cleanup.");
    }
    if (!hasAccessorySubtypeText(assembly, /dobie|bolster|chair|support/i)) {
      addWarning(warnings, "formed-footing-no-rebar-supports", "Formed footing has no rebar supports/chairs/dobies selected", "warning", 80, "Reinforcing needs to be supported at the intended elevation before placement.");
    }
    if (!hasAccessorySubtypeText(assembly, /stake|lumber|consumable|small tools/i)) {
      addWarning(warnings, "formed-footing-no-form-consumables", "Formed footing has no stakes/lumber/form consumables allowance", "warning", 80, "Formed footing work usually carries stakes, lumber, fasteners, layout material, or small-tool consumables.");
    }
    if (assembly.pricingMode === "selfPerform" && assembly.unitCosts.laborHoursPerCy <= 1.25) {
      addWarning(
        warnings,
        "formed-footing-labor-light",
        "Base footing labor appears light for formed side work",
        "warning",
        85,
        "Formed one-side/both-sides footing work should not be treated like earth-formed placement only.",
        "Review separate formwork labor or increase production hours above base 1.25 HRS/CY.",
      );
    }
  }
  if (isFooting(assembly) && lbsPerCy > 90) {
    const rebarMode = footingRebarModeLabel(assembly);
    addWarning(
      warnings,
      "footing-rebar-density-high",
      `Rebar density exceeds typical footing thresholds (${rebarMode})`,
      "warning",
      75,
      `Very heavy footing reinforcing can slow placement and increase labor. Selected mode: ${rebarMode}.`,
      "Typical footing rebar: 25-60 lb/CY; heavy conditions can exceed this.",
    );
  }
  if (assembly.templateId === "continuous-footings" && assembly.quantityInputs.linearFeet > 400 && assembly.pourCount <= 1) {
    addWarning(warnings, "long-footing-one-pour", "Continuous footing LF is high with only one pour", "warning", 70, "Long footing runs may require multiple pours or extended placement duration.", "Review pour breaks above roughly 300-400 LF.");
  }
  if (isFooting(assembly) && concreteCy > 0) {
    if (concreteCyPerPour > 120) {
      addWarning(warnings, "footing-cy-per-pour-high", "Concrete CY per pour appears high", "warning", 70, "Large footing pours can require more crew, pump time, and finishing/strike-off planning.", "Typical footing pour review threshold: 80-120 CY/pour.");
    } else if (concreteCyPerPour > 0 && concreteCyPerPour < 3) {
      addWarning(warnings, "footing-cy-per-pour-low", "Concrete CY per pour appears unusually low", "info", 70, "Small pours can carry minimum load, short-load, or mobilization inefficiency.", "Small-pour review threshold: under 3 CY/pour.");
    }
  }

  if (isSlabOnGrade(assembly) && assembly.quantityInputs.squareFeet > 0) {
    addMissingAccessoryWarnings(assembly, warnings, [
      ["vaporBarrier", "Slab-on-grade exists but no vapor barrier selected or marked excluded"],
      ["sawcutting", "Slab-on-grade exists but no sawcutting/joint system reviewed"],
      ["curingCompound", "Slab-on-grade exists but no curing method carried"],
    ]);
  }
  if (isSlabOnGrade(assembly) && assembly.quantityInputs.squareFeet > 5000 && !hasAccessoryType(assembly, "sawcutting") && !hasAccessoryType(assembly, "jointSystem")) {
    addWarning(warnings, "large-slab-no-sawcut", "Slab exceeds threshold size and no sawcut/joint system is selected", "critical", 90, "Large slabs require jointing review to control cracking.", "Review sawcutting above roughly 2,500-5,000 SF.");
  }
  if (isSlabOnGrade(assembly) && hasAccessoryType(assembly, "vaporBarrier") && !hasAccessorySubtype(assembly, "stegoTape4x180")) {
    addWarning(warnings, "vapor-barrier-no-tape", "Vapor barrier selected but no tape/seam allowance carried", "warning", 80, "Lap seams, penetrations, and repairs usually require tape.");
  }
  if (isSlabOnGrade(assembly) && (hasAccessoryType(assembly, "rigidInsulation") || assembly.accessoryInputs.rigidInsulationSf > 0) && !hasAccessorySubtypeText(assembly, /tape|seal/i)) {
    addWarning(warnings, "insulation-no-tape-seal", "Rigid insulation selected but no tape/seal accessory carried", "info", 65, "Insulation detailing often needs tape, seal, or edge treatment depending on specs.");
  }
  if (isSlabOnGrade(assembly) && assembly.quantityInputs.squareFeet > 5000 && !hasAccessoryType(assembly, "curingCompound")) {
    addWarning(warnings, "large-slab-no-curing", "Large slab has no curing method selected", "warning", 85, "Curing method affects finish quality and specification compliance.");
  }
  if (isSlabOnGrade(assembly) && hasAccessoryType(assembly, "wwfWireMesh") && !hasAccessorySubtypeText(assembly, /bolster|chair|dobie|spacer/i)) {
    addWarning(warnings, "wwf-no-supports", "Slab has WWF but no chairs/bolsters carried", "warning", 80, "Mesh reinforcement needs support to stay at intended elevation.");
  }
  if (isSlabOnGrade(assembly) && hasAccessoryType(assembly, "dowels") && !hasAccessorySubtypeText(assembly, /epoxy|sleeve|basket/i)) {
    addWarning(warnings, "dowels-no-epoxy-sleeves", "Dowels selected but no drill epoxy, sleeves, or baskets carried", "info", 65, "Dowel installation method should be explicit so labor/materials are not missed.");
  }

  if (
    isSlabOnGrade(assembly) &&
    assembly.quantityCalculator.inputs.slabThicknessInches > 6
  ) {
    addWarning(warnings, "thick-slab-productivity", "Slab thickness over 6 inches - review productivity, reinforcement, and fiber", "warning", 80, "Thick slabs place more like structural concrete and often need different crew/productivity assumptions.", "Typical SOG thickness: 4-6 in.");
  }

  if (
    isSlabOnGrade(assembly) &&
    (hasAccessoryType(assembly, "rigidInsulation") ||
      assembly.accessoryInputs.rigidInsulationSf > 0)
  ) {
    qaNotes.push("Rigid insulation selected - review thicker chairs/bolsters and vapor barrier tape.");
  }

  if (isWall(assembly) && assembly.quantityCalculator.inputs.wallHeightFeet > 10) {
    addWarning(warnings, "tall-wall-formwork", "Wall height over 10 feet - review productivity, bracing, and form strength", "warning", 85, "Tall walls increase form pressure, bracing needs, placement difficulty, and safety exposure.", "Review walls over 10 ft high.");
    if (!hasPlacementDecision) {
      addWarning(warnings, "tall-wall-no-pump", "Tall wall has no pump/placement method selected", "warning", 80, "Tall wall placement normally needs pump/hose or other defined placement method.");
    }
    if (assembly.unitCosts.laborHoursPerCy < 2.25 && assembly.pricingMode === "selfPerform") {
      addWarning(warnings, "tall-wall-low-labor", "Wall height exceeds threshold and labor HRS/CY appears low", "warning", 75, "Tall walls usually reduce production and increase form/placement labor.", "Typical wall labor often starts around 2.0+ HRS/CY.");
    }
  }

  if (isWall(assembly) && hasAccessoryType(assembly, "waterstop") && !hasAccessoryType(assembly, "keyway")) {
    addWarning(warnings, "waterstop-keyway-review", "Waterstop selected but no keyway/formwork review is carried", "warning", 80, "Waterstop is usually tied to construction joint detailing and form/keyway setup.");
  }
  if (isWall(assembly) && lbsPerCy > 120) {
    addWarning(warnings, "wall-rebar-congestion", "Wall has rebar congestion risk", "warning", 75, "High lb/CY in walls can slow placement, vibration, and form close-up.", "Review wall reinforcing above roughly 100-120 lb/CY.");
  }

  if (isWall(assembly) && architecturalFinishSelected(assembly)) {
    addWarning(warnings, "architectural-finish-review", "Architectural finish selected - review labor, formwork factor, and patching expectations", "warning", 80, "Architectural finish expectations typically increase form care, patching, and QA time.");
  }

  if (assembly.templateId === "slab-on-deck") {
    if (!hasPlacementDecision) {
      warnings.push({
        id: "slab-on-deck-placement",
        message: "Slab-on-Deck selected - pump/placement method should be reviewed",
        severity: "warning",
        confidence: 85,
        why: "Concrete over metal deck is usually elevated placement and rarely tailgate-only.",
        typicalRange: "Review pump/placement for most slab-on-deck pours.",
      });
    }
    if (!hasAccessorySubtypeText(assembly, /edge|closure|pour stop|stop/i)) {
      addWarning(warnings, "deck-edge-closure-missing", "Slab-on-Deck has no deck edge closure / pour stop allowance carried", "warning", 80, "Deck edges and pour stops are common scope gaps on slab-on-deck work.");
    }
    if (assembly.quantityInputs.squareFeet > 5000 && !hasPlacementDecision) {
      addWarning(warnings, "large-deck-slab-no-pump", "Large slab-on-deck has no pump selected", "warning", 85, "Large elevated pours normally need a defined pumping/placement plan.");
    }
  }

  if (assembly.templateId === "elevated-slab") {
    if (!hasFormworkOrShoringCarried(assembly)) {
      warnings.push({
        id: "elevated-slab-shoring-review",
        message: "Elevated Slab-on-Forms has no reshoring/formwork allowance carried",
        severity: "critical",
        confidence: 90,
        why: "Cast-in-place elevated slabs on forms require support/shoring or subcontracted formwork scope.",
      });
    }
    if (!hasPlacementDecision) {
      warnings.push({
        id: "elevated-slab-placement-review",
        message: "Elevated Slab-on-Forms needs pump or crane/placement review",
        severity: "warning",
        confidence: 85,
        why: "Elevated slab placement usually requires pump, crane bucket, or other defined placement method.",
      });
    }
    if (assembly.quantityCalculator.inputs.slabThicknessInches > 6 && assembly.unitCosts.laborHoursPerCy < 1.5 && assembly.pricingMode === "selfPerform") {
      addWarning(warnings, "elevated-thick-slab-low-labor", "Elevated slab thickness exceeds threshold with low labor hours", "warning", 75, "Thicker elevated slabs generally need more handling and placement labor.", "Review elevated slab labor above 6 in thickness.");
    }
    if (!hasAccessorySubtypeText(assembly, /edge|closure|pour stop|stop/i)) {
      addWarning(warnings, "elevated-edge-form-missing", "Elevated slab has no edge form allowance carried", "warning", 80, "Elevated slabs often need edge forms, pour stops, or closure material.");
    }
  }
  if ((assembly.templateId === "columns" || assembly.templateId === "concrete-piers") && formworkMethod === "formedAllSides" && !hasAccessorySubtype(assembly, "formRelease")) {
    addWarning(warnings, "vertical-formed-no-release", "Formed all sides but no form release selected", "warning", 85, "Column/pier forms normally need release agent.");
  }
  if (assembly.templateId === "columns" && assembly.quantityCalculator.inputs.pierColumnHeightFeet > 12 && !hasPlacementDecision) {
    addWarning(warnings, "tall-column-no-pump", "Tall column has no pump/placement method selected", "warning", 80, "Tall vertical placements generally need a defined placement method.");
  }
  if (assembly.templateId === "concrete-piers") {
    const diameter = assembly.quantityCalculator.inputs.diameterInches;
    const depth = assembly.quantityCalculator.inputs.pierColumnHeightFeet;
    if (diameter >= 30 || depth >= 12) {
      addWarning(warnings, "pier-pressure-risk", "Pier diameter/depth creates high concrete pressure risk", "info", 70, "Large/deep pier placements need review for rate of placement, casing/forms, and vibration.", "Review piers >=30 in diameter or >=12 ft deep.");
    }
  }
  if (assembly.templateId === "sidewalks") {
    if (!hasAccessoryType(assembly, "expansionJoint")) {
      addWarning(warnings, "sidewalk-no-expansion-joints", "Sidewalk has no expansion joints carried", "warning", 80, "Sidewalks usually need expansion/isolation joint review at structures, tie-ins, and intervals.");
    }
    if (!hasAccessoryType(assembly, "sawcutting") && !hasAccessoryType(assembly, "jointSystem")) {
      addWarning(warnings, "sidewalk-no-control-joints", "Sidewalk has no sawcut/control joints carried", "warning", 80, "Sidewalk control joints are commonly required for crack control.");
    }
    if (!hasAccessorySubtypeText(assembly, /broom|finish/i)) {
      addWarning(warnings, "sidewalk-broom-finish-not-specified", "Broom finish not specified for sidewalk", "info", 65, "Exterior sidewalks typically require broom finish or another slip-resistant finish.");
    }
    if (assembly.quantityCalculator.inputs.sidewalkLengthFeet > 0 && assembly.quantityCalculator.inputs.sidewalkWidthFeet >= 4) {
      addWarning(warnings, "sidewalk-ada-ramp-review", "ADA ramp may be required based on sidewalk geometry", "info", 55, "Sidewalk work near entrances/grade changes may require ADA ramp, detectable warning, and slope review.");
    }
  }

  if (
    reinforcementExpectedForAssembly(assembly) &&
    concreteCy > 0 &&
    rebarTons <= 0
  ) {
    addWarning(
      warnings,
      "no-rebar-carried",
      "Concrete volume exists but no rebar carried",
      "warning",
      85,
      isFooting(assembly)
        ? `This footing is currently reviewed as ${footingRebarModeLabel(assembly)}; verify whether reinforcing is intentionally excluded.`
        : "This assembly type typically includes reinforcing unless drawings or scope exclude it.",
    );
  }

  if (pumpRecommended && !options.projectPumpCovered && !hasPlacementDecision) {
    addWarning(warnings, "pump-placement-review", "Pump or placement method should be reviewed for this assembly", "warning", 80, "Concrete volume, elevation, or pour count suggests placement costs could be missed.");
  }

  return {
    rule,
    expectedAccessories,
    reinforcementExpected: reinforcementExpectedForAssembly(assembly),
    formworkExpected,
    pumpRecommended,
    placementReviewRecommended,
    productionAssumptions:
      [
        ...(rule?.productionAssumptions ?? [{ label: "Production", value: "Review by assembly" }]),
        {
          label: "Production model",
          value: `${productionEstimate.crewSize}-person crew, ${productionEstimate.productionDays.toFixed(2)} day(s), ${productionEstimate.derivedLaborHours.toFixed(1)} HRS`,
        },
      ],
    laborModifierHooks,
    badges: Array.from(new Set(badges)),
    qaNotes,
    warnings: dedupeWarnings(warnings),
    calculatedImpacts: {
      formworkSf: calculateExpectedFormworkSf(assembly),
      footingStepConcreteCy,
      footingStepFormworkSf,
      footingStepLaborHours,
    },
  };
}

export function getAssemblyWorkflowIntelligence(
  assembly: Assembly,
): AssemblyWorkflowIntelligence {
  const formworkMethod = formworkMethodForAssembly(assembly);
  const expectedAccessories = expectedAccessoriesForAssembly(assembly);
  const selected = (type: AssemblyAccessoryType) => hasAccessoryType(assembly, type);
  const recommendedAccessories = expectedAccessories.map((type) => ({
    label: accessoryTypeLabel(type),
    reason: accessoryReasonForAssembly(assembly, type),
    selected: selected(type),
  }));
  const hiddenBeginnerDetails: string[] = [];

  if (isFooting(assembly) && formworkMethod === "earthFormed") {
    hiddenBeginnerDetails.push("Side form accessory detail hidden because footing is earth formed.");
  }

  if (!hasAccessoryType(assembly, "vaporBarrier")) {
    hiddenBeginnerDetails.push("Vapor barrier detail hidden until vapor barrier is selected.");
  }

  if (footingRebarModeLabel(assembly) === "longitudinal bars only") {
    hiddenBeginnerDetails.push("Tie/stirrup spacing detail hidden in longitudinal-only footing mode.");
  }

  if (!assemblyHasPlacementDecision(assembly)) {
    hiddenBeginnerDetails.push("Pump detail hidden until placement method is selected.");
  }

  return {
    recommendedAccessories,
    formworkRecommendation: formworkRecommendationForAssembly(assembly),
    placementRecommendation: placementRecommendationForAssembly(assembly),
    hiddenBeginnerDetails,
  };
}

export function getAssemblyBenchmarks(
  assembly: Assembly,
): AssemblyBenchmarkRange[] {
  const totals = calculateAssemblyTotals(assembly);
  const concreteCy = Math.max(0, assembly.quantityInputs.concreteCy);
  const squareFeet = Math.max(0, assembly.quantityInputs.squareFeet);
  const linearFeet = Math.max(0, assembly.quantityInputs.linearFeet);
  const rebarTons = assemblyRebarTonsCarried(assembly);
  const formworkSf = calculateExpectedFormworkSf(assembly);
  const sawcutLf = accessoryQuantityByType(assembly, "sawcutting");
  const laborHours = assembly.unitCosts.laborHoursPerCy * concreteCy;
  const result: AssemblyBenchmarkRange[] = [];

  function add(
    id: string,
    label: string,
    value: number | null,
    unit: string,
    low: number,
    high: number,
    note: string,
  ) {
    const status =
      value === null || !Number.isFinite(value)
        ? "not-applicable"
        : value < low
          ? "low"
          : value > high
            ? "high"
            : "normal";

    result.push({ id, label, value, unit, low, high, status, note });
  }

  if (concreteCy > 0) {
    add(
      "rebar-lbs-cy",
      "Rebar density",
      (rebarTons * 2000) / concreteCy,
      "lb/CY",
      isWall(assembly) ? 45 : 25,
      isWall(assembly) ? 120 : 60,
      isWall(assembly)
        ? "Walls commonly run heavier than flatwork; congestion needs review above the range."
        : "Footing reinforcing typically starts around 25-60 lb/CY.",
    );

    add(
      "labor-hrs-cy",
      "Labor production",
      assembly.unitCosts.laborHoursPerCy,
      "HRS/CY",
      isWall(assembly) ? 2 : isSlabOnGrade(assembly) ? 0.6 : 1,
      isWall(assembly) ? 3.5 : isSlabOnGrade(assembly) ? 1.1 : 1.8,
      "Benchmark is advisory and should be adjusted for access, forming, finish, and schedule.",
    );

    add(
      "cost-cy",
      "Total cost density",
      totals.totalCost > 0 ? totals.totalCost / concreteCy : 0,
      "$/CY",
      isWall(assembly) ? 650 : isSlabOnGrade(assembly) ? 275 : 350,
      isWall(assembly) ? 1800 : isSlabOnGrade(assembly) ? 850 : 1200,
      "Very low or high $/CY usually means scope, production, or pricing needs review.",
    );

    add(
      "accessory-cost-cy",
      "Accessory cost density",
      totals.accessoriesCost / concreteCy,
      "$/CY",
      isSlabOnGrade(assembly) ? 8 : 5,
      isWall(assembly) ? 150 : 90,
      "Accessory $/CY helps catch missing supports, release, cure, joints, waterstop, and consumables.",
    );

    add(
      "equipment-cost-cy",
      "Equipment cost density",
      (totals.equipmentCost + totals.pumpTruckCost) / concreteCy,
      "$/CY",
      assembly.quantityInputs.concreteCy > 50 || assembly.pourCount > 1 ? 15 : 0,
      isWall(assembly) ? 250 : 180,
      "Equipment $/CY should reflect pump, placement equipment, access, and owned-equipment recovery.",
    );
  }

  if (isFooting(assembly) && linearFeet > 0) {
    add(
      "form-sf-lf",
      "Side formwork",
      formworkSf / linearFeet,
      "SF/LF",
      formworkMethodForAssembly(assembly) === "earthFormed" ? 0 : 0.5,
      formworkMethodForAssembly(assembly) === "earthFormed" ? 0.1 : 4,
      "Formwork SF/LF should follow the selected forming method and footing depth.",
    );
  }

  if (isSlabOnGrade(assembly) && squareFeet > 0) {
    add(
      "sawcut-lf-sf",
      "Sawcut density",
      sawcutLf / squareFeet,
      "LF/SF",
      0.15,
      0.25,
      "Typical early/conventional sawcut review range is roughly 1 LF per 4-6 SF.",
    );
    add(
      "labor-hrs-sf",
      "Slab labor density",
      laborHours / squareFeet,
      "HRS/SF",
      0.006,
      0.018,
      "Slab labor per SF varies by finish, access, reinforcement, and pour size.",
    );
  }

  if (isWall(assembly) && concreteCy > 0) {
    add(
      "wall-form-sf-cy",
      "Wall form density",
      formworkSf / concreteCy,
      "SF/CY",
      45,
      120,
      "Wall form SF/CY is a quick check against thickness, height, and two-face form assumptions.",
    );
  }

  if (!isWall(assembly) && formworkSf > 0 && concreteCy > 0) {
    add(
      "formwork-sf-cy",
      "Formwork density",
      formworkSf / concreteCy,
      "SF/CY",
      isFooting(assembly) ? 10 : 5,
      isFooting(assembly) ? 60 : 90,
      "Formwork SF/CY should track selected forming method, slab edge/soffit, or column/pier faces.",
    );
  }

  return result;
}

export function createSeniorEstimatorReview(
  assembly: Assembly,
  options: {
    projectPumpCovered?: boolean;
    riskFlags?: RiskFlag[];
  } = {},
): SeniorEstimatorReviewItem[] {
  const intelligence = evaluateAssemblyIntelligence(assembly, options);
  const benchmarks = getAssemblyBenchmarks(assembly);
  const totals = calculateAssemblyTotals(assembly);
  const concreteCy = Math.max(0, assembly.quantityInputs.concreteCy);
  const reviewItems: SeniorEstimatorReviewItem[] = intelligence.warnings.map(
    (warning) => ({
      id: warning.id,
      severity: warning.severity,
      message: seniorMessage(warning.message),
      confidence: warning.confidence ?? 75,
      why: warning.why ?? "Rule-based concrete estimating review.",
      typicalRange: warning.typicalRange,
    }),
  );

  for (const benchmark of benchmarks) {
    if (benchmark.status === "low") {
      reviewItems.push({
        id: `benchmark-low-${benchmark.id}`,
        severity: "warning",
        message: `${benchmark.label} appears light at ${formatBenchmarkValue(benchmark)}.`,
        confidence: 80,
        why: benchmark.note,
        typicalRange: `${benchmark.low}-${benchmark.high} ${benchmark.unit}`,
      });
    }

    if (benchmark.status === "high") {
      reviewItems.push({
        id: `benchmark-high-${benchmark.id}`,
        severity: "info",
        message: `${benchmark.label} appears heavy at ${formatBenchmarkValue(benchmark)}.`,
        confidence: 75,
        why: benchmark.note,
        typicalRange: `${benchmark.low}-${benchmark.high} ${benchmark.unit}`,
      });
    }
  }

  if (concreteCy > 0 && totals.accessoriesCost / Math.max(1, totals.concreteCost) < 0.03) {
    reviewItems.push({
      id: "accessory-cost-light",
      severity: "warning",
      message: "Accessory cost appears light compared with concrete material.",
      confidence: 75,
      why: "A small tools/accessories allowance often prevents missing supports, release, cure, joints, tape, and consumables.",
      typicalRange: "Review at least 3-5% of concrete material cost when detailed accessories are not carried.",
    });
  }

  if (reviewItems.length === 0) {
    reviewItems.push({
      id: "senior-review-clean",
      severity: "passed",
      message: "No major estimating gaps surfaced for this assembly.",
      confidence: 70,
      why: "Rule checks, benchmarks, and scope completeness did not find a notable issue.",
    });
  }

  return dedupeReviewItems(reviewItems);
}

export function runAssemblyQaReview(
  assemblies: Assembly[],
  options: {
    projectPumpCovered?: boolean;
    riskFlags?: RiskFlag[];
  } = {},
): AssemblyQaReviewResult[] {
  return assemblies.map((assembly) => {
    const reviewItems = createSeniorEstimatorReview(assembly, options);
    const benchmarks = getAssemblyBenchmarks(assembly);
    const criticalCount = reviewItems.filter((item) => item.severity === "critical").length;
    const warningCount = reviewItems.filter((item) => item.severity === "warning").length;
    const status =
      criticalCount > 0
        ? "Critical Issue"
        : warningCount > 0 || benchmarks.some((item) => item.status !== "normal" && item.status !== "not-applicable")
          ? "Needs Review"
          : "Passed";

    return {
      assemblyId: assembly.id,
      assemblyName: assembly.name,
      assemblyType: getAssemblyRule(assembly)?.label ?? assembly.templateId,
      status,
      benchmarks,
      reviewItems,
      comments: reviewItems.slice(0, 5).map((item) => item.message),
    };
  });
}

export function createProductionEstimate(assembly: Assembly): ProductionEstimate {
  const concreteCy = Math.max(0, assembly.quantityInputs.concreteCy);
  const sf = Math.max(0, assembly.quantityInputs.squareFeet);
  const lf = Math.max(0, assembly.quantityInputs.linearFeet);
  const formworkSf = calculateAssemblyFormworkSf(assembly);
  const rebarLbs = assemblyRebarTonsCarried(assembly) * 2000;
  const pourCount = Math.max(1, assembly.pourCount || 1);
  const wallHeight = Math.max(0, assembly.quantityCalculator.inputs.wallHeightFeet);
  const warnings: AssemblyRuleWarning[] = [];
  let crewSize = 4;
  let primaryProductionRate = 40;
  let primaryProductionUnit = "CY/day";
  let productionDays = concreteCy > 0 ? concreteCy / primaryProductionRate : 0;
  let setupStripHours = pourCount * 2;
  let scheduleBasis: string[] = [];

  if (isFooting(assembly)) {
    const formed = formworkMethodForAssembly(assembly);
    crewSize = formed && formed !== "earthFormed" ? 5 : 4;
    const lfPerDay = formed && formed !== "earthFormed" ? 160 : 260;
    const cyPerDay = formed && formed !== "earthFormed" ? 35 : 55;
    const formDays = formworkSf > 0 ? formworkSf / 450 : 0;
    const rebarDays = rebarLbs > 0 ? rebarLbs / 2600 : 0;
    const concreteDays = concreteCy > 0 ? concreteCy / cyPerDay : 0;
    const lengthDays = lf > 0 ? lf / lfPerDay : 0;
    primaryProductionRate = lfPerDay;
    primaryProductionUnit = "LF/day";
    productionDays = Math.max(lengthDays, concreteDays, formDays, rebarDays, pourCount * 0.35);
    setupStripHours = pourCount * 2 + (formworkSf > 0 ? formworkSf / 80 : 0);
    scheduleBasis = [
      `${lfPerDay} LF/day footing run`,
      `${cyPerDay} CY/day placement`,
      `${Math.round(formworkSf)} SF side forms at 450 SF/day`,
      `${Math.round(rebarLbs)} lb rebar at 2,600 lb/day`,
    ];
  } else if (isWall(assembly)) {
    crewSize = wallHeight > 10 ? 7 : 6;
    const formSfPerDay = wallHeight > 10 ? 650 : 900;
    const rebarLbsPerDay = wallHeight > 10 ? 2800 : 3600;
    const placementCyPerDay = wallHeight > 10 ? 45 : 70;
    primaryProductionRate = formSfPerDay;
    primaryProductionUnit = "form SF/day";
    productionDays = Math.max(
      formworkSf > 0 ? formworkSf / formSfPerDay : 0,
      rebarLbs > 0 ? rebarLbs / rebarLbsPerDay : 0,
      concreteCy > 0 ? concreteCy / placementCyPerDay : 0,
      pourCount * 0.5,
    );
    setupStripHours = formworkSf / 90 + pourCount * 3;
    scheduleBasis = [
      `${formSfPerDay} SF/day wall forms`,
      `${rebarLbsPerDay} lb/day rebar install`,
      `${placementCyPerDay} CY/day placement`,
    ];
  } else if (isSlabLike(assembly)) {
    const largeSlab = sf > 10000;
    const elevated = assembly.templateId === "slab-on-deck" || assembly.templateId === "elevated-slab";
    crewSize = largeSlab ? 7 : elevated ? 6 : 5;
    const sfPerDay = assembly.templateId === "elevated-slab"
      ? 5000
      : assembly.templateId === "slab-on-deck"
        ? 8000
        : largeSlab
          ? 14000
          : 8000;
    const placementCyPerDay = elevated ? 65 : largeSlab ? 120 : 75;
    primaryProductionRate = sfPerDay;
    primaryProductionUnit = "SF/day";
    productionDays = Math.max(
      sf > 0 ? sf / sfPerDay : 0,
      concreteCy > 0 ? concreteCy / placementCyPerDay : 0,
      pourCount * 0.35,
      assembly.templateId === "elevated-slab" ? 1.25 : 0,
    );
    setupStripHours = pourCount * 2 + (assembly.templateId === "elevated-slab" ? sf / 600 : 0);
    scheduleBasis = [
      `${sfPerDay} SF/day finish/placement`,
      `${placementCyPerDay} CY/day placement`,
      largeSlab ? "large slab assumes production equipment review" : "hand/standard finish productivity",
      assembly.templateId === "elevated-slab" ? "elevated slab includes forming/reshoring setup burden" : "",
    ].filter(Boolean);
  } else if (/column|pier/i.test(`${assembly.templateId} ${assembly.name}`)) {
    const count = Math.max(1, assembly.quantityCalculator.inputs.pierColumnCount || 1);
    crewSize = 4;
    primaryProductionRate = 6;
    primaryProductionUnit = "EA/day";
    productionDays = Math.max(count / 6, concreteCy > 0 ? concreteCy / 25 : 0, pourCount * 0.35);
    setupStripHours = count * 1.25 + pourCount * 2;
    scheduleBasis = [
      "6 columns/piers per day setup/form/place/strip cycle",
      "25 CY/day placement cap for vertical elements",
    ];
  }

  productionDays = Math.max(0, productionDays);
  const pourDurationDays = Math.max(pourCount * 0.25, concreteCy > 0 ? concreteCy / Math.max(20, primaryProductionRate) : 0);
  const supervisionHours = Math.max(0, productionDays * 2);
  const derivedLaborHours = Math.round(
    (productionDays * crewSize * 8 + setupStripHours + supervisionHours) * 100,
  ) / 100;
  const derivedHoursPerCy =
    concreteCy > 0 ? Math.round((derivedLaborHours / concreteCy) * 100) / 100 : null;
  const equipmentDurationDays = Math.max(0, Math.ceil(productionDays * 2) / 2);

  if (crewSize > 8) {
    warnings.push({
      id: "production-crew-loading-high",
      message: "Crew loading appears high for this assembly",
      severity: "info",
      confidence: 70,
      why: "Large crews can be valid, but crowded work areas often reduce productivity.",
    });
  }

  if (productionDays > 0 && pourCount > productionDays * 2.5) {
    warnings.push({
      id: "production-pour-schedule-fragmented",
      message: "Pour schedule appears fragmented for the production quantity",
      severity: "warning",
      confidence: 75,
      why: "Too many small pours can add setup time, pump inefficiency, and supervision burden.",
    });
  }

  if (derivedHoursPerCy !== null && derivedHoursPerCy < 0.5) {
    warnings.push({
      id: "production-derived-hours-low",
      message: "Production-derived labor hours appear unrealistically compressed",
      severity: "warning",
      confidence: 80,
      why: "Crew days, setup/strip, and supervision calculate to very low HRS/CY.",
    });
  }

  if (productionDays > 8 && concreteCy < 20) {
    warnings.push({
      id: "production-duration-high-small-quantity",
      message: "Small concrete quantity carries long production duration",
      severity: "info",
      confidence: 70,
      why: "This may indicate phasing, access constraints, or excessive setup relative to quantity.",
    });
  }

  return {
    crewSize,
    primaryProductionRate,
    primaryProductionUnit,
    productionDays: Math.round(productionDays * 100) / 100,
    pourDurationDays: Math.round(pourDurationDays * 100) / 100,
    setupStripHours: Math.round(setupStripHours * 100) / 100,
    supervisionHours: Math.round(supervisionHours * 100) / 100,
    derivedLaborHours,
    derivedHoursPerCy,
    equipmentDurationDays,
    scheduleBasis,
    sanityWarnings: warnings,
  };
}

export function createAssemblyAiReviewObject(
  assembly: Assembly,
  options: {
    projectPumpCovered?: boolean;
    riskFlags?: RiskFlag[];
  } = {},
): AssemblyAiReviewObject {
  const totals = calculateAssemblyTotals(assembly);
  const warnings = evaluateAssemblyIntelligence(assembly, options).warnings;
  const benchmarks = getAssemblyBenchmarks(assembly);
  const concreteCy = Math.max(0, assembly.quantityInputs.concreteCy);
  const rebarLines = assembly.rebarAssemblyLines ?? [];
  const totalPounds = rebarLines.reduce(
    (total, line) => total + calculateRebarLinePounds(assembly, line),
    0,
  );
  const totalTons =
    totalPounds > 0 ? totalPounds / 2000 : Math.max(0, assembly.quantityInputs.rebarTons);
  const pumpMobilizations = pumpMobilizationsCarried(assembly);
  const laborModifierHooks = laborHooksForAssembly(assembly, options.riskFlags ?? []);

  return {
    assemblyId: assembly.id,
    assemblyName: assembly.name,
    assemblyType: assembly.templateId,
    geometry: {
      concreteCy,
      squareFeet: Math.max(0, assembly.quantityInputs.squareFeet),
      linearFeet: Math.max(0, assembly.quantityInputs.linearFeet),
      pourCount: Math.max(0, assembly.pourCount),
      formworkSf: calculateAssemblyFormworkSf(assembly),
      footingSideFormworkSf: calculateFootingSideFormworkSf(assembly),
    },
    rebar: {
      totalPounds: Math.round(totalPounds * 100) / 100,
      totalTons: Math.round(totalTons * 100) / 100,
      lbsPerCy: concreteCy > 0 ? Math.round((totalTons * 2000 / concreteCy) * 100) / 100 : null,
      lines: rebarLines.map((line) => ({
        id: line.id,
        included: line.included,
        barSize: line.barSize,
        calculationType: line.calculationType,
        spacingInches: line.spacingInches,
        lengthLf: line.lengthLf,
        areaSf: line.areaSf,
        numberOfBars: line.numberOfBars,
        matsLayers: line.matsLayers,
        calculatedPounds: calculateRebarLinePounds(assembly, line),
        calculatedTons: calculateRebarLineTons(assembly, line),
        note: line.note,
      })),
    },
    accessories: {
      totalCost: totals.accessoriesCost,
      costPerCy: concreteCy > 0 ? Math.round((totals.accessoriesCost / concreteCy) * 100) / 100 : null,
      lines: (assembly.accessoryLineItems ?? []).map((line) => ({
        id: line.id,
        included: line.included,
        type: line.type,
        subtype: line.subtype,
        quantityMode: line.quantityMode,
        finalQuantity: calculateAccessoryLineFinalQuantity(assembly, line),
        unit: line.unit,
        unitCost: line.unitCost,
        totalCost: calculateAccessoryLineCost(assembly, line),
        note: line.note,
      })),
    },
    equipment: {
      pumpMobilizations,
      pumpCost: totals.pumpTruckCost,
      equipmentCost: totals.equipmentCost,
      placementLines: (assembly.pumpPlacementLineItems ?? []).map((line) => ({
        id: line.id,
        type: line.type,
        quantity: line.quantity,
        unit: line.unit,
        unitCost: line.unitCost,
        totalCost: calculatePumpPlacementLineCost(line),
        notes: line.notes,
      })),
    },
    laborAssumptions: {
      hoursPerCy: assembly.unitCosts.laborHoursPerCy,
      estimatedHours: Math.round(assembly.unitCosts.laborHoursPerCy * concreteCy * 100) / 100,
      laborCost: totals.laborCost,
      modifierHooks: laborModifierHooks,
    },
    productionEstimate: createProductionEstimate(assembly),
    warnings,
    benchmarkMetrics: benchmarks,
  };
}

export function expectedAccessoriesForAssembly(
  assembly: Assembly,
  rule = getAssemblyRule(assembly),
) {
  if (rule) {
    return rule.defaultAccessories;
  }

  if (isSlabLike(assembly)) {
    return concreteSlabAccessories;
  }

  if (isWall(assembly)) {
    return assemblyRules["cip-walls"].defaultAccessories;
  }

  if (isFooting(assembly)) {
    return assemblyRules["continuous-footings"].defaultAccessories;
  }

  return [];
}

export function reinforcementExpectedForAssembly(assembly: Assembly) {
  return (
    isFooting(assembly) ||
    isWall(assembly) ||
    isSlabLike(assembly) ||
    assembly.templateId === "elevated-slab"
  );
}

function normalizeRuleId(templateId: string): RuleAssemblyId | null {
  if (templateId === "spread-footings") return "spread-footings";
  if (templateId === "continuous-footings") return "continuous-footings";
  if (templateId === "slab-on-grade") return "slab-on-grade";
  if (templateId === "cip-walls") return "cip-walls";
  if (templateId === "slab-on-deck") return "slab-on-deck";
  if (templateId === "elevated-slab") return "elevated-slab";
  return null;
}

function pricingModeBadge(mode: PricingMode) {
  if (mode === "selfPerform") return "SELF-PERFORM";
  if (mode === "subcontractedLaborOnly") return "SUB LABOR ONLY";
  return "TURNKEY";
}

function isFooting(assembly: Assembly) {
  return /footing/i.test(assembly.templateId) || /footing/i.test(assembly.name);
}

function isWall(assembly: Assembly) {
  return /wall/i.test(assembly.templateId) || /wall/i.test(assembly.name);
}

function isSlabOnGrade(assembly: Assembly) {
  return assembly.templateId === "slab-on-grade";
}

function isSlabLike(assembly: Assembly) {
  return (
    /slab/i.test(assembly.templateId) ||
    /slab/i.test(assembly.name) ||
    ["sidewalks", "equipment-pads", "housekeeping-pads"].includes(assembly.templateId)
  );
}

function formworkMethodForAssembly(assembly: Assembly) {
  return String((assembly as Assembly & { formworkMethod?: string }).formworkMethod ?? "");
}

function hasAccessoryType(assembly: Assembly, type: AssemblyAccessoryType) {
  return (assembly.accessoryLineItems ?? []).some(
    (line) => line.included && line.type === type,
  );
}

function hasAccessorySubtype(assembly: Assembly, subtype: string) {
  return (assembly.accessoryLineItems ?? []).some(
    (line) => line.included && line.subtype === subtype,
  );
}

function hasAccessorySubtypeText(assembly: Assembly, pattern: RegExp) {
  return (assembly.accessoryLineItems ?? []).some(
    (line) =>
      line.included &&
      (pattern.test(line.subtype) ||
        pattern.test(line.type) ||
        pattern.test(line.note ?? "")),
  );
}

function accessoryQuantityByType(assembly: Assembly, type: AssemblyAccessoryType) {
  const lineQuantity = (assembly.accessoryLineItems ?? []).reduce(
    (total, line) =>
      line.included && line.type === type
        ? total + Math.max(0, line.manualQuantity)
        : total,
    0,
  );

  if (type === "sawcutting") {
    return Math.max(lineQuantity, assembly.accessoryInputs.sawcutLf);
  }

  if (type === "vaporBarrier") {
    return Math.max(lineQuantity, assembly.accessoryInputs.vaporBarrierSf);
  }

  return lineQuantity;
}

function accessoryTypeLabel(type: AssemblyAccessoryType) {
  const labels: Record<AssemblyAccessoryType, string> = {
    vaporBarrier: "Vapor barrier",
    wwfWireMesh: "WWF / wire mesh",
    reinforcementAccessory: "Reinforcement accessories",
    formworkAccessory: "Formwork accessories",
    jointSystem: "Sawcut / joint system",
    sawcutting: "Sawcutting",
    expansionJoint: "Expansion joint",
    controlJointFiller: "Control joint filler",
    curingCompound: "Curing compound",
    dowels: "Dowels",
    anchorBolts: "Anchor bolts",
    waterstop: "Waterstop",
    keyway: "Keyway",
    formRelease: "Form release",
    rigidInsulation: "Rigid insulation",
    chamferStrip: "Chamfer strip",
    sleevesBlockoutsAllowance: "Sleeves/blockouts",
    smallToolsConsumablesAllowance: "Small tools / consumables",
    customAccessory: "Custom accessory",
  };

  return labels[type] ?? type;
}

function accessoryReasonForAssembly(assembly: Assembly, type: AssemblyAccessoryType) {
  if (isFooting(assembly)) {
    if (type === "reinforcementAccessory") return "Tie wire, dobies/chairs, and bar supports keep footing steel in place.";
    if (type === "formworkAccessory") return "Formed footings usually need release, stakes, lumber, and consumables.";
    if (type === "dowels") return "Dowels are commonly reviewed at walls, piers, and tie-ins.";
  }

  if (isSlabOnGrade(assembly)) {
    if (type === "vaporBarrier") return "Slabs commonly require vapor barrier unless specs exclude it.";
    if (type === "sawcutting" || type === "jointSystem") return "Jointing controls cracking and is commonly missed.";
    if (type === "curingCompound") return "Curing method affects finish quality and specification compliance.";
    if (type === "wwfWireMesh") return "Reinforcement should be carried or intentionally excluded.";
  }

  if (isWall(assembly)) {
    if (type === "formworkAccessory") return "Walls need ties, release, walers/bracing, and forming consumables.";
    if (type === "waterstop") return "Waterstop is common at retaining walls, pits, and construction joints.";
    if (type === "keyway") return "Keyway should be reviewed when waterstop or construction joints are included.";
  }

  return "Common scope item for this assembly type.";
}

function formworkRecommendationForAssembly(assembly: Assembly) {
  if (isFooting(assembly)) {
    const width = assembly.quantityCalculator.inputs.footingWidthInches;
    const depth = assembly.quantityCalculator.inputs.footingDepthInches;

    if (depth > 16) return "Recommend formed sides or explicit earth-form confirmation because footing is deep.";
    if (width > 24 || depth > 12) return "Review formed one/both sides based on excavation tolerance and soil condition.";
    return "Earth formed may be reasonable if soils and trench quality are suitable.";
  }

  if (isWall(assembly)) return "Two-face formwork, ties, release, bracing, and finish expectations should be reviewed.";
  if (assembly.templateId === "elevated-slab") return "Require shoring/formwork review before pricing.";
  return "No special formwork recommendation for this assembly.";
}

function placementRecommendationForAssembly(assembly: Assembly) {
  if (assembly.pourCount > pumpMobilizationsCarried(assembly)) {
    return "Pump mobilization count is lower than pour count; confirm schedule and access.";
  }

  if (isPumpRecommended(assembly)) {
    return "Pump, telebelt, buggy, tailgate, or no-pump-required decision should be explicit.";
  }

  return "Placement method looks acceptable for current quantity, but confirm site access.";
}

function addMissingAccessoryWarnings(
  assembly: Assembly,
  warnings: AssemblyRuleWarning[],
  checks: Array<[AssemblyAccessoryType, string]>,
) {
  for (const [type, message] of checks) {
    if (!hasAccessoryType(assembly, type)) {
      addWarning(
        warnings,
        `missing-${type}`,
        message,
        "warning",
        80,
        "This accessory is commonly expected for this assembly type and should be carried or explicitly excluded.",
      );
    }
  }
}

function suggestedLaborHoursPerCy(
  assembly: Assembly,
  context: {
    formworkMethod: string;
    lbsPerCy: number;
    footingStepLaborHours: number;
  },
) {
  let low = isWall(assembly) ? 2 : isSlabOnGrade(assembly) ? 0.6 : 1;
  let high = isWall(assembly) ? 3.5 : isSlabOnGrade(assembly) ? 1.1 : 1.8;
  const reasons: string[] = [];

  if (isFooting(assembly)) {
    reasons.push("Footing labor is driven by forming, reinforcing complexity, pour count, and placement method.");
    if (context.formworkMethod && context.formworkMethod !== "earthFormed") {
      low += 0.25;
      high += 0.45;
      reasons.push("formed sides add layout, setting, stripping, and cleanup labor");
    }
    if (context.lbsPerCy > 60) {
      low += 0.2;
      high += 0.35;
      reasons.push("heavy reinforcement slows placement");
    }
    if (context.footingStepLaborHours > 0) {
      low += 0.15;
      high += 0.25;
      reasons.push("footing steps add stop/start layout and forming time");
    }
    if (assembly.pourCount > 1) {
      low += 0.1;
      high += 0.2;
      reasons.push("multiple pours add mobilization/setup inefficiency");
    }
  } else if (isWall(assembly)) {
    reasons.push("Wall labor is driven by height, form system, curtains of steel, waterstop, finish, and access.");
    if (assembly.quantityCalculator.inputs.wallHeightFeet > 10) {
      low += 0.3;
      high += 0.5;
      reasons.push("wall height exceeds 10 feet");
    }
    if (context.lbsPerCy > 90) {
      low += 0.25;
      high += 0.45;
      reasons.push("heavy wall reinforcement can slow close-up, placement, and vibration");
    }
    if (hasAccessoryType(assembly, "waterstop")) {
      low += 0.1;
      high += 0.2;
      reasons.push("waterstop adds joint-detail labor");
    }
    if (architecturalFinishSelected(assembly)) {
      low += 0.35;
      high += 0.6;
      reasons.push("architectural finish expectations increase form care and patching");
    }
  } else if (isSlabOnGrade(assembly)) {
    reasons.push("Slab labor is driven by thickness, reinforcement, flatness tolerance, finish, equipment, and pour sequencing.");
    if (assembly.quantityCalculator.inputs.slabThicknessInches > 6) {
      low += 0.15;
      high += 0.25;
      reasons.push("thick slab");
    }
    if (context.lbsPerCy > 40) {
      low += 0.1;
      high += 0.2;
      reasons.push("heavy slab reinforcement");
    }
    if (assembly.pourCount > 1) {
      low += 0.05;
      high += 0.1;
      reasons.push("multiple elevations/pours");
    }
  }

  return {
    low: Math.round(low * 100) / 100,
    high: Math.round(high * 100) / 100,
    why: reasons.join("; "),
  };
}

function addWarning(
  warnings: AssemblyRuleWarning[],
  id: string,
  message: string,
  severity: AssemblyRuleWarning["severity"],
  confidence = 75,
  why?: string,
  typicalRange?: string,
) {
  warnings.push({
    id,
    message,
    severity,
    confidence,
    why,
    typicalRange,
  });
}

function hasFormworkOrShoringCarried(assembly: Assembly) {
  const equipmentItems =
    (assembly as Assembly & {
      equipmentLineItems?: Array<{ type: string; quantity: number }>;
    }).equipmentLineItems ?? [];

  return (
    equipmentItems.some(
      (line) => line.quantity > 0 && /formwork|shoring|bracing/i.test(line.type),
    ) || hasAccessoryType(assembly, "formworkAccessory")
  );
}

function assemblyHasPlacementDecision(assembly: Assembly) {
  return (assembly.pumpPlacementLineItems ?? []).some(
    (line) =>
      line.type === "No pump required" ||
      calculatePumpPlacementLineCost(line) > 0,
  );
}

function pumpMobilizationsCarried(assembly: Assembly) {
  const pumpPlacementMobilizations = (assembly.pumpPlacementLineItems ?? []).reduce(
    (total, line) =>
      /pump|telebelt|conveyor/i.test(line.type)
        ? total + Math.max(0, line.quantity)
        : total,
    0,
  );
  const pumpTruckInputs = assembly.pumpTruckInputs;
  const legacyMobilizations = pumpTruckInputs?.tiedToPourCount
    ? assembly.pourCount
    : Math.max(0, pumpTruckInputs?.mobilizations ?? 0);

  return Math.max(pumpPlacementMobilizations, legacyMobilizations);
}

function isFormworkExpected(assembly: Assembly) {
  if (assembly.templateId === "elevated-slab") return true;
  if (isWall(assembly)) return true;
  if (!isFooting(assembly)) return false;

  return (
    assembly.quantityCalculator.inputs.footingWidthInches > 12 ||
    assembly.quantityCalculator.inputs.footingDepthInches > 8
  );
}

function isPumpRecommended(assembly: Assembly) {
  return (
    assembly.templateId === "slab-on-deck" ||
    assembly.templateId === "elevated-slab" ||
    assembly.quantityInputs.concreteCy > 50 ||
    assembly.pourCount > 1
  );
}

function calculateExpectedFormworkSf(assembly: Assembly) {
  return calculateAssemblyFormworkSf(assembly);
}

function footingRebarModeLabel(assembly: Assembly) {
  const lines = assembly.rebarAssemblyLines ?? [];
  const hasLongitudinal = lines.some(
    (line) => line.included && line.calculationType === "continuousFootingLongitudinal",
  );
  const hasTies = lines.some(
    (line) => line.included && line.calculationType === "stirrupsTies",
  );

  if (!isFooting(assembly)) {
    return lines.length > 0 ? "calculated reinforcement assembly" : "manual rebar tons override";
  }

  if (hasLongitudinal && hasTies) {
    return "full cage with ties/stirrups";
  }

  if (hasLongitudinal) {
    return "longitudinal bars only";
  }

  return "manual rebar tons override";
}

function architecturalFinishSelected(assembly: Assembly) {
  const source = [
    assembly.name,
    ...(assembly.accessoryLineItems ?? []).map((line) => line.note),
    ...((assembly as Assembly & { meansMethods?: { formingMethod?: string } }).meansMethods
      ? [
          (assembly as Assembly & { meansMethods?: { formingMethod?: string } })
            .meansMethods?.formingMethod ?? "",
        ]
      : []),
  ].join(" ");

  return /architectural|exposed|smooth finish|rubbed|special finish/i.test(source);
}

function assemblyRebarTonsCarried(assembly: Assembly) {
  const lineTons = (assembly.rebarAssemblyLines ?? []).reduce(
    (total, line) => total + calculateRebarLineTons(assembly, line),
    0,
  );

  return lineTons > 0 ? lineTons : assembly.quantityInputs.rebarTons;
}

function laborHooksForAssembly(
  assembly: Assembly,
  riskFlags: RiskFlag[],
): LaborModifierHook[] {
  const hooks: LaborModifierHook[] = [
    {
      id: "winter-conditions",
      label: "Winter conditions",
      trigger: "Winter conditions risk flag",
      defaultAdjustmentPercent: 8,
    },
    {
      id: "restricted-access",
      label: "Restricted access",
      trigger: "Limited/phased/interior access",
      defaultAdjustmentPercent: 5,
    },
    {
      id: "heavy-reinforcement",
      label: "Heavy reinforcement",
      trigger: "Rebar exceeds 60 lb/CY",
      defaultAdjustmentPercent: 7,
    },
    {
      id: "elevated-work",
      label: "Elevated work",
      trigger: "Slab-on-deck or elevated slab-on-forms",
      defaultAdjustmentPercent: 10,
    },
    {
      id: "multiple-mobilizations",
      label: "Multiple mobilizations",
      trigger: "More than one pour or multiple mobilizations risk flag",
      defaultAdjustmentPercent: 4,
    },
    {
      id: "architectural-finish",
      label: "Architectural finish",
      trigger: "Architectural/exposed finish language",
      defaultAdjustmentPercent: 8,
    },
    {
      id: "overtime-night-work",
      label: "Overtime/night work",
      trigger: "Overtime, night, or accelerated schedule flag",
      defaultAdjustmentPercent: 10,
    },
    {
      id: "davis-bacon",
      label: "Davis-Bacon / certified payroll",
      trigger: "Davis-Bacon risk flag",
      defaultAdjustmentPercent: 4,
    },
  ];
  const text = [
    assembly.name,
    (assembly as Assembly & { meansMethods?: { accessCondition?: string } })
      .meansMethods?.accessCondition ?? "",
    ...riskFlags.filter((flag) => flag.checked).map((flag) => flag.label),
  ].join(" ");
  const concreteCy = Math.max(0, assembly.quantityInputs.concreteCy);
  const rebarTons = assemblyRebarTonsCarried(assembly);
  const lbsPerCy = concreteCy > 0 ? (rebarTons * 2000) / concreteCy : 0;

  return hooks.filter((hook) => {
    if (hook.id === "winter-conditions") return /winter/i.test(text);
    if (hook.id === "restricted-access") return /limited|phased|interior|restricted/i.test(text);
    if (hook.id === "heavy-reinforcement") return lbsPerCy > 60;
    if (hook.id === "elevated-work") return /slab-on-deck|elevated/i.test(assembly.templateId);
    if (hook.id === "multiple-mobilizations") return assembly.pourCount > 1 || /multiple mobilizations/i.test(text);
    if (hook.id === "architectural-finish") return architecturalFinishSelected(assembly);
    if (hook.id === "overtime-night-work") return /overtime|night|accelerated/i.test(text);
    if (hook.id === "davis-bacon") return /davis-bacon|certified payroll/i.test(text);
    return false;
  });
}

function dedupeWarnings(warnings: AssemblyRuleWarning[]) {
  const seen = new Set<string>();
  return warnings.filter((warning) => {
    if (seen.has(warning.id)) return false;
    seen.add(warning.id);
    return true;
  });
}

function seniorMessage(message: string) {
  return message
    .replace("Slab-on-grade exists but no", "Likely missing")
    .replace("Footing is formed but no", "Formed footing has no")
    .replace("Pump or placement method should be reviewed", "Pump/placement strategy needs review");
}

function formatBenchmarkValue(benchmark: AssemblyBenchmarkRange) {
  return benchmark.value === null
    ? "N/A"
    : `${Math.round(benchmark.value * 100) / 100} ${benchmark.unit}`;
}

function dedupeReviewItems(items: SeniorEstimatorReviewItem[]) {
  const seen = new Set<string>();
  return items.filter((item) => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}

function round(value: number) {
  return Math.round(value * 100) / 100;
}
