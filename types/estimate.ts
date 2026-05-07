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

export type FootingStepInputs = {
  count: number;
  stepHeightInches: number;
  stepWidthInches: number;
  stepLengthInches: number;
  extraConcreteCyOverride: number;
  extraFormworkSfOverride: number;
  laborHoursPerStepOverride: number;
};

export type AutoFillOptions = {
  vaporBarrierSfFromSlabSf: boolean;
  weldedWireFabricSfFromSlabSf: boolean;
};

export type QuantityCalcMode = "auto" | "manual";

export type BarSize =
  | "#3"
  | "#4"
  | "#5"
  | "#6"
  | "#7"
  | "#8"
  | "#9"
  | "#10"
  | "#11";

export type SlabReinforcementOption = "none" | "wwf" | "rebar";

export type ColumnFormOption = "round" | "rectangular";

export type QuantityCalculatorInputs = {
  footingWidthInches: number;
  footingDepthInches: number;
  continuousBarCount: number;
  footingBarSize: BarSize;
  stirrupTieSpacingInches: number;
  slabThicknessInches: number;
  slabReinforcementOption: SlabReinforcementOption;
  expansionJointLf: number;
  pumpRequired: boolean;
  finishingSf: number;
  wallHeightFeet: number;
  wallThicknessInches: number;
  verticalBarSpacingInches: number;
  horizontalBarSpacingInches: number;
  waterstopLf: number;
  pierColumnCount: number;
  diameterInches: number;
  pierColumnWidthInches: number;
  pierColumnDepthInches: number;
  pierColumnHeightFeet: number;
  verticalBarCount: number;
  columnBarSize: BarSize;
  tieSpacingInches: number;
  columnFormOption: ColumnFormOption;
  stairOverallRiseFeet: number;
  stairOverallRunFeet: number;
  stairTreadWidthFeet: number;
  stairRiserHeightInches: number;
  sidewalkWidthFeet: number;
  sidewalkLengthFeet: number;
  sidewalkThicknessInches: number;
  equipmentPadLengthFeet: number;
  equipmentPadWidthFeet: number;
  equipmentPadThicknessInches: number;
};

export type QuantityCalculatorModes = {
  concreteCy: QuantityCalcMode;
  rebarTons: QuantityCalcMode;
  squareFeet: QuantityCalcMode;
  linearFeet: QuantityCalcMode;
  formworkSf: QuantityCalcMode;
  formworkLf: QuantityCalcMode;
  vaporBarrierSf: QuantityCalcMode;
  vaporBarrierRolls: QuantityCalcMode;
  weldedWireFabricSf: QuantityCalcMode;
  wwfSheets: QuantityCalcMode;
  dowelsCount: QuantityCalcMode;
  waterstopLf: QuantityCalcMode;
  sawcutLf: QuantityCalcMode;
  expansionJointLf: QuantityCalcMode;
  curingCompoundSf: QuantityCalcMode;
  slabBolstersLf: QuantityCalcMode;
  pumpMobilizations: QuantityCalcMode;
};

export type QuantityCalculatorOverrides = {
  concreteCy: number;
  rebarTons: number;
  squareFeet: number;
  linearFeet: number;
  formworkSf: number;
  formworkLf: number;
  vaporBarrierSf: number;
  vaporBarrierRolls: number;
  weldedWireFabricSf: number;
  wwfSheets: number;
  dowelsCount: number;
  waterstopLf: number;
  sawcutLf: number;
  expansionJointLf: number;
  curingCompoundSf: number;
  slabBolstersLf: number;
  pumpMobilizations: number;
};

export type QuantityCalculatorWasteFactors = Partial<
  Record<keyof QuantityCalculatorModes, number>
>;

