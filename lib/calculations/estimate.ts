import type {
  Assembly,
  AssemblyTotals,
  AssemblyAccessoryLineItem,
  Estimate,
  EstimateTotals,
  FootingStepInputs,
  MixAdderLineItem,
  PumpPlacementLineItem,
  PumpTruckInputs,
  RebarAssemblyLineItem,
  SlabSubgradeInputs,
} from "@/types/estimate";

const toMoney = (value: number) => Math.round(value * 100) / 100;
const DEFAULT_FOOTING_STEP_LABOR_HOURS = 1.5;
const FORMED_FOOTING_LABOR_HOURS_PER_SF = 0.04;

export const rebarWeightsPerFoot = {
  "#3": 0.376,
  "#4": 0.668,
  "#5": 1.043,
  "#6": 1.502,
  "#7": 2.044,
  "#8": 2.67,
  "#9": 3.4,
  "#10": 4.303,
  "#11": 5.313,
} as const;

function assemblyWallSf(assembly: Assembly) {
  return (
    assembly.quantityInputs.linearFeet *
    Math.max(0, assembly.quantityCalculator?.inputs?.wallHeightFeet ?? 0)
  );
}

function assemblyRebarTons(assembly: Assembly) {
  const lineTons = (assembly.rebarAssemblyLines ?? []).reduce(
    (total, line) => total + calculateRebarLineTons(assembly, line),
    0,
  );

  return lineTons > 0 ? lineTons : Math.max(0, assembly.quantityInputs.rebarTons);
}

function isFootingAssembly(assembly: Assembly) {
  return /footing/i.test(`${assembly.templateId} ${assembly.name}`);
}

function formworkMethodForAssembly(assembly: Assembly) {
  return String(
    (assembly as Assembly & { formworkMethod?: string }).formworkMethod ?? "",
  );
}

export function calculateFootingSideFormworkSf(assembly: Assembly): number {
  if (!isFootingAssembly(assembly)) {
    return 0;
  }

  const method = formworkMethodForAssembly(assembly);
  const lf = Math.max(0, assembly.quantityInputs.linearFeet);
  const depthFeet =
    Math.max(0, assembly.quantityCalculator?.inputs?.footingDepthInches ?? 0) /
    12;

  if (method === "formedOneSide") {
    return toMoney(lf * depthFeet);
  }

  if (method === "formedBothSides") {
    return toMoney(2 * lf * depthFeet);
  }

  if (method === "formedAllSides") {
    const widthFeet =
      Math.max(0, assembly.quantityCalculator?.inputs?.footingWidthInches ?? 0) /
      12;

    return toMoney(2 * lf * depthFeet + 2 * widthFeet * depthFeet);
  }

  return 0;
}

export function calculateAssemblyFormworkSf(assembly: Assembly): number {
  const footingFormwork = calculateFootingSideFormworkSf(assembly);
  if (footingFormwork > 0) {
    return footingFormwork;
  }

  const inputs = assembly.quantityCalculator?.inputs;
  const wallSf = assemblyWallSf(assembly);
  if (/wall/i.test(`${assembly.templateId} ${assembly.name}`) && wallSf > 0) {
    return toMoney(wallSf * 2);
  }

  const count = Math.max(1, inputs?.pierColumnCount ?? 1);
  const height = Math.max(0, inputs?.pierColumnHeightFeet ?? 0);
  if (/column/i.test(`${assembly.templateId} ${assembly.name}`)) {
    const widthFeet = Math.max(0, inputs?.pierColumnWidthInches ?? 0) / 12;
    const depthFeet = Math.max(0, inputs?.pierColumnDepthInches ?? 0) / 12;
    return toMoney(2 * (widthFeet + depthFeet) * height * count);
  }

  if (/pier/i.test(`${assembly.templateId} ${assembly.name}`)) {
    const diameterFeet = Math.max(0, inputs?.diameterInches ?? 0) / 12;
    const widthFeet = Math.max(0, inputs?.pierColumnWidthInches ?? 0) / 12;
    const depthFeet = Math.max(0, inputs?.pierColumnDepthInches ?? 0) / 12;
    const perimeter =
      diameterFeet > 0 ? Math.PI * diameterFeet : 2 * (widthFeet + depthFeet);

    return toMoney(perimeter * height * count);
  }

  if (assembly.templateId === "elevated-slab") {
    return toMoney(Math.max(0, assembly.quantityInputs.squareFeet));
  }

  return 0;
}

