import type {
  Assembly,
  AssemblyTotals,
  AssemblyAccessoryLineItem,
  Estimate,
  EstimateTotals,
  MixAdderLineItem,
  PumpPlacementLineItem,
  PumpTruckInputs,
  RebarAssemblyLineItem,
  SlabSubgradeInputs,
} from "@/types/estimate";

const toMoney = (value: number) => Math.round(value * 100) / 100;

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

export function calculateConcreteCost(assembly: Assembly): number {
  const mixAdderCost = (assembly.mixAdderLineItems ?? []).reduce(
    (total, line) => total + calculateMixAdderLineCost(assembly, line),
    0,
  );

  return toMoney(
    assembly.quantityInputs.concreteCy * assembly.unitCosts.concretePerCy +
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
    assembly.quantityInputs.concreteCy *
      assembly.unitCosts.laborHoursPerCy *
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
    Math.max(0, assembly.quantityInputs.concreteCy) *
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