export type QuantityCalculator = {
  inputs: QuantityCalculatorInputs;
  modes: QuantityCalculatorModes;
  overrides: QuantityCalculatorOverrides;
  wasteFactors: QuantityCalculatorWasteFactors;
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

export type ConcreteMixKey =
  | "3000Psi"
  | "3500Psi"
  | "4000Psi"
  | "4500Psi"
  | "5000Psi"
  | "lightweight"
  | "flowableFill"
  | "custom";

export type AccessoryMaterialKey =
  | "rebar3x20"
  | "rebar4x20"
  | "rebar5x20"
  | "rebar6x20"
  | "mesh6x6W14"
  | "mesh6x6W21"
  | "mesh6x6W29"
  | "mesh4x4W4"
  | "spf2x4x16"
  | "spf2x6x16"
  | "spf2x8x16"
  | "syp2x12x16"
  | "cdxPlywood34"
  | "bboesPlyform34"
  | "phenolicPlywood34"
  | "poly6Mil20x100"
  | "poly10Mil20x100"
  | "yellowGuard10Mil14x210"
  | "yellowGuard15Mil14x140"
  | "stego10Mil14x210"
  | "stego15Mil14x140"
  | "stegoTape4x180"
  | "fiberExpansionBoard12"
  | "rebarCaps"
  | "slabBolster1"
  | "slabBolster15"
  | "slabBolster2"
  | "slabBolster3"
  | "duplexNails50Lb"
  | "markingPaint"
  | "markingChalk5Lb"
  | "masonLine500Ft";

export type AccessoryMaterialUnit =
  | "EA"
  | "SHT"
  | "RL"
  | "LF"
  | "BOX";

export type ConcreteAdditiveKey =
  | "winterHotWater"
  | "nonChlorideAccelerator"
  | "calciumChlorideAccelerator"
  | "retarder"
  | "midRangeWaterReducer"
  | "highRangeWaterReducer"
  | "airEntrainment"
  | "integralColor"
  | "corrosionInhibitor"
  | "shrinkageReducer"
  | "waterproofingAdmixture";

export type FiberReinforcementKey =
  | "microSyntheticFiber"
  | "macroSyntheticFiber"
  | "steelFiber"
  | "fiberMeshAllowance";

export type AdditionalAccessoryKey =
  | "keyway"
  | "sawcut"
  | "expansionJoint"
  | "controlJointFiller"
  | "cureCompound"
  | "sealer"
  | "anchorBolts"
  | "dowelBaskets"
  | "smoothDowels"
  | "sleevesBlockoutsAllowance"
  | "waterstop"
  | "chamferStrip"
  | "formRelease"
  | "concreteWashoutAllowance"
  | "smallToolsConsumablesAllowance";

export type AdditionalAccessoryUnit =
  | "LF"
  | "SF"
  | "EA"
  | "GAL"
  | "ALLOW";

export type DefaultRateTable = {
  concretePerCy: number;
  concreteMixPrices: Record<ConcreteMixKey, number>;
  accessoryMaterialPrices: Record<AccessoryMaterialKey, number>;
  concreteAdditivePrices: Record<ConcreteAdditiveKey, number>;
  fiberReinforcementPrices: Record<FiberReinforcementKey, number>;
  additionalAccessoryPrices: Record<AdditionalAccessoryKey, number>;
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

export type AssemblyAccessoryType =
  | "vaporBarrier"
  | "wwfWireMesh"
  | "reinforcementAccessory"
  | "formworkAccessory"
  | "jointSystem"
  | "sawcutting"
  | "expansionJoint"
  | "controlJointFiller"
  | "keyway"
  | "waterstop"
  | "dowels"
  | "anchorBolts"
  | "curingCompound"
  | "formRelease"
  | "rigidInsulation"
  | "chamferStrip"
  | "sleevesBlockoutsAllowance"
  | "smallToolsConsumablesAllowance"
  | "customAccessory";

export type AccessoryQuantityMode =
  | "autoSlabSf"
  | "autoConcreteCy"
  | "autoFootingLf"
  | "autoWallLf"
  | "autoWallSf"
  | "manual"
  | "allowance";

export type AssemblyAccessoryLineItem = {
  id: string;
  type: AssemblyAccessoryType;
  subtype: string;
  quantityMode: AccessoryQuantityMode;
  manualQuantity: number;
  wastePercent: number;
  unit: "SF" | "LF" | "CY" | "EA" | "GAL" | "RL" | "ALLOW";
  unitCost: number;
  included: boolean;
  note: string;
};

export type RebarCalculationType =
  | "continuousFootingLongitudinal"
  | "footingTransverseBars"
  | "slabEachWay"
  | "wallVerticalBars"
  | "wallHorizontalBars"
  | "dowelsStarters"
  | "stirrupsTies"
  | "matBars"
  | "manualBarCount"
  | "manualTonnage"
  | "allowance";

export type RebarAssemblyLineItem = {
  id: string;
  barSize: BarSize;
  calculationType: RebarCalculationType;
  spacingInches: number;
  lengthLf: number;
  areaSf: number;
  numberOfBars: number;
  matsLayers: number;
  lapWastePercent: number;
  manualTons: number;
  unitCostPerTon: number;
  included: boolean;
  note: string;
};

export type PumpPlacementLineItem = {
  id: string;
  type: string;
  quantity: number;
  unit: "EA" | "HR" | "LF" | "ALLOW";
  unitCost: number;
  notes: string;
};

export type MixAdderLineItem = {
  id: string;
  type: string;
  unitCostPerCy: number;
  included: boolean;
  notes: string;
};

export type AssemblyTotals = {
  concreteCost: number;
  rebarCost: number;
  accessoriesCost: number;
  subgradeBaseCost: number;
  footingStepsCost: number;
  footingStepsConcreteCost: number;
  footingStepsLaborCost: number;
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
  selectedConcreteMix: ConcreteMixKey;
  selectedConcreteAdditives: ConcreteAdditiveKey[];
  fiberIncluded: boolean;
  selectedFiberType: FiberReinforcementKey;
  fiberCostPerCy: number;
  quantityCalculator: QuantityCalculator;
  quantityInputs: AssemblyQuantityInputs;
  accessoryInputs: AccessoryInputs;
  accessoryLineItems: AssemblyAccessoryLineItem[];
  rebarAssemblyLines: RebarAssemblyLineItem[];
  pumpPlacementLineItems: PumpPlacementLineItem[];
  mixAdderLineItems: MixAdderLineItem[];
  slabSubgradeInputs: SlabSubgradeInputs;
  footingStepInputs: FootingStepInputs;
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

export type EstimateStatus = "Draft" | "Submitted" | "Awarded" | "Lost" | "No Bid";
export type GcRiskLevel =
  | "Low Risk"
  | "Neutral"
  | "Moderate Risk"
  | "High Risk"
  | "Severe Risk";

export type PricingRegion =
  | "Lynchburg Area"
  | "Charlottesville Area"
  | "Roanoke Area"
  | "Danville Area"
  | "Shenandoah Valley Area"
  | "Richmond Area"
  | "Farmville Area";

export type Estimate = {
  id: string;
  status: EstimateStatus;
  submittedBidAmount: number;
  bidDate: string;
  gcCustomerName: string;
  gcRiskLevel: GcRiskLevel;
  competitorLowBidder: string;
  bidTrackingNotes: string;
  followUpDate: string;
  createdAt: string;
  updatedAt: string;
  defaultRates: DefaultRateTable;
  projectName: string;
  location: string;
  jobsiteAddress: string;
  city: string;
  county: string;
  state: string;
  detectedPricingRegion: PricingRegion;
  manualPricingRegionOverride: PricingRegion | "";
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
  submittedBidAmount: number;
  bidDate: string;
  gcCustomerName: string;
  gcRiskLevel: GcRiskLevel;
  competitorLowBidder: string;
  bidTrackingNotes: string;
  followUpDate: string;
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