export function calculateFootingFormworkLaborHours(assembly: Assembly): number {
  return toMoney(calculateFootingSideFormworkSf(assembly) * FORMED_FOOTING_LABOR_HOURS_PER_SF);
}

function accessorySubtypeCoverage(subtype: string): number | null {
  const coverageBySubtype: Record<string, number> = {
    mesh6x6W14: 50,
    mesh6x6W21: 50,
    mesh6x6W29: 50,
    mesh4x4W4: 50,
    poly10Mil20x100: 2000,
    yellowGuard15Mil14x140: 1960,
    custom20MilVaporBarrier: 2000,
    stego10Mil14x210: 2940,
    stego15Mil14x140: 1960,
  };

  return coverageBySubtype[subtype] ?? null;
}

function applyAccessorySubtypeCoverage(
  line: AssemblyAccessoryLineItem,
  quantity: number,
) {
  const factorBySubtype: Record<string, number> = {
    earlyEntrySawcut: 1 / 5,
    conventionalSawcut: 1 / 5,
    slabBolsters: 1 / 2,
    continuousHighChairs: 1 / 4,
  };
  const factor = factorBySubtype[line.subtype];

  if (factor) {
    return toMoney(quantity * factor);
  }

  const coverage = accessorySubtypeCoverage(line.subtype);

  if (!coverage || quantity <= 0) {
    return quantity;
  }

  return Math.ceil(quantity / coverage);
}

export function calculateAccessoryLineBaseQuantity(
  assembly: Assembly,
  line: AssemblyAccessoryLineItem,
): number {
  if (!line.included) {
    return 0;
  }

  if (line.subtype === "tieWire") {
    return Math.max(1, Math.ceil(assemblyRebarTons(assembly) * 0.5));
  }

  if (line.subtype === "formRelease" || line.type === "formRelease") {
    return Math.ceil(calculateAssemblyFormworkSf(assembly) / 400);
  }

  if (line.subtype === "formTies") {
    const wallSf = assemblyWallSf(assembly);
    return wallSf > 0 ? Math.ceil(wallSf / 4) : 0;
  }

  if (line.subtype === "dobies") {
    const curtainCount = (assembly.rebarAssemblyLines ?? []).some(
      (rebarLine) => rebarLine.included && rebarLine.matsLayers >= 2,
    )
      ? 2
      : 1;
    const wallLf = /wall/i.test(`${assembly.templateId} ${assembly.name}`)
      ? assembly.quantityInputs.linearFeet
      : 0;
    const footingLf = isFootingAssembly(assembly)
      ? assembly.quantityInputs.linearFeet
      : 0;

    return Math.ceil(Math.max(wallLf, footingLf) * curtainCount / 4);
  }

  if (line.subtype === "slabBolsters" || line.subtype === "continuousHighChairs") {
    const spacingFeet = line.subtype === "continuousHighChairs" ? 4 : 2;
    return toMoney(Math.max(0, assembly.quantityInputs.squareFeet) / spacingFeet);
  }

  if (line.type === "curingCompound") {
    return Math.max(0, assembly.quantityInputs.squareFeet || assemblyWallSf(assembly));
  }

  if (line.quantityMode === "allowance") {
    return 1;
  }

  if (line.quantityMode === "manual") {
    return Math.max(0, line.manualQuantity);
  }

  if (line.quantityMode === "autoSlabSf") {
    return applyAccessorySubtypeCoverage(
      line,
      Math.max(0, assembly.quantityInputs.squareFeet),
    );
  }

  if (line.quantityMode === "autoConcreteCy") {
    return Math.max(0, assembly.quantityInputs.concreteCy);
  }

  if (line.quantityMode === "autoFootingLf") {
    return Math.max(0, assembly.quantityInputs.linearFeet);
  }

  if (line.quantityMode === "autoWallLf") {
    return Math.max(0, assembly.quantityInputs.linearFeet);
  }

  if (line.quantityMode === "autoWallSf") {
    return Math.max(0, assemblyWallSf(assembly) || assembly.quantityInputs.squareFeet);
  }

  return 0;
}

export function calculateAccessoryLineFinalQuantity(
  assembly: Assembly,
  line: AssemblyAccessoryLineItem,
): number {
  const baseQuantity = calculateAccessoryLineBaseQuantity(assembly, line);

  if (line.quantityMode === "allowance") {
    return baseQuantity;
  }

  return toMoney(baseQuantity * (1 + Math.max(0, line.wastePercent) / 100));
}

