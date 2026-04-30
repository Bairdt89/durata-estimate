export type CostBreakdown = {
  labor: number;
  concreteMaterial: number;
  rebarMaterial: number;
  accessories: number;
  subgradeBase: number;
  equipment: number;
  pumpTrucks: number;
  subcontractor: number;
  tax: number;
  overhead: number;
  profit: number;
};

export type PricingMode =
  | "selfPerform"
  | "subcontractedLaborOnly"
  | "subcontractedTurnkey";

export type QuantityField = keyof AssemblyQuantityInputs;
export type AccessoryField = keyof AccessoryInputs;
export type CostCategory =
  | "concreteMaterial"
  | "rebarMaterial"
  | "accessories"
  | "subgradeBase"
  | "labor"
  | "equipment"
  | "pumpTrucks"
  | "subcontractor";

export type AssemblyQuantityInputs = {
  concreteCy: number;
  rebarTons: number;
  squareFeet: number;
  linearFeet: number;
};

export type AccessoryInputs = {
  vaporBarrierSf: number;
  rigidInsulationSf: number;
  weldedWireFabricSf: number;
  dowelsCount: number;
  anchorBoltsCount: number;
  embedsAllowance: number;
  waterstopLf: number;
  keywayLf: number;
  sawcutLf: number;
  curingCompoundSf: number;
};

export type AccessoryUnitCosts = {
  vaporBarrierPerSf: number;
  rigidInsulationPerSf: number;
  weldedWireFabricPerSf: number;
  dowelEach: number;
  anchorBoltEach: number;
  waterstopPerLf: number;
  keywayPerLf: number;
  sawcutPerLf: number;
  curingCompoundPerSf: number;
};

export type PumpTruckInputs = {
  mobilizations: number;
  costPerMobilization: number;
  tiedToPourCount: boolean;
};

export type PumpPricingMode = "project" | "assembly";

export type SlabSubgradeInputs = {
  stoneBaseEnabled: boolean;
  stoneBaseQuantity: number;
  stoneBaseUnit: "CY" | "tons";
  stoneBaseUnitCost: number;
  gradingPrepEnabled: boolean;
  gradingPrepAllowance: number;
  compactionProofRollEnabled: boolean;
  compactionProofRollAllowance: number;
};

export type AutoFillOptions = {
  vaporBarrierSfFromSlabSf: boolean;
  weldedWireFabricSfFromSlabSf: boolean;
};

export type AssemblyUnitCosts = {
  concretePerCy: number;
  rebarPerTon: number;
  laborRatePerHour: number;
  laborHoursPerCy: number;
  equipment: number;
  subcontractor: number;
  accessories: AccessoryUnitCosts;
};

export type DefaultRateTable = {
  concretePerCy: number;
  rebarPerTon: number;
  vaporBarrierPerSf: number;
  rigidInsulationPerSf: number;
  weldedWireFabricPerSf: number;
  dowelEach: number;
  anchorBoltEach: number;
  waterstopPerLf: number;
  keywayPerLf: number;
  sawcutPerLf: number;
  curingCompoundPerSf: number;
  pumpMobilizationEach: number;
  laborRatePerHour: number;
  equipmentAllowance: number;
};

export type TaxToggles = {
  concreteMaterialTaxable: boolean;
  rebarMaterialTaxable: boolean;
  accessoriesTaxable: boolean;
  equipmentTaxable: boolean;
  subcontractorTaxable: boolean;
};

export type AssemblyTotals = {
  concreteCost: number;
  rebarCost: number;
  accessoriesCost: number;
  subgradeBaseCost: number;
  laborCost: number;
  equipmentCost: number;
  pumpTruckCost: number;
  subcontractorCost: number;
  taxableCost: number;
  taxCost: number;
  totalCost: number;
};

export type Assembly = {
  id: string;
  templateId: string;
  name: string;
  pricingMode: PricingMode;
  typicalQuantityFields: QuantityField[];
  typicalAccessoryFields: AccessoryField[];
  defaultCostCategories: CostCategory[];
  commonRiskFlags: string[];
  quantityInputs: AssemblyQuantityInputs;
  accessoryInputs: AccessoryInputs;
  slabSubgradeInputs: SlabSubgradeInputs;
  autoFillOptions: AutoFillOptions;
  pourCount: number;
  pumpTruckInputs: PumpTruckInputs;
  unitCosts: AssemblyUnitCosts;
  taxToggles: TaxToggles;
  calculatedTotals: AssemblyTotals;
};

export type AssemblyTemplate = {
  id: string;
  name: string;
  defaultPricingMode: PricingMode;
  typicalQuantityFields: QuantityField[];
  typicalAccessoryFields: AccessoryField[];
  defaultCostCategories: CostCategory[];
  defaultUnitCosts: Partial<
    Omit<AssemblyUnitCosts, "accessories"> & {
      accessories: Partial<AccessoryUnitCosts>;
    }
  >;
  riskFlags: string[];
};

export type RiskFlag = {
  id: string;
  label: string;
  checked: boolean;
  note: string;
};

export type EstimateStatus = "Draft" | "Submitted" | "Awarded" | "Lost";

export type Estimate = {
  id: string;
  status: EstimateStatus;
  createdAt: string;
  updatedAt: string;
  defaultRates: DefaultRateTable;
  projectName: string;
  location: string;
  date: string;
  preparedFor: string;
  proposalNumber: string;
  drawingDate: string;
  specificationDate: string;
  addendaReviewed: string;
  bidDueDate: string;
  proposalValidDays: number;
  showDetailedCostBreakdown: boolean;
  structuralDrawingsOnly: boolean;
  warrantyYears: number;
  includePayIfPaid: boolean;
  includeLiquidatedDamagesClause: boolean;
  termsVersion: "standard" | "fullProtective";
  projectSpecificTermNotes: string;
  customQualifications: string;
  projectSquareFeet: number;
  taxRatePercent: number;
  overheadPercent: number;
  profitPercent: number;
  pumpPricingMode: PumpPricingMode;
  projectPourCount: number;
  projectPumpTruckInputs: PumpTruckInputs;
  assemblies: Assembly[];
  riskFlags: RiskFlag[];
  costs: CostBreakdown;
};

export type SavedEstimate = {
  id: string;
  status: EstimateStatus;
  projectName: string;
  location: string;
  date: string;
  updatedAt: string;
  estimate: Estimate;
};

export type EstimateTotals = {
  labor: number;
  concreteMaterial: number;
  rebarMaterial: number;
  accessories: number;
  subgradeBase: number;
  equipment: number;
  pumpTrucks: number;
  subcontractor: number;
  tax: number;
  overhead: number;
  profit: number;
  totalCost: number;
  sellPrice: number;
  grossProfit: number;
  grossMarginPercent: number;
  pricePerSf: number | null;
  pricePerSfSource: "project" | "slab" | null;
};
