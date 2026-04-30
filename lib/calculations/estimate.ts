import type {
  Assembly,
  AssemblyTotals,
  Estimate,
  EstimateTotals,
  PumpTruckInputs,
  SlabSubgradeInputs,
} from "@/types/estimate";

const toMoney = (value: number) => Math.round(value * 100) / 100;

export function calculateConcreteCost(assembly: Assembly): number {
  return toMoney(
    assembly.quantityInputs.concreteCy * assembly.unitCosts.concretePerCy,
  );
}

export function calculateRebarCost(assembly: Assembly): number {
  return toMoney(
    assembly.quantityInputs.rebarTons * assembly.unitCosts.rebarPerTon,
  );
}

export function calculateAccessoriesCost(assembly: Assembly): number {
  const inputs = assembly.accessoryInputs;
  const costs = assembly.unitCosts.accessories;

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
      inputs.curingCompoundSf * costs.curingCompoundPerSf,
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
    : calculatePumpTruckCost(assembly.pumpTruckInputs, assembly.pourCount);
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