export function calculateAccessoryLineCost(
  assembly: Assembly,
  line: AssemblyAccessoryLineItem,
): number {
  if (!line.included) {
    return 0;
  }

  if (line.quantityMode === "allowance" || line.unit === "ALLOW") {
    return toMoney(Math.max(0, line.unitCost));
  }

  return toMoney(
    calculateAccessoryLineFinalQuantity(assembly, line) * Math.max(0, line.unitCost),
  );
}

export function calculateRebarLinePounds(
  assembly: Assembly,
  line: RebarAssemblyLineItem,
): number {
  if (!line.included) {
    return 0;
  }

  if (line.calculationType === "manualTonnage" || line.calculationType === "allowance") {
    return Math.max(0, line.manualTons) * 2000;
  }

  const weight = rebarWeightsPerFoot[line.barSize] ?? 0;
  const spacing = Math.max(0, line.spacingInches);
  const layers = Math.max(1, line.matsLayers || 1);
  const lengthLf = Math.max(0, line.lengthLf || assembly.quantityInputs.linearFeet);
  const areaSf = Math.max(0, line.areaSf || assembly.quantityInputs.squareFeet);
  let totalLf = 0;

  if (line.calculationType === "continuousFootingLongitudinal") {
    totalLf = lengthLf * Math.max(0, line.numberOfBars || 2) * layers;
  } else if (line.calculationType === "footingTransverseBars") {
    const bars = spacing > 0 ? Math.ceil((lengthLf * 12) / spacing) : line.numberOfBars;
    const widthFeet =
      Math.max(0, assembly.quantityCalculator?.inputs?.footingWidthInches ?? 0) / 12;
    totalLf = Math.max(0, bars) * Math.max(widthFeet, 1) * layers;
  } else if (line.calculationType === "slabEachWay") {
    const side = Math.sqrt(areaSf);
    const barsEachWay = spacing > 0 ? Math.ceil((side * 12) / spacing) + 1 : 0;
    totalLf = barsEachWay * side * 2 * layers;
  } else if (line.calculationType === "wallVerticalBars") {
    const height = Math.max(0, assembly.quantityCalculator?.inputs?.wallHeightFeet ?? 0);
    const bars = spacing > 0 ? Math.ceil((lengthLf * 12) / spacing) + 1 : line.numberOfBars;
    totalLf = Math.max(0, bars) * height * layers;
  } else if (line.calculationType === "wallHorizontalBars") {
    const height = Math.max(0, assembly.quantityCalculator?.inputs?.wallHeightFeet ?? 0);
    const rows = spacing > 0 ? Math.ceil((height * 12) / spacing) + 1 : line.numberOfBars;
    totalLf = Math.max(0, rows) * lengthLf * layers;
  } else if (line.calculationType === "stirrupsTies") {
    const bars = spacing > 0 ? Math.ceil((lengthLf * 12) / spacing) : line.numberOfBars;
    const widthFeet =
      Math.max(0, assembly.quantityCalculator?.inputs?.footingWidthInches ?? 0) / 12;
    const depthFeet =
      Math.max(0, assembly.quantityCalculator?.inputs?.footingDepthInches ?? 0) / 12;
    totalLf = Math.max(0, bars) * Math.max(2 * (widthFeet + depthFeet), 1) * layers;
  } else if (line.calculationType === "matBars") {
    const side = Math.sqrt(areaSf);
    const barsEachWay = spacing > 0 ? Math.ceil((side * 12) / spacing) + 1 : 0;
    totalLf = barsEachWay * side * 2 * layers;
  } else if (line.calculationType === "dowelsStarters" || line.calculationType === "manualBarCount") {
    totalLf = Math.max(0, line.numberOfBars) * lengthLf * layers;
  }

  return toMoney(totalLf * weight * (1 + Math.max(0, line.lapWastePercent) / 100));
}

export function calculateRebarLineTons(
  assembly: Assembly,
  line: RebarAssemblyLineItem,
): number {
  return toMoney(calculateRebarLinePounds(assembly, line) / 2000);
}

export function calculateRebarLineCost(
  assembly: Assembly,
  line: RebarAssemblyLineItem,
): number {
  if (!line.included) {
    return 0;
  }

  return toMoney(
    calculateRebarLineTons(assembly, line) * Math.max(0, line.unitCostPerTon),
  );
}

export function calculateFootingStepBaseConcreteCy(
  inputs?: FootingStepInputs,
): number {
  if (!inputs || inputs.count <= 0) {
    return 0;
  }

  return toMoney(
    (Math.max(0, inputs.count) *
      Math.max(0, inputs.stepHeightInches) *
      Math.max(0, inputs.stepWidthInches) *
      Math.max(0, inputs.stepLengthInches)) /
      1728 /
      27,
  );
}

export function calculateFootingStepConcreteCy(assembly: Assembly): number {
  const inputs = assembly.footingStepInputs;

  if (!inputs) {
    return 0;
  }

  return inputs.extraConcreteCyOverride > 0
    ? toMoney(inputs.extraConcreteCyOverride)
    : calculateFootingStepBaseConcreteCy(inputs);
}

export function calculateFootingStepBaseFormworkSf(
  inputs?: FootingStepInputs,
): number {
  if (!inputs || inputs.count <= 0) {
    return 0;
  }

  const height = Math.max(0, inputs.stepHeightInches);
  const width = Math.max(0, inputs.stepWidthInches);
  const length = Math.max(0, inputs.stepLengthInches);

  return toMoney((Math.max(0, inputs.count) * (height * length + 2 * height * width)) / 144);
}

export function calculateFootingStepFormworkSf(assembly: Assembly): number {
  const inputs = assembly.footingStepInputs;

  if (!inputs) {
    return 0;
  }

  return inputs.extraFormworkSfOverride > 0
    ? toMoney(inputs.extraFormworkSfOverride)
    : calculateFootingStepBaseFormworkSf(inputs);
}

export function calculateFootingStepLaborHours(assembly: Assembly): number {
  const inputs = assembly.footingStepInputs;

  if (!inputs || inputs.count <= 0) {
    return 0;
  }

  const hoursPerStep =
    inputs.laborHoursPerStepOverride > 0
      ? inputs.laborHoursPerStepOverride
      : DEFAULT_FOOTING_STEP_LABOR_HOURS;

  return toMoney(Math.max(0, inputs.count) * hoursPerStep);
}

function concreteCyForPricing(assembly: Assembly) {
  return toMoney(
    Math.max(0, assembly.quantityInputs.concreteCy) +
      calculateFootingStepConcreteCy(assembly),
  );
}

export function calculateConcreteCost(assembly: Assembly): number {
  const mixAdderCost = (assembly.mixAdderLineItems ?? []).reduce(
    (total, line) => total + calculateMixAdderLineCost(assembly, line),
    0,
  );

  return toMoney(
    concreteCyForPricing(assembly) * assembly.unitCosts.concretePerCy +
      mixAdderCost,
  );
}

export function calculateRebarCost(assembly: Assembly): number {
  const includedLines = assembly.rebarAssemblyLines?.filter((line) => line.included) ?? [];

  if (includedLines.length > 0) {
    return toMoney(
      includedLines.reduce(
        (total, line) => total + calculateRebarLineCost(assembly, line),
        0,
      ),
    );
  }

  return toMoney(
    assembly.quantityInputs.rebarTons * assembly.unitCosts.rebarPerTon,
  );
}

export function calculateAccessoriesCost(assembly: Assembly): number {
  const inputs = assembly.accessoryInputs;
  const costs = assembly.unitCosts.accessories;
  const lineItemCosts = (assembly.accessoryLineItems ?? []).reduce(
    (total, line) => total + calculateAccessoryLineCost(assembly, line),
    0,
  );

  return toMoney(
    inputs.vaporBarrierSf * costs.vaporBarrierPerSf +
      inputs.rigidInsulationSf * costs.rigidInsulationPerSf +
      inputs.weldedWireFabricSf * costs.weldedWireFabricPerSf +
      inputs.dowelsCount * costs.dowelEach +
      inputs.anchorBoltsCount * costs.anchorBoltEach +
      inputs.embedsAllowance +
      inputs.waterstopLf * costs.waterstopPerLf +
      inputs.keywayLf * costs.keywayPerLf +
      inputs.sawcutLf * costs.sawcutPerLf +
      inputs.curingCompoundSf * costs.curingCompoundPerSf +
      lineItemCosts,
  );
}

export function calculateSubgradeBaseCost(inputs: SlabSubgradeInputs): number {
  return toMoney(
    (inputs.stoneBaseEnabled
      ? inputs.stoneBaseQuantity * inputs.stoneBaseUnitCost
      : 0) +
      (inputs.gradingPrepEnabled ? inputs.gradingPrepAllowance : 0) +
      (inputs.compactionProofRollEnabled
        ? inputs.compactionProofRollAllowance
        : 0),
  );
}

export function calculateLaborCost(assembly: Assembly): number {
  if (assembly.pricingMode !== "selfPerform") {
    return 0;
  }

  return toMoney(
    concreteCyForPricing(assembly) *
      assembly.unitCosts.laborHoursPerCy *
      assembly.unitCosts.laborRatePerHour +
      calculateFootingFormworkLaborHours(assembly) *
      assembly.unitCosts.laborRatePerHour +
      calculateFootingStepLaborHours(assembly) *
      assembly.unitCosts.laborRatePerHour,
  );
}

export function calculatePumpTruckCost(
  inputs: PumpTruckInputs,
  pourCount: number,
): number {
  const mobilizations = inputs.tiedToPourCount
    ? pourCount
    : inputs.mobilizations;

  return toMoney(
    mobilizations * inputs.costPerMobilization,
  );
}

export function calculatePumpPlacementLineCost(line: PumpPlacementLineItem): number {
  return toMoney(Math.max(0, line.quantity) * Math.max(0, line.unitCost));
}

export function calculatePumpPlacementCost(assembly: Assembly): number {
  return toMoney(
    (assembly.pumpPlacementLineItems ?? []).reduce(
      (total, line) => total + calculatePumpPlacementLineCost(line),
      0,
    ),
  );
}

export function calculateMixAdderLineCost(
  assembly: Assembly,
  line: MixAdderLineItem,
): number {
  if (!line.included) {
    return 0;
  }

  return toMoney(
    concreteCyForPricing(assembly) *
      Math.max(0, line.unitCostPerCy),
  );
}

export function calculateAssemblyTotals(assembly: Assembly): AssemblyTotals {
  const isTurnkey = assembly.pricingMode === "subcontractedTurnkey";
  const concreteCost = isTurnkey ? 0 : calculateConcreteCost(assembly);
  const rebarCost = isTurnkey ? 0 : calculateRebarCost(assembly);
  const accessoriesCost = isTurnkey ? 0 : calculateAccessoriesCost(assembly);
  const subgradeBaseCost = isTurnkey
    ? 0
    : calculateSubgradeBaseCost(assembly.slabSubgradeInputs);
  const laborCost = calculateLaborCost(assembly);
  const footingStepsConcreteCost = isTurnkey
    ? 0
    : toMoney(calculateFootingStepConcreteCy(assembly) * assembly.unitCosts.concretePerCy);
  const footingStepsLaborCost =
    assembly.pricingMode === "selfPerform"
      ? toMoney(calculateFootingStepLaborHours(assembly) * assembly.unitCosts.laborRatePerHour)
      : 0;
  const footingStepsCost = toMoney(footingStepsConcreteCost + footingStepsLaborCost);
  const equipmentCost =
    assembly.pricingMode === "selfPerform"
      ? toMoney(assembly.unitCosts.equipment)
      : 0;
  const pumpTruckCost = isTurnkey
    ? 0
    : toMoney(
        calculatePumpTruckCost(assembly.pumpTruckInputs, assembly.pourCount) +
          calculatePumpPlacementCost(assembly),
      );
  const subcontractorCost =
    assembly.pricingMode === "selfPerform"
      ? 0
      : toMoney(assembly.unitCosts.subcontractor);
  const taxableCost = toMoney(
    (assembly.taxToggles.concreteMaterialTaxable ? concreteCost : 0) +
      (assembly.taxToggles.rebarMaterialTaxable ? rebarCost : 0) +
      (assembly.taxToggles.accessoriesTaxable
        ? accessoriesCost + subgradeBaseCost
        : 0) +
      (assembly.taxToggles.equipmentTaxable
        ? equipmentCost + pumpTruckCost
        : 0) +
      (assembly.taxToggles.subcontractorTaxable ? subcontractorCost : 0),
  );

  return {
    concreteCost,
    rebarCost,
    accessoriesCost,
    subgradeBaseCost,
    footingStepsCost,
    footingStepsConcreteCost,
    footingStepsLaborCost,
    laborCost,
    equipmentCost,
    pumpTruckCost,
    subcontractorCost,
    taxableCost,
    taxCost: 0,
    totalCost: toMoney(
      concreteCost +
        rebarCost +
        accessoriesCost +
        subgradeBaseCost +
        laborCost +
        equipmentCost +
        pumpTruckCost +
        subcontractorCost,
    ),
  };
}

export function calculateSellPriceWithMarkup(
  directCost: number,
  overheadPercent: number,
  profitPercent: number,
): Pick<EstimateTotals, "overhead" | "profit" | "sellPrice"> {
  const overhead = toMoney(directCost * (overheadPercent / 100));
  const profit = toMoney((directCost + overhead) * (profitPercent / 100));

  return {
    overhead,
    profit,
    sellPrice: toMoney(directCost + overhead + profit),
  };
}

export function calculateEstimateTotals(estimate: Estimate): EstimateTotals {
  const assemblyTotals = estimate.assemblies.map(calculateAssemblyTotals);
  const slabSquareFeet = estimate.assemblies.reduce(
    (total, assembly) =>
      assembly.templateId === "slab-on-grade"
        ? total + assembly.quantityInputs.squareFeet
        : total,
    0,
  );
  const pricePerSfBase =
    estimate.projectSquareFeet > 0 ? estimate.projectSquareFeet : slabSquareFeet;
  const pricePerSfSource =
    estimate.projectSquareFeet > 0 ? "project" : slabSquareFeet > 0 ? "slab" : null;

  const labor = toMoney(
    assemblyTotals.reduce((total, assembly) => total + assembly.laborCost, 0),
  );
  const concreteMaterial = toMoney(
    assemblyTotals.reduce((total, assembly) => total + assembly.concreteCost, 0),
  );
  const rebarMaterial = toMoney(
    assemblyTotals.reduce((total, assembly) => total + assembly.rebarCost, 0),
  );
  const accessories = toMoney(
    assemblyTotals.reduce(
      (total, assembly) => total + assembly.accessoriesCost,
      0,
    ),
  );
  const subgradeBase = toMoney(
    assemblyTotals.reduce(
      (total, assembly) => total + assembly.subgradeBaseCost,
      0,
    ),
  );
  const equipment = toMoney(
    assemblyTotals.reduce(
      (total, assembly) => total + assembly.equipmentCost,
      0,
    ),
  );
  const assemblyPumpTrucks = toMoney(
    assemblyTotals.reduce((total, assembly) => total + assembly.pumpTruckCost, 0),
  );
  const projectPumpTrucks = calculatePumpTruckCost(
    estimate.projectPumpTruckInputs,
    estimate.projectPourCount,
  );
  const pumpTrucks =
    estimate.pumpPricingMode === "project" ? projectPumpTrucks : assemblyPumpTrucks;
  const subcontractor = toMoney(
    assemblyTotals.reduce(
      (total, assembly) => total + assembly.subcontractorCost,
      0,
    ),
  );
  const taxableCost = toMoney(
    assemblyTotals.reduce((total, totals, index) => {
      const assembly = estimate.assemblies[index];
      const ignoredAssemblyPumpTax =
        estimate.pumpPricingMode === "project" &&
        assembly.taxToggles.equipmentTaxable
          ? totals.pumpTruckCost
          : 0;

      return total + totals.taxableCost - ignoredAssemblyPumpTax;
    }, 0),
  );
  const tax = toMoney(taxableCost * (estimate.taxRatePercent / 100));
  const totalCost = toMoney(
    labor +
      concreteMaterial +
      rebarMaterial +
      accessories +
      subgradeBase +
      equipment +
      pumpTrucks +
      subcontractor +
      tax,
  );
  const markup = calculateSellPriceWithMarkup(
    totalCost,
    estimate.overheadPercent,
    estimate.profitPercent,
  );
  const grossProfit = toMoney(markup.sellPrice - totalCost);

  return {
    labor,
    concreteMaterial,
    rebarMaterial,
    accessories,
    subgradeBase,
    equipment,
    pumpTrucks,
    subcontractor,
    tax,
    overhead: markup.overhead,
    profit: markup.profit,
    totalCost,
    sellPrice: markup.sellPrice,
    grossProfit,
    grossMarginPercent:
      markup.sellPrice > 0 ? toMoney((grossProfit / markup.sellPrice) * 100) : 0,
    pricePerSf:
      pricePerSfBase > 0 ? toMoney(markup.sellPrice / pricePerSfBase) : null,
    pricePerSfSource,
  };
}
