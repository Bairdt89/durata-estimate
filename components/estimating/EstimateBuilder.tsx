"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { FocusEvent } from "react";
import {
  calculateAccessoryLineBaseQuantity,
  calculateAccessoryLineCost,
  calculateAccessoryLineFinalQuantity,
  calculateAssemblyTotals,
  calculateEstimateTotals,
  calculateFootingFormworkLaborHours,
  calculateFootingSideFormworkSf,
  calculateFootingStepBaseConcreteCy,
  calculateFootingStepBaseFormworkSf,
  calculateFootingStepConcreteCy,
  calculateFootingStepFormworkSf,
  calculateFootingStepLaborHours,
  calculateMixAdderLineCost,
  calculatePumpPlacementLineCost,
  calculateRebarLineCost,
  calculateRebarLinePounds,
  calculateRebarLineTons,
} from "@/lib/calculations/estimate";
import {
  createSeniorEstimatorReview,
  createAssemblyAiReviewObject,
  createProductionEstimate,
  evaluateAssemblyIntelligence,
  expectedAccessoriesForAssembly,
  getAssemblyBenchmarks,
  getAssemblyWorkflowIntelligence,
  runAssemblyQaReview,
  type AssemblyBenchmarkRange,
  type SeniorEstimatorReviewItem,
} from "@/lib/estimating/assemblyRules";
import {
  createEstimatingLogicReview,
  type EstimatingLogicReviewItem,
  type EstimatingLogicReviewReport,
} from "@/lib/estimating/logicReview";
import { ProposalPreview } from "@/components/proposal/ProposalPreview";
import { assemblyTemplates } from "@/lib/data/assemblyTemplates";
import {
  additionalAccessoryLabels,
  additionalAccessoryOptions,
  additionalAccessoryUnits,
  accessoryMaterialGroups,
  accessoryMaterialLabels,
  accessoryMaterialOptions,
  accessoryMaterialUnits,
  concreteAdditiveLabels,
  concreteAdditiveOptions,
  concreteMixLabels,
  concreteMixOptions,
  defaultRateLabels,
  defaultRateTable,
  fiberReinforcementLabels,
  fiberReinforcementOptions,
} from "@/lib/data/defaultRates";
import {
  ESTIMATE_STORAGE_KEY,
  parseSavedEstimates,
  serializeSavedEstimates,
  toSavedEstimate,
} from "@/lib/storage/estimates";
import type {
  AccessoryInputs,
  AccessoryQuantityMode,
  AdditionalAccessoryKey,
  AssemblyAccessoryLineItem,
  AssemblyAccessoryType,
  AccessoryMaterialKey,
  AccessoryUnitCosts,
  Assembly,
  AssemblyTemplate,
  AssemblyUnitCosts,
  BarSize,
  ColumnFormOption,
  ConcreteAdditiveKey,
  ConcreteMixKey,
  CostCategory,
  DefaultRateTable,
  Estimate,
  EstimateStatus,
  FootingStepInputs,
  GcRiskLevel,
  FiberReinforcementKey,
  MixAdderLineItem,
  PumpPricingMode,
  PumpPlacementLineItem,
  PricingMode,
  PricingRegion,
  PumpTruckInputs,
  RebarAssemblyLineItem,
  RebarCalculationType,
  QuantityCalcMode,
  QuantityCalculator,
  QuantityCalculatorInputs,
  QuantityCalculatorModes,
  QuantityCalculatorOverrides,
  QuantityCalculatorWasteFactors,
  QuantityField,
  RiskFlag,
  SavedEstimate,
  SlabReinforcementOption,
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
  "No Bid",
];

const assemblyDetailTabs = [
  "Takeoff",
  "Scope Check",
  "Pricing",
  "Accessories",
  "Rebar",
  "Pump",
  "Joints",
  "Mix Adders",
  "Equipment",
  "Calculations",
  "Audit",
  "Summary",
] as const;

const builderDashboardTabs = [
  { id: "estimate", label: "Estimate" },
  { id: "pricing", label: "Pricing" },
  { id: "bidStrategy", label: "Bid Strategy" },
  { id: "qaRisk", label: "QA / Risk" },
  { id: "savedBids", label: "Saved Bids" },
] as const;

type BuilderDashboardTab = (typeof builderDashboardTabs)[number]["id"];

const estimateWorkflowSteps = [
  { id: "takeoff", label: "1. Takeoff", shortLabel: "Takeoff" },
  { id: "suggestions", label: "2. Scope Check", shortLabel: "Scope Check" },
  { id: "pricing", label: "3. Pricing", shortLabel: "Pricing" },
  { id: "bid", label: "4. Margin", shortLabel: "Margin" },
  { id: "qa", label: "5. Final Review", shortLabel: "Final Review" },
] as const;

type EstimateWorkflowStep = (typeof estimateWorkflowSteps)[number]["id"];

const gcRiskLevels: GcRiskLevel[] = [
  "Low Risk",
  "Neutral",
  "Moderate Risk",
  "High Risk",
  "Severe Risk",
];

const equipmentUnits = ["EA", "DAY", "WK", "HR", "ALLOW"] as const;
const pumpPlacementUnits = ["EA", "HR", "LF", "ALLOW"] as const;

type EquipmentUnit = (typeof equipmentUnits)[number];
type EquipmentCategory = "rented" | "owned";

type EquipmentLineItem = {
  id: string;
  category: EquipmentCategory;
  type: string;
  quantity: number;
  unit: EquipmentUnit;
  rentalRate: number;
  rentalDuration: number;
  deliveryPickupCost: number;
  fuelAllowance: number;
  internalRate: number;
  internalDuration: number;
  maintenanceAllowance: number;
  notes: string;
};

type AssemblyWithEquipmentLineItems = Assembly & {
  equipmentLineItems?: EquipmentLineItem[];
};

type FormworkMethod =
  | "earthFormed"
  | "formedOneSide"
  | "formedBothSides"
  | "formedAllSides";

type AssemblyWithFormworkDecision = Assembly & {
  formworkMethod?: FormworkMethod;
};

const formworkMethodLabels: Record<FormworkMethod, string> = {
  earthFormed: "Earth formed",
  formedOneSide: "Formed one side",
  formedBothSides: "Formed both sides",
  formedAllSides: "Formed all sides",
};

const rentedEquipmentTypeOptions = [
  "Laser screed rental",
  "Power trowel rental",
  "Formwork rental",
  "Shoring / bracing rental",
  "Telehandler rental",
  "Excavator rental",
  "Skid steer rental",
];

const pumpPlacementTypeOptions = [
  "Boom pump",
  "Line pump",
  "Crane bucket",
  "Tailgate",
  "Conveyor / telebelt",
  "Telebelt",
  "Georgia buggy",
  "No pump required",
  "Slickline / extra hose allowance",
  "Washout box",
  "Standby time",
  "Pump minimum charge",
];

const mixAdderTypeOptions = [
  "Air entrainment",
  "Fiber",
  "Accelerator",
  "Retarder",
  "Hot water",
  "Mid-range water reducer",
  "High-range water reducer",
  "SCC",
  "Lightweight concrete",
  "Pump mix adder",
  "Winter mix adder",
];

const rebarPresetOptions = [
  "Spread footing - 2 continuous bars",
  "Spread footing - 4 continuous bars",
  "Spread footing cage with ties/stirrups",
  "Continuous footing",
  "Wall - single curtain",
  "Wall - double curtain",
  "Wall - boundary steel zones",
  "CIP wall",
  "SOG - WWF light duty",
  "SOG - WWF heavy duty",
  "SOG - #4 @ 18 EW",
  "SOG - #5 @ 12 EW",
  "SOG - macro fiber only",
  "Slab-on-grade reinforcement",
  "Grade beam",
  "Column - light cage",
  "Column - moderate cage",
  "Column - heavy cage",
  "Column",
  "Elevated Slab-on-Forms",
  "Slab-on-Deck",
] as const;

type RebarPreset = (typeof rebarPresetOptions)[number];

const ownedEquipmentTypeOptions = [
  "Company truck",
  "Trailer",
  "Concrete saw",
  "Vibrator",
  "Walk-behind trowel",
  "Skid steer",
  "Mini excavator",
  "Generator",
  "Small tools allowance",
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

const blankFootingStepInputs: FootingStepInputs = {
  count: 0,
  stepHeightInches: 0,
  stepWidthInches: 0,
  stepLengthInches: 0,
  extraConcreteCyOverride: 0,
  extraFormworkSfOverride: 0,
  laborHoursPerStepOverride: 0,
};

const blankQuantityCalculatorInputs: QuantityCalculatorInputs = {
  footingWidthInches: 24,
  footingDepthInches: 12,
  continuousBarCount: 2,
  footingBarSize: "#5",
  stirrupTieSpacingInches: 0,
  slabThicknessInches: 4,
  slabReinforcementOption: "wwf",
  expansionJointLf: 0,
  pumpRequired: false,
  finishingSf: 0,
  wallHeightFeet: 8,
  wallThicknessInches: 8,
  verticalBarSpacingInches: 16,
  horizontalBarSpacingInches: 16,
  waterstopLf: 0,
  pierColumnCount: 1,
  diameterInches: 18,
  pierColumnWidthInches: 18,
  pierColumnDepthInches: 18,
  pierColumnHeightFeet: 8,
  verticalBarCount: 4,
  columnBarSize: "#5",
  tieSpacingInches: 12,
  columnFormOption: "rectangular",
  stairOverallRiseFeet: 0,
  stairOverallRunFeet: 0,
  stairTreadWidthFeet: 4,
  stairRiserHeightInches: 7,
  sidewalkWidthFeet: 5,
  sidewalkLengthFeet: 0,
  sidewalkThicknessInches: 4,
  equipmentPadLengthFeet: 0,
  equipmentPadWidthFeet: 0,
  equipmentPadThicknessInches: 6,
};

const blankQuantityCalculatorModes: QuantityCalculatorModes = {
  concreteCy: "auto",
  rebarTons: "auto",
  squareFeet: "auto",
  linearFeet: "auto",
  formworkSf: "auto",
  formworkLf: "auto",
  vaporBarrierSf: "auto",
  vaporBarrierRolls: "auto",
  weldedWireFabricSf: "auto",
  wwfSheets: "auto",
  dowelsCount: "auto",
  waterstopLf: "auto",
  sawcutLf: "auto",
  expansionJointLf: "auto",
  curingCompoundSf: "auto",
  slabBolstersLf: "auto",
  pumpMobilizations: "auto",
};

const blankQuantityCalculatorOverrides: QuantityCalculatorOverrides = {
  concreteCy: 0,
  rebarTons: 0,
  squareFeet: 0,
  linearFeet: 0,
  formworkSf: 0,
  formworkLf: 0,
  vaporBarrierSf: 0,
  vaporBarrierRolls: 0,
  weldedWireFabricSf: 0,
  wwfSheets: 0,
  dowelsCount: 0,
  waterstopLf: 0,
  sawcutLf: 0,
  expansionJointLf: 0,
  curingCompoundSf: 0,
  slabBolstersLf: 0,
  pumpMobilizations: 0,
};

const blankQuantityCalculatorWasteFactors: QuantityCalculatorWasteFactors = {};

const rebarWeightPerFoot: Record<BarSize, number> = {
  "#3": 0.376,
  "#4": 0.668,
  "#5": 1.043,
  "#6": 1.502,
  "#7": 2.044,
  "#8": 2.67,
  "#9": 3.4,
  "#10": 4.303,
  "#11": 5.313,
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
  rebarTons: "Manual rebar tons override",
  squareFeet: "SF",
  linearFeet: "LF",
};

const accessoryFieldLabels: Record<keyof AccessoryInputs, string> = {
  vaporBarrierSf: "Vapor barrier SF",
  rigidInsulationSf: "Rigid insulation SF",
  weldedWireFabricSf: "WWF SF",
  dowelsCount: "Dowels count",
  anchorBoltsCount: "Anchor bolts count",
  embedsAllowance: "Misc accessories allowance",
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

const assemblyAccessoryTypeOptions: AssemblyAccessoryType[] = [
  "vaporBarrier",
  "wwfWireMesh",
  "reinforcementAccessory",
  "formworkAccessory",
  "jointSystem",
  "sawcutting",
  "expansionJoint",
  "controlJointFiller",
  "keyway",
  "waterstop",
  "dowels",
  "anchorBolts",
  "curingCompound",
  "formRelease",
  "rigidInsulation",
  "chamferStrip",
  "sleevesBlockoutsAllowance",
  "smallToolsConsumablesAllowance",
  "customAccessory",
];

const assemblyAccessoryTypeLabels: Record<AssemblyAccessoryType, string> = {
  vaporBarrier: "Vapor barrier",
  wwfWireMesh: "WWF / wire mesh",
  reinforcementAccessory: "Reinforcement accessory",
  formworkAccessory: "Formwork accessory",
  jointSystem: "Sawcut / joint system",
  sawcutting: "Sawcutting",
  expansionJoint: "Expansion joint",
  controlJointFiller: "Control joint filler",
  keyway: "Keyway",
  waterstop: "Waterstop",
  dowels: "Dowels",
  anchorBolts: "Anchor bolts",
  curingCompound: "Curing compound",
  formRelease: "Form release",
  rigidInsulation: "Rigid insulation",
  chamferStrip: "Chamfer strip",
  sleevesBlockoutsAllowance: "Sleeves/blockouts allowance",
  smallToolsConsumablesAllowance: "Small tools/consumables allowance",
  customAccessory: "Custom accessory",
};

const coreAccessoryTypes: AssemblyAccessoryType[] = [
  "vaporBarrier",
  "wwfWireMesh",
  "sawcutting",
  "expansionJoint",
  "controlJointFiller",
  "keyway",
  "waterstop",
  "dowels",
  "anchorBolts",
  "curingCompound",
  "formRelease",
  "rigidInsulation",
  "chamferStrip",
  "sleevesBlockoutsAllowance",
  "smallToolsConsumablesAllowance",
  "customAccessory",
];

type AccessorySubtypeDefinition = {
  value: string;
  label: string;
  unit: AssemblyAccessoryLineItem["unit"];
  quantityMode: AccessoryQuantityMode;
  wastePercent: number;
  unitCost: (rates: DefaultRateTable) => number;
};

const standardAccessorySubtype = "standard";

const accessorySubtypeDefinitions: Partial<
  Record<AssemblyAccessoryType, AccessorySubtypeDefinition[]>
> = {
  wwfWireMesh: [
    {
      value: "mesh6x6W14",
      label: "6x6 W1.4/W1.4 10GA 5x10 mat",
      unit: "EA",
      quantityMode: "autoSlabSf",
      wastePercent: 10,
      unitCost: (rates) => rates.accessoryMaterialPrices.mesh6x6W14,
    },
    {
      value: "mesh6x6W21",
      label: "6x6 W2.1/W2.1 8GA 5x10 mat",
      unit: "EA",
      quantityMode: "autoSlabSf",
      wastePercent: 10,
      unitCost: (rates) => rates.accessoryMaterialPrices.mesh6x6W21,
    },
    {
      value: "mesh6x6W29",
      label: "6x6 W2.9/W2.9 5x10 mat",
      unit: "EA",
      quantityMode: "autoSlabSf",
      wastePercent: 10,
      unitCost: (rates) => rates.accessoryMaterialPrices.mesh6x6W29,
    },
    {
      value: "mesh4x4W4",
      label: "4x4 W4.0/W4.0 5x10 mat",
      unit: "EA",
      quantityMode: "autoSlabSf",
      wastePercent: 10,
      unitCost: (rates) => rates.accessoryMaterialPrices.mesh4x4W4,
    },
    {
      value: "customWwf",
      label: "Custom WWF / wire mesh",
      unit: "SF",
      quantityMode: "manual",
      wastePercent: 10,
      unitCost: () => 0,
    },
  ],
  vaporBarrier: [
    {
      value: "poly10Mil20x100",
      label: "10 mil vapor barrier",
      unit: "RL",
      quantityMode: "autoSlabSf",
      wastePercent: 10,
      unitCost: (rates) => rates.accessoryMaterialPrices.poly10Mil20x100,
    },
    {
      value: "yellowGuard15Mil14x140",
      label: "15 mil vapor barrier",
      unit: "RL",
      quantityMode: "autoSlabSf",
      wastePercent: 10,
      unitCost: (rates) => rates.accessoryMaterialPrices.yellowGuard15Mil14x140,
    },
    {
      value: "custom20MilVaporBarrier",
      label: "20 mil vapor barrier",
      unit: "RL",
      quantityMode: "autoSlabSf",
      wastePercent: 10,
      unitCost: () => 0,
    },
    {
      value: "stego10Mil14x210",
      label: "Stego 10 mil",
      unit: "RL",
      quantityMode: "autoSlabSf",
      wastePercent: 10,
      unitCost: (rates) => rates.accessoryMaterialPrices.stego10Mil14x210,
    },
    {
      value: "stego15Mil14x140",
      label: "Stego 15 mil",
      unit: "RL",
      quantityMode: "autoSlabSf",
      wastePercent: 10,
      unitCost: (rates) => rates.accessoryMaterialPrices.stego15Mil14x140,
    },
    {
      value: "stegoTape4x180",
      label: "Stego tape",
      unit: "RL",
      quantityMode: "manual",
      wastePercent: 0,
      unitCost: (rates) => rates.accessoryMaterialPrices.stegoTape4x180,
    },
    {
      value: "customVaporBarrier",
      label: "Custom vapor barrier",
      unit: "SF",
      quantityMode: "manual",
      wastePercent: 10,
      unitCost: () => 0,
    },
  ],
  dowels: [
    {
      value: "smoothDowels",
      label: "Smooth dowels",
      unit: "EA",
      quantityMode: "manual",
      wastePercent: 5,
      unitCost: (rates) => rates.additionalAccessoryPrices.smoothDowels,
    },
    {
      value: "rebarDowel4",
      label: "#4 rebar dowels",
      unit: "EA",
      quantityMode: "manual",
      wastePercent: 5,
      unitCost: (rates) => rates.dowelEach,
    },
    {
      value: "rebarDowel5",
      label: "#5 rebar dowels",
      unit: "EA",
      quantityMode: "manual",
      wastePercent: 5,
      unitCost: (rates) => rates.dowelEach,
    },
    {
      value: "rebarDowel6",
      label: "#6 rebar dowels",
      unit: "EA",
      quantityMode: "manual",
      wastePercent: 5,
      unitCost: (rates) => rates.dowelEach,
    },
    {
      value: "dowelBaskets",
      label: "Dowel baskets",
      unit: "EA",
      quantityMode: "manual",
      wastePercent: 5,
      unitCost: (rates) => rates.additionalAccessoryPrices.dowelBaskets,
    },
    {
      value: "customDowel",
      label: "Custom dowel",
      unit: "EA",
      quantityMode: "manual",
      wastePercent: 5,
      unitCost: () => 0,
    },
  ],
  reinforcementAccessory: [
    { value: "tieWire", label: "Tie wire", unit: "ALLOW", quantityMode: "allowance", wastePercent: 10, unitCost: () => 0 },
    { value: "slabBolsters", label: "Slab bolsters", unit: "LF", quantityMode: "autoSlabSf", wastePercent: 10, unitCost: (rates) => rates.accessoryMaterialPrices.slabBolster15 },
    { value: "highChairs", label: "High chairs", unit: "EA", quantityMode: "manual", wastePercent: 10, unitCost: () => 0 },
    { value: "continuousHighChairs", label: "Continuous high chairs", unit: "LF", quantityMode: "autoSlabSf", wastePercent: 10, unitCost: () => 0 },
    { value: "dobies", label: "Dobies", unit: "EA", quantityMode: "manual", wastePercent: 10, unitCost: () => 0 },
    { value: "spacerWheels", label: "Spacer wheels", unit: "EA", quantityMode: "manual", wastePercent: 10, unitCost: () => 0 },
    { value: "rebarCaps", label: "Rebar caps", unit: "EA", quantityMode: "manual", wastePercent: 5, unitCost: (rates) => rates.accessoryMaterialPrices.rebarCaps },
    { value: "dowelBaskets", label: "Dowel baskets", unit: "EA", quantityMode: "manual", wastePercent: 5, unitCost: (rates) => rates.additionalAccessoryPrices.dowelBaskets },
    { value: "smoothDowels", label: "Smooth dowels", unit: "EA", quantityMode: "manual", wastePercent: 5, unitCost: (rates) => rates.additionalAccessoryPrices.smoothDowels },
    { value: "rebarDowel4", label: "#4 dowels", unit: "EA", quantityMode: "manual", wastePercent: 5, unitCost: (rates) => rates.dowelEach },
    { value: "rebarDowel5", label: "#5 dowels", unit: "EA", quantityMode: "manual", wastePercent: 5, unitCost: (rates) => rates.dowelEach },
    { value: "rebarDowel6", label: "#6 dowels", unit: "EA", quantityMode: "manual", wastePercent: 5, unitCost: (rates) => rates.dowelEach },
  ],
  formworkAccessory: [
    { value: "formRelease", label: "Form release", unit: "GAL", quantityMode: "autoWallSf", wastePercent: 5, unitCost: (rates) => rates.additionalAccessoryPrices.formRelease },
    { value: "chamferStrip", label: "Chamfer strip", unit: "LF", quantityMode: "autoWallLf", wastePercent: 10, unitCost: (rates) => rates.additionalAccessoryPrices.chamferStrip },
    { value: "formTies", label: "Form ties", unit: "EA", quantityMode: "manual", wastePercent: 10, unitCost: () => 0 },
    { value: "stakes", label: "Stakes", unit: "EA", quantityMode: "autoFootingLf", wastePercent: 10, unitCost: () => 0 },
    { value: "duplexNails", label: "Duplex nails", unit: "ALLOW", quantityMode: "allowance", wastePercent: 0, unitCost: (rates) => rates.accessoryMaterialPrices.duplexNails50Lb },
    { value: "screws", label: "Screws", unit: "ALLOW", quantityMode: "allowance", wastePercent: 0, unitCost: () => 0 },
    { value: "plywood", label: "Plywood", unit: "EA", quantityMode: "manual", wastePercent: 10, unitCost: (rates) => rates.accessoryMaterialPrices.cdxPlywood34 },
    { value: "lumber", label: "Lumber", unit: "EA", quantityMode: "manual", wastePercent: 10, unitCost: (rates) => rates.accessoryMaterialPrices.spf2x6x16 },
    { value: "strongbacksWalers", label: "Strongbacks / walers", unit: "LF", quantityMode: "autoWallLf", wastePercent: 10, unitCost: () => 0 },
  ],
  jointSystem: [
    { value: "earlyEntrySawcut", label: "Early-entry sawcut", unit: "LF", quantityMode: "autoSlabSf", wastePercent: 5, unitCost: (rates) => rates.sawcutPerLf },
    { value: "conventionalSawcut", label: "Conventional sawcut", unit: "LF", quantityMode: "autoSlabSf", wastePercent: 5, unitCost: (rates) => rates.sawcutPerLf },
    { value: "expansionJointFiller", label: "Expansion joint filler", unit: "LF", quantityMode: "manual", wastePercent: 5, unitCost: (rates) => rates.additionalAccessoryPrices.expansionJoint },
    { value: "isolationJoint", label: "Isolation joint", unit: "LF", quantityMode: "manual", wastePercent: 5, unitCost: () => 0 },
    { value: "controlJointFiller", label: "Control joint filler", unit: "LF", quantityMode: "manual", wastePercent: 5, unitCost: (rates) => rates.additionalAccessoryPrices.controlJointFiller },
    { value: "sealant", label: "Sealant", unit: "LF", quantityMode: "manual", wastePercent: 5, unitCost: (rates) => rates.additionalAccessoryPrices.sealer },
  ],
};

const accessoryQuantityModeOptions: AccessoryQuantityMode[] = [
  "autoSlabSf",
  "autoConcreteCy",
  "autoFootingLf",
  "autoWallLf",
  "autoWallSf",
  "manual",
  "allowance",
];

const accessoryQuantityModeLabels: Record<AccessoryQuantityMode, string> = {
  autoSlabSf: "Auto from slab SF",
  autoConcreteCy: "Auto from concrete CY",
  autoFootingLf: "Auto from footing LF",
  autoWallLf: "Auto from wall LF",
  autoWallSf: "Auto from wall SF",
  manual: "Manual quantity",
  allowance: "Allowance",
};

const rebarCalculationTypeOptions: RebarCalculationType[] = [
  "continuousFootingLongitudinal",
  "footingTransverseBars",
  "slabEachWay",
  "wallVerticalBars",
  "wallHorizontalBars",
  "dowelsStarters",
  "stirrupsTies",
  "matBars",
  "manualBarCount",
  "manualTonnage",
  "allowance",
];

const rebarCalculationTypeLabels: Record<RebarCalculationType, string> = {
  continuousFootingLongitudinal: "Continuous footing longitudinal bars",
  footingTransverseBars: "Footing transverse bars",
  slabEachWay: "Slab reinforcing each way",
  wallVerticalBars: "Wall vertical bars",
  wallHorizontalBars: "Wall horizontal bars",
  dowelsStarters: "Dowels / starters",
  stirrupsTies: "Stirrups / ties",
  matBars: "Mat bars",
  manualBarCount: "Manual bar count",
  manualTonnage: "Manual tonnage",
  allowance: "Allowance",
};

const rebarBarSizes: BarSize[] = [
  "#3",
  "#4",
  "#5",
  "#6",
  "#7",
  "#8",
  "#9",
  "#10",
  "#11",
];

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
  severity?: "critical" | "warning" | "info";
  confidence?: number;
  why?: string;
  typicalRange?: string;
};

type AssemblyQaStatus = "Passed" | "Failed" | "Needs Review";
type AssemblyQaFilter = "All" | AssemblyQaStatus;

type AssemblyQaTestResult = {
  id: string;
  assemblyType: string;
  status: AssemblyQaStatus;
  explanation: string;
  rebarMode: string;
  sampleInputs: string[];
  concreteCy: number;
  rebarTons: number;
  accessorySummary: string[];
  formworkAssumptions: string[];
  laborAssumptions: string[];
  pumpEquipmentAssumptions: string[];
  totalCost: number;
  sellPrice: number;
  marginPercent: number;
  warnings: GuardrailWarning[];
  passChecks: string[];
  reviewChecks: string[];
  failChecks: string[];
};

type ProjectQaStatus = "Ready" | "Needs Review" | "High Risk";

type ProjectQaSummary = {
  status: ProjectQaStatus;
  missingCoreCosts: string[];
  checkedRiskItems: string[];
  proposalReminders: string[];
};

type EstimatorChallengeSummary = {
  whatCouldGoWrong: string[];
  whatIsMissing: string[];
  whereAreYouLight: string[];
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

type SavedEstimatesDashboardSummary = {
  total: number;
  submitted: number;
  awarded: number;
  lost: number;
  totalBidVolume: number;
  awardedVolume: number;
  winRate: number | null;
};

type PricingSourceTag =
  | "regional price book"
  | "imported supplier sheet"
  | "default baseline"
  | "manual override";

type RegionalPriceRecord = {
  region: PricingRegion;
  supplier: string;
  category: string;
  itemName: string;
  unit: string;
  price: number;
  sourceFileName: string;
  effectiveDate: string;
  dateImported: string;
  notes: string;
};

const CALIBRATION_RECORD_STORAGE_KEY = "durata_calibration_records";
const REGIONAL_PRICE_BOOK_STORAGE_KEY = "durata_regional_price_books";

const pricingRegions: PricingRegion[] = [
  "Lynchburg Area",
  "Charlottesville Area",
  "Roanoke Area",
  "Danville Area",
  "Shenandoah Valley Area",
  "Richmond Area",
  "Farmville Area",
];

const regionKeywords: Record<PricingRegion, string[]> = {
  "Lynchburg Area": [
    "lynchburg",
    "bedford",
    "amherst",
    "campbell",
    "appomattox",
  ],
  "Charlottesville Area": [
    "charlottesville",
    "albemarle",
    "greene",
    "nelson",
    "fluvanna",
    "louisa",
  ],
  "Roanoke Area": [
    "roanoke",
    "salem",
    "botetourt",
    "montgomery",
    "christiansburg",
    "blacksburg",
  ],
  "Danville Area": [
    "danville",
    "pittsylvania",
    "martinsville",
    "henry",
    "halifax",
  ],
  "Shenandoah Valley Area": [
    "harrisonburg",
    "staunton",
    "waynesboro",
    "rockingham",
    "augusta",
    "shenandoah",
    "winchester",
    "frederick",
  ],
  "Richmond Area": [
    "richmond",
    "henrico",
    "chesterfield",
    "hanover",
    "goochland",
    "powhatan",
    "petersburg",
  ],
  "Farmville Area": [
    "farmville",
    "prince edward",
    "buckingham",
    "cumberland",
    "charlotte",
  ],
};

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

const gcRiskMarginAdjustments: Record<
  GcRiskLevel,
  { min: number; max: number; target: number; label: string }
> = {
  "Low Risk": {
    min: 0,
    max: 0,
    target: 0,
    label: "No GC risk adjustment",
  },
  Neutral: {
    min: 0,
    max: 0,
    target: 0,
    label: "No GC risk adjustment",
  },
  "Moderate Risk": {
    min: 0.5,
    max: 0.5,
    target: 0.5,
    label: "+0.5% suggested margin",
  },
  "High Risk": {
    min: 1,
    max: 1.5,
    target: 1.25,
    label: "+1% to +1.5% suggested margin",
  },
  "Severe Risk": {
    min: 2,
    max: 2.5,
    target: 2.25,
    label: "+2%+ suggested margin",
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
  "slab on deck": "slab-on-deck",
  "slab-on-deck": "slab-on-deck",
  "deck slab": "slab-on-deck",
  sod: "slab-on-deck",
  "elevated slab": "elevated-slab",
  "elevated slabs": "elevated-slab",
  "elevated slab on forms": "elevated-slab",
  "elevated slab-on-forms": "elevated-slab",
  "slab on forms": "elevated-slab",
  wall: "cip-walls",
  walls: "cip-walls",
  "cip wall": "cip-walls",
  "cip walls": "cip-walls",
  column: "columns",
  columns: "columns",
  pier: "concrete-piers",
  piers: "concrete-piers",
  "concrete pier": "concrete-piers",
  "concrete piers": "concrete-piers",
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

function cloneQuantityCalculator(value?: Partial<QuantityCalculator>): QuantityCalculator {
  return {
    inputs: {
      ...blankQuantityCalculatorInputs,
      ...(value?.inputs ?? {}),
    },
    modes: {
      ...blankQuantityCalculatorModes,
      ...(value?.modes ?? {}),
    },
    overrides: {
      ...blankQuantityCalculatorOverrides,
      ...(value?.overrides ?? {}),
    },
    wasteFactors: {
      ...blankQuantityCalculatorWasteFactors,
      ...(value?.wasteFactors ?? {}),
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

function isPumpEquipmentType(type: string) {
  return type.trim().toLowerCase() === "pump truck mobilization";
}

function equipmentLineTotal(item: EquipmentLineItem) {
  const quantity = Math.max(0, item.quantity);

  if (item.category === "owned") {
    return (
      quantity * Math.max(0, item.internalRate) * Math.max(0, item.internalDuration) +
      Math.max(0, item.fuelAllowance) +
      Math.max(0, item.maintenanceAllowance)
    );
  }

  return (
    quantity * Math.max(0, item.rentalRate) * Math.max(0, item.rentalDuration) +
    Math.max(0, item.deliveryPickupCost) +
    Math.max(0, item.fuelAllowance)
  );
}

function nonPumpEquipmentTotal(items: EquipmentLineItem[]) {
  return items
    .filter((item) => !isPumpEquipmentType(item.type))
    .reduce((total, item) => total + equipmentLineTotal(item), 0);
}

function equipmentSubtotalByCategory(
  items: EquipmentLineItem[],
  category: EquipmentCategory,
) {
  return items
    .filter((item) => item.category === category)
    .reduce((total, item) => total + equipmentLineTotal(item), 0);
}

function mergeDuplicatePumpEquipmentItems(items: EquipmentLineItem[]) {
  let mergedPumpItem: EquipmentLineItem | null = null;
  let duplicateCount = 0;
  const nextItems: EquipmentLineItem[] = [];

  items.forEach((item) => {
    if (!isPumpEquipmentType(item.type)) {
      nextItems.push(item);
      return;
    }

    if (!mergedPumpItem) {
      mergedPumpItem = {
        ...item,
        category: "rented",
        unit: "EA",
      };
      nextItems.push(mergedPumpItem);
      return;
    }

    duplicateCount += 1;
    mergedPumpItem.quantity += Math.max(0, item.quantity);
    mergedPumpItem.rentalRate = Math.max(
      mergedPumpItem.rentalRate,
      item.rentalRate,
    );
    mergedPumpItem.rentalDuration = Math.max(
      mergedPumpItem.rentalDuration,
      item.rentalDuration,
    );
    mergedPumpItem.deliveryPickupCost += Math.max(0, item.deliveryPickupCost);
    mergedPumpItem.fuelAllowance += Math.max(0, item.fuelAllowance);
    mergedPumpItem.notes = [mergedPumpItem.notes, item.notes]
      .filter(Boolean)
      .join("; ");
  });

  return {
    items: nextItems,
    duplicateCount,
  };
}

function defaultEquipmentTypesForAssembly(assembly: Assembly) {
  const templateId = assembly.templateId.toLowerCase();
  const name = assembly.name.toLowerCase();

  if (templateId.includes("slab-on-grade") || name.includes("slab-on-grade")) {
    const rented = ["Laser screed rental", "Power trowel rental"];
    const owned = ["Concrete saw"];

    if (assembly.slabSubgradeInputs.stoneBaseEnabled) {
      rented.push("Skid steer rental");
    }

    return { rented, owned };
  }

  if (
    templateId.includes("elevated-slab") ||
    name.includes("slab-on-forms") ||
    name.includes("elevated slab")
  ) {
    return {
      rented: [
        "Formwork rental",
        "Shoring / bracing rental",
        "Telehandler rental",
      ],
      owned: ["Vibrator", "Small tools allowance"],
    };
  }

  if (
    templateId.includes("slab-on-deck") ||
    name.includes("slab-on-deck") ||
    name.includes("metal deck")
  ) {
    return {
      rented: ["Power trowel rental"],
      owned: ["Vibrator", "Concrete saw"],
    };
  }

  if (templateId.includes("wall") || name.includes("wall")) {
    return {
      rented: [
        "Formwork rental",
        "Shoring / bracing rental",
        "Telehandler rental",
      ],
      owned: ["Vibrator"],
    };
  }

  if (
    templateId.includes("column") ||
    templateId.includes("pier") ||
    name.includes("column") ||
    name.includes("pier")
  ) {
    return {
      rented: ["Formwork rental"],
      owned: ["Vibrator"],
    };
  }

  if (templateId.includes("footing") || name.includes("footing")) {
    return {
      rented: ["Skid steer rental"],
      owned: ["Vibrator", "Mini excavator", "Small tools allowance"],
    };
  }

  return {
    rented: [],
    owned: ["Small tools allowance"],
  };
}

function createEquipmentLineItem(
  type: string,
  category: EquipmentCategory,
  assembly: Assembly,
  rates: DefaultRateTable,
): EquipmentLineItem {
  const pumpItem = isPumpEquipmentType(type);

  return {
    id: createClientId("equipment"),
    category,
    type,
    quantity: pumpItem ? Math.max(1, assembly.pourCount || 1) : 0,
    unit: pumpItem ? "EA" : "ALLOW",
    rentalRate: pumpItem
      ? assembly.pumpTruckInputs.costPerMobilization || rates.pumpMobilizationEach
      : 0,
    rentalDuration: 1,
    deliveryPickupCost: 0,
    fuelAllowance: 0,
    internalRate: 0,
    internalDuration: 1,
    maintenanceAllowance: 0,
    notes: "",
  };
}

function defaultEquipmentLineItemsForAssembly(
  assembly: Assembly,
  rates: DefaultRateTable,
) {
  void assembly;
  void rates;
  return [];
}

function normalizeEquipmentLineItems(
  value: unknown,
  assembly: Assembly,
  rates: DefaultRateTable,
) {
  if (!Array.isArray(value) || value.length === 0) {
    return [];
  }

  return value.map((item, index) => {
    const raw = item && typeof item === "object" ? item : {};
    const record = raw as Partial<EquipmentLineItem> & {
      unitCost?: number;
    };
    const type =
      typeof record.type === "string" && record.type.trim()
        ? record.type
        : "Misc equipment allowance";
    const category: EquipmentCategory =
      record.category === "owned" ||
      (!record.category && ownedEquipmentTypeOptions.includes(type))
        ? "owned"
        : "rented";
    const unit = equipmentUnits.includes(record.unit as EquipmentUnit)
      ? (record.unit as EquipmentUnit)
      : "ALLOW";
    const legacyUnitCost = Math.max(0, Number(record.unitCost) || 0);

    return {
      id:
        typeof record.id === "string" && record.id.trim()
          ? record.id
          : `${assembly.id}-equipment-${index}`,
      category,
      type,
      quantity: Math.max(0, Number(record.quantity) || 0),
      unit,
      rentalRate: Math.max(0, Number(record.rentalRate) || legacyUnitCost),
      rentalDuration: Math.max(0, Number(record.rentalDuration) || 1),
      deliveryPickupCost: Math.max(0, Number(record.deliveryPickupCost) || 0),
      fuelAllowance: Math.max(0, Number(record.fuelAllowance) || 0),
      internalRate: Math.max(0, Number(record.internalRate) || legacyUnitCost),
      internalDuration: Math.max(0, Number(record.internalDuration) || 1),
      maintenanceAllowance: Math.max(0, Number(record.maintenanceAllowance) || 0),
      notes: typeof record.notes === "string" ? record.notes : "",
    };
  });
}

function equipmentLineItemsForAssembly(
  assembly: Assembly,
  rates: DefaultRateTable,
) {
  return mergeDuplicatePumpEquipmentItems(normalizeEquipmentLineItems(
    (assembly as AssemblyWithEquipmentLineItems).equipmentLineItems,
    assembly,
    rates,
  )).items;
}

function formworkMethodForAssembly(assembly: Assembly) {
  const method = (assembly as AssemblyWithFormworkDecision).formworkMethod;

  return method && Object.keys(formworkMethodLabels).includes(method)
    ? method
    : "";
}

function isFootingAssembly(assembly: Assembly) {
  return assemblyCalculatorKind(assembly) === "footing";
}

function isSpreadFootingAssembly(assembly: Assembly) {
  return assembly.templateId === "spread-footings";
}

function footingSideFormworkFormulaText(assembly: Assembly) {
  const method = formworkMethodForAssembly(assembly);
  const lf = Math.max(0, assembly.quantityInputs.linearFeet);
  const depthFeet =
    Math.max(0, assembly.quantityCalculator.inputs.footingDepthInches) / 12;
  const widthFeet =
    Math.max(0, assembly.quantityCalculator.inputs.footingWidthInches) / 12;

  if (method === "earthFormed" || !method) {
    return "Earth formed = 0 side formwork SF";
  }

  if (method === "formedOneSide") {
    return `${lf.toLocaleString()} LF x 1 side x ${depthFeet.toFixed(2)} ft depth`;
  }

  if (method === "formedBothSides") {
    return `${lf.toLocaleString()} LF x 2 sides x ${depthFeet.toFixed(2)} ft depth`;
  }

  return `${lf.toLocaleString()} LF x 2 sides x ${depthFeet.toFixed(2)} ft depth + 2 ends x ${widthFeet.toFixed(2)} ft width x ${depthFeet.toFixed(2)} ft depth`;
}

function normalizeFootingStepInputs(value: unknown): FootingStepInputs {
  const raw =
    value && typeof value === "object"
      ? (value as Partial<FootingStepInputs>)
      : {};

  return {
    count: Math.max(0, Number(raw.count) || 0),
    stepHeightInches: Math.max(0, Number(raw.stepHeightInches) || 0),
    stepWidthInches: Math.max(0, Number(raw.stepWidthInches) || 0),
    stepLengthInches: Math.max(0, Number(raw.stepLengthInches) || 0),
    extraConcreteCyOverride: Math.max(
      0,
      Number(raw.extraConcreteCyOverride) || 0,
    ),
    extraFormworkSfOverride: Math.max(
      0,
      Number(raw.extraFormworkSfOverride) || 0,
    ),
    laborHoursPerStepOverride: Math.max(
      0,
      Number(raw.laborHoursPerStepOverride) || 0,
    ),
  };
}

function requiresFormworkDecision(assembly: Assembly) {
  const kind = assemblyCalculatorKind(assembly);

  if (kind === "column" || kind === "pier") {
    return true;
  }

  if (kind !== "footing") {
    return false;
  }

  const calculator = cloneQuantityCalculator(assembly.quantityCalculator);

  return (
    calculator.inputs.footingWidthInches > 12 &&
    calculator.inputs.footingDepthInches > 8
  );
}

function isFormworkMethodMissing(assembly: Assembly) {
  return requiresFormworkDecision(assembly) && !formworkMethodForAssembly(assembly);
}

function minimumAccessoriesAllowance(concreteCost: number) {
  return Math.round(Math.max(0, concreteCost) * 0.03);
}

function assemblyWithMinimumAccessoriesAllowance(assembly: Assembly): Assembly {
  const totals = calculateAssemblyTotals(assembly);

  return {
    ...assembly,
    calculatedTotals: totals,
  };
}

function quantityCalculatorForNewAssembly(template: AssemblyTemplate) {
  const calculator = cloneQuantityCalculator();

  if (template.id === "spread-footings") {
    return {
      ...calculator,
      inputs: {
        ...calculator.inputs,
        footingWidthInches: 24,
        footingDepthInches: 12,
      },
    };
  }

  if (template.id === "columns") {
    return {
      ...calculator,
      inputs: {
        ...calculator.inputs,
        pierColumnCount: 1,
        pierColumnWidthInches: 18,
        pierColumnDepthInches: 18,
        pierColumnHeightFeet: 10,
        columnFormOption: "rectangular" as ColumnFormOption,
      },
    };
  }

  if (template.id === "concrete-piers") {
    return {
      ...calculator,
      inputs: {
        ...calculator.inputs,
        pierColumnCount: 1,
        diameterInches: 18,
        pierColumnWidthInches: 0,
        pierColumnDepthInches: 0,
        pierColumnHeightFeet: 4,
        columnFormOption: "round" as ColumnFormOption,
      },
    };
  }

  if (template.id === "stairs") {
    return {
      ...calculator,
      inputs: {
        ...calculator.inputs,
        stairOverallRiseFeet: 0,
        stairOverallRunFeet: 0,
        stairTreadWidthFeet: 4,
        stairRiserHeightInches: 7,
      },
    };
  }

  if (template.id === "sidewalks") {
    return {
      ...calculator,
      inputs: {
        ...calculator.inputs,
        sidewalkWidthFeet: 5,
        sidewalkLengthFeet: 0,
        sidewalkThicknessInches: 4,
      },
    };
  }

  if (template.id === "equipment-pads" || template.id === "housekeeping-pads") {
    return {
      ...calculator,
      inputs: {
        ...calculator.inputs,
        equipmentPadLengthFeet: 0,
        equipmentPadWidthFeet: 0,
        equipmentPadThicknessInches: 6,
      },
    };
  }

  return calculator;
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
    selectedConcreteMix: "3000Psi",
    selectedConcreteAdditives: [],
    fiberIncluded: false,
    selectedFiberType: "microSyntheticFiber",
    fiberCostPerCy: rates.fiberReinforcementPrices.microSyntheticFiber,
    quantityCalculator: quantityCalculatorForNewAssembly(template),
    quantityInputs: { ...blankQuantities },
    accessoryInputs: { ...blankAccessories },
    accessoryLineItems: [],
    rebarAssemblyLines: [],
    pumpPlacementLineItems: [],
    mixAdderLineItems: [],
    slabSubgradeInputs: { ...blankSlabSubgradeInputs },
    footingStepInputs: { ...blankFootingStepInputs },
    autoFillOptions: {
      vaporBarrierSfFromSlabSf: template.id === "slab-on-grade",
      weldedWireFabricSfFromSlabSf: false,
    },
    pourCount: 1,
    pumpTruckInputs: {
      mobilizations: 1,
      costPerMobilization: rates.pumpMobilizationEach,
      tiedToPourCount: true,
    },
    unitCosts: unitCostsFromTemplate(template, rates),
    taxToggles: { ...defaultTaxToggles },
    calculatedTotals: {
      concreteCost: 0,
      rebarCost: 0,
      accessoriesCost: 0,
      subgradeBaseCost: 0,
      footingStepsCost: 0,
      footingStepsConcreteCost: 0,
      footingStepsLaborCost: 0,
      laborCost: 0,
      equipmentCost: 0,
      pumpTruckCost: 0,
      subcontractorCost: 0,
      taxableCost: 0,
      taxCost: 0,
      totalCost: 0,
    },
  };

  const assemblyWithEquipment = {
    ...assembly,
    ...(["columns", "concrete-piers"].includes(template.id)
      ? { formworkMethod: "formedAllSides" as FormworkMethod }
      : {}),
    equipmentLineItems: defaultEquipmentLineItemsForAssembly(assembly, rates),
  } as Assembly;

  return assemblyWithMinimumAccessoriesAllowance(
    applySmartAssemblyDefaults(assemblyWithEquipment, template, rates, {
      isNew: true,
    }),
  );
}

function applyTemplateToAssembly(
  assembly: Assembly,
  template: AssemblyTemplate,
  rates: DefaultRateTable,
): Assembly {
  const updatedAssembly = {
    ...assembly,
    templateId: template.id,
    name: template.name,
    pricingMode: template.defaultPricingMode,
    typicalQuantityFields: template.typicalQuantityFields,
    typicalAccessoryFields: template.typicalAccessoryFields,
    defaultCostCategories: template.defaultCostCategories,
    commonRiskFlags: template.riskFlags,
    selectedConcreteMix: assembly.selectedConcreteMix ?? "3000Psi",
    selectedConcreteAdditives: assembly.selectedConcreteAdditives ?? [],
    fiberIncluded: assembly.fiberIncluded ?? false,
    selectedFiberType: assembly.selectedFiberType ?? "microSyntheticFiber",
    fiberCostPerCy:
      assembly.fiberCostPerCy ?? rates.fiberReinforcementPrices.microSyntheticFiber,
    quantityCalculator: cloneQuantityCalculator(assembly.quantityCalculator),
    accessoryLineItems: assembly.accessoryLineItems ?? [],
    rebarAssemblyLines: assembly.rebarAssemblyLines ?? [],
    pumpPlacementLineItems: assembly.pumpPlacementLineItems ?? [],
    mixAdderLineItems: assembly.mixAdderLineItems ?? [],
    slabSubgradeInputs:
      template.id === "slab-on-grade"
        ? assembly.slabSubgradeInputs
        : { ...blankSlabSubgradeInputs },
    footingStepInputs: normalizeFootingStepInputs(assembly.footingStepInputs),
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
  } as Assembly;

  return applySmartAssemblyDefaults(updatedAssembly, template, rates);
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

function isPricingRegion(value: unknown): value is PricingRegion {
  return typeof value === "string" && pricingRegions.includes(value as PricingRegion);
}

function detectPricingRegionFromJobsite(estimate: Pick<Estimate, "location" | "jobsiteAddress" | "city" | "county">) {
  const text = [
    estimate.location,
    estimate.jobsiteAddress,
    estimate.city,
    estimate.county,
  ]
    .join(" ")
    .toLowerCase();
  const matches = pricingRegions.filter((region) =>
    regionKeywords[region].some((keyword) =>
      new RegExp(`\\b${escapeRegExp(keyword)}\\b`, "i").test(text),
    ),
  );

  return {
    matches,
    region: matches[0] ?? "Lynchburg Area",
    needsReview: matches.length > 1,
    noMatch: matches.length === 0,
  };
}

function parseRegionalPriceBook(value: string | null): RegionalPriceRecord[] {
  if (!value) {
    return [];
  }

  try {
    const parsed = JSON.parse(value);

    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed.filter((record): record is RegionalPriceRecord => {
      return (
        record &&
        typeof record === "object" &&
        isPricingRegion(record.region) &&
        typeof record.category === "string" &&
        typeof record.itemName === "string" &&
        typeof record.unit === "string" &&
        typeof record.price === "number" &&
        Number.isFinite(record.price)
      );
    });
  } catch {
    return [];
  }
}

function latestRegionalPrice(
  priceBook: RegionalPriceRecord[],
  region: PricingRegion,
  category: string,
  itemPatterns: RegExp[],
  unitPatterns: RegExp[],
) {
  return priceBook
    .filter((record) => {
      const item = record.itemName.toLowerCase();
      const unit = record.unit.toLowerCase();

      return (
        record.region === region &&
        record.category === category &&
        itemPatterns.some((pattern) => pattern.test(item)) &&
        unitPatterns.some((pattern) => pattern.test(unit)) &&
        record.price > 0
      );
    })
    .sort((left, right) => right.dateImported.localeCompare(left.dateImported))[0];
}

function ratesFromRegionalPriceBook(
  baselineRates: DefaultRateTable,
  priceBook: RegionalPriceRecord[],
  region: PricingRegion,
) {
  const nextRates: DefaultRateTable = {
    ...baselineRates,
    concreteMixPrices: { ...baselineRates.concreteMixPrices },
    accessoryMaterialPrices: { ...baselineRates.accessoryMaterialPrices },
    concreteAdditivePrices: { ...baselineRates.concreteAdditivePrices },
    fiberReinforcementPrices: { ...baselineRates.fiberReinforcementPrices },
    additionalAccessoryPrices: { ...baselineRates.additionalAccessoryPrices },
  };
  const sources: string[] = [];

  const setFromRecord = (
    label: string,
    record: RegionalPriceRecord | undefined,
    apply: (price: number) => void,
  ) => {
    if (!record) {
      return;
    }

    apply(record.price);
    sources.push(`${label}: ${record.itemName} (${record.sourceFileName || "price book"})`);
  };

  setFromRecord(
    "3000 PSI concrete",
    latestRegionalPrice(priceBook, region, "Concrete mix designs", [/3000|3,000/], [/cy|c\.?y\.?/]),
    (price) => {
      nextRates.concreteMixPrices["3000Psi"] = price;
      nextRates.concretePerCy = price;
    },
  );
  setFromRecord(
    "3500 PSI concrete",
    latestRegionalPrice(priceBook, region, "Concrete mix designs", [/3500|3,500/], [/cy|c\.?y\.?/]),
    (price) => {
      nextRates.concreteMixPrices["3500Psi"] = price;
    },
  );
  setFromRecord(
    "4000 PSI concrete",
    latestRegionalPrice(priceBook, region, "Concrete mix designs", [/4000|4,000/], [/cy|c\.?y\.?/]),
    (price) => {
      nextRates.concreteMixPrices["4000Psi"] = price;
    },
  );
  setFromRecord(
    "Pump mobilization",
    latestRegionalPrice(priceBook, region, "Pump trucks", [/pump|mobilization|mob/], [/ea|each|mob|allow/]),
    (price) => {
      nextRates.pumpMobilizationEach = price;
    },
  );
  setFromRecord(
    "Vapor barrier",
    latestRegionalPrice(priceBook, region, "Vapor barrier", [/vapor|poly|stego|yellow guard/], [/sf/]),
    (price) => {
      nextRates.vaporBarrierPerSf = price;
    },
  );
  setFromRecord(
    "WWF",
    latestRegionalPrice(priceBook, region, "Wire mesh", [/mesh|wwf|welded wire/], [/sf/]),
    (price) => {
      nextRates.weldedWireFabricPerSf = price;
    },
  );
  setFromRecord(
    "Rebar",
    latestRegionalPrice(priceBook, region, "Rebar", [/rebar|bar/], [/ton/]),
    (price) => {
      nextRates.rebarPerTon = price;
    },
  );
  setFromRecord(
    "Sawcut",
    latestRegionalPrice(priceBook, region, "Accessories", [/sawcut|saw cut/], [/lf/]),
    (price) => {
      nextRates.sawcutPerLf = price;
      nextRates.additionalAccessoryPrices.sawcut = price;
    },
  );
  setFromRecord(
    "Waterstop",
    latestRegionalPrice(priceBook, region, "Accessories", [/waterstop|water stop/], [/lf/]),
    (price) => {
      nextRates.waterstopPerLf = price;
      nextRates.additionalAccessoryPrices.waterstop = price;
    },
  );

  return { rates: nextRates, sources };
}

function numberValue(value: string) {
  const parsedValue = Number(value);

  return Number.isFinite(parsedValue) ? Math.max(0, parsedValue) : 0;
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function accessoryMaterialPerSf(material: AccessoryMaterialKey, price: number) {
  const sfByMaterial: Partial<Record<AccessoryMaterialKey, number>> = {
    mesh6x6W14: 50,
    mesh6x6W21: 50,
    mesh6x6W29: 50,
    mesh4x4W4: 50,
    poly6Mil20x100: 2000,
    poly10Mil20x100: 2000,
    yellowGuard10Mil14x210: 2940,
    yellowGuard15Mil14x140: 1960,
    stego10Mil14x210: 2940,
    stego15Mil14x140: 1960,
  };
  const squareFeet = sfByMaterial[material];

  return squareFeet ? price / squareFeet : null;
}

function accessoryMaterialTarget(material: AccessoryMaterialKey) {
  if (accessoryMaterialGroups[material] === "Wire mesh") {
    return "weldedWireFabricPerSf" as const;
  }

  if (
    accessoryMaterialGroups[material] === "Vapor barrier / poly" &&
    material !== "stegoTape4x180"
  ) {
    return "vaporBarrierPerSf" as const;
  }

  return null;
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
    submittedBidAmount: 0,
    bidDate: "",
    gcCustomerName: "",
    gcRiskLevel: "Neutral",
    competitorLowBidder: "",
    bidTrackingNotes: "",
    followUpDate: "",
    createdAt: now,
    updatedAt: now,
    defaultRates: defaultRateTable,
    projectName: "Durata Phase 1 Estimate",
    location: "",
    jobsiteAddress: "",
    city: "",
    county: "",
    state: "VA",
    detectedPricingRegion: "Lynchburg Area",
    manualPricingRegionOverride: "",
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
    pumpPricingMode: "assembly",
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

function isGcRiskLevel(value: unknown): value is GcRiskLevel {
  return gcRiskLevels.includes(value as GcRiskLevel);
}

function isAssemblyAccessoryType(value: unknown): value is AssemblyAccessoryType {
  return assemblyAccessoryTypeOptions.includes(value as AssemblyAccessoryType);
}

function isAccessoryQuantityMode(value: unknown): value is AccessoryQuantityMode {
  return accessoryQuantityModeOptions.includes(value as AccessoryQuantityMode);
}

function isRebarCalculationType(value: unknown): value is RebarCalculationType {
  return rebarCalculationTypeOptions.includes(value as RebarCalculationType);
}

function isBarSize(value: unknown): value is BarSize {
  return rebarBarSizes.includes(value as BarSize);
}

function defaultAccessoryUnit(type: AssemblyAccessoryType): AssemblyAccessoryLineItem["unit"] {
  if (type === "dowels" || type === "anchorBolts") {
    return "EA";
  }

  if (
    type === "keyway" ||
    type === "waterstop" ||
    type === "sawcutting" ||
    type === "expansionJoint" ||
    type === "controlJointFiller" ||
    type === "chamferStrip"
  ) {
    return "LF";
  }

  if (
    type === "smallToolsConsumablesAllowance" ||
    type === "sleevesBlockoutsAllowance" ||
    type === "customAccessory"
  ) {
    return "ALLOW";
  }

  return "SF";
}

function defaultAccessoryQuantityMode(type: AssemblyAccessoryType): AccessoryQuantityMode {
  if (type === "vaporBarrier" || type === "wwfWireMesh" || type === "curingCompound") {
    return "autoSlabSf";
  }

  if (type === "keyway") {
    return "autoFootingLf";
  }

  if (type === "waterstop") {
    return "autoWallLf";
  }

  if (type === "formRelease") {
    return "autoWallSf";
  }

  if (
    type === "smallToolsConsumablesAllowance" ||
    type === "sleevesBlockoutsAllowance" ||
    type === "customAccessory"
  ) {
    return "allowance";
  }

  return "manual";
}

function defaultAccessoryWaste(type: AssemblyAccessoryType) {
  if (type === "vaporBarrier" || type === "wwfWireMesh" || type === "waterstop") {
    return 10;
  }

  if (
    type === "sawcutting" ||
    type === "expansionJoint" ||
    type === "keyway" ||
    type === "curingCompound"
  ) {
    return 5;
  }

  return 0;
}

function defaultAccessoryUnitCost(
  type: AssemblyAccessoryType,
  rates: DefaultRateTable,
) {
  if (type === "vaporBarrier") return rates.vaporBarrierPerSf;
  if (type === "wwfWireMesh") return rates.weldedWireFabricPerSf;
  if (type === "sawcutting") return rates.sawcutPerLf;
  if (type === "keyway") return rates.keywayPerLf;
  if (type === "waterstop") return rates.waterstopPerLf;
  if (type === "dowels") return rates.dowelEach;
  if (type === "anchorBolts") return rates.anchorBoltEach;
  if (type === "curingCompound") return rates.curingCompoundPerSf;
  if (type === "rigidInsulation") return rates.rigidInsulationPerSf;
  return 0;
}

function accessorySubtypeOptions(type: AssemblyAccessoryType) {
  return accessorySubtypeDefinitions[type] ?? [
    {
      value: standardAccessorySubtype,
      label: assemblyAccessoryTypeLabels[type],
      unit: defaultAccessoryUnit(type),
      quantityMode: defaultAccessoryQuantityMode(type),
      wastePercent: defaultAccessoryWaste(type),
      unitCost: (rates: DefaultRateTable) => defaultAccessoryUnitCost(type, rates),
    },
  ];
}

function accessorySubtypeDefinition(
  type: AssemblyAccessoryType,
  subtype: string,
) {
  const options = accessorySubtypeOptions(type);
  return options.find((option) => option.value === subtype) ?? options[0];
}

function defaultAccessorySubtype(type: AssemblyAccessoryType) {
  return accessorySubtypeOptions(type)[0]?.value ?? standardAccessorySubtype;
}

function accessorySubtypeLabel(type: AssemblyAccessoryType, subtype: string) {
  return accessorySubtypeDefinition(type, subtype)?.label ?? assemblyAccessoryTypeLabels[type];
}

function accessorySubtypeDefaults(
  type: AssemblyAccessoryType,
  subtype: string,
  rates: DefaultRateTable,
) {
  const definition = accessorySubtypeDefinition(type, subtype);
  return {
    subtype: definition.value,
    quantityMode: definition.quantityMode,
    unit: definition.unit,
    unitCost: Math.max(0, definition.unitCost(rates)),
    wastePercent: definition.wastePercent,
  };
}

function createAccessoryLineItem(
  type: AssemblyAccessoryType,
  rates: DefaultRateTable,
): AssemblyAccessoryLineItem {
  const subtypeDefaults = accessorySubtypeDefaults(
    type,
    defaultAccessorySubtype(type),
    rates,
  );

  return {
    id: createClientId("accessory"),
    type,
    subtype: subtypeDefaults.subtype,
    quantityMode: subtypeDefaults.quantityMode,
    manualQuantity: 0,
    wastePercent: subtypeDefaults.wastePercent,
    unit: subtypeDefaults.unit,
    unitCost: subtypeDefaults.unitCost,
    included: true,
    note: "",
  };
}

function createAccessoryLineItemWithSubtype(
  type: AssemblyAccessoryType,
  subtype: string,
  rates: DefaultRateTable,
): AssemblyAccessoryLineItem {
  const subtypeDefaults = accessorySubtypeDefaults(type, subtype, rates);

  return {
    ...createAccessoryLineItem(type, rates),
    subtype: subtypeDefaults.subtype,
    quantityMode: subtypeDefaults.quantityMode,
    wastePercent: subtypeDefaults.wastePercent,
    unit: subtypeDefaults.unit,
    unitCost: subtypeDefaults.unitCost,
  };
}

function createRebarAssemblyLineItem(
  type: RebarCalculationType,
  rates: DefaultRateTable,
): RebarAssemblyLineItem {
  return {
    id: createClientId("rebar"),
    barSize: "#4",
    calculationType: type,
    spacingInches: 12,
    lengthLf: 0,
    areaSf: 0,
    numberOfBars: 2,
    matsLayers: 1,
    lapWastePercent: 5,
    manualTons: 0,
    unitCostPerTon: rates.rebarPerTon,
    included: true,
    note: "",
  };
}

function rebarLinesForPreset(
  preset: RebarPreset,
  rates: DefaultRateTable,
): RebarAssemblyLineItem[] {
  const line = (
    type: RebarCalculationType,
    barSize: BarSize,
    overrides: Partial<RebarAssemblyLineItem> = {},
  ) => ({
    ...createRebarAssemblyLineItem(type, rates),
    barSize,
    ...overrides,
    id: createClientId("rebar"),
  });

  if (preset === "Spread footing - 2 continuous bars") {
    return [
      line("continuousFootingLongitudinal", "#5", {
        numberOfBars: 2,
        spacingInches: 12,
        note: "Preset: 2 continuous footing bars",
      }),
    ];
  }

  if (preset === "Spread footing - 4 continuous bars") {
    return [
      line("continuousFootingLongitudinal", "#5", {
        numberOfBars: 4,
        spacingInches: 12,
        note: "Preset: 4 continuous footing bars",
      }),
    ];
  }

  if (preset === "Spread footing cage with ties/stirrups") {
    return [
      line("continuousFootingLongitudinal", "#5", {
        numberOfBars: 4,
        spacingInches: 12,
        note: "Preset: cage longitudinal bars",
      }),
      line("stirrupsTies", "#3", {
        spacingInches: 24,
        numberOfBars: 0,
        note: "Preset: transverse ties/stirrups",
      }),
    ];
  }

  if (preset === "Continuous footing") {
    return [line("continuousFootingLongitudinal", "#5", { numberOfBars: 3 })];
  }

  if (preset === "Wall - single curtain") {
    return [
      line("wallVerticalBars", "#5", { spacingInches: 12, matsLayers: 1, note: "Preset: single curtain vertical" }),
      line("wallHorizontalBars", "#4", { spacingInches: 12, matsLayers: 1, note: "Preset: single curtain horizontal" }),
    ];
  }

  if (preset === "Wall - double curtain" || preset === "CIP wall") {
    return [
      line("wallVerticalBars", "#5", { spacingInches: 12, matsLayers: 2, note: "Preset: double curtain vertical" }),
      line("wallHorizontalBars", "#4", { spacingInches: 12, matsLayers: 2, note: "Preset: double curtain horizontal" }),
    ];
  }

  if (preset === "Wall - boundary steel zones") {
    return [
      line("wallVerticalBars", "#5", { spacingInches: 12, matsLayers: 2, note: "Preset: wall field vertical" }),
      line("wallHorizontalBars", "#4", { spacingInches: 12, matsLayers: 2, note: "Preset: wall field horizontal" }),
      line("manualBarCount", "#6", { numberOfBars: 8, lengthLf: 10, note: "Preset: boundary zone allowance" }),
    ];
  }

  if (
    preset === "SOG - #4 @ 18 EW" ||
    preset === "Slab-on-grade reinforcement" ||
    preset === "Slab-on-Deck" ||
    preset === "Elevated Slab-on-Forms"
  ) {
    return [line("slabEachWay", "#4", { spacingInches: 18, matsLayers: 1, note: "Preset: #4 @ 18 each way" })];
  }

  if (preset === "SOG - #5 @ 12 EW") {
    return [line("slabEachWay", "#5", { spacingInches: 12, matsLayers: 1, note: "Preset: #5 @ 12 each way" })];
  }

  if (preset === "SOG - WWF light duty" || preset === "SOG - WWF heavy duty" || preset === "SOG - macro fiber only") {
    return [];
  }

  if (preset === "Grade beam") {
    return [
      line("continuousFootingLongitudinal", "#6", { numberOfBars: 4 }),
      line("stirrupsTies", "#3", { spacingInches: 12 }),
    ];
  }

  if (preset === "Column - light cage") {
    return [
      line("manualBarCount", "#5", { numberOfBars: 4, note: "Preset: light column verticals" }),
      line("stirrupsTies", "#3", { spacingInches: 12, note: "Preset: light column ties" }),
    ];
  }

  if (preset === "Column - moderate cage" || preset === "Column") {
    return [
      line("manualBarCount", "#6", { numberOfBars: 6, note: "Preset: moderate column verticals" }),
      line("stirrupsTies", "#3", { spacingInches: 12, note: "Preset: moderate column ties" }),
    ];
  }

  if (preset === "Column - heavy cage") {
    return [
      line("manualBarCount", "#8", { numberOfBars: 8, note: "Preset: heavy column verticals" }),
      line("stirrupsTies", "#4", { spacingInches: 8, note: "Preset: heavy column ties" }),
    ];
  }

  return [line("matBars", "#4", { spacingInches: 12, matsLayers: 1 })];
}

function rebarPresetOptionsForAssembly(assembly: Assembly): RebarPreset[] {
  const id = assembly.templateId;
  const kind = assemblyCalculatorKind(assembly);

  if (kind === "footing") {
    return [
      "Spread footing - 2 continuous bars",
      "Spread footing - 4 continuous bars",
      "Spread footing cage with ties/stirrups",
      "Continuous footing",
      "Grade beam",
    ];
  }

  if (id === "cip-walls") {
    return [
      "Wall - single curtain",
      "Wall - double curtain",
      "Wall - boundary steel zones",
      "CIP wall",
    ];
  }

  if (id === "slab-on-grade") {
    return [
      "SOG - WWF light duty",
      "SOG - WWF heavy duty",
      "SOG - #4 @ 18 EW",
      "SOG - #5 @ 12 EW",
      "SOG - macro fiber only",
    ];
  }

  if (kind === "column" || kind === "pier") {
    return [
      "Column - light cage",
      "Column - moderate cage",
      "Column - heavy cage",
    ];
  }

  if (id === "slab-on-deck") return ["Slab-on-Deck", "SOG - #4 @ 18 EW"];
  if (id === "elevated-slab") return ["Elevated Slab-on-Forms", "SOG - #5 @ 12 EW"];

  return [...rebarPresetOptions];
}

function accessoryLinesForRebarPreset(
  preset: RebarPreset,
  rates: DefaultRateTable,
) {
  const lines: AssemblyAccessoryLineItem[] = [];

  if (
    /footing|wall|column|cage|#4|#5|curtain|boundary/i.test(preset) &&
    preset !== "SOG - macro fiber only"
  ) {
    lines.push(createAccessoryLineItemWithSubtype("reinforcementAccessory", "tieWire", rates));
  }

  if (/footing|column|wall/i.test(preset)) {
    lines.push(createAccessoryLineItemWithSubtype("reinforcementAccessory", "dobies", rates));
  }

  if (/WWF light/i.test(preset)) {
    lines.push(createAccessoryLineItemWithSubtype("wwfWireMesh", "mesh6x6W14", rates));
    lines.push(createAccessoryLineItemWithSubtype("reinforcementAccessory", "slabBolsters", rates));
  }

  if (/WWF heavy/i.test(preset)) {
    lines.push(createAccessoryLineItemWithSubtype("wwfWireMesh", "mesh6x6W29", rates));
    lines.push(createAccessoryLineItemWithSubtype("reinforcementAccessory", "slabBolsters", rates));
  }

  if (/SOG - #|Slab-on-Deck|Elevated Slab-on-Forms/i.test(preset)) {
    lines.push(createAccessoryLineItemWithSubtype("reinforcementAccessory", "slabBolsters", rates));
  }

  return lines;
}

function smartDefaultRebarLinesForAssembly(
  templateId: string,
  rates: DefaultRateTable,
) {
  void templateId;
  void rates;
  return [];
}

function smartDefaultAccessoryLinesForAssembly(
  templateId: string,
  rates: DefaultRateTable,
) {
  void templateId;
  void rates;
  return [];
}

function formedFootingAccessoryDefaults(rates: DefaultRateTable) {
  return [
    createAccessoryLineItemWithSubtype("formworkAccessory", "formRelease", rates),
    createAccessoryLineItemWithSubtype("formworkAccessory", "stakes", rates),
    createAccessoryLineItemWithSubtype("formworkAccessory", "lumber", rates),
    createAccessoryLineItemWithSubtype(
      "smallToolsConsumablesAllowance",
      standardAccessorySubtype,
      rates,
    ),
  ];
}

function mergeMissingAccessoryLines(
  currentLines: AssemblyAccessoryLineItem[],
  defaults: AssemblyAccessoryLineItem[],
) {
  const hasLine = (line: AssemblyAccessoryLineItem) =>
    currentLines.some(
      (current) => current.type === line.type && current.subtype === line.subtype,
    );

  return [...currentLines, ...defaults.filter((line) => !hasLine(line))];
}

function mergeMissingMixAdderLines(
  currentLines: MixAdderLineItem[],
  defaults: MixAdderLineItem[],
) {
  const hasLine = (line: MixAdderLineItem) =>
    currentLines.some((current) => current.type === line.type);

  return [...currentLines, ...defaults.filter((line) => !hasLine(line))];
}

function withFormedFootingAccessoryDefaults(
  assembly: Assembly,
  rates: DefaultRateTable,
  method = formworkMethodForAssembly(assembly),
) {
  void rates;
  void method;
  return assembly;
}

function smartDefaultPumpPlacementLinesForAssembly(
  templateId: string,
  rates: DefaultRateTable,
) {
  void templateId;
  void rates;
  return [];
}

type AssemblyRecommendationLine<T> = {
  id: string;
  label: string;
  reason: string;
  line: T;
};

function accessoryLineExists(
  lines: AssemblyAccessoryLineItem[] | undefined,
  line: AssemblyAccessoryLineItem,
) {
  return (lines ?? []).some(
    (current) => current.type === line.type && current.subtype === line.subtype,
  );
}

function accessoryRecommendationsForAssembly(
  assembly: Assembly,
  rates: DefaultRateTable,
): Array<AssemblyRecommendationLine<AssemblyAccessoryLineItem>> {
  const recommendations: Array<AssemblyRecommendationLine<AssemblyAccessoryLineItem>> = [];
  const kind = assemblyCalculatorKind(assembly);
  const templateId = assembly.templateId;
  const formworkMethod = formworkMethodForAssembly(assembly);
  const formed = Boolean(formworkMethod && formworkMethod !== "earthFormed");

  function recommend(
    id: string,
    label: string,
    reason: string,
    line: AssemblyAccessoryLineItem,
  ) {
    if (!accessoryLineExists(assembly.accessoryLineItems, line)) {
      recommendations.push({ id, label, reason, line });
    }
  }

  const rebarLines = (assembly.rebarAssemblyLines ?? []).filter((line) => line.included);
  if (rebarLines.length > 0 || assembly.quantityInputs.rebarTons > 0) {
    recommend(
      "tie-wire",
      "Tie wire",
      "Rebar is carried; tie wire should be reviewed before pricing.",
      createAccessoryLineItemWithSubtype("reinforcementAccessory", "tieWire", rates),
    );
    recommend(
      "supports",
      kind === "slab" ? "Slab bolsters/chairs" : "Rebar supports / dobies",
      "Reinforcing normally needs supports to hold cover and elevation.",
      createAccessoryLineItemWithSubtype(
        "reinforcementAccessory",
        kind === "slab" ? "slabBolsters" : "dobies",
        rates,
      ),
    );
  }

  if (kind === "footing" || templateId === "spread-footings" || templateId === "continuous-footings") {
    if (formed) {
      recommend(
        "form-release",
        "Form release",
        "Formed footing sides usually need release agent.",
        createAccessoryLineItemWithSubtype("formworkAccessory", "formRelease", rates),
      );
      recommend(
        "stakes-lumber",
        "Stakes / lumber / form consumables",
        "Formed footing work typically carries stakes, lumber, fasteners, and small tools.",
        createAccessoryLineItemWithSubtype("formworkAccessory", "stakes", rates),
      );
    }
  }

  if (kind === "slab" || templateId === "slab-on-grade") {
    recommend(
      "vapor-barrier",
      "Vapor barrier",
      "Slab-on-grade commonly requires vapor barrier review.",
      createAccessoryLineItem("vaporBarrier", rates),
    );
    recommend(
      "wwf",
      "WWF / reinforcement",
      "Slab reinforcement should be selected or explicitly excluded.",
      createAccessoryLineItemWithSubtype("wwfWireMesh", "mesh6x6W21", rates),
    );
    recommend(
      "sawcut",
      "Sawcutting / control joints",
      "Slabs usually need joint layout and sawcut scope.",
      createAccessoryLineItemWithSubtype("sawcutting", "earlyEntrySawcut", rates),
    );
    recommend(
      "curing",
      "Curing compound",
      "Curing method should be carried or qualified.",
      createAccessoryLineItem("curingCompound", rates),
    );
  }

  if (templateId === "sidewalks") {
    recommend(
      "sidewalk-joints",
      "Sawcut/control joints",
      "Sidewalks usually need control joint review.",
      createAccessoryLineItemWithSubtype("sawcutting", "earlyEntrySawcut", rates),
    );
    recommend(
      "sidewalk-expansion",
      "Expansion joint",
      "Isolation and expansion joints should be carried where required.",
      createAccessoryLineItem("expansionJoint", rates),
    );
    recommend(
      "sidewalk-curing",
      "Curing compound",
      "Curing should be reviewed for exterior flatwork.",
      createAccessoryLineItem("curingCompound", rates),
    );
  }

  if (templateId === "equipment-pads" || templateId === "housekeeping-pads") {
    recommend(
      "pad-reinforcement",
      "WWF / rebar review",
      "Pads often require WWF, rebar, or dowels depending on details.",
      createAccessoryLineItemWithSubtype("wwfWireMesh", "mesh6x6W21", rates),
    );
    recommend(
      "pad-anchors",
      "Anchor bolts / embeds",
      "Equipment pads often need anchor bolt or embed review.",
      createAccessoryLineItem("anchorBolts", rates),
    );
    recommend(
      "pad-curing",
      "Curing compound",
      "Curing method should be carried or qualified.",
      createAccessoryLineItem("curingCompound", rates),
    );
  }

  if (templateId === "cip-walls") {
    recommend(
      "wall-form-release",
      "Form release",
      "Wall formwork usually needs release agent.",
      createAccessoryLineItemWithSubtype("formworkAccessory", "formRelease", rates),
    );
    recommend(
      "wall-form-ties",
      "Form ties",
      "CIP walls require form ties or system hardware review.",
      createAccessoryLineItemWithSubtype("formworkAccessory", "formTies", rates),
    );
    recommend(
      "wall-waterstop",
      "Waterstop / keyway review",
      "Water-retaining or below-grade walls may need waterstop and keyway.",
      createAccessoryLineItem("waterstop", rates),
    );
  }

  if (kind === "column" || kind === "pier") {
    recommend(
      "column-form-release",
      "Form release",
      "All-sides forming usually needs release agent.",
      createAccessoryLineItemWithSubtype("formworkAccessory", "formRelease", rates),
    );
    recommend(
      "column-rebar-caps",
      "Rebar caps",
      "Vertical/protruding bars should be reviewed for caps.",
      createAccessoryLineItemWithSubtype("reinforcementAccessory", "rebarCaps", rates),
    );
  }

  return recommendations;
}

function pumpRecommendationsForAssembly(
  assembly: Assembly,
  rates: DefaultRateTable,
): Array<AssemblyRecommendationLine<PumpPlacementLineItem>> {
  const existing = assembly.pumpPlacementLineItems ?? [];
  const shouldRecommend =
    assembly.quantityInputs.concreteCy > 25 ||
    assembly.pourCount > 1 ||
    assembly.templateId === "slab-on-deck" ||
    assembly.templateId === "elevated-slab" ||
    assembly.templateId === "cip-walls";

  if (!shouldRecommend || existing.some((line) => calculatePumpPlacementLineCost(line) > 0 || line.type === "No pump required")) {
    return [];
  }

  return [
    {
      id: "boom-pump",
      label: "Boom pump mobilization",
      reason: "Placement method should be explicit; this is not priced until applied.",
      line: createPumpPlacementLineItem("Boom pump", rates),
    },
  ];
}

function equipmentRecommendationsForAssembly(
  assembly: Assembly,
  rates: DefaultRateTable,
): Array<AssemblyRecommendationLine<EquipmentLineItem>> {
  const current = equipmentLineItemsForAssembly(assembly, rates);
  const recommendations: Array<AssemblyRecommendationLine<EquipmentLineItem>> = [];

  function recommend(type: string, category: EquipmentCategory, reason: string) {
    if (!current.some((line) => line.type === type && line.category === category)) {
      recommendations.push({
        id: `${category}-${type}`,
        label: type,
        reason,
        line: createEquipmentLineItem(type, category, assembly, rates),
      });
    }
  }

  const kind = assemblyCalculatorKind(assembly);
  if (kind === "slab" || assembly.templateId === "slab-on-grade") {
    if (assembly.quantityInputs.squareFeet >= 10000) {
      recommend("Laser screed rental", "rented", "Large slab area suggests laser screed review.");
    }
    recommend("Power trowel rental", "rented", "Flatwork usually needs finishing equipment review.");
    recommend("Concrete saw", "owned", "Sawcut scope should carry equipment or subcontractor cost.");
  } else if (assembly.templateId === "cip-walls") {
    recommend("Vibrator", "owned", "Walls normally require vibration and consolidation equipment.");
    recommend("Formwork rental", "rented", "Wall form system cost should be explicit.");
    if (assembly.quantityCalculator.inputs.wallHeightFeet > 10) {
      recommend("Telehandler rental", "rented", "Tall wall work often needs lift/access equipment review.");
      recommend("Shoring / bracing rental", "rented", "Tall walls require bracing and access review.");
    }
  } else if (kind === "column" || kind === "pier") {
    recommend("Vibrator", "owned", "Columns/piers normally require consolidation equipment.");
  } else if (kind === "footing") {
    recommend("Vibrator", "owned", "Footings normally require consolidation equipment.");
    recommend("Small tools allowance", "owned", "Layout, forming, and pour tools should be reviewed.");
    if (/excavat|backfill|subgrade/i.test(`${assembly.name} ${assembly.commonRiskFlags.join(" ")}`)) {
      recommend("Mini excavator", "owned", "Excavation/backfill scope appears present; equipment should be reviewed.");
    }
  } else if (assembly.templateId === "elevated-slab") {
    recommend("Telehandler rental", "rented", "Elevated work usually needs material handling or access equipment.");
    recommend("Shoring / bracing rental", "rented", "Elevated slab-on-forms requires shoring/reshoring review.");
  } else if (assembly.templateId === "sidewalks" || assembly.templateId === "equipment-pads") {
    recommend("Concrete saw", "owned", "Jointing/sawcut equipment should be reviewed.");
    recommend("Small tools allowance", "owned", "Hand tools and finishing equipment should be reviewed.");
  }

  return recommendations;
}

function smartDefaultFormworkMethod(templateId: string): FormworkMethod | "" {
  if (templateId === "columns") return "formedAllSides";
  if (templateId === "concrete-piers") return "formedAllSides";
  if (templateId === "cip-walls") return "formedBothSides";
  if (templateId === "equipment-pads" || templateId === "housekeeping-pads") {
    return "formedAllSides";
  }
  if (templateId === "elevated-slab") return "formedAllSides";

  return "";
}

function hasManualSectionValues(assembly: Assembly) {
  return {
    accessories: (assembly.accessoryLineItems ?? []).length > 0,
    rebar:
      (assembly.rebarAssemblyLines ?? []).length > 0 ||
      assembly.quantityInputs.rebarTons > 0,
    pumpPlacement: (assembly.pumpPlacementLineItems ?? []).length > 0,
    formwork: Boolean(formworkMethodForAssembly(assembly)),
    equipment:
      ((assembly as AssemblyWithEquipmentLineItems).equipmentLineItems ?? [])
        .length > 0,
  };
}

function applySmartAssemblyDefaults(
  assembly: Assembly,
  template: AssemblyTemplate,
  rates: DefaultRateTable,
  options: { isNew?: boolean } = {},
): Assembly {
  const touched = options.isNew
    ? {
        accessories: false,
        rebar: false,
        pumpPlacement: false,
        formwork: false,
        equipment: false,
      }
    : hasManualSectionValues(assembly);
  const formworkMethod = smartDefaultFormworkMethod(template.id);
  const accessoryLineItems = touched.accessories
    ? assembly.accessoryLineItems
    : smartDefaultAccessoryLinesForAssembly(template.id, rates);
  const rebarAssemblyLines = touched.rebar
    ? assembly.rebarAssemblyLines
    : smartDefaultRebarLinesForAssembly(template.id, rates);
  const pumpPlacementLineItems = touched.pumpPlacement
    ? assembly.pumpPlacementLineItems
    : smartDefaultPumpPlacementLinesForAssembly(template.id, rates);
  const equipmentLineItems = touched.equipment
    ? (assembly as AssemblyWithEquipmentLineItems).equipmentLineItems
    : defaultEquipmentLineItemsForAssembly(assembly, rates);
  const nextAssembly = {
    ...assembly,
    accessoryLineItems,
    rebarAssemblyLines,
    pumpPlacementLineItems,
    equipmentLineItems,
    ...(formworkMethod && !touched.formwork
      ? { formworkMethod }
      : {}),
    autoFillOptions: {
      ...assembly.autoFillOptions,
      vaporBarrierSfFromSlabSf: template.id === "slab-on-grade",
      weldedWireFabricSfFromSlabSf:
        template.id === "slab-on-grade"
          ? assembly.autoFillOptions.weldedWireFabricSfFromSlabSf
          : false,
    },
    footingStepInputs:
      template.id === "spread-footings" || template.id === "continuous-footings"
        ? normalizeFootingStepInputs(assembly.footingStepInputs)
        : { ...blankFootingStepInputs },
  } as Assembly;

  return {
    ...nextAssembly,
    calculatedTotals: calculateAssemblyTotals(nextAssembly),
  };
}

function accessoryPresetTypesForAssembly(assembly: Assembly): AssemblyAccessoryType[] {
  const kind = assemblyCalculatorKind(assembly);
  const id = assembly.templateId.toLowerCase();

  if (kind === "slab" || id.includes("slab")) {
    return [
      "vaporBarrier",
      "wwfWireMesh",
      "jointSystem",
      "curingCompound",
      "dowels",
      "controlJointFiller",
    ];
  }

  if (kind === "wall" || id.includes("wall")) {
    return ["waterstop", "keyway", "chamferStrip", "formworkAccessory"];
  }

  if (kind === "footing" || id.includes("footing")) {
    return ["dowels", "reinforcementAccessory", "formworkAccessory"];
  }

  return ["reinforcementAccessory", "formworkAccessory"];
}

function accessoryLinesForAssemblyPreset(
  assembly: Assembly,
  rates: DefaultRateTable,
) {
  return accessoryPresetTypesForAssembly(assembly).map((type) =>
    createAccessoryLineItem(type, rates),
  );
}

function createPumpPlacementLineItem(
  type = "Boom pump",
  rates: DefaultRateTable,
): PumpPlacementLineItem {
  return {
    id: createClientId("pump"),
    type,
    quantity: type === "Standby time" ? 0 : 1,
    unit: type === "Standby time" ? "HR" : type.includes("hose") ? "LF" : "EA",
    unitCost: type === "Boom pump" || type === "Line pump" ? rates.pumpMobilizationEach : 0,
    notes: "",
  };
}

function createMixAdderLineItem(
  type = "Pump mix adder",
  rates: DefaultRateTable,
): MixAdderLineItem {
  const normalizedType = type.toLowerCase();
  const unitCostPerCy =
    normalizedType.includes("air")
      ? rates.concreteAdditivePrices.airEntrainment
      : normalizedType.includes("fiber")
        ? rates.fiberReinforcementPrices.microSyntheticFiber
        : normalizedType.includes("accelerator")
          ? rates.concreteAdditivePrices.nonChlorideAccelerator
          : normalizedType.includes("retarder")
            ? rates.concreteAdditivePrices.retarder
            : normalizedType.includes("hot water")
              ? rates.concreteAdditivePrices.winterHotWater
              : normalizedType.includes("mid-range")
                ? rates.concreteAdditivePrices.midRangeWaterReducer
                : normalizedType.includes("high-range")
                  ? rates.concreteAdditivePrices.highRangeWaterReducer
                  : normalizedType.includes("lightweight")
                    ? Math.max(0, rates.concreteMixPrices.lightweight - rates.concretePerCy)
                    : normalizedType.includes("winter")
                      ? rates.concreteAdditivePrices.winterHotWater
                      : 0;

  return {
    id: createClientId("mix-adder"),
    type,
    unitCostPerCy,
    included: true,
    notes: "",
  };
}

function normalizeAccessoryLineItems(
  value: unknown,
  rates: DefaultRateTable,
): AssemblyAccessoryLineItem[] {
  if (!Array.isArray(value)) return [];

  return value.map((item, index) => {
    const record =
      item && typeof item === "object"
        ? (item as Partial<AssemblyAccessoryLineItem>)
        : {};
    const type = isAssemblyAccessoryType(record.type) ? record.type : "customAccessory";
    const fallback = createAccessoryLineItem(type, rates);
    const subtype =
      typeof record.subtype === "string" && record.subtype.trim()
        ? record.subtype
        : fallback.subtype;

    return {
      ...fallback,
      id:
        typeof record.id === "string" && record.id.trim()
          ? record.id
          : `accessory-${index}`,
      subtype,
      quantityMode: isAccessoryQuantityMode(record.quantityMode)
        ? record.quantityMode
        : fallback.quantityMode,
      manualQuantity: Math.max(0, Number(record.manualQuantity) || 0),
      wastePercent: Math.max(0, Number(record.wastePercent) || fallback.wastePercent),
      unit: record.unit ?? fallback.unit,
      unitCost: Math.max(0, Number(record.unitCost) || fallback.unitCost),
      included: record.included !== false,
      note: typeof record.note === "string" ? record.note : "",
    };
  });
}

function normalizePumpPlacementLineItems(
  value: unknown,
  rates: DefaultRateTable,
): PumpPlacementLineItem[] {
  if (!Array.isArray(value)) return [];

  return value.map((item, index) => {
    const record =
      item && typeof item === "object"
        ? (item as Partial<PumpPlacementLineItem>)
        : {};
    const fallback = createPumpPlacementLineItem(
      typeof record.type === "string" ? record.type : undefined,
      rates,
    );

    return {
      ...fallback,
      id:
        typeof record.id === "string" && record.id.trim()
          ? record.id
          : `pump-${index}`,
      type: typeof record.type === "string" && record.type.trim() ? record.type : fallback.type,
      quantity: Math.max(0, Number(record.quantity) || fallback.quantity),
      unit: pumpPlacementUnits.includes(record.unit as PumpPlacementLineItem["unit"])
        ? (record.unit as PumpPlacementLineItem["unit"])
        : fallback.unit,
      unitCost: Math.max(0, Number(record.unitCost) || fallback.unitCost),
      notes: typeof record.notes === "string" ? record.notes : "",
    };
  });
}

function normalizeMixAdderLineItems(
  value: unknown,
  rates: DefaultRateTable,
): MixAdderLineItem[] {
  if (!Array.isArray(value)) return [];

  return value.map((item, index) => {
    const record =
      item && typeof item === "object" ? (item as Partial<MixAdderLineItem>) : {};
    const fallback = createMixAdderLineItem(
      typeof record.type === "string" ? record.type : undefined,
      rates,
    );

    return {
      ...fallback,
      id:
        typeof record.id === "string" && record.id.trim()
          ? record.id
          : `mix-adder-${index}`,
      type: typeof record.type === "string" && record.type.trim() ? record.type : fallback.type,
      unitCostPerCy: Math.max(0, Number(record.unitCostPerCy) || fallback.unitCostPerCy),
      included: record.included !== false,
      notes: typeof record.notes === "string" ? record.notes : "",
    };
  });
}

function normalizeRebarAssemblyLines(
  value: unknown,
  rates: DefaultRateTable,
): RebarAssemblyLineItem[] {
  if (!Array.isArray(value)) return [];

  return value.map((item, index) => {
    const record =
      item && typeof item === "object"
        ? (item as Partial<RebarAssemblyLineItem>)
        : {};
    const calculationType = isRebarCalculationType(record.calculationType)
      ? record.calculationType
      : "manualTonnage";
    const fallback = createRebarAssemblyLineItem(calculationType, rates);

    return {
      ...fallback,
      id:
        typeof record.id === "string" && record.id.trim()
          ? record.id
          : `rebar-${index}`,
      barSize: isBarSize(record.barSize) ? record.barSize : fallback.barSize,
      spacingInches: Math.max(0, Number(record.spacingInches) || fallback.spacingInches),
      lengthLf: Math.max(0, Number(record.lengthLf) || 0),
      areaSf: Math.max(0, Number(record.areaSf) || 0),
      numberOfBars: Math.max(0, Number(record.numberOfBars) || fallback.numberOfBars),
      matsLayers: Math.max(1, Number(record.matsLayers) || fallback.matsLayers),
      lapWastePercent: Math.max(0, Number(record.lapWastePercent) || fallback.lapWastePercent),
      manualTons: Math.max(0, Number(record.manualTons) || 0),
      unitCostPerTon: Math.max(0, Number(record.unitCostPerTon) || rates.rebarPerTon),
      included: record.included !== false,
      note: typeof record.note === "string" ? record.note : "",
    };
  });
}

function isConcreteMixKey(value: unknown): value is ConcreteMixKey {
  return concreteMixOptions.includes(value as ConcreteMixKey);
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
  const rawDefaultRates: Partial<DefaultRateTable> =
    raw.defaultRates && typeof raw.defaultRates === "object"
      ? raw.defaultRates
      : {};
  const defaultRates = {
    ...defaultRateTable,
    ...rawDefaultRates,
    concreteMixPrices: {
      ...defaultRateTable.concreteMixPrices,
      ...(rawDefaultRates.concreteMixPrices &&
      typeof rawDefaultRates.concreteMixPrices === "object"
        ? rawDefaultRates.concreteMixPrices
        : {}),
    },
    accessoryMaterialPrices: {
      ...defaultRateTable.accessoryMaterialPrices,
      ...(rawDefaultRates.accessoryMaterialPrices &&
      typeof rawDefaultRates.accessoryMaterialPrices === "object"
        ? rawDefaultRates.accessoryMaterialPrices
        : {}),
    },
    concreteAdditivePrices: {
      ...defaultRateTable.concreteAdditivePrices,
      ...(rawDefaultRates.concreteAdditivePrices &&
      typeof rawDefaultRates.concreteAdditivePrices === "object"
        ? rawDefaultRates.concreteAdditivePrices
        : {}),
    },
    fiberReinforcementPrices: {
      ...defaultRateTable.fiberReinforcementPrices,
      ...(rawDefaultRates.fiberReinforcementPrices &&
      typeof rawDefaultRates.fiberReinforcementPrices === "object"
        ? rawDefaultRates.fiberReinforcementPrices
        : {}),
    },
    additionalAccessoryPrices: {
      ...defaultRateTable.additionalAccessoryPrices,
      ...(rawDefaultRates.additionalAccessoryPrices &&
      typeof rawDefaultRates.additionalAccessoryPrices === "object"
        ? rawDefaultRates.additionalAccessoryPrices
        : {}),
    },
  };

  return {
    ...fallback,
    ...raw,
    id: typeof raw.id === "string" && raw.id ? raw.id : fallback.id,
    status: isEstimateStatus(raw.status) ? raw.status : "Draft",
    submittedBidAmount:
      typeof raw.submittedBidAmount === "number" ? raw.submittedBidAmount : 0,
    bidDate: typeof raw.bidDate === "string" ? raw.bidDate : "",
    gcCustomerName:
      typeof raw.gcCustomerName === "string"
        ? raw.gcCustomerName
        : typeof raw.preparedFor === "string"
          ? raw.preparedFor
          : "",
    gcRiskLevel: isGcRiskLevel(raw.gcRiskLevel) ? raw.gcRiskLevel : "Neutral",
    competitorLowBidder:
      typeof raw.competitorLowBidder === "string" ? raw.competitorLowBidder : "",
    bidTrackingNotes:
      typeof raw.bidTrackingNotes === "string" ? raw.bidTrackingNotes : "",
    followUpDate: typeof raw.followUpDate === "string" ? raw.followUpDate : "",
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
    jobsiteAddress: typeof raw.jobsiteAddress === "string" ? raw.jobsiteAddress : "",
    city: typeof raw.city === "string" ? raw.city : "",
    county: typeof raw.county === "string" ? raw.county : "",
    state: typeof raw.state === "string" ? raw.state : "VA",
    detectedPricingRegion: isPricingRegion(raw.detectedPricingRegion)
      ? raw.detectedPricingRegion
      : "Lynchburg Area",
    manualPricingRegionOverride: isPricingRegion(raw.manualPricingRegionOverride)
      ? raw.manualPricingRegionOverride
      : "",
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
      ? raw.assemblies.map((assembly) => {
          const selectedConcreteMix = isConcreteMixKey(
            (assembly as Partial<Assembly>).selectedConcreteMix,
          )
            ? (assembly as Partial<Assembly>).selectedConcreteMix
            : "3000Psi";
          const selectedFiberType = fiberReinforcementOptions.includes(
            (assembly as Partial<Assembly>).selectedFiberType as FiberReinforcementKey,
          )
            ? (assembly as Partial<Assembly>).selectedFiberType
            : "microSyntheticFiber";
          const normalizedAssembly = {
            ...assembly,
            name:
              (assembly as Partial<Assembly>).templateId === "elevated-slab" &&
              ((assembly as Partial<Assembly>).name === "Elevated slab" ||
                !(assembly as Partial<Assembly>).name)
                ? "Elevated Slab-on-Forms"
                : (assembly as Partial<Assembly>).name,
            selectedConcreteMix,
            selectedConcreteAdditives: Array.isArray(
              (assembly as Partial<Assembly>).selectedConcreteAdditives,
            )
              ? (assembly as Partial<Assembly>)
                  .selectedConcreteAdditives?.filter((item) =>
                    concreteAdditiveOptions.includes(item),
                  ) ?? []
              : [],
            fiberIncluded: Boolean((assembly as Partial<Assembly>).fiberIncluded),
            selectedFiberType,
            fiberCostPerCy:
              typeof (assembly as Partial<Assembly>).fiberCostPerCy === "number"
                ? (assembly as Partial<Assembly>).fiberCostPerCy
                : defaultRates.fiberReinforcementPrices.microSyntheticFiber,
            accessoryLineItems: normalizeAccessoryLineItems(
              (assembly as Partial<Assembly>).accessoryLineItems,
              defaultRates,
            ),
            rebarAssemblyLines: normalizeRebarAssemblyLines(
              (assembly as Partial<Assembly>).rebarAssemblyLines,
              defaultRates,
            ),
            pumpPlacementLineItems: normalizePumpPlacementLineItems(
              (assembly as Partial<Assembly>).pumpPlacementLineItems,
              defaultRates,
            ),
            mixAdderLineItems: normalizeMixAdderLineItems(
              (assembly as Partial<Assembly>).mixAdderLineItems,
              defaultRates,
            ),
            footingStepInputs: normalizeFootingStepInputs(
              (assembly as Partial<Assembly>).footingStepInputs,
            ),
            quantityCalculator: cloneQuantityCalculator(
              (assembly as Partial<Assembly>).quantityCalculator,
            ),
          } as Assembly;
          const assemblyWithEquipment = {
            ...normalizedAssembly,
            equipmentLineItems: normalizeEquipmentLineItems(
              (assembly as AssemblyWithEquipmentLineItems).equipmentLineItems,
              normalizedAssembly,
              defaultRates,
            ),
          } as Assembly;

          return assemblyWithMinimumAccessoriesAllowance(assemblyWithEquipment);
        })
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

function hasAssemblyMajorQuantity(assembly: Assembly) {
  return assembly.typicalQuantityFields.some(
    (field) => assembly.quantityInputs[field] > 0,
  );
}

function hasAssemblyEnteredValues(assembly: Assembly) {
  return (
    Object.values(assembly.quantityInputs).some((value) => value > 0) ||
    Object.values(assembly.accessoryInputs).some((value) => value > 0) ||
    assembly.unitCosts.concretePerCy > 0 ||
    assembly.unitCosts.rebarPerTon > 0 ||
    assembly.unitCosts.laborRatePerHour > 0 ||
    assembly.unitCosts.laborHoursPerCy > 0 ||
    assembly.unitCosts.equipment > 0 ||
    assembly.unitCosts.subcontractor > 0 ||
    assembly.pumpTruckInputs.mobilizations > 0
  );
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

function hasZeroWasteFactorApplied(assembly: Assembly) {
  const calculator = cloneQuantityCalculator(assembly.quantityCalculator);
  const relevantKeys: QuantityCalculatorResultKey[] = [
    "concreteCy",
    "rebarTons",
    "vaporBarrierSf",
    "weldedWireFabricSf",
    "sawcutLf",
    "expansionJointLf",
    "curingCompoundSf",
    "waterstopLf",
    "dowelsCount",
    "formworkLf",
    "formworkSf",
  ];

  return calculateQuantityCalculatorResults(assembly).some(
    (result) =>
      relevantKeys.includes(result.key) &&
      result.baseValue > 0 &&
      calculatorWasteFactor(assembly, calculator, result.key) === 0,
  );
}

function assemblyRebarTonsCarried(assembly: Assembly) {
  const lineTons = (assembly.rebarAssemblyLines ?? []).reduce(
    (total, line) => total + calculateRebarLineTons(assembly, line),
    0,
  );

  return lineTons > 0 ? lineTons : assembly.quantityInputs.rebarTons;
}

function hasIncludedAccessoryType(
  assembly: Assembly,
  types: AssemblyAccessoryType[],
) {
  return (assembly.accessoryLineItems ?? []).some(
    (line) => line.included && types.includes(line.type),
  );
}

function hasFormworkOrShoringCarried(assembly: Assembly) {
  const equipmentCarried = (
    (assembly as AssemblyWithEquipmentLineItems).equipmentLineItems ?? []
  ).some(
    (line) =>
      Math.max(0, Number(line.quantity) || 0) > 0 &&
      /formwork|shoring|bracing/i.test(line.type),
  );

  return (
    equipmentCarried ||
    hasIncludedAccessoryType(assembly, ["formworkAccessory"])
  );
}

function assemblyHasPlacementDecision(assembly: Assembly) {
  return (assembly.pumpPlacementLineItems ?? []).some(
    (line) => line.type === "No pump required" || calculatePumpPlacementLineCost(line) > 0,
  );
}

function assemblyNeedsSlabAccessories(assembly: Assembly) {
  const kind = assemblyCalculatorKind(assembly);
  return (
    kind === "slab" ||
    assembly.templateId === "slab-on-grade" ||
    assembly.templateId === "slab-on-deck" ||
    assembly.templateId === "sidewalks" ||
    assembly.templateId === "equipment-pads" ||
    assembly.templateId === "housekeeping-pads"
  );
}

function assemblyExpectedAccessoryTypes(assembly: Assembly): AssemblyAccessoryType[] {
  return expectedAccessoriesForAssembly(assembly);
}

function assemblyTypicallyNeedsReinforcement(assembly: Assembly) {
  const kind = assemblyCalculatorKind(assembly);
  return (
    kind === "footing" ||
    kind === "wall" ||
    kind === "slab" ||
    kind === "column" ||
    kind === "pier" ||
    assembly.templateId === "slab-on-deck" ||
    assembly.templateId === "elevated-slab"
  );
}

function assemblyPricingBadgeLabel(mode: PricingMode) {
  if (mode === "selfPerform") return "SELF-PERFORM";
  if (mode === "subcontractedLaborOnly") return "SUB LABOR ONLY";
  return "TURNKEY";
}

function assemblyScanBadges(assembly: Assembly, estimate: Estimate) {
  const intelligence = evaluateAssemblyIntelligence(assembly, {
    riskFlags: estimate.riskFlags,
  });
  const badges = [...intelligence.badges];
  const formworkMethod = formworkMethodForAssembly(assembly);
  const concreteCy = Math.max(0, assembly.quantityInputs.concreteCy);
  const rebarTons = assemblyRebarTonsCarried(assembly);
  const rebarLbsPerCy = concreteCy > 0 ? (rebarTons * 2000) / concreteCy : 0;

  if (formworkMethod && !badges.includes(formworkMethodLabels[formworkMethod].toUpperCase())) {
    badges.push(formworkMethodLabels[formworkMethod].toUpperCase());
  }

  if (rebarLbsPerCy > 60) {
    badges.push("HEAVY REBAR");
  }

  if (
    estimate.riskFlags.some(
      (flag) => flag.checked && /davis-bacon|certified payroll/i.test(flag.label),
    )
  ) {
    badges.push("DAVIS-BACON");
  }

  if (
    estimate.riskFlags.some(
      (flag) => flag.checked && /winter/i.test(flag.label),
    )
  ) {
    badges.push("WINTER CONDITIONS");
  }

  return Array.from(new Set(badges));
}

function getAssemblyGuardrails(
  assembly: Assembly,
  projectPumpCovered: boolean,
  riskFlags: RiskFlag[] = [],
): GuardrailWarning[] {
  const intelligence = evaluateAssemblyIntelligence(assembly, {
    projectPumpCovered,
    riskFlags,
  });
  const warnings: GuardrailWarning[] = intelligence.warnings.map((warning) => ({
    id: warning.id,
    message: warning.message,
    severity:
      warning.severity === "critical"
        ? "critical"
        : warning.severity === "info"
          ? "info"
          : "warning",
    confidence: warning.confidence,
    why: warning.why,
    typicalRange: warning.typicalRange,
  }));
  const expectedAccessories = assemblyExpectedAccessoryTypes(assembly);
  const noAccessories =
    expectedAccessories.length > 0 &&
    !expectedAccessories.some((type) => hasIncludedAccessoryType(assembly, [type])) &&
    assembly.calculatedTotals.accessoriesCost <= 0;
  const noPump = assembly.calculatedTotals.pumpTruckCost <= 0 && !projectPumpCovered;
  const noLabor = assembly.calculatedTotals.laborCost <= 0;
  const concreteCy = assembly.quantityInputs.concreteCy;
  const laborHoursPerCy = assembly.unitCosts.laborHoursPerCy;
  const rebarTonsCarried = assemblyRebarTonsCarried(assembly);
  const rebarLbsPerCy =
    concreteCy > 0 ? (rebarTonsCarried * 2000) / concreteCy : null;

  if (isFormworkMethodMissing(assembly)) {
    warnings.push({
      id: "formwork-method-missing",
      message: "Formwork method not defined",
    });
  }

  if (assembly.pricingMode === "subcontractedLaborOnly") {
    warnings.push({
      id: "material-scope-excluded-by-pricing-mode",
      message: "Material scope excluded by pricing mode",
    });
  }

  if (
    assemblyCalculatorKind(assembly) === "elevatedForms" &&
    !hasFormworkOrShoringCarried(assembly)
  ) {
    warnings.push({
      id: "elevated-slab-formwork-shoring",
      message:
        "Elevated Slab-on-Forms needs formwork/shoring carried or explicitly reviewed",
    });
  }

  if (concreteCy > 0 && rebarTonsCarried <= 0 && assemblyTypicallyNeedsReinforcement(assembly)) {
    warnings.push({
      id: "no-rebar-carried",
      message: "Concrete volume exists but no rebar carried",
    });
  }

  if (noAccessories && noPump && noLabor) {
    warnings.push({
      id: "incomplete-scope",
      message: "Assembly may be incomplete",
    });
  }

  if (assembly.quantityInputs.concreteCy > 50 && noPump && !assemblyHasPlacementDecision(assembly)) {
    warnings.push({
      id: "pump-likely-required",
      message: "Pump likely required",
    });
  }

  if (
    assemblyNeedsSlabAccessories(assembly) &&
    (assembly.accessoryInputs.vaporBarrierSf <= 0 ||
      assembly.accessoryInputs.curingCompoundSf <= 0 ||
      assembly.accessoryInputs.sawcutLf <= 0) &&
    !hasIncludedAccessoryType(assembly, ["vaporBarrier", "sawcutting", "jointSystem"])
  ) {
    warnings.push({
      id: "slab-accessories",
      message: "Slab-on-grade may need sawcutting/accessories reviewed",
    });
  }

  if (
    assembly.templateId === "slab-on-grade" &&
    assembly.accessoryInputs.vaporBarrierSf <= 0 &&
    !hasIncludedAccessoryType(assembly, ["vaporBarrier"])
  ) {
    warnings.push({
      id: "slab-vapor-barrier",
      message: "Slab-on-grade has no vapor barrier selected or marked excluded",
    });
  }

  if (
    assembly.templateId === "slab-on-grade" &&
    assembly.accessoryInputs.sawcutLf <= 0 &&
    !hasIncludedAccessoryType(assembly, ["sawcutting", "jointSystem"])
  ) {
    warnings.push({
      id: "slab-joints-missing",
      message: "Slab-on-grade has no sawcut/joint system carried",
    });
  }

  if (
    assembly.templateId.toLowerCase().includes("wall") &&
    assembly.accessoryInputs.waterstopLf <= 0 &&
    assembly.accessoryInputs.keywayLf <= 0 &&
    !hasIncludedAccessoryType(assembly, ["waterstop", "keyway"])
  ) {
    warnings.push({
      id: "wall-waterstop-keyway",
      message: "Wall has no waterstop/keyway reviewed",
    });
  }

  if (concreteCy > 0 && assembly.pricingMode === "selfPerform") {
    if (laborHoursPerCy < 1.5) {
      warnings.push({
        id: "labor-hours-low",
        message: "Labor appears undercarried for this scope",
      });
    } else if (laborHoursPerCy > 3) {
      warnings.push({
        id: "labor-hours-high",
        message: "Labor hours appear high",
      });
    }
  }

  const manualAccessoryOverrides = (assembly.accessoryLineItems ?? []).filter(
    (line) => line.included && line.quantityMode === "manual",
  );

  if (manualAccessoryOverrides.length > 0) {
    warnings.push({
      id: "accessory-manual-override",
      message: `Accessory quantity manually overridden: ${manualAccessoryOverrides
        .slice(0, 2)
        .map((line) => accessorySubtypeLabel(line.type, line.subtype))
        .join(", ")}`,
    });
  }

  const accessoriesMissingPricing = (assembly.accessoryLineItems ?? []).filter(
    (line) => line.included && line.unitCost <= 0,
  );

  if (accessoriesMissingPricing.length > 0) {
    warnings.push({
      id: "accessory-needs-pricing",
      message: `Accessory needs pricing: ${accessoriesMissingPricing
        .slice(0, 2)
        .map((line) => accessorySubtypeLabel(line.type, line.subtype))
        .join(", ")}`,
    });
  }

  if ((assembly.rebarAssemblyLines ?? []).some((line) => line.included && line.calculationType === "manualTonnage")) {
    warnings.push({
      id: "rebar-manual-override",
      message: "Rebar tonnage manually overridden",
    });
  }

  if (rebarLbsPerCy !== null && rebarTonsCarried > 0) {
    if (rebarLbsPerCy < 20) {
      warnings.push({
        id: "rebar-low",
        message: "Rebar quantity may be low",
      });
    } else if (rebarLbsPerCy > 60) {
      warnings.push({
        id: "rebar-high",
        message: "Rebar quantity may be high",
      });
    }
  }

  if (rebarTonsCarried > 0 && !hasIncludedAccessoryType(assembly, ["reinforcementAccessory"])) {
    warnings.push({
      id: "reinforcement-accessories-missing",
      message: "Reinforcement carried but no reinforcement accessories selected",
    });
  }

  if (
    formworkMethodForAssembly(assembly) &&
    formworkMethodForAssembly(assembly) !== "earthFormed" &&
    !hasIncludedAccessoryType(assembly, ["formworkAccessory"])
  ) {
    warnings.push({
      id: "formwork-accessories-missing",
      message: "Formwork method selected but no formwork accessories carried",
    });
  }

  const pumpPlacementNeedsPricing = (assembly.pumpPlacementLineItems ?? []).some(
    (line) => line.unitCost <= 0,
  );

  if (pumpPlacementNeedsPricing) {
    warnings.push({
      id: "pump-placement-needs-pricing",
      message: "Pump / placement equipment needs pricing",
    });
  }

  const mixAdderNeedsPricing = (assembly.mixAdderLineItems ?? []).some(
    (line) => line.included && line.unitCostPerCy <= 0,
  );

  if (mixAdderNeedsPricing) {
    warnings.push({
      id: "mix-adder-needs-pricing",
      message: "Mix design adder needs pricing",
    });
  }

  if (hasZeroWasteFactorApplied(assembly)) {
    warnings.push({
      id: "no-waste-factor",
      message: "No waste factor applied",
    });
  }

  if (
    (assembly.templateId.includes("footing") ||
      assembly.templateId.includes("wall")) &&
    formworkMethodForAssembly(assembly) !== "earthFormed" &&
    assembly.calculatedTotals.equipmentCost <= 0 &&
    assembly.calculatedTotals.subcontractorCost <= 0
  ) {
    warnings.push({
      id: "formwork-missing",
      message: "Formwork may not be fully carried",
    });
  }

  const seenWarningIds = new Set<string>();
  return warnings.filter((warning) => {
    if (seenWarningIds.has(warning.id)) {
      return false;
    }
    seenWarningIds.add(warning.id);
    return true;
  });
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

  if (
    estimateTotals.accessories <= 0 &&
    assemblies.some((assembly) => assemblyExpectedAccessoryTypes(assembly).length > 0)
  ) {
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

function getEstimatorChallengeSummary(
  assemblies: Assembly[],
  assemblyGuardrails: Record<string, GuardrailWarning[]>,
  projectQaSummary: ProjectQaSummary,
): EstimatorChallengeSummary {
  const allWarnings = assemblies.flatMap((assembly) =>
    (assemblyGuardrails[assembly.id] ?? []).map((warning) => ({
      assemblyName: assembly.name,
      warning,
    })),
  );
  const whatCouldGoWrong = [
    ...projectQaSummary.checkedRiskItems.map(
      (item) => `${item} could affect schedule, access, or cost.`,
    ),
    ...allWarnings
      .filter(({ warning }) => /pump|formwork|slab|waste/i.test(warning.message))
      .map(({ assemblyName, warning }) => `${assemblyName}: ${warning.message}`),
  ];
  const whatIsMissing = [
    ...projectQaSummary.missingCoreCosts,
    ...allWarnings
      .filter(({ warning }) => /missing|incomplete|not fully carried/i.test(warning.message))
      .map(({ assemblyName, warning }) => `${assemblyName}: ${warning.message}`),
  ];
  const whereAreYouLight = allWarnings
    .filter(({ warning }) => /undercarried|low|appears low|quantity may be low/i.test(warning.message))
    .map(({ assemblyName, warning }) => `${assemblyName}: ${warning.message}`);

  return {
    whatCouldGoWrong: Array.from(new Set(whatCouldGoWrong)),
    whatIsMissing: Array.from(new Set(whatIsMissing)),
    whereAreYouLight: Array.from(new Set(whereAreYouLight)),
  };
}

function getEstimatorReviewItems(
  estimateTotals: ReturnType<typeof calculateEstimateTotals>,
  assemblies: Assembly[],
  assemblyGuardrails: Record<string, GuardrailWarning[]>,
): EstimatorReviewItem[] {
  const items: EstimatorReviewItem[] = [];

  if (estimateTotals.labor <= 0) {
    items.push({ category: "Missing major costs", message: "No labor cost carried" });
  }

  if (estimateTotals.concreteMaterial <= 0) {
    items.push({
      category: "Missing major costs",
      message: "No concrete material cost carried",
    });
  }

  if (estimateTotals.pumpTrucks <= 0 && assemblies.some((assembly) => assembly.quantityInputs.concreteCy > 50)) {
    items.push({
      category: "Likely undercarried items",
      message: "Pump cost may be missing for significant concrete volume",
    });
  }

  if (
    assemblies.some((assembly) =>
      ["concreteCy", "rebarTons", "sawcutLf", "waterstopLf"].some(
        (key) =>
          calculatorWasteFactor(
            assembly,
            cloneQuantityCalculator(assembly.quantityCalculator),
            key as QuantityCalculatorResultKey,
          ) === 0,
      ),
    )
  ) {
    items.push({
      category: "Items with no waste",
      message: "One or more calculated quantities have 0% waste",
    });
  }

  if (
    assemblies.some(
      (assembly) =>
        assembly.unitCosts.concretePerCy <= 0 ||
        assembly.unitCosts.rebarPerTon <= 0 ||
        assembly.unitCosts.laborRatePerHour <= 0,
    )
  ) {
    items.push({
      category: "Items with no pricing",
      message: "One or more assemblies have missing unit pricing",
    });
  }

  if (
    assemblies.some(
      (assembly) =>
        rebarConfidence(assembly) === "Medium" ||
        formworkConfidence(assembly) === "Medium" ||
        accessoriesConfidence(assembly) === "Medium",
    )
  ) {
    items.push({
      category: "Items based on assumptions",
      message: "Some quantities are based on typical assumptions",
    });
  }

  const guardrailMessage = assemblies
    .flatMap((assembly) => assemblyGuardrails[assembly.id] ?? [])
    .find((warning) => warning.message.includes("may be incomplete"));

  if (guardrailMessage) {
    items.push({
      category: "Likely undercarried items",
      message: guardrailMessage.message,
    });
  }

  return items
    .filter(
      (item, index, list) =>
        list.findIndex(
          (candidate) =>
            candidate.category === item.category &&
            candidate.message === item.message,
        ) === index,
    )
    .slice(0, 6);
}

function getEstimatorGutCheckItems(
  assemblyGuardrails: Record<string, GuardrailWarning[]>,
): string[] {
  const warningPriority: { ids: string[]; message: string }[] = [
    {
      ids: ["labor-hours-low", "labor-hours-high"],
      message: "Labor appears light/heavy",
    },
    {
      ids: ["rebar-low", "rebar-high"],
      message: "Rebar appears light/heavy",
    },
    {
      ids: ["formwork-missing"],
      message: "No formwork carried",
    },
    {
      ids: ["no-waste-factor"],
      message: "No waste carried",
    },
    {
      ids: ["pump-likely-required"],
      message: "Pump count low for scope",
    },
  ];
  const guardrails = Object.values(assemblyGuardrails).flat();

  return warningPriority
    .filter((item) =>
      guardrails.some((warning) => item.ids.includes(warning.id)),
    )
    .map((item) => item.message)
    .slice(0, 5);
}

function isProjectQaRiskFlag(label: string) {
  return /\b(unsuitable soils|undercut|rock excavation|dewatering|winter conditions|multiple mobilizations)\b/i.test(
    label,
  );
}

function runAssemblyQaTests(
  rates: DefaultRateTable,
  estimate: Estimate,
): AssemblyQaTestResult[] {
  const scenarioDefinitions: Array<{
    id: string;
    assemblyType: string;
    templateId: string;
    configure: (assembly: Assembly) => Assembly;
  }> = [
    {
      id: "spread-footings",
      assemblyType: "Spread footings",
      templateId: "spread-footings",
      configure: (assembly) =>
        configureAssemblyQaScenario(assembly, rates, {
          linearFeet: 200,
          footingWidthInches: 24,
          footingDepthInches: 12,
          formworkMethod: "formedBothSides",
          pourCount: 2,
          pumpCount: 1,
          rebarPreset: "Spread footing cage with ties/stirrups",
          accessories: [
            ["reinforcementAccessory", "Tie wire"],
          ],
        }),
    },
    {
      id: "continuous-footings",
      assemblyType: "Continuous footings",
      templateId: "continuous-footings",
      configure: (assembly) =>
        configureAssemblyQaScenario(assembly, rates, {
          linearFeet: 300,
          footingWidthInches: 24,
          footingDepthInches: 12,
          formworkMethod: "earthFormed",
          pourCount: 2,
          pumpCount: 2,
          rebarPreset: "Continuous footing",
          accessories: [["reinforcementAccessory", "Tie wire"]],
        }),
    },
    {
      id: "footing-steps",
      assemblyType: "Footing steps",
      templateId: "spread-footings",
      configure: (assembly) =>
        configureAssemblyQaScenario(
          {
            ...assembly,
            name: "Spread footings with steps",
          },
          rates,
          {
            linearFeet: 80,
            footingWidthInches: 30,
            footingDepthInches: 12,
            formworkMethod: "formedBothSides",
            pourCount: 1,
            pumpCount: 1,
            rebarPreset: "Spread footing cage with ties/stirrups",
            footingSteps: {
              count: 3,
              stepHeightInches: 12,
              stepWidthInches: 30,
              stepLengthInches: 36,
              laborHoursPerStepOverride: 1.5,
            },
            accessories: [
              ["reinforcementAccessory", "Tie wire"],
              ["formRelease", "Form release"],
              ["chamferStrip", "Chamfer strip"],
            ],
          },
        ),
    },
    {
      id: "slab-on-grade",
      assemblyType: "Slab-on-grade",
      templateId: "slab-on-grade",
      configure: (assembly) =>
        configureAssemblyQaScenario(assembly, rates, {
          squareFeet: 8000,
          slabThicknessInches: 5,
          slabReinforcementOption: "wwf",
          pourCount: 1,
          pumpCount: 1,
          accessories: [
            ["vaporBarrier", "Stego 10 mil"],
            ["wwfWireMesh", "6x6 W2.1/W2.1 8GA 5x10 mat"],
            ["sawcutting", "Early-entry sawcut"],
            ["curingCompound", "Curing compound"],
            ["jointSystem", "Control joint filler"],
          ],
        }),
    },
    {
      id: "sidewalks",
      assemblyType: "Sidewalks",
      templateId: "sidewalks",
      configure: (assembly) =>
        configureAssemblyQaScenario(assembly, rates, {
          sidewalkLengthFeet: 300,
          sidewalkWidthFeet: 5,
          sidewalkThicknessInches: 4,
          pourCount: 1,
          pumpCount: 0,
          accessories: [
            ["sawcutting", "Conventional sawcut"],
            ["expansionJoint", "Expansion joint"],
            ["curingCompound", "Curing compound"],
          ],
        }),
    },
    {
      id: "equipment-pads",
      assemblyType: "Equipment pads",
      templateId: "equipment-pads",
      configure: (assembly) =>
        configureAssemblyQaScenario(assembly, rates, {
          equipmentPadLengthFeet: 20,
          equipmentPadWidthFeet: 12,
          equipmentPadThicknessInches: 8,
          formworkMethod: "formedAllSides",
          pourCount: 1,
          pumpCount: 0,
          rebarPreset: "Slab-on-grade reinforcement",
          accessories: [
            ["anchorBolts", "Anchor bolts"],
            ["dowels", "#5 rebar dowels"],
            ["formRelease", "Form release"],
          ],
        }),
    },
    {
      id: "concrete-walls",
      assemblyType: "Concrete walls",
      templateId: "cip-walls",
      configure: (assembly) =>
        configureAssemblyQaScenario(assembly, rates, {
          linearFeet: 100,
          wallHeightFeet: 8,
          wallThicknessInches: 8,
          formworkMethod: "formedBothSides",
          pourCount: 1,
          pumpCount: 1,
          rebarPreset: "CIP wall",
          accessories: [
            ["formRelease", "Form release"],
            ["chamferStrip", "Chamfer strip"],
          ],
        }),
    },
    {
      id: "retaining-walls",
      assemblyType: "Retaining walls",
      templateId: "cip-walls",
      configure: (assembly) =>
        configureAssemblyQaScenario(
          {
            ...assembly,
            name: "Retaining walls",
          },
          rates,
          {
            linearFeet: 80,
            wallHeightFeet: 12,
            wallThicknessInches: 10,
            formworkMethod: "formedBothSides",
            pourCount: 1,
            pumpCount: 1,
            rebarPreset: "CIP wall",
            accessories: [
              ["waterstop", "Waterstop"],
              ["keyway", "Keyway"],
              ["formRelease", "Form release"],
              ["chamferStrip", "Chamfer strip"],
            ],
          },
        ),
    },
    {
      id: "columns",
      assemblyType: "Columns",
      templateId: "columns",
      configure: (assembly) =>
        configureAssemblyQaScenario(assembly, rates, {
          pierColumnCount: 8,
          pierColumnWidthInches: 18,
          pierColumnDepthInches: 18,
          pierColumnHeightFeet: 12,
          formworkMethod: "formedAllSides",
          pourCount: 1,
          pumpCount: 1,
          rebarPreset: "Column",
          accessories: [
            ["formRelease", "Form release"],
            ["chamferStrip", "Chamfer strip"],
          ],
        }),
    },
    {
      id: "concrete-piers",
      assemblyType: "Concrete piers",
      templateId: "concrete-piers",
      configure: (assembly) =>
        configureAssemblyQaScenario(assembly, rates, {
          pierColumnCount: 12,
          diameterInches: 24,
          pierColumnHeightFeet: 8,
          formworkMethod: "earthFormed",
          pourCount: 1,
          pumpCount: 1,
          rebarPreset: "Column",
          accessories: [["dowels", "#5 rebar dowels"]],
        }),
    },
    {
      id: "stairs",
      assemblyType: "Stairs",
      templateId: "stairs",
      configure: (assembly) =>
        configureAssemblyQaScenario(assembly, rates, {
          stairOverallRiseFeet: 5,
          stairOverallRunFeet: 12,
          stairTreadWidthFeet: 4,
          stairRiserHeightInches: 7,
          pourCount: 1,
          pumpCount: 1,
          rebarPreset: "Slab-on-grade reinforcement",
          accessories: [
            ["dowels", "#4 rebar dowels"],
            ["formRelease", "Form release"],
          ],
        }),
    },
    {
      id: "elevated-slab-on-forms",
      assemblyType: "Elevated Slab-on-Forms",
      templateId: "elevated-slab",
      configure: (assembly) =>
        configureAssemblyQaScenario(assembly, rates, {
          squareFeet: 4000,
          slabThicknessInches: 6,
          slabReinforcementOption: "rebar",
          formworkMethod: "formedAllSides",
          pourCount: 1,
          pumpCount: 1,
          rebarPreset: "Elevated Slab-on-Forms",
          accessories: [
            ["curingCompound", "Curing compound"],
            ["formRelease", "Form release"],
            ["chamferStrip", "Chamfer strip"],
          ],
        }),
    },
    {
      id: "slab-on-deck",
      assemblyType: "Slab-on-Deck",
      templateId: "slab-on-deck",
      configure: (assembly) =>
        configureAssemblyQaScenario(assembly, rates, {
          squareFeet: 12000,
          slabThicknessInches: 4,
          slabReinforcementOption: "wwf",
          pourCount: 2,
          pumpCount: 2,
          accessories: [
            ["wwfWireMesh", "6x6 W2.1/W2.1 8GA 5x10 mat"],
            ["curingCompound", "Curing compound"],
            ["jointSystem", "Control joint filler"],
          ],
        }),
    },
  ];

  return scenarioDefinitions.map((scenario) => {
    const template = assemblyTemplates.find((item) => item.id === scenario.templateId);
    const baseAssembly = template
      ? newAssembly(template, rates, `qa-${scenario.id}`)
      : newAssembly(assemblyTemplates[0], rates, `qa-${scenario.id}`);
    const assembly = prepareAssemblyQaScenario(scenario.configure(baseAssembly));
    const qaHookResult = runAssemblyQaReview([assembly], {
      riskFlags: estimate.riskFlags,
    })[0];
    const result = evaluateAssemblyQaScenario(assembly, scenario.assemblyType, estimate);

    return {
      ...result,
      reviewChecks: [
        ...result.reviewChecks,
        ...qaHookResult.comments.map((comment) => `Senior review: ${comment}`),
      ],
    };
  });
}

function configureAssemblyQaScenario(
  assembly: Assembly,
  rates: DefaultRateTable,
  config: Partial<QuantityCalculatorInputs> & {
    linearFeet?: number;
    squareFeet?: number;
    formworkMethod?: FormworkMethod;
    pourCount?: number;
    pumpCount?: number;
    rebarPreset?: RebarPreset;
    accessories?: Array<[AssemblyAccessoryType, string]>;
    footingSteps?: Partial<FootingStepInputs>;
  },
): Assembly {
  const calculator = cloneQuantityCalculator(assembly.quantityCalculator);
  const nextAssembly = {
    ...assembly,
    pourCount: config.pourCount ?? assembly.pourCount,
    quantityInputs: {
      ...assembly.quantityInputs,
      linearFeet: config.linearFeet ?? assembly.quantityInputs.linearFeet,
      squareFeet: config.squareFeet ?? assembly.quantityInputs.squareFeet,
    },
    quantityCalculator: {
      ...calculator,
      inputs: {
        ...calculator.inputs,
        footingWidthInches:
          config.footingWidthInches ?? calculator.inputs.footingWidthInches,
        footingDepthInches:
          config.footingDepthInches ?? calculator.inputs.footingDepthInches,
        slabThicknessInches:
          config.slabThicknessInches ?? calculator.inputs.slabThicknessInches,
        slabReinforcementOption:
          config.slabReinforcementOption ??
          calculator.inputs.slabReinforcementOption,
        wallHeightFeet: config.wallHeightFeet ?? calculator.inputs.wallHeightFeet,
        wallThicknessInches:
          config.wallThicknessInches ?? calculator.inputs.wallThicknessInches,
        pierColumnCount:
          config.pierColumnCount ?? calculator.inputs.pierColumnCount,
        diameterInches: config.diameterInches ?? calculator.inputs.diameterInches,
        pierColumnWidthInches:
          config.pierColumnWidthInches ??
          calculator.inputs.pierColumnWidthInches,
        pierColumnDepthInches:
          config.pierColumnDepthInches ??
          calculator.inputs.pierColumnDepthInches,
        pierColumnHeightFeet:
          config.pierColumnHeightFeet ?? calculator.inputs.pierColumnHeightFeet,
        stairOverallRiseFeet:
          config.stairOverallRiseFeet ?? calculator.inputs.stairOverallRiseFeet,
        stairOverallRunFeet:
          config.stairOverallRunFeet ?? calculator.inputs.stairOverallRunFeet,
        stairTreadWidthFeet:
          config.stairTreadWidthFeet ?? calculator.inputs.stairTreadWidthFeet,
        stairRiserHeightInches:
          config.stairRiserHeightInches ??
          calculator.inputs.stairRiserHeightInches,
        sidewalkLengthFeet:
          config.sidewalkLengthFeet ?? calculator.inputs.sidewalkLengthFeet,
        sidewalkWidthFeet:
          config.sidewalkWidthFeet ?? calculator.inputs.sidewalkWidthFeet,
        sidewalkThicknessInches:
          config.sidewalkThicknessInches ??
          calculator.inputs.sidewalkThicknessInches,
        equipmentPadLengthFeet:
          config.equipmentPadLengthFeet ??
          calculator.inputs.equipmentPadLengthFeet,
        equipmentPadWidthFeet:
          config.equipmentPadWidthFeet ??
          calculator.inputs.equipmentPadWidthFeet,
        equipmentPadThicknessInches:
          config.equipmentPadThicknessInches ??
          calculator.inputs.equipmentPadThicknessInches,
      },
    },
    footingStepInputs: {
      ...normalizeFootingStepInputs(assembly.footingStepInputs),
      ...(config.footingSteps ?? {}),
    },
    rebarAssemblyLines: config.rebarPreset
      ? rebarLinesForPreset(config.rebarPreset, rates)
      : assembly.rebarAssemblyLines,
    accessoryLineItems: config.accessories
      ? config.accessories.map(([type, subtype]) =>
          createAccessoryLineItemWithSubtype(type, subtype, rates),
        )
      : assembly.accessoryLineItems,
    pumpPlacementLineItems:
      typeof config.pumpCount === "number" && config.pumpCount > 0
        ? [
            {
              ...createPumpPlacementLineItem("Boom pump", rates),
              quantity: config.pumpCount,
            },
          ]
        : [],
    pumpTruckInputs: {
      ...assembly.pumpTruckInputs,
      mobilizations:
        typeof config.pumpCount === "number"
          ? 0
          : assembly.pumpTruckInputs.mobilizations,
      tiedToPourCount: false,
    },
    ...(config.formworkMethod ? { formworkMethod: config.formworkMethod } : {}),
  } as Assembly;

  return withFormedFootingAccessoryDefaults(nextAssembly, rates, config.formworkMethod);
}

function prepareAssemblyQaScenario(assembly: Assembly): Assembly {
  const withQuantities = applyQuantityCalculatorToAssembly(assembly);
  const withConcrete = enforceConcreteCySourceOfTruth(withQuantities);
  const withAccessories = assemblyWithMinimumAccessoriesAllowance(withConcrete);

  return {
    ...withAccessories,
    calculatedTotals: calculateAssemblyTotals(withAccessories),
  };
}

function evaluateAssemblyQaScenario(
  assembly: Assembly,
  assemblyType: string,
  estimate: Estimate,
): AssemblyQaTestResult {
  const totals = calculateAssemblyTotals(assembly);
  const warnings = getAssemblyGuardrails(assembly, false, estimate.riskFlags);
  const criticalWarnings = warnings.filter(
    (warning) => warning.severity === "critical",
  );
  const passChecks: string[] = [];
  const reviewChecks: string[] = [];
  const failChecks: string[] = [];
  const concreteCy = Math.max(0, assembly.quantityInputs.concreteCy);
  const rebarTons = assemblyRebarTonsCarried(assembly);
  const accessoryCost = totals.accessoriesCost;
  const expectedAccessories = expectedAccessoriesForAssembly(assembly);
  const results = calculateQuantityCalculatorResults(assembly);
  const concreteResult = results.find((result) => result.key === "concreteCy");
  const concreteWaste =
    concreteResult && concreteResult.baseValue > 0
      ? ((concreteResult.value - concreteResult.baseValue) / concreteResult.baseValue) *
        100
      : 0;
  const laborHoursPerCy = assembly.unitCosts.laborHoursPerCy;
  const pricePerCy = concreteCy > 0 ? totals.totalCost / concreteCy : 0;
  const overhead = totals.totalCost * (estimate.overheadPercent / 100);
  const profit = (totals.totalCost + overhead) * (estimate.profitPercent / 100);
  const sellPrice = totals.totalCost + overhead + profit;
  const marginPercent =
    sellPrice > 0 ? ((sellPrice - totals.totalCost) / sellPrice) * 100 : 0;

  if (concreteCy > 0) {
    passChecks.push("Concrete CY calculated.");
  } else {
    failChecks.push("Concrete CY did not calculate.");
  }

  if (concreteWaste > 0 && concreteWaste <= 15) {
    passChecks.push(`Waste factor looks reasonable at ${concreteWaste.toFixed(1)}%.`);
  } else if (concreteCy > 0) {
    reviewChecks.push("Concrete waste factor is missing or outside expected range.");
  }

  if (
    assembly.templateId === "spread-footings" &&
    assembly.quantityInputs.linearFeet === 200 &&
    assembly.quantityCalculator.inputs.footingWidthInches === 24 &&
    assembly.quantityCalculator.inputs.footingDepthInches === 12
  ) {
    const sideFormworkSf = calculateFootingSideFormworkSf(assembly);
    const expectedBaseCy = 14.81;
    const expectedFinalCy = 15.56;
    const expectedSideFormworkSf = 400;

    if (concreteResult && Math.abs(concreteResult.baseValue - expectedBaseCy) <= 0.1) {
      passChecks.push("Spread footing base concrete formula verified at 14.81 CY.");
    } else {
      failChecks.push(
        `Spread footing base concrete formula mismatch; expected ${expectedBaseCy.toFixed(2)} CY.`,
      );
    }

    if (concreteResult && Math.abs(concreteResult.value - expectedFinalCy) <= 0.15) {
      passChecks.push("Spread footing concrete with 5% waste verifies at about 15.56 CY.");
    } else {
      reviewChecks.push(
        `Spread footing final CY should be about ${expectedFinalCy.toFixed(2)} with 5% waste.`,
      );
    }

    if (Math.abs(sideFormworkSf - expectedSideFormworkSf) <= 0.1) {
      passChecks.push("Side formwork verified at 400 SF for formed both sides.");
    } else {
      reviewChecks.push(
        `Side formwork should be about ${expectedSideFormworkSf.toFixed(0)} SF for this scenario.`,
      );
    }

    passChecks.push(`Rebar mode visible in QA: ${footingRebarModeLabel(assembly)}.`);
  }

  if (laborHoursPerCy >= 0.5 && laborHoursPerCy <= 3.5) {
    passChecks.push(`Labor production rate is in a reasonable test range (${laborHoursPerCy} HRS/CY).`);
  } else {
    reviewChecks.push(`Labor production rate needs review (${laborHoursPerCy} HRS/CY).`);
  }

  const method = formworkMethodForAssembly(assembly);
  const footingFormworkLaborHours = calculateFootingFormworkLaborHours(assembly);
  if (
    assemblyCalculatorKind(assembly) === "footing" &&
    (method === "formedOneSide" || method === "formedBothSides") &&
    assembly.unitCosts.laborHoursPerCy <= 1.25
  ) {
    reviewChecks.push(
      "Base footing labor is light for formed footing work; formwork labor must be carried separately or production should be increased.",
    );
  }

  if (
    assemblyCalculatorKind(assembly) === "footing" &&
    (method === "formedOneSide" || method === "formedBothSides") &&
    footingFormworkLaborHours > 0
  ) {
    passChecks.push(
      `Separate formed-footing labor is carried (${footingFormworkLaborHours.toFixed(1)} hours).`,
    );
  }

  if (
    assemblyCalculatorKind(assembly) === "footing" &&
    (method === "formedOneSide" || method === "formedBothSides") &&
    hasIncludedZeroCostFootingAccessory(assembly)
  ) {
    reviewChecks.push(
      "Some typical footing accessory defaults are present but have no unit price; verify supports, form release, stakes/lumber, and consumables.",
    );
  }

  if (expectedAccessories.length === 0 || accessoryCost > 0) {
    passChecks.push("Accessory/default scope is represented in cost.");
  } else {
    reviewChecks.push("Expected accessories are not represented in cost.");
  }

  if (reinforcementExpectedForQa(assembly) && rebarTons <= 0) {
    reviewChecks.push("Reinforcement is expected but no rebar tonnage is carried.");
  } else if (rebarTons > 0) {
    passChecks.push("Rebar quantity is carried.");
  }

  const rebarLbsPerCy = concreteCy > 0 ? (rebarTons * 2000) / concreteCy : 0;
  if (rebarTons > 0 && (rebarLbsPerCy < 15 || rebarLbsPerCy > 150)) {
    reviewChecks.push(`Rebar density looks unusual at ${rebarLbsPerCy.toFixed(0)} lbs/CY.`);
  }

  if (concreteCy > 20 && pumpCostCarried(assembly) <= 0) {
    reviewChecks.push("Pump/placement cost should be reviewed for this concrete volume.");
  } else {
    passChecks.push("Pump/placement assumption is present or volume is small.");
  }

  if (assembly.pourCount > pumpMobilizationsCarried(assembly)) {
    reviewChecks.push(
      "Pour count exceeds pump mobilizations; confirm whether one pump setup covers all pours.",
    );
  }

  if (totals.totalCost <= 0 || sellPrice <= 0) {
    failChecks.push("Total cost or sell price is zero.");
  } else if (pricePerCy > 0 && pricePerCy < 250) {
    reviewChecks.push(`Total cost per CY looks low at ${money(pricePerCy)}/CY.`);
  } else {
    passChecks.push("Assembly total and sell price are populated.");
  }

  if (criticalWarnings.length > 0) {
    failChecks.push(`${criticalWarnings.length} critical warning(s) triggered.`);
  }

  if (warnings.length > 6) {
    reviewChecks.push("Warnings may be excessive for the sample scenario.");
  } else {
    passChecks.push("Warning count is manageable for this scenario.");
  }

  const status: AssemblyQaStatus =
    failChecks.length > 0
      ? "Failed"
      : reviewChecks.length > 0 || warnings.some((warning) => warning.severity === "warning")
        ? "Needs Review"
        : "Passed";

  return {
    id: assembly.id,
    assemblyType,
    status,
    explanation:
      status === "Passed"
        ? "Sample scenario priced cleanly with no major estimating gaps."
        : status === "Failed"
          ? "One or more critical calculation or completeness checks failed."
        : "Scenario calculates, but the tester found items a senior estimator should review.",
    rebarMode: footingRebarModeLabel(assembly),
    sampleInputs: sampleInputSummary(assembly),
    concreteCy,
    rebarTons,
    accessorySummary: accessorySummary(assembly),
    formworkAssumptions: formworkAssumptionSummary(assembly),
    laborAssumptions: [
      `${assembly.unitCosts.laborHoursPerCy} HRS/CY`,
      `${money(assembly.unitCosts.laborRatePerHour)}/HR labor rate`,
      calculateFootingFormworkLaborHours(assembly) > 0
        ? `${calculateFootingFormworkLaborHours(assembly).toFixed(1)} separate formed-footing labor hours`
        : "No separate formed-footing labor hours",
    ],
    pumpEquipmentAssumptions: pumpEquipmentSummary(assembly),
    totalCost: totals.totalCost,
    sellPrice,
    marginPercent,
    warnings,
    passChecks,
    reviewChecks,
    failChecks,
  };
}

function footingRebarModeLabel(assembly: Assembly) {
  const lines = assembly.rebarAssemblyLines ?? [];
  const hasLongitudinal = lines.some(
    (line) => line.included && line.calculationType === "continuousFootingLongitudinal",
  );
  const hasTies = lines.some(
    (line) => line.included && line.calculationType === "stirrupsTies",
  );

  if (assemblyCalculatorKind(assembly) !== "footing") {
    return lines.length > 0 ? "Calculated reinforcement assembly" : "Manual rebar tons override";
  }

  if (hasLongitudinal && hasTies) {
    return "Full footing cage with transverse ties/stirrups";
  }

  if (hasLongitudinal) {
    return "Continuous longitudinal bars only";
  }

  return "Manual rebar tons override";
}

type SpreadFootingRebarMode = "longitudinalOnly" | "fullCage";

function spreadFootingRebarMode(assembly: Assembly): SpreadFootingRebarMode {
  const lines = assembly.rebarAssemblyLines ?? [];
  const hasTies = lines.some(
    (line) => line.included && line.calculationType === "stirrupsTies",
  );

  return hasTies ? "fullCage" : "longitudinalOnly";
}

function spreadFootingRebarLinesForMode(
  mode: SpreadFootingRebarMode,
  rates: DefaultRateTable,
) {
  if (mode === "fullCage") {
    return rebarLinesForPreset("Spread footing cage with ties/stirrups", rates);
  }

  return [
    {
      ...createRebarAssemblyLineItem("continuousFootingLongitudinal", rates),
      id: createClientId("rebar"),
      barSize: "#5" as BarSize,
      numberOfBars: 4,
      spacingInches: 12,
      note: "Spread footing continuous longitudinal bars only",
    },
  ];
}

function reinforcementExpectedForQa(assembly: Assembly) {
  return !/sidewalk|housekeeping/i.test(`${assembly.templateId} ${assembly.name}`);
}

function hasIncludedZeroCostFootingAccessory(assembly: Assembly) {
  return (assembly.accessoryLineItems ?? []).some(
    (line) =>
      line.included &&
      ["reinforcementAccessory", "formworkAccessory", "smallToolsConsumablesAllowance"].includes(
        line.type,
      ) &&
      line.unitCost <= 0,
  );
}

function pumpCostCarried(assembly: Assembly) {
  return (
    (assembly.pumpPlacementLineItems ?? []).reduce(
      (total, line) => total + calculatePumpPlacementLineCost(line),
      0,
    ) + (assembly.calculatedTotals?.pumpTruckCost ?? 0)
  );
}

function pumpMobilizationsCarried(assembly: Assembly) {
  const placementMobilizations = (assembly.pumpPlacementLineItems ?? []).reduce(
    (total, line) =>
      /pump|telebelt|conveyor/i.test(line.type)
        ? total + Math.max(0, line.quantity)
        : total,
    0,
  );
  const legacyMobilizations = assembly.pumpTruckInputs.tiedToPourCount
    ? assembly.pourCount
    : Math.max(0, assembly.pumpTruckInputs.mobilizations);

  return Math.max(placementMobilizations, legacyMobilizations);
}

function sampleInputSummary(assembly: Assembly) {
  const inputs = cloneQuantityCalculator(assembly.quantityCalculator).inputs;
  const kind = assemblyCalculatorKind(assembly);
  const items = [
    assembly.quantityInputs.linearFeet > 0
      ? `${assembly.quantityInputs.linearFeet.toLocaleString()} LF`
      : "",
    assembly.quantityInputs.squareFeet > 0
      ? `${assembly.quantityInputs.squareFeet.toLocaleString()} SF`
      : "",
    kind === "footing"
      ? `${inputs.footingWidthInches}" wide x ${inputs.footingDepthInches}" deep`
      : "",
    kind === "wall"
      ? `${inputs.wallHeightFeet}' high x ${inputs.wallThicknessInches}" thick`
      : "",
    kind === "sidewalk"
      ? `${inputs.sidewalkLengthFeet}' x ${inputs.sidewalkWidthFeet}' x ${inputs.sidewalkThicknessInches}"`
      : "",
    kind === "pad"
      ? `${inputs.equipmentPadLengthFeet}' x ${inputs.equipmentPadWidthFeet}' x ${inputs.equipmentPadThicknessInches}"`
      : "",
    kind === "column"
      ? `${inputs.pierColumnCount} EA, ${inputs.pierColumnWidthInches}" x ${inputs.pierColumnDepthInches}" x ${inputs.pierColumnHeightFeet}'`
      : "",
    kind === "pier"
      ? `${inputs.pierColumnCount} EA, ${inputs.diameterInches}" dia x ${inputs.pierColumnHeightFeet}'`
      : "",
    kind === "stair"
      ? `${inputs.stairOverallRiseFeet}' rise x ${inputs.stairOverallRunFeet}' run x ${inputs.stairTreadWidthFeet}' wide`
      : "",
    `${assembly.pourCount} pour${assembly.pourCount === 1 ? "" : "s"}`,
  ];

  return items.filter(Boolean);
}

function accessorySummary(assembly: Assembly) {
  const lineItems = (assembly.accessoryLineItems ?? [])
    .filter((line) => line.included)
    .map((line) => {
      const quantity = calculateAccessoryLineFinalQuantity(assembly, line);
      return `${assemblyAccessoryTypeLabels[line.type]}${line.subtype ? ` - ${accessorySubtypeLabel(line.type, line.subtype)}` : ""}: ${quantity.toFixed(2)} ${line.unit}`;
    });

  if (lineItems.length > 0) {
    return lineItems.slice(0, 5);
  }

  const accessories = Object.entries(assembly.accessoryInputs)
    .filter(([, value]) => value > 0)
    .map(([key, value]) => `${humanizeCamelCase(key)}: ${value}`);

  return accessories.length > 0 ? accessories.slice(0, 5) : ["No accessory quantities carried"];
}

function formworkAssumptionSummary(assembly: Assembly) {
  const method = (assembly as AssemblyWithFormworkDecision).formworkMethod;
  const formwork = calculateQuantityCalculatorResults(assembly).find(
    (result) => result.key === "formworkSf" || result.key === "formworkLf",
  );
  const items = [
    method ? formworkMethodLabels[method] : "Formwork method not selected",
    formwork ? `${formwork.value.toLocaleString()} ${formwork.unit} calculated` : "",
    calculateFootingFormworkLaborHours(assembly) > 0
      ? `${calculateFootingFormworkLaborHours(assembly).toFixed(1)} formwork labor hours`
      : "",
  ];

  return items.filter(Boolean);
}

function pumpEquipmentSummary(assembly: Assembly) {
  const pumpLines = (assembly.pumpPlacementLineItems ?? []).map(
    (line) => `${line.type}: ${line.quantity} ${line.unit} at ${money(line.unitCost)}`,
  );
  const equipment = ((assembly as AssemblyWithEquipmentLineItems).equipmentLineItems ?? [])
    .slice(0, 3)
    .map((line) => `${line.type}: ${line.quantity} ${line.unit}`);

  return [...pumpLines, ...equipment].length > 0
    ? [...pumpLines, ...equipment]
    : ["No placement/equipment lines carried"];
}

function humanizeCamelCase(value: string) {
  return value
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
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

function costSourceTag(
  value: number,
  defaultValue: number,
  defaultSource: PricingSourceTag,
): PricingSourceTag {
  return Math.abs(value - defaultValue) > 0.005 ? "manual override" : defaultSource;
}

function getSavedEstimatesDashboardSummary(
  savedEstimates: SavedEstimate[],
): SavedEstimatesDashboardSummary {
  const submittedStatuses: EstimateStatus[] = ["Submitted", "Awarded", "Lost"];
  const submittedRecords = savedEstimates.filter((item) =>
    submittedStatuses.includes(item.status),
  );
  const awardedRecords = savedEstimates.filter((item) => item.status === "Awarded");
  const lostRecords = savedEstimates.filter((item) => item.status === "Lost");
  const totalBidVolume = submittedRecords.reduce(
    (total, item) => total + Math.max(0, item.submittedBidAmount || 0),
    0,
  );
  const awardedVolume = awardedRecords.reduce(
    (total, item) => total + Math.max(0, item.submittedBidAmount || 0),
    0,
  );
  const decidedCount = awardedRecords.length + lostRecords.length;

  return {
    total: savedEstimates.length,
    submitted: submittedRecords.length,
    awarded: awardedRecords.length,
    lost: lostRecords.length,
    totalBidVolume,
    awardedVolume,
    winRate: decidedCount > 0 ? (awardedRecords.length / decidedCount) * 100 : null,
  };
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
  const [regionalPriceBook, setRegionalPriceBook] = useState<RegionalPriceRecord[]>([]);
  const [regionalPricingMessage, setRegionalPricingMessage] = useState("");
  const [regionalAssemblyPrompt, setRegionalAssemblyPrompt] = useState(false);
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
  const [marginActionMessage, setMarginActionMessage] = useState("");
  const [activeBuilderTab, setActiveBuilderTab] =
    useState<BuilderDashboardTab>("estimate");
  const [activeEstimateStep, setActiveEstimateStep] =
    useState<EstimateWorkflowStep>("takeoff");
  const [workflowBlockMessage, setWorkflowBlockMessage] = useState("");
  const [unlockAllImportedQuantities, setUnlockAllImportedQuantities] =
    useState(false);
  const [quickEntryMode, setQuickEntryMode] = useState(true);
  const [verificationMode, setVerificationMode] = useState(false);
  const [assemblyQaResults, setAssemblyQaResults] = useState<
    AssemblyQaTestResult[]
  >([]);
  const [assemblyQaFilter, setAssemblyQaFilter] =
    useState<AssemblyQaFilter>("All");
  const [unlockedImportedAssemblies, setUnlockedImportedAssemblies] = useState<
    Record<string, boolean>
  >({});
  const [collapsedAssemblies, setCollapsedAssemblies] = useState<
    Record<string, boolean>
  >({});
  const [expandedQuickAssemblies, setExpandedQuickAssemblies] = useState<
    Record<string, boolean>
  >({});
  const [activeAssemblyTabs, setActiveAssemblyTabs] = useState<
    Record<string, (typeof assemblyDetailTabs)[number]>
  >({});
  const [openEstimateSections, setOpenEstimateSections] = useState({
    projectInfo: true,
    savedEstimates: true,
    regionalPricing: true,
    bidStrategy: true,
    qaRisk: true,
    assemblies: true,
  });
  const [lowPriceThresholds, setLowPriceThresholds] = useState({
    perSf: 8,
    perCy: 450,
  });
  const [bidType, setBidType] = useState<BidType>("Hard Bid");
  const [bidCompetitiveness, setBidCompetitiveness] =
    useState<BidCompetitiveness>("Standard");
  const [manualBaseBidMargin, setManualBaseBidMargin] = useState(
    bidMarginGuidance["Hard Bid"].midpoint,
  );
  const [manualRiskFactorMargin, setManualRiskFactorMargin] = useState(0);
  const [manualGcRiskMargin, setManualGcRiskMargin] = useState(
    gcRiskMarginAdjustments.Neutral.target,
  );
  const [manualCompetitivenessMargin, setManualCompetitivenessMargin] =
    useState(bidCompetitivenessAdjustments.Standard.target);
  const [manualFinalTargetMargin, setManualFinalTargetMargin] = useState(
    bidMarginGuidance["Hard Bid"].midpoint,
  );
  const [estimate, setEstimate] = useState<Estimate>(() => createEstimate());
  const previousPricingRegionRef = useRef<PricingRegion>(
    estimate.manualPricingRegionOverride || estimate.detectedPricingRegion,
  );

  const currentSnapshot = useMemo(
    () => estimateSnapshot(estimate, rates),
    [estimate, rates],
  );
  const detectedPricingRegion = useMemo(
    () => detectPricingRegionFromJobsite(estimate),
    [estimate.location, estimate.jobsiteAddress, estimate.city, estimate.county],
  );
  const selectedPricingRegion =
    estimate.manualPricingRegionOverride || detectedPricingRegion.region;
  const pricingRegionStatus = estimate.manualPricingRegionOverride
    ? "confirmed"
    : detectedPricingRegion.noMatch
      ? "missing"
      : detectedPricingRegion.needsReview
        ? "review"
        : "confirmed";
  const pricingRegionStatusClass =
    pricingRegionStatus === "confirmed"
      ? "border-durata-green/30 bg-durata-green/10 text-durata-green"
      : pricingRegionStatus === "review"
        ? "border-amber-200 bg-amber-50 text-amber-800"
        : "border-red-200 bg-red-50 text-red-700";
  const pricingRegionStatusLabel =
    pricingRegionStatus === "confirmed"
      ? "Confirmed"
      : pricingRegionStatus === "review"
        ? "Needs review"
        : "No region detected";
  const regionalPriceDefaults = useMemo(
    () =>
      ratesFromRegionalPriceBook(
        defaultRateTable,
        regionalPriceBook,
        selectedPricingRegion,
      ),
    [regionalPriceBook, selectedPricingRegion],
  );
  const defaultPricingSourceTag: PricingSourceTag =
    regionalPriceDefaults.sources.length > 0
      ? "regional price book"
      : "default baseline";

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

    try {
      setRegionalPriceBook(
        parseRegionalPriceBook(
          globalThis.localStorage?.getItem(REGIONAL_PRICE_BOOK_STORAGE_KEY) ?? null,
        ),
      );
    } catch {
      setRegionalPriceBook([]);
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
    setEstimate((current) => {
      const nextRegion =
        current.manualPricingRegionOverride || detectedPricingRegion.region;

      if (current.detectedPricingRegion === nextRegion) {
        return current;
      }

      return {
        ...current,
        detectedPricingRegion: nextRegion,
      };
    });
  }, [detectedPricingRegion.region]);

  useEffect(() => {
    if (!storageReady) {
      return;
    }

    const nextRates = regionalPriceDefaults.rates;

    setRates(nextRates);
    setEstimate((current) => ({
      ...current,
      defaultRates: nextRates,
      detectedPricingRegion: selectedPricingRegion,
    }));
    setRegionalPricingMessage(
      regionalPriceDefaults.sources.length > 0
        ? `Using ${selectedPricingRegion} price book. ${regionalPriceDefaults.sources.length} regional price(s) applied to defaults.`
        : "No regional price found. Using baseline default.",
    );

    const regionChanged = previousPricingRegionRef.current !== selectedPricingRegion;
    const assembliesHaveValues = estimate.assemblies.some(hasAssemblyEnteredValues);

    if (
      regionChanged &&
      assembliesHaveValues
    ) {
      setRegionalAssemblyPrompt(true);
    }

    previousPricingRegionRef.current = selectedPricingRegion;
  }, [
    estimate.assemblies,
    regionalPriceDefaults,
    selectedPricingRegion,
    storageReady,
  ]);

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

  const estimateWithConcreteSourceOfTruth = useMemo(
    () => ({
      ...estimate,
      assemblies: estimate.assemblies.map((assembly) =>
        assemblyWithMinimumAccessoriesAllowance(
          enforceConcreteCySourceOfTruth(assembly),
        ),
      ),
    }),
    [estimate],
  );

  const estimateTotals = useMemo(
    () => calculateEstimateTotals(estimateWithConcreteSourceOfTruth),
    [estimateWithConcreteSourceOfTruth],
  );

  const assembliesWithTotals = useMemo(
    () =>
      estimateWithConcreteSourceOfTruth.assemblies.map(
        assemblyWithMinimumAccessoriesAllowance,
      ),
    [estimateWithConcreteSourceOfTruth.assemblies],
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
          [assembly.id]: getAssemblyGuardrails(
            assembly,
            projectPumpCovered,
            estimate.riskFlags,
          ),
        }),
        {},
      ),
    [assembliesWithTotals, estimate.riskFlags, projectPumpCovered],
  );
  const totalRebarTons = assembliesWithTotals.reduce(
    (total, assembly) => total + assemblyRebarTonsCarried(assembly),
    0,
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
        message: "Total SF pricing appears extremely low",
        severity: "critical",
        confidence: 80,
        why: "Low $/SF often means labor, accessories, pump/placement, or scope exclusions are missing.",
        typicalRange: "Compare against Durata historical jobs and current project scope.",
      });
    }
    if (
      pricePerCy !== null &&
      lowPriceThresholds.perCy > 0 &&
      pricePerCy < lowPriceThresholds.perCy
    ) {
      warnings.push({
        id: "low-price-cy",
        message: "Total $/CY appears extremely low",
        severity: "critical",
        confidence: 80,
        why: "Low $/CY often indicates missing labor, reinforcement, accessories, pump, or equipment.",
        typicalRange: "Concrete subcontract pricing should be checked against assembly mix and scope.",
      });
    }

    if (totalConcreteCy > 0) {
      const laborPerCy = estimateTotals.labor / totalConcreteCy;
      const accessoryPercent =
        estimateTotals.totalCost > 0
          ? estimateTotals.accessories / estimateTotals.totalCost
          : 0;
      const rebarLbsPerCy = (totalRebarTons * 2000) / totalConcreteCy;

      if (laborPerCy > 0 && laborPerCy < 75) {
        warnings.push({
          id: "global-low-labor-per-cy",
          message: "Labor $/CY appears extremely low",
          severity: "critical",
          confidence: 75,
          why: "Very low labor dollars per CY commonly means missing crew time, formwork labor, or production impacts.",
          typicalRange: "Review against assembly type, access, forming, and production assumptions.",
        });
      }
      if (accessoryPercent > 0 && accessoryPercent < 0.015) {
        warnings.push({
          id: "global-low-accessory-cost",
          message: "Accessory cost appears unusually low",
          severity: "warning",
          confidence: 70,
          why: "Concrete estimates commonly miss small accessories, consumables, joints, tape, chairs, dowels, and curing.",
          typicalRange: "Rough minimum accessory allowance is often 3-5% of concrete material unless intentionally excluded.",
        });
      }
      if (rebarLbsPerCy > 0 && (rebarLbsPerCy < 15 || rebarLbsPerCy > 150)) {
        warnings.push({
          id: "global-rebar-density-unusual",
          message: "Overall rebar tons/CY appears unrealistic",
          severity: "warning",
          confidence: 75,
          why: "Very low or very high lb/CY can signal missing reinforcement or double-counted tonnage.",
          typicalRange: "Use 20-120 lb/CY as a broad review band before checking drawings.",
        });
      }
    }

    if (totalConcreteCy > 50 && estimateTotals.pumpTrucks <= 0 && !projectPumpCovered) {
      warnings.push({
        id: "global-large-pour-no-pump",
        message: "Missing pump/placement cost on large concrete volume",
        severity: "critical",
        confidence: 85,
        why: "Large concrete volumes usually need a defined placement method or explicit no-pump decision.",
        typicalRange: "Review pump/placement when total CY exceeds roughly 50 CY.",
      });
    }

    if (estimateTotals.tax <= 0 && estimate.taxRatePercent > 0) {
      warnings.push({
        id: "global-missing-tax",
        message: "Tax rate exists but no tax is being carried",
        severity: "warning",
        confidence: 80,
        why: "Tax may be disabled by category toggles or pricing mode. Verify taxable material/equipment categories.",
      });
    }

    if (estimate.overheadPercent <= 0) {
      warnings.push({
        id: "global-missing-overhead",
        message: "No overhead percentage carried",
        severity: "warning",
        confidence: 80,
        why: "Overhead should be intentionally included or excluded before bid submission.",
      });
    }

    if (estimateTotals.grossMarginPercent > 40) {
      warnings.push({
        id: "global-margin-excessive",
        message: "Gross margin appears unusually high",
        severity: "info",
        confidence: 70,
        why: "High margin may be intentional for risk, but can reduce competitiveness.",
        typicalRange: "Compare against bid type, GC risk, and historical Durata records.",
      });
    } else if (
      estimateTotals.grossMarginPercent > 0 &&
      estimateTotals.grossMarginPercent < 10
    ) {
      warnings.push({
        id: "global-margin-dangerously-low",
        message: "Gross margin appears dangerously low",
        severity: "critical",
        confidence: 80,
        why: "Low margin may not cover scope gaps, risk factors, overhead, or normal bid volatility.",
        typicalRange: "Hard bid starter guidance is generally above low double digits before special risk review.",
      });
    }

    assembliesWithTotals.forEach((assembly) => {
      if (
        assembly.pricingMode === "selfPerform" &&
        assembly.calculatedTotals.laborCost <= 0 &&
        assembly.quantityInputs.concreteCy > 0
      ) {
        warnings.push({
          id: `${assembly.id}-global-no-labor`,
          message: `${assembly.name}: Assembly has concrete volume but no labor cost`,
          severity: "critical",
          confidence: 85,
          why: "Self-performed concrete must carry placement labor unless intentionally excluded.",
        });
      }
      if (
        assembly.pricingMode !== "subcontractedTurnkey" &&
        assembly.quantityInputs.concreteCy > 0 &&
        assembly.calculatedTotals.concreteCost <= 0
      ) {
        warnings.push({
          id: `${assembly.id}-global-no-concrete-material`,
          message: `${assembly.name}: Assembly has concrete volume but no concrete material cost`,
          severity: "critical",
          confidence: 90,
          why: "Concrete CY should extend by $/CY unless the assembly is turnkey or material is excluded.",
        });
      }
      if (
        assemblyTypicallyNeedsReinforcement(assembly) &&
        assembly.quantityInputs.concreteCy > 0 &&
        assemblyRebarTonsCarried(assembly) <= 0
      ) {
        warnings.push({
          id: `${assembly.id}-global-no-reinforcement`,
          message: `${assembly.name}: Reinforced geometry selected but no reinforcement cost carried`,
          severity: "warning",
          confidence: 80,
          why: "This assembly type commonly requires reinforcing unless drawings or scope say otherwise.",
        });
      }
      assemblyGuardrails[assembly.id]?.forEach((warning) => {
        warnings.push({
          id: `${assembly.id}-${warning.id}`,
          message: `${assembly.name}: ${warning.message}`,
          severity: warning.severity,
          confidence: warning.confidence,
          why: warning.why,
          typicalRange: warning.typicalRange,
        });
      });
    });

    return warnings;
  }, [
    assembliesWithTotals,
    assemblyGuardrails,
    estimate.overheadPercent,
    estimate.taxRatePercent,
    estimateTotals,
    lowPriceThresholds.perCy,
    lowPriceThresholds.perSf,
    pricePerCy,
    projectPumpCovered,
    totalConcreteCy,
    totalRebarTons,
  ]);  const totalWarningCount =
    estimateGuardrails.length +
    Object.values(assemblyGuardrails).reduce(
      (total, warnings) => total + warnings.length,
      0,
    );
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
  const estimatorChallengeSummary = useMemo(
    () =>
      getEstimatorChallengeSummary(
        assembliesWithTotals,
        assemblyGuardrails,
        projectQaSummary,
      ),
    [assembliesWithTotals, assemblyGuardrails, projectQaSummary],
  );
  const estimatorReviewItems = useMemo(
    () =>
      getEstimatorReviewItems(
        estimateTotals,
        assembliesWithTotals,
        assemblyGuardrails,
      ),
    [assemblyGuardrails, assembliesWithTotals, estimateTotals],
  );
  const estimatorGutCheckItems = useMemo(
    () => getEstimatorGutCheckItems(assemblyGuardrails),
    [assemblyGuardrails],
  );
  const estimatingLogicReview = useMemo(
    () => createEstimatingLogicReview(estimateWithConcreteSourceOfTruth),
    [estimateWithConcreteSourceOfTruth],
  );
  const hasMissingQuantities =
    assembliesWithTotals.length === 0 ||
    assembliesWithTotals.some(
      (assembly) =>
        assembly.quantityInputs.concreteCy <= 0 &&
        assembly.quantityInputs.squareFeet <= 0 &&
        assembly.quantityInputs.linearFeet <= 0,
    );
  const hasQaWarnings =
    projectQaSummary.status !== "Ready" ||
    estimateGuardrails.length > 0 ||
    Object.values(assemblyGuardrails).some((warnings) => warnings.length > 0);
  const pricingApplied = pricingRegionStatus !== "missing" && estimateTotals.totalCost > 0;
  const marginApplied =
    estimate.profitPercent > 0 && estimateTotals.sellPrice > estimateTotals.totalCost;
  const estimateReadinessStatus =
    pricingRegionStatus === "missing" || hasMissingQuantities
      ? "Not Ready"
      : hasQaWarnings
        ? "Needs Review"
        : pricingApplied && marginApplied
          ? "Ready to Bid"
          : "Not Ready";
  const estimateReadinessClass =
    estimateReadinessStatus === "Ready to Bid"
      ? "border-durata-green/30 bg-durata-green/10 text-durata-green"
      : estimateReadinessStatus === "Needs Review"
        ? "border-amber-200 bg-amber-50 text-amber-800"
        : "border-red-200 bg-red-50 text-red-700";
  const estimateReadinessMessage =
    estimateReadinessStatus === "Ready to Bid"
      ? "No issues."
      : estimateReadinessStatus === "Needs Review"
        ? "Warnings present."
        : "Missing required inputs.";
  const activeEstimateStepIndex = estimateWorkflowSteps.findIndex(
    (step) => step.id === activeEstimateStep,
  );
  const activeEstimateStepMeta =
    estimateWorkflowSteps[activeEstimateStepIndex] ?? estimateWorkflowSteps[0];
  const missingFormworkDecisionAssemblies = assembliesWithTotals.filter(
    isFormworkMethodMissing,
  );
  const savedEstimateSummary = useMemo(
    () => getSavedEstimatesDashboardSummary(savedEstimates),
    [savedEstimates],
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
  const gcRiskAdjustment = gcRiskMarginAdjustments[estimate.gcRiskLevel];
  const competitivenessAdjustment =
    bidCompetitivenessAdjustments[bidCompetitiveness];
  const calculatedManualFinalTargetMargin = Math.max(
    0,
    manualBaseBidMargin +
      manualRiskFactorMargin +
      manualGcRiskMargin +
      manualCompetitivenessMargin,
  );
  const riskAdjustedBidGuidance = {
    min: selectedBidGuidance.min + totalRiskMarginAdjustment,
    max: selectedBidGuidance.max + totalRiskMarginAdjustment,
    midpoint: selectedBidGuidance.midpoint + totalRiskMarginAdjustment,
  };
  const effectiveBidGuidance = historicalMarginGuidance ?? riskAdjustedBidGuidance;
  const gcRiskAdjustedBidGuidance = {
    min: effectiveBidGuidance.min + gcRiskAdjustment.min,
    max: effectiveBidGuidance.max + gcRiskAdjustment.max,
    midpoint: effectiveBidGuidance.midpoint + gcRiskAdjustment.target,
  };
  const historicalMarginComparison =
    !hasHistoricalMarginGuidance
      ? ""
      : estimateTotals.grossMarginPercent > effectiveBidGuidance.max
        ? "Above your historical range - verify competitiveness"
        : estimateTotals.grossMarginPercent < effectiveBidGuidance.min
          ? "Below your historical range - verify scope/risk coverage"
          : "Within historical range";
  const competitivenessAdjustedBidGuidance = {
    low: Math.max(
      0,
      gcRiskAdjustedBidGuidance.min + competitivenessAdjustment.low,
    ),
    target: Math.max(
      0,
      gcRiskAdjustedBidGuidance.midpoint + competitivenessAdjustment.target,
    ),
    high: Math.max(
      0,
      gcRiskAdjustedBidGuidance.max + competitivenessAdjustment.high,
    ),
  };
  const recommendedBidRange = {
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

  useEffect(() => {
    const nextBaseMargin = selectedBidGuidance.midpoint;
    const nextRiskMargin = totalRiskMarginAdjustment;
    const nextGcRiskMargin = gcRiskAdjustment.target;
    const nextCompetitivenessMargin = competitivenessAdjustment.target;

    setManualBaseBidMargin(nextBaseMargin);
    setManualRiskFactorMargin(nextRiskMargin);
    setManualGcRiskMargin(nextGcRiskMargin);
    setManualCompetitivenessMargin(nextCompetitivenessMargin);
    setManualFinalTargetMargin(
      Math.max(
        0,
        nextBaseMargin +
          nextRiskMargin +
          nextGcRiskMargin +
          nextCompetitivenessMargin,
      ),
    );
  }, [
    competitivenessAdjustment.target,
    gcRiskAdjustment.target,
    selectedBidGuidance.midpoint,
    totalRiskMarginAdjustment,
  ]);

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
  const marginNearLimit =
    estimateTotals.grossMarginPercent >= effectiveBidGuidance.min &&
    estimateTotals.grossMarginPercent <= effectiveBidGuidance.max &&
    (estimateTotals.grossMarginPercent - effectiveBidGuidance.min <= 0.5 ||
      effectiveBidGuidance.max - estimateTotals.grossMarginPercent <= 0.5);
  const marginStatusClass =
    estimateTotals.grossMarginPercent < effectiveBidGuidance.min ||
    estimateTotals.grossMarginPercent > effectiveBidGuidance.max
      ? "bg-red-50 text-red-700"
      : marginNearLimit
        ? "bg-amber-50 text-amber-800"
        : "bg-durata-green/10 text-durata-green";
  const marginApplicationDisabled = pricingRegionStatus === "missing";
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

  function updateManualBaseBidMargin(value: string) {
    const nextValue = numberValue(value);

    setManualBaseBidMargin(nextValue);
    setManualFinalTargetMargin(
      Math.max(
        0,
        nextValue +
          manualRiskFactorMargin +
          manualGcRiskMargin +
          manualCompetitivenessMargin,
      ),
    );
  }

  function updateManualRiskFactorMargin(value: string) {
    const nextValue = numberValue(value);

    setManualRiskFactorMargin(nextValue);
    setManualFinalTargetMargin(
      Math.max(
        0,
        manualBaseBidMargin +
          nextValue +
          manualGcRiskMargin +
          manualCompetitivenessMargin,
      ),
    );
  }

  function updateManualGcRiskMargin(value: string) {
    const nextValue = numberValue(value);

    setManualGcRiskMargin(nextValue);
    setManualFinalTargetMargin(
      Math.max(
        0,
        manualBaseBidMargin +
          manualRiskFactorMargin +
          nextValue +
          manualCompetitivenessMargin,
      ),
    );
  }

  function updateManualCompetitivenessMargin(value: string) {
    const nextValue = Number(value);
    const safeValue = Number.isFinite(nextValue) ? nextValue : 0;

    setManualCompetitivenessMargin(safeValue);
    setManualFinalTargetMargin(
      Math.max(
        0,
        manualBaseBidMargin +
          manualRiskFactorMargin +
          manualGcRiskMargin +
          safeValue,
      ),
    );
  }

  function resetManualFinalTargetMargin() {
    setManualFinalTargetMargin(calculatedManualFinalTargetMargin);
  }

  function updateEstimateField(
    field: keyof Pick<
      Estimate,
      | "projectName"
      | "location"
      | "jobsiteAddress"
      | "city"
      | "county"
      | "state"
      | "manualPricingRegionOverride"
      | "date"
      | "preparedFor"
      | "proposalNumber"
      | "drawingDate"
      | "specificationDate"
      | "addendaReviewed"
      | "bidDueDate"
      | "bidDate"
      | "gcCustomerName"
      | "gcRiskLevel"
      | "competitorLowBidder"
      | "bidTrackingNotes"
      | "followUpDate"
      | "projectSpecificTermNotes"
      | "termsVersion"
      | "customQualifications"
      | "submittedBidAmount"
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
          "jobsiteAddress",
          "city",
          "county",
          "state",
          "manualPricingRegionOverride",
          "date",
          "preparedFor",
          "proposalNumber",
          "drawingDate",
          "specificationDate",
          "addendaReviewed",
          "bidDueDate",
          "bidDate",
          "gcCustomerName",
          "gcRiskLevel",
          "competitorLowBidder",
          "bidTrackingNotes",
          "followUpDate",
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

  function applyRegionalPricingToAssemblies() {
    setHasUnsavedChanges(true);
    setEstimate((current) => ({
      ...current,
      assemblies: current.assemblies.map((assembly) => {
        const template =
          assemblyTemplates.find((item) => item.id === assembly.templateId) ??
          assemblyTemplates[0];

        return {
          ...assembly,
          fiberCostPerCy:
            regionalPriceDefaults.rates.fiberReinforcementPrices[
              assembly.selectedFiberType
            ] ?? assembly.fiberCostPerCy,
          pumpTruckInputs: {
            ...assembly.pumpTruckInputs,
            costPerMobilization: regionalPriceDefaults.rates.pumpMobilizationEach,
          },
          unitCosts: {
            ...assembly.unitCosts,
            ...unitCostsFromTemplate(template, regionalPriceDefaults.rates),
            laborHoursPerCy: assembly.unitCosts.laborHoursPerCy,
            subcontractor: assembly.unitCosts.subcontractor,
          },
        };
      }),
    }));
    setRegionalAssemblyPrompt(false);
    setRegionalPricingMessage(
      `Applied ${selectedPricingRegion} regional pricing to existing assemblies.`,
    );
  }

  function reviewRegionalPricingChanges() {
    setOpenEstimateSections((current) => ({
      ...current,
      regionalPricing: true,
      assemblies: true,
    }));
    setRegionalPricingMessage(
      "Review item by item using the defaults table and assembly unit costs.",
    );
    setRegionalAssemblyPrompt(false);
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
        const sourceOfTruthAssembly = enforceConcreteCySourceOfTruth(updated);
        return assemblyWithMinimumAccessoriesAllowance(sourceOfTruthAssembly);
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
    const assembly = estimate.assemblies.find((item) => item.id === assemblyId);

    if (
      assembly &&
      !globalThis.confirm(`Delete ${assembly.name}? This cannot be undone.`)
    ) {
      return;
    }

    setHasUnsavedChanges(true);
    setUnlockedImportedAssemblies((current) => {
      const next = { ...current };
      delete next[assemblyId];
      return next;
    });
    setCollapsedAssemblies((current) => {
      const next = { ...current };
      delete next[assemblyId];
      return next;
    });
    setExpandedQuickAssemblies((current) => {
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

  function nextAssemblyCopyName(name: string, assemblyId: string) {
    const baseName = name.replace(/\s+Copy(?:\s+\d+)?$/i, "").trim() || name;
    const copyPattern = new RegExp(`^${escapeRegExp(baseName)} Copy(?: (\\d+))?$`, "i");
    const highestCopyNumber = estimate.assemblies.reduce((highest, assembly) => {
      if (assembly.id === assemblyId) {
        return highest;
      }

      const match = assembly.name.match(copyPattern);
      if (!match) {
        return highest;
      }

      return Math.max(highest, match[1] ? Number(match[1]) : 1);
    }, 0);

    return `${baseName} Copy ${highestCopyNumber + 1}`;
  }

  function duplicateAssembly(assemblyId: string) {
    setHasUnsavedChanges(true);
    setEstimate((current) => {
      const originalIndex = current.assemblies.findIndex(
        (assembly) => assembly.id === assemblyId,
      );
      const original = current.assemblies[originalIndex];

      if (!original) {
        return current;
      }

      const duplicateBase = {
        ...original,
        id: createClientId("assembly"),
        name: nextAssemblyCopyName(original.name, original.id),
        quantityInputs: { ...original.quantityInputs },
        accessoryInputs: { ...original.accessoryInputs },
        accessoryLineItems: (original.accessoryLineItems ?? []).map((line) => ({
          ...line,
          id: createClientId("accessory"),
        })),
        rebarAssemblyLines: (original.rebarAssemblyLines ?? []).map((line) => ({
          ...line,
          id: createClientId("rebar"),
        })),
        pumpPlacementLineItems: (original.pumpPlacementLineItems ?? []).map((line) => ({
          ...line,
          id: createClientId("pump"),
        })),
        mixAdderLineItems: (original.mixAdderLineItems ?? []).map((line) => ({
          ...line,
          id: createClientId("mix-adder"),
        })),
        slabSubgradeInputs: { ...original.slabSubgradeInputs },
        footingStepInputs: { ...original.footingStepInputs },
        autoFillOptions: { ...original.autoFillOptions },
        pumpTruckInputs: { ...original.pumpTruckInputs },
        equipmentLineItems: equipmentLineItemsForAssembly(original, rates).map(
          (item) => ({
            ...item,
            id: createClientId("equipment"),
          }),
        ),
        unitCosts: {
          ...original.unitCosts,
          accessories: { ...original.unitCosts.accessories },
        },
        taxToggles: { ...original.taxToggles },
        calculatedTotals: { ...original.calculatedTotals },
      } as Assembly;
      const duplicate = assemblyWithMinimumAccessoriesAllowance(duplicateBase);
      const assemblies = [...current.assemblies];

      assemblies.splice(originalIndex + 1, 0, duplicate);

      return {
        ...current,
        assemblies,
      };
    });
  }

  function resetAssembly(assemblyId: string) {
    const assembly = estimate.assemblies.find((item) => item.id === assemblyId);

    if (!assembly) {
      return;
    }

    if (
      !globalThis.confirm(
        `Reset ${assembly.name}? This will clear quantities, costs, accessories, and pump inputs for this assembly.`,
      )
    ) {
      return;
    }

    const template =
      assemblyTemplates.find((item) => item.id === assembly.templateId) ??
      assemblyTemplates[0];

    setHasUnsavedChanges(true);
    setUnlockedImportedAssemblies((current) => {
      const next = { ...current };
      delete next[assemblyId];
      return next;
    });
    setEstimate((current) => ({
      ...current,
      assemblies: current.assemblies.map((currentAssembly) =>
        currentAssembly.id === assemblyId
          ? newAssembly(template, rates, assemblyId)
          : currentAssembly,
      ),
    }));
  }

  function toggleAssemblyCollapsed(assemblyId: string) {
    setCollapsedAssemblies((current) => ({
      ...current,
      [assemblyId]: !current[assemblyId],
    }));
  }

  function toggleQuickAssemblyDetails(assemblyId: string) {
    setExpandedQuickAssemblies((current) => ({
      [assemblyId]: !current[assemblyId],
    }));
    setActiveAssemblyTabs((current) => ({
      ...current,
      [assemblyId]: "Takeoff",
    }));
  }

  function updateAssemblyTab(
    assemblyId: string,
    tab: (typeof assemblyDetailTabs)[number],
  ) {
    setActiveAssemblyTabs((current) => ({
      ...current,
      [assemblyId]: tab,
    }));
  }

  function scrollToAssembly(assemblyId?: string) {
    if (!assemblyId) {
      return;
    }

    globalThis.document
      ?.getElementById(`assembly-${assemblyId}`)
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function toggleEstimateSection(section: keyof typeof openEstimateSections) {
    setOpenEstimateSections((current) => ({
      ...current,
      [section]: !current[section],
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

  function updateConcreteMixRate(mix: ConcreteMixKey, value: string) {
    const nextValue = numberValue(value);

    setHasUnsavedChanges(true);
    setRates((current) => ({
      ...current,
      concreteMixPrices: {
        ...current.concreteMixPrices,
        [mix]: nextValue,
      },
      concretePerCy: mix === "3000Psi" ? nextValue : current.concretePerCy,
    }));
    setEstimate((current) => ({
      ...current,
      defaultRates: {
        ...current.defaultRates,
        concreteMixPrices: {
          ...current.defaultRates.concreteMixPrices,
          [mix]: nextValue,
        },
        concretePerCy:
          mix === "3000Psi" ? nextValue : current.defaultRates.concretePerCy,
      },
    }));
  }

  function updateAccessoryMaterialRate(
    material: AccessoryMaterialKey,
    value: string,
  ) {
    const nextValue = numberValue(value);

    setHasUnsavedChanges(true);
    setRates((current) => ({
      ...current,
      accessoryMaterialPrices: {
        ...current.accessoryMaterialPrices,
        [material]: nextValue,
      },
    }));
    setEstimate((current) => ({
      ...current,
      defaultRates: {
        ...current.defaultRates,
        accessoryMaterialPrices: {
          ...current.defaultRates.accessoryMaterialPrices,
          [material]: nextValue,
        },
      },
    }));
  }

  function updateConcreteAdditiveRate(additive: ConcreteAdditiveKey, value: string) {
    const nextValue = numberValue(value);

    setHasUnsavedChanges(true);
    setRates((current) => ({
      ...current,
      concreteAdditivePrices: {
        ...current.concreteAdditivePrices,
        [additive]: nextValue,
      },
    }));
    setEstimate((current) => ({
      ...current,
      defaultRates: {
        ...current.defaultRates,
        concreteAdditivePrices: {
          ...current.defaultRates.concreteAdditivePrices,
          [additive]: nextValue,
        },
      },
    }));
  }

  function updateFiberReinforcementRate(fiber: FiberReinforcementKey, value: string) {
    const nextValue = numberValue(value);

    setHasUnsavedChanges(true);
    setRates((current) => ({
      ...current,
      fiberReinforcementPrices: {
        ...current.fiberReinforcementPrices,
        [fiber]: nextValue,
      },
    }));
    setEstimate((current) => ({
      ...current,
      defaultRates: {
        ...current.defaultRates,
        fiberReinforcementPrices: {
          ...current.defaultRates.fiberReinforcementPrices,
          [fiber]: nextValue,
        },
      },
    }));
  }

  function updateAdditionalAccessoryRate(
    accessory: AdditionalAccessoryKey,
    value: string,
  ) {
    const nextValue = numberValue(value);

    setHasUnsavedChanges(true);
    setRates((current) => ({
      ...current,
      additionalAccessoryPrices: {
        ...current.additionalAccessoryPrices,
        [accessory]: nextValue,
      },
    }));
    setEstimate((current) => ({
      ...current,
      defaultRates: {
        ...current.defaultRates,
        additionalAccessoryPrices: {
          ...current.defaultRates.additionalAccessoryPrices,
          [accessory]: nextValue,
        },
      },
    }));
  }

  function updateAssemblyConcreteMix(
    assemblyId: string,
    mix: ConcreteMixKey,
  ) {
    updateAssembly(assemblyId, (current) => ({
      ...current,
      selectedConcreteMix: mix,
      unitCosts: {
        ...current.unitCosts,
        concretePerCy:
          rates.concreteMixPrices[mix] ?? current.unitCosts.concretePerCy,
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

    return assemblyWithMinimumAccessoriesAllowance(importedAssembly);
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
      submittedBidAmount: 0,
      bidDate: "",
      gcRiskLevel: "Neutral" as GcRiskLevel,
      competitorLowBidder: "",
      bidTrackingNotes: "",
      followUpDate: "",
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
    if (marginApplicationDisabled) {
      setMarginActionMessage("Select pricing region before pricing estimate.");
      return;
    }

    const nextProfitPercent = profitPercentForGrossMargin(
      selectedBidGuidance.midpoint,
      estimate.overheadPercent,
    );

    updateEstimateField("profitPercent", String(nextProfitPercent));
  }

  function applyRiskAdjustedMargin() {
    if (marginApplicationDisabled) {
      setMarginActionMessage("Select pricing region before pricing estimate.");
      return;
    }

    if (estimateTotals.totalCost <= 0) {
      setMarginActionMessage("Add estimate costs before applying margin.");
      return;
    }

    const nextProfitPercent = profitPercentForGrossMargin(
      riskAdjustedBidGuidance.midpoint,
      estimate.overheadPercent,
    );

    setHasUnsavedChanges(true);
    setEstimate((current) => ({
      ...current,
      profitPercent: nextProfitPercent,
    }));
    setMarginActionMessage("Risk-adjusted margin applied.");
  }

  function applyFinalTargetMargin() {
    if (marginApplicationDisabled) {
      setMarginActionMessage("Select pricing region before pricing estimate.");
      return;
    }

    if (estimateTotals.totalCost <= 0) {
      setMarginActionMessage("Add estimate costs before applying margin.");
      return;
    }

    const nextProfitPercent = profitPercentForGrossMargin(
      manualFinalTargetMargin,
      estimate.overheadPercent,
    );

    setHasUnsavedChanges(true);
    setEstimate((current) => ({
      ...current,
      profitPercent: nextProfitPercent,
    }));
    setMarginActionMessage("Final target margin applied.");
  }

  function goToPreviousEstimateStep() {
    const previousStep = estimateWorkflowSteps[activeEstimateStepIndex - 1];

    if (previousStep) {
      setWorkflowBlockMessage("");
      setActiveEstimateStep(previousStep.id);
    }
  }

  function canEnterEstimateStep(step: EstimateWorkflowStep) {
    if (
      ["pricing", "bid", "qa"].includes(step) &&
      missingFormworkDecisionAssemblies.length > 0
    ) {
      setWorkflowBlockMessage(
        `Formwork method not defined for ${missingFormworkDecisionAssemblies
          .map((assembly) => assembly.name)
          .join(", ")}. Select earth formed, formed one side, formed both sides, or formed all sides before pricing.`,
      );
      return false;
    }

    setWorkflowBlockMessage("");
    return true;
  }

  function changeEstimateStep(step: EstimateWorkflowStep) {
    if (canEnterEstimateStep(step)) {
      setActiveEstimateStep(step);
    }
  }

  function goToNextEstimateStep() {
    const nextStep = estimateWorkflowSteps[activeEstimateStepIndex + 1];

    if (nextStep) {
      changeEstimateStep(nextStep.id);
    }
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
    <main className="flex w-full max-w-[1950px] flex-col gap-4 overflow-x-clip">
      <section className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm font-semibold uppercase tracking-wide text-durata-green">
            Estimate Builder
          </p>
          <h1 className="mt-2 text-3xl font-semibold text-concrete-900">
            Concrete Assemblies
            {hasUnsavedChanges ? (
              <span className="ml-3 align-middle text-xs font-semibold uppercase tracking-wide text-amber-700">
                Unsaved changes
              </span>
            ) : null}
          </h1>
          <p className="mt-2 max-w-3xl text-concrete-500">
            Build each scope item as self-performed, subcontracted labor/formwork/equipment,
            or subcontracted turnkey while keeping material, pump, tax, and markup visible.
          </p>
        </div>
        <div className="space-y-2">
          <button
            className="rounded-md bg-durata-green px-4 py-2 text-sm font-semibold text-white hover:bg-concrete-900 disabled:cursor-not-allowed disabled:bg-concrete-300"
            disabled={marginApplicationDisabled}
            type="button"
            onClick={() => setShowProposal(true)}
          >
            Generate Proposal
          </button>
        </div>
      </section>

      {activeBuilderTab === "estimate" && pendingTakeoffImport ? (
        <section className="rounded-lg border border-durata-green/30 bg-green-50 p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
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

      {activeBuilderTab === "estimate" && takeoffImportMessage ? (
        <p className="rounded-lg border border-concrete-100 bg-white p-3 text-sm font-semibold text-concrete-700 shadow-sm">
          {takeoffImportMessage}
        </p>
      ) : null}

      <nav className="flex flex-wrap gap-2 rounded-lg border border-concrete-100 bg-white p-2 shadow-sm">
        {builderDashboardTabs.map((tab) => (
          <button
            key={tab.id}
            className={`rounded-md px-4 py-2 text-sm font-semibold transition ${
              activeBuilderTab === tab.id
                ? "bg-durata-green text-white"
                : "text-concrete-700 hover:bg-concrete-50"
            }`}
            type="button"
            onClick={() => setActiveBuilderTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      <section className="sticky top-2 z-30 w-full space-y-1.5 rounded-lg border border-concrete-100 bg-white/95 p-2.5 shadow-sm backdrop-blur">
        <div
          className={`grid min-w-0 gap-2.5 rounded-md border px-3 py-1.5 md:grid-cols-2 xl:grid-cols-4 xl:items-center ${estimateReadinessClass}`}
        >
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide">
              Estimate Status
            </p>
            <p className="mt-0.5 break-words text-2xl font-bold">
              {estimateReadinessStatus}
            </p>
          </div>
          <p className="min-w-0 text-sm font-semibold leading-5">
            {estimateReadinessMessage}
          </p>
          <div className="min-w-0">
            <p className="break-words text-sm font-semibold">
              Active Pricing Region: {selectedPricingRegion}
            </p>
            <p className="mt-0.5 break-words text-xs font-medium">
              Pricing source:{" "}
              {regionalPriceDefaults.sources.length > 0
                ? `${selectedPricingRegion} price book`
                : "Baseline default pricing"}
            </p>
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span
              className={`rounded-full border px-2 py-1 text-xs font-semibold ${pricingRegionStatusClass}`}
            >
              {pricingRegionStatusLabel}
            </span>
            <label className="flex min-w-0 flex-wrap items-center gap-2 text-xs font-semibold">
              <span>Override</span>
              <select
                className="h-9 min-w-0 max-w-full rounded-md border border-current bg-white px-2 text-xs font-semibold text-concrete-900 outline-none focus:border-durata-green sm:w-44"
                value={estimate.manualPricingRegionOverride}
                onChange={(event) =>
                  updateEstimateField(
                    "manualPricingRegionOverride",
                    event.target.value,
                  )
                }
              >
                <option value="">Use detected</option>
                {pricingRegions.map((region) => (
                  <option key={region} value={region}>
                    {region}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
        <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-4 2xl:grid-cols-8">
          <StickyTotal label="Total Cost" value={money(estimateTotals.totalCost)} />
          <StickyTotal label="Sell Price" value={money(estimateTotals.sellPrice)} />
          <StickyTotal
            label="Margin %"
            value={`${estimateTotals.grossMarginPercent.toFixed(1)}%`}
            valueClassName={marginStatusClass}
          />
          <StickyTotal label="Total CY" value={totalConcreteCy.toLocaleString("en-US", { maximumFractionDigits: 2 })} />
          <StickyTotal label="Total Tons" value={totalRebarTons.toLocaleString("en-US", { maximumFractionDigits: 2 })} />
          <StickyTotal label="Warnings" value={String(totalWarningCount)} valueClassName={totalWarningCount > 0 ? "text-amber-700" : "text-emerald-700"} />
          <StickyTotal label="Readiness" value={estimateReadinessStatus} valueClassName={estimateReadinessStatus === "Ready to Bid" ? "text-emerald-700" : estimateReadinessStatus === "Needs Review" ? "text-amber-700" : "text-red-700"} />
          <StickyTotal
            label="Price/SF"
            value={
              estimateTotals.pricePerSf === null
                ? "N/A"
                : money(estimateTotals.pricePerSf)
            }
          />
        </div>
      </section>

      {false && activeBuilderTab === "estimate" ? (
        <section className="rounded-lg border border-concrete-100 bg-white p-3 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-durata-green">
                Step {activeEstimateStepIndex + 1} of {estimateWorkflowSteps.length}:{" "}
                {activeEstimateStepMeta.shortLabel}
              </p>
              <h2 className="mt-1 text-xl font-semibold text-concrete-900">
                Guided Estimate Workflow
              </h2>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                className="rounded-md border border-concrete-100 px-3 py-2 text-sm font-semibold text-concrete-700 hover:bg-concrete-50 disabled:cursor-not-allowed disabled:text-concrete-300"
                disabled={activeEstimateStepIndex <= 0}
                type="button"
                onClick={goToPreviousEstimateStep}
              >
                Back
              </button>
              <button
                className="rounded-md bg-durata-green px-3 py-2 text-sm font-semibold text-white hover:bg-concrete-900 disabled:cursor-not-allowed disabled:bg-concrete-300"
                disabled={
                  activeEstimateStepIndex >= estimateWorkflowSteps.length - 1
                }
                type="button"
                onClick={goToNextEstimateStep}
              >
                Next Step
              </button>
            </div>
          </div>
          <nav className="mt-4 flex flex-wrap gap-2">
            {estimateWorkflowSteps.map((step) => (
              <button
                key={step.id}
                className={`rounded-md px-4 py-2 text-sm font-semibold transition ${
                  activeEstimateStep === step.id
                    ? "bg-concrete-900 text-white"
                    : "text-concrete-700 hover:bg-concrete-50"
                }`}
                type="button"
                onClick={() => changeEstimateStep(step.id)}
              >
                {step.label}
              </button>
            ))}
          </nav>
          {workflowBlockMessage ? (
            <p className="mt-3 rounded-md border border-red-200 bg-red-50 p-3 text-sm font-semibold text-red-700">
              {workflowBlockMessage}
            </p>
          ) : null}
        </section>
      ) : null}

      {activeBuilderTab === "qaRisk" ||
      (activeBuilderTab === "estimate" && activeEstimateStep === "qa") ? (
        <>
      <section className="rounded-lg border border-concrete-100 bg-white p-3 shadow-sm">
        <label className="flex items-center gap-2 text-sm font-semibold text-concrete-900">
          <input
            checked={verificationMode}
            className="h-4 w-4 accent-durata-green"
            type="checkbox"
            onChange={(event) => setVerificationMode(event.target.checked)}
          />
          Verification Mode
        </label>
      </section>

      {verificationMode ? <HardVerificationPanel /> : null}

      <section className="rounded-lg border border-amber-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <p className="text-sm font-semibold uppercase tracking-wide text-amber-800">
              Estimator Review
            </p>
            <h2 className="mt-1 text-xl font-semibold text-concrete-900">
              Potential gaps in estimate
            </h2>
          </div>
          <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-amber-800">
            {estimatorReviewItems.length} items
          </span>
        </div>
        {estimatorReviewItems.length > 0 ? (
          <ul className="mt-4 grid gap-3 md:grid-cols-2">
            {estimatorReviewItems.map((item) => (
              <li
                key={`${item.category}-${item.message}`}
                className="rounded-md border border-amber-100 bg-white p-3 text-sm"
              >
                <span className="font-semibold text-amber-900">
                  {item.category}:
                </span>{" "}
                <span className="text-concrete-700">{item.message}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 rounded-md bg-white p-3 text-sm font-semibold text-durata-green">
            No major review gaps flagged.
          </p>
        )}
      </section>

      <section className="rounded-lg border border-concrete-100 bg-white p-3 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <p className="text-sm font-semibold uppercase tracking-wide text-amber-800">
              Estimator Gut Check
            </p>
            <h2 className="mt-1 text-xl font-semibold text-concrete-900">
              Quick miss check
            </h2>
          </div>
          <span
            className={`rounded-full px-3 py-1 text-xs font-semibold ${
              estimatorGutCheckItems.length > 0
                ? "bg-amber-50 text-amber-800"
                : "bg-durata-green/10 text-durata-green"
            }`}
          >
            {estimatorGutCheckItems.length > 0 ? "Review" : "Clear"}
          </span>
        </div>
        {estimatorGutCheckItems.length > 0 ? (
          <ul className="mt-4 grid gap-2 text-sm font-medium text-concrete-800 sm:grid-cols-2 lg:grid-cols-5">
            {estimatorGutCheckItems.map((item) => (
              <li
                key={item}
                className="rounded-md border border-amber-100 bg-white px-3 py-2"
              >
                {item}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-4 rounded-md border border-durata-green/20 bg-white px-3 py-2 text-sm font-semibold text-durata-green">
            No quick gut-check misses surfaced.
          </p>
        )}
      </section>
        </>
      ) : null}

      {saveMessage === "Estimate saved." ? (
        <div className="fixed bottom-5 right-5 z-40 rounded-md border border-durata-green/20 bg-white px-4 py-3 text-sm font-semibold text-durata-green shadow-lg">
          Estimate saved.
        </div>
      ) : null}

      {regionalAssemblyPrompt ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-concrete-900/40 px-4">
          <section className="w-full max-w-lg rounded-lg border border-concrete-100 bg-white p-3 shadow-xl">
            <p className="text-sm font-semibold uppercase tracking-wide text-durata-green">
              Regional Pricing
            </p>
            <h2 className="mt-2 text-2xl font-semibold text-concrete-900">
              Apply new regional pricing?
            </h2>
            <p className="mt-2 text-sm text-concrete-600">
              The active pricing region changed to {selectedPricingRegion}, and this
              estimate already has assembly pricing or quantities entered. Choose how
              you want to handle the new regional defaults.
            </p>
            <p className="mt-3 rounded-md border border-concrete-100 bg-concrete-50 p-2.5 text-sm font-semibold text-concrete-700">
              Pricing source:{" "}
              {regionalPriceDefaults.sources.length > 0
                ? `${selectedPricingRegion} price book`
                : "Baseline default pricing"}
            </p>
            <div className="mt-4 grid gap-3">
              <button
                autoFocus
                className="rounded-md bg-durata-green px-4 py-3 text-sm font-semibold text-white hover:bg-concrete-900"
                type="button"
                onClick={reviewRegionalPricingChanges}
              >
                Review changes
              </button>
              <button
                className="rounded-md border border-concrete-100 px-4 py-3 text-sm font-semibold text-concrete-900 hover:bg-concrete-50"
                type="button"
                onClick={applyRegionalPricingToAssemblies}
              >
                Apply to all assemblies
              </button>
              <button
                className="rounded-md border border-concrete-100 px-4 py-3 text-sm font-semibold text-concrete-900 hover:bg-concrete-50"
                type="button"
                onClick={() => {
                  setRegionalAssemblyPrompt(false);
                  setRegionalPricingMessage("Kept existing assembly pricing.");
                }}
              >
                Keep existing pricing
              </button>
            </div>
          </section>
        </div>
      ) : null}

      <CollapsibleSection
        title="Saved Estimates / Bid Tracking"
        open={openEstimateSections.savedEstimates}
        className={activeBuilderTab === "savedBids" ? "order-2" : "hidden"}
        onToggle={() => toggleEstimateSection("savedEstimates")}
      >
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
              <span>Bid status</span>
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
            <NumberInput
              label="Submitted bid amount"
              value={estimate.submittedBidAmount}
              formatOnBlur
              onChange={(value) => updateEstimateField("submittedBidAmount", value)}
            />
            <TextInput
              label="Bid date"
              type="date"
              value={estimate.bidDate}
              onChange={(value) => updateEstimateField("bidDate", value)}
            />
            <TextInput
              label="GC / customer"
              value={estimate.gcCustomerName}
              required
              missing={!estimate.gcCustomerName.trim() && !estimate.preparedFor.trim()}
              onChange={(value) => updateEstimateField("gcCustomerName", value)}
            />
            <label className="space-y-2 text-sm font-medium text-concrete-900">
              <span>GC Risk Level</span>
              <select
                className="h-11 rounded-md border border-concrete-100 px-3 text-sm outline-none focus:border-durata-green"
                value={estimate.gcRiskLevel}
                onChange={(event) =>
                  updateEstimateField("gcRiskLevel", event.target.value)
                }
              >
                {gcRiskLevels.map((level) => (
                  <option key={level} value={level}>
                    {level}
                  </option>
                ))}
              </select>
            </label>
            <TextInput
              label="Competitor / apparent low"
              value={estimate.competitorLowBidder}
              onChange={(value) =>
                updateEstimateField("competitorLowBidder", value)
              }
            />
            <TextInput
              label="Follow-up date"
              type="date"
              value={estimate.followUpDate}
              onChange={(value) => updateEstimateField("followUpDate", value)}
            />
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
        <label className="mt-4 block space-y-2 text-sm font-medium text-concrete-900">
          <span>Notes / reason lost</span>
          <textarea
            className="min-h-20 w-full rounded-md border border-concrete-100 px-3 py-2 text-sm outline-none focus:border-durata-green"
            value={estimate.bidTrackingNotes}
            onChange={(event) =>
              updateEstimateField("bidTrackingNotes", event.target.value)
            }
          />
        </label>

        <p className="mt-4 text-sm font-medium text-concrete-600">
          Saved bids: {savedEstimateSummary.total}. Submitted:{" "}
          {savedEstimateSummary.submitted}. Awarded:{" "}
          {savedEstimateSummary.awarded}. Lost: {savedEstimateSummary.lost}.
        </p>

        {savedEstimates.length > 0 ? (
          <div className="mt-4 overflow-hidden rounded-lg border border-concrete-100">
            <table className="w-full border-collapse text-left text-sm [&_td]:break-words [&_th]:break-words">
              <thead className="bg-concrete-50">
                <tr>
                  <th className="border-b border-concrete-100 px-2.5 py-2">Project</th>
                  <th className="border-b border-concrete-100 px-2.5 py-2">Status</th>
                  <th className="border-b border-concrete-100 px-2.5 py-2">GC / Customer</th>
                  <th className="border-b border-concrete-100 px-2.5 py-2">Bid amount</th>
                  <th className="border-b border-concrete-100 px-2.5 py-2">Updated</th>
                  <th className="border-b border-concrete-100 px-2.5 py-2 text-right">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {savedEstimates.map((savedEstimate) => (
                  <tr key={savedEstimate.id}>
                    <td className="border-b border-concrete-100 px-2.5 py-2">
                      <p className="font-semibold text-concrete-900">
                        {savedEstimate.projectName || "Untitled Estimate"}
                      </p>
                      {savedEstimate.location ? (
                        <p className="text-xs text-concrete-500">
                          {savedEstimate.location}
                        </p>
                      ) : null}
                    </td>
                    <td className="border-b border-concrete-100 px-2.5 py-2">
                      {savedEstimate.status}
                    </td>
                    <td className="border-b border-concrete-100 px-2.5 py-2 text-concrete-500">
                      {savedEstimate.gcCustomerName ||
                        savedEstimate.estimate.preparedFor ||
                        "N/A"}
                    </td>
                    <td className="border-b border-concrete-100 px-2.5 py-2 text-concrete-500">
                      {savedEstimate.submittedBidAmount > 0
                        ? money(savedEstimate.submittedBidAmount)
                        : "N/A"}
                    </td>
                    <td className="border-b border-concrete-100 px-2.5 py-2 text-concrete-500">
                      {formatSavedDate(savedEstimate.updatedAt)}
                    </td>
                    <td className="border-b border-concrete-100 px-2.5 py-2">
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
          <div className="mt-4 rounded-lg border border-dashed border-concrete-100 bg-concrete-50 p-3 text-sm text-concrete-500">
            No saved estimates yet. Click Save to store the current estimate in
            this browser.
          </div>
        )}
      </CollapsibleSection>

      <CollapsibleSection
        title="Project Info"
        open={openEstimateSections.projectInfo}
        className={activeBuilderTab === "savedBids" ? "order-1" : "hidden"}
        onToggle={() => toggleEstimateSection("projectInfo")}
      >
      <div className="grid gap-4 lg:grid-cols-4">
        <TextInput
          label="Project name"
          value={estimate.projectName}
          required
          missing={!estimate.projectName.trim()}
          onChange={(value) => updateEstimateField("projectName", value)}
        />
        <TextInput
          label="Location"
          value={estimate.location}
          onChange={(value) => updateEstimateField("location", value)}
        />
        <TextInput
          label="Jobsite address"
          value={estimate.jobsiteAddress}
          onChange={(value) => updateEstimateField("jobsiteAddress", value)}
        />
        <TextInput
          label="City"
          value={estimate.city}
          onChange={(value) => updateEstimateField("city", value)}
        />
        <TextInput
          label="County"
          value={estimate.county}
          onChange={(value) => updateEstimateField("county", value)}
        />
        <TextInput
          label="State"
          value={estimate.state}
          onChange={(value) => updateEstimateField("state", value)}
        />
        <label className="space-y-2 text-sm font-medium text-concrete-900">
          <span>Detected pricing region</span>
          <input
            className="h-11 w-full rounded-md border border-concrete-100 bg-concrete-50 px-3 text-sm font-semibold text-concrete-700"
            readOnly
            value={selectedPricingRegion}
          />
        </label>
        <label className="space-y-2 text-sm font-medium text-concrete-900">
          <span>Manual region override</span>
          <select
            className="h-11 w-full rounded-md border border-concrete-100 px-3 text-sm outline-none focus:border-durata-green"
            value={estimate.manualPricingRegionOverride}
            onChange={(event) =>
              updateEstimateField("manualPricingRegionOverride", event.target.value)
            }
          >
            <option value="">Use detected region</option>
            {pricingRegions.map((region) => (
              <option key={region} value={region}>
                {region}
              </option>
            ))}
          </select>
        </label>
        <TextInput
          label="Date"
          type="date"
          value={estimate.date}
          required
          missing={!estimate.date.trim()}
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
          formatOnBlur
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
          formatOnBlur
          onChange={(value) =>
            setLowPriceThresholds((current) => ({
              ...current,
              perCy: numberValue(value),
            }))
          }
        />
      </div>
      <div className="mt-4 rounded-md border border-concrete-100 bg-concrete-50 p-2.5 text-sm text-concrete-700">
        <p className="font-semibold">
          Regional pricing is based on selected/recognized jobsite area and should be verified against supplier quotes.
        </p>
        {detectedPricingRegion.needsReview ? (
          <p className="mt-2 text-amber-700">
            Pricing region needs review. Multiple areas matched:{" "}
            {detectedPricingRegion.matches.join(", ")}.
          </p>
        ) : null}
        {detectedPricingRegion.noMatch ? (
          <p className="mt-2 text-amber-700">
            No pricing region detected. Verify regional pricing.
          </p>
        ) : null}
        <p className="mt-2">
          {regionalPricingMessage ||
            (regionalPriceDefaults.sources.length > 0
              ? `Using ${selectedPricingRegion} price book.`
              : "No regional price found. Using baseline default.")}
        </p>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-4">
        <TextInput
          label="Prepared for / GC"
          value={estimate.preparedFor}
          required
          missing={!estimate.preparedFor.trim() && !estimate.gcCustomerName.trim()}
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
        <div className="space-y-3 rounded-md border border-concrete-100 bg-concrete-50 p-2.5">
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
      </div>
      </CollapsibleSection>

      <CollapsibleSection
        title="Regional Pricing Defaults"
        open={openEstimateSections.regionalPricing}
        className={activeBuilderTab === "pricing" ? "order-3" : "hidden"}
        onToggle={() => toggleEstimateSection("regionalPricing")}
      >
      <div className="mb-4 rounded-lg border border-concrete-100 bg-concrete-50 p-3 text-sm text-concrete-700">
        <div className="flex flex-wrap items-start justify-between gap-2.5">
          <div>
            <p className="font-semibold text-concrete-900">
              Selected pricing region: {selectedPricingRegion}
            </p>
            <p className="mt-1">
              {regionalPriceDefaults.sources.length > 0
                ? `Using ${selectedPricingRegion} price book.`
                : "No regional price found. Using baseline default."}
            </p>
          </div>
          {regionalPriceDefaults.sources.length > 0 ? (
            <span className="rounded-full bg-durata-green/10 px-3 py-1 text-xs font-semibold text-durata-green">
              {regionalPriceDefaults.sources.length} matched price(s)
            </span>
          ) : null}
        </div>
        {regionalPriceDefaults.sources.length > 0 ? (
          <details className="mt-3">
            <summary className="cursor-pointer text-xs font-semibold uppercase tracking-wide text-concrete-500">
              Regional price sources
            </summary>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-concrete-600">
              {regionalPriceDefaults.sources.map((source) => (
                <li key={source}>{source}</li>
              ))}
            </ul>
          </details>
        ) : null}
      </div>
      <ProjectPumpPanel
        mode={estimate.pumpPricingMode}
        projectPourCount={estimate.projectPourCount}
        pumpInputs={estimate.projectPumpTruckInputs}
        pumpCostSourceTag={costSourceTag(
          estimate.projectPumpTruckInputs.costPerMobilization,
          rates.pumpMobilizationEach,
          defaultPricingSourceTag,
        )}
        onModeChange={updatePumpPricingMode}
        onPumpChange={updateProjectPump}
      />

      <RateTableEditor
        rates={rates}
        defaultPricingSourceTag={defaultPricingSourceTag}
        onChange={updateRate}
        onConcreteMixChange={updateConcreteMixRate}
        onAccessoryMaterialChange={updateAccessoryMaterialRate}
        onConcreteAdditiveChange={updateConcreteAdditiveRate}
        onFiberReinforcementChange={updateFiberReinforcementRate}
        onAdditionalAccessoryChange={updateAdditionalAccessoryRate}
      />
      </CollapsibleSection>

      <CollapsibleSection
        title="Bid Strategy / Margins"
        open={openEstimateSections.bidStrategy}
        className={
          activeBuilderTab === "bidStrategy" ||
          (activeBuilderTab === "estimate" && activeEstimateStep === "bid")
            ? "order-4"
            : "hidden"
        }
        onToggle={() => toggleEstimateSection("bidStrategy")}
      >
      <section className="rounded-lg border border-concrete-100 bg-white p-3 shadow-sm">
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
            className="rounded-md bg-durata-green px-4 py-2 text-sm font-semibold text-white hover:bg-concrete-900 disabled:cursor-not-allowed disabled:bg-concrete-300"
            disabled={marginApplicationDisabled}
            type="button"
            onClick={applyMidpointMargin}
          >
            Apply Midpoint Margin
          </button>
          <button
            className="rounded-md border border-durata-green px-4 py-2 text-sm font-semibold text-durata-green hover:bg-green-50 disabled:cursor-not-allowed disabled:border-concrete-200 disabled:text-concrete-400"
            disabled={marginApplicationDisabled}
            type="button"
            onClick={applyRiskAdjustedMargin}
          >
            Apply Risk-Adjusted Margin
          </button>
          <button
            className="rounded-md border border-concrete-100 px-4 py-2 text-sm font-semibold text-concrete-900 hover:bg-concrete-50 disabled:cursor-not-allowed disabled:text-concrete-400"
            disabled={marginApplicationDisabled}
            type="button"
            onClick={applyRiskAdjustedMargin}
          >
            Set Estimate to Target Bid
          </button>
          <button
            className="rounded-md border border-concrete-900 px-4 py-2 text-sm font-semibold text-concrete-900 hover:bg-concrete-50 disabled:cursor-not-allowed disabled:border-concrete-200 disabled:text-concrete-400"
            disabled={marginApplicationDisabled}
            type="button"
            onClick={applyFinalTargetMargin}
          >
            Apply Final Target Margin
          </button>
        </div>
        {marginActionMessage ? (
          <p
            className={`mt-3 rounded-md border p-3 text-sm font-semibold ${
              marginActionMessage.startsWith("Add")
                ? "border-amber-200 bg-amber-50 text-amber-800"
                : "border-durata-green/20 bg-green-50 text-durata-green"
            }`}
          >
            {marginActionMessage}
          </p>
        ) : null}
        <div className="mt-4 rounded-md border border-concrete-100 bg-concrete-50 p-4">
          <div className="flex flex-wrap items-start justify-between gap-2.5">
            <div>
              <p className="text-sm font-semibold text-concrete-900">
                Manual Margin Controls
              </p>
              <p className="mt-1 text-xs text-concrete-600">
                All margin recommendations may be manually adjusted by the estimator.
              </p>
            </div>
            <p className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-concrete-700">
              GC Risk Margin Applied: +{manualGcRiskMargin.toFixed(1)}%
            </p>
          </div>
          <div className="mt-3 grid gap-3 md:grid-cols-5">
            <NumberInput
              label="Base bid type margin %"
              value={manualBaseBidMargin}
              onChange={updateManualBaseBidMargin}
            />
            <NumberInput
              label="Scope/risk adjustment %"
              value={manualRiskFactorMargin}
              onChange={updateManualRiskFactorMargin}
            />
            <NumberInput
              label="GC risk margin %"
              value={manualGcRiskMargin}
              onChange={updateManualGcRiskMargin}
            />
            <NumberInput
              label="Competitiveness adjustment %"
              value={manualCompetitivenessMargin}
              allowNegative
              onChange={updateManualCompetitivenessMargin}
            />
            <NumberInput
              label="Final target margin %"
              value={manualFinalTargetMargin}
              onChange={(value) => setManualFinalTargetMargin(numberValue(value))}
            />
          </div>
          <div className="mt-3 grid gap-3 md:grid-cols-5">
            <SummaryCard
              label="Base Margin"
              value={`${manualBaseBidMargin.toFixed(1)}%`}
            />
            <SummaryCard
              label="Scope/Risk Adjustment"
              value={`+${manualRiskFactorMargin.toFixed(1)}%`}
            />
            <SummaryCard
              label="GC Risk Adjustment"
              value={`+${manualGcRiskMargin.toFixed(1)}%`}
            />
            <SummaryCard
              label="Competitiveness Adjustment"
              value={`${manualCompetitivenessMargin >= 0 ? "+" : ""}${manualCompetitivenessMargin.toFixed(1)}%`}
            />
            <SummaryCard
              label="Final Recommended Margin"
              value={`${manualFinalTargetMargin.toFixed(1)}%`}
              strong
            />
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button
              className="rounded-md bg-durata-green px-4 py-2 text-sm font-semibold text-white hover:bg-concrete-900 disabled:cursor-not-allowed disabled:bg-concrete-300"
              disabled={marginApplicationDisabled}
              type="button"
              onClick={applyFinalTargetMargin}
            >
              Apply Final Target Margin
            </button>
            <button
              className="rounded-md border border-concrete-100 bg-white px-4 py-2 text-sm font-semibold text-concrete-900 hover:bg-concrete-50"
              type="button"
              onClick={resetManualFinalTargetMargin}
            >
              Recalculate from adjustments
            </button>
            <p className="text-xs text-concrete-500">
              Defaults: Low Risk 0%, Neutral 0%, Moderate Risk +0.5%, High Risk
              +1.0%, Severe Risk +2.0%.
            </p>
          </div>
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
                : "GC-risk adjusted range"
            }
            value={
              hasHistoricalMarginGuidance
                ? `${gcRiskAdjustedBidGuidance.midpoint.toFixed(1)}%`
                : `${gcRiskAdjustedBidGuidance.min.toFixed(
                    1,
                  )}% to ${gcRiskAdjustedBidGuidance.max.toFixed(1)}%`
            }
          />
          <SummaryCard
            label={
              hasHistoricalMarginGuidance
                ? "Static risk midpoint"
                : "Risk-adjusted midpoint"
            }
            value={`${riskAdjustedBidGuidance.midpoint.toFixed(1)}%`}
          />
          <SummaryCard
            label="Base midpoint"
            value={`${selectedBidGuidance.midpoint}%`}
          />
          {historicalBidPerformance.count > 0 && !hasEnoughHistoricalRecords ? (
            <div className="rounded-md border border-amber-200 bg-amber-50 p-2.5 text-sm font-semibold text-amber-800 md:col-span-4">
              Limited historical data. Using starter Durata margin ranges.
            </div>
          ) : null}
        </div>
        <div className="mt-4 rounded-md border border-concrete-100 bg-concrete-50 p-2.5">
          <div className="flex flex-wrap items-start justify-between gap-2.5">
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
        <div className="mt-4 rounded-md border border-durata-green/20 bg-green-50 p-3 text-sm text-concrete-700">
          <p className="font-semibold text-concrete-900">
            Adjusted for GC Risk
          </p>
          <div className="mt-2 grid gap-3 md:grid-cols-3">
            <div className="rounded-md bg-white p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-concrete-500">
                Base {bidType}
              </p>
              <p className="mt-1 text-lg font-semibold text-concrete-900">
                {selectedBidGuidance.min}% to {selectedBidGuidance.max}%
              </p>
            </div>
            <div className="rounded-md bg-white p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-concrete-500">
                GC Risk ({estimate.gcRiskLevel})
              </p>
              <p className="mt-1 text-lg font-semibold text-concrete-900">
                {gcRiskAdjustment.max === 0
                  ? "No adjustment (Neutral / Low Risk)"
                  : `+${gcRiskAdjustment.min.toFixed(1)}% (${estimate.gcRiskLevel} GC)`}
              </p>
            </div>
            <div className="rounded-md bg-white p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-concrete-500">
                Adjusted Range
              </p>
              <p className="mt-1 text-lg font-semibold text-concrete-900">
                {gcRiskAdjustedBidGuidance.min.toFixed(1)}% to{" "}
                {gcRiskAdjustedBidGuidance.max.toFixed(1)}%
              </p>
            </div>
          </div>
          <p className="mt-2 text-xs text-concrete-600">
            GC risk reflects payment risk, administrative burden, and collection risk.
          </p>
        </div>
        <div className="mt-4 rounded-md border border-concrete-100 bg-concrete-50 p-2.5">
          <p className="text-sm font-semibold text-concrete-900">
            Recommended Bid Range
          </p>
          <p className="mt-1 text-xs text-concrete-500">
            Low / Target / High reflect bid type, competitiveness, and GC risk.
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
          <div className="mt-4 rounded-md border border-amber-200 bg-amber-50 p-2.5">
            <div>
              <p className="text-sm font-semibold text-amber-900">
                Estimator Challenge
              </p>
              <p className="mt-1 text-xs font-medium text-amber-800">
                Advisory only. Use this as a final realism pass before proposal.
              </p>
            </div>
            <div className="mt-3 grid gap-3 md:grid-cols-3">
              <ChallengeList
                title="What could go wrong?"
                items={estimatorChallengeSummary.whatCouldGoWrong}
                emptyText="No major risk drivers flagged"
              />
              <ChallengeList
                title="What is missing?"
                items={estimatorChallengeSummary.whatIsMissing}
                emptyText="No missing scope flagged"
              />
              <ChallengeList
                title="Where are you light?"
                items={estimatorChallengeSummary.whereAreYouLight}
                emptyText="No light pricing flags"
              />
            </div>
          </div>
        </div>
        <div className="mt-4 rounded-md border border-durata-green/20 bg-green-50 p-3">
          <div className="flex flex-wrap items-start justify-between gap-2.5">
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
          <p className="mt-2 text-xs font-semibold text-concrete-700">
            Adjusted for GC Risk: {estimate.gcRiskLevel} ({gcRiskAdjustment.label})
          </p>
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
          <div className="mt-4 rounded-md border border-amber-200 bg-amber-50 p-2.5 text-sm text-amber-800">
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
      </CollapsibleSection>

      <CollapsibleSection
        title="QA / Risk Checklist"
        open={openEstimateSections.qaRisk}
        className={
          activeBuilderTab === "qaRisk" ||
          (activeBuilderTab === "estimate" && activeEstimateStep === "qa")
            ? "order-5"
            : "hidden"
        }
        onToggle={() => toggleEstimateSection("qaRisk")}
      >
      <section className="grid gap-4 lg:grid-cols-3">
        <div className="rounded-lg border border-concrete-100 bg-white p-3 shadow-sm lg:col-span-2">
          <h2 className="text-xl font-semibold text-concrete-900">
            QA Review
          </h2>
          {estimateGuardrails.length > 0 ? (
            <div className="mt-4 rounded-md border border-amber-200 bg-amber-50 p-2.5">
              <p className="text-sm font-semibold text-amber-900">
                Estimate guardrails
              </p>
              <ul className="mt-2 space-y-1 text-sm font-medium text-amber-800">
                {estimateGuardrails.map((warning) => (
                  <li
                    key={warning.id}
                    className={`rounded-md border p-2 ${warningSeverityClass(warning.severity)}`}
                    title={warning.why}
                  >
                    <WarningMessage warning={warning} />
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <div className="mt-4 rounded-md border border-concrete-100 bg-concrete-50 p-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div>
                <p className="text-sm font-semibold text-concrete-900">
                  Project Review / QA
                </p>
              </div>
            </div>
            <div className="mt-3 grid gap-3 md:grid-cols-3">
              <div className="rounded-md bg-white p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-concrete-500">
                  Missing core costs
                </p>
                {assembliesWithTotals.length === 0 ? (
                  <p className="mt-2 text-sm font-medium text-concrete-600">
                    Estimate not started yet
                  </p>
                ) : projectQaSummary.missingCoreCosts.length > 0 ? (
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
          <EstimatingLogicReviewPanel report={estimatingLogicReview} />
          <AssemblyQaTesterPanel
            activeFilter={assemblyQaFilter}
            results={assemblyQaResults}
            onFilterChange={setAssemblyQaFilter}
            onRun={() =>
              setAssemblyQaResults(
                runAssemblyQaTests(rates, estimateWithConcreteSourceOfTruth),
              )
            }
          />
        </div>

        <RiskChecklist
          flags={estimate.riskFlags}
          onChange={updateRiskFlag}
        />
      </section>
      </CollapsibleSection>

      {false && activeBuilderTab === "estimate" ? (
        <section className="order-7 flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-concrete-100 bg-white p-3 shadow-sm">
          <button
            className="rounded-md border border-concrete-100 px-4 py-2 text-sm font-semibold text-concrete-700 hover:bg-concrete-50 disabled:cursor-not-allowed disabled:text-concrete-300"
            disabled={activeEstimateStepIndex <= 0}
            type="button"
            onClick={goToPreviousEstimateStep}
          >
            Back
          </button>
          <p className="text-sm font-semibold text-concrete-600">
            Step {activeEstimateStepIndex + 1} of {estimateWorkflowSteps.length}:{" "}
            {activeEstimateStepMeta.shortLabel}
          </p>
          <button
            className="rounded-md bg-durata-green px-4 py-2 text-sm font-semibold text-white hover:bg-concrete-900 disabled:cursor-not-allowed disabled:bg-concrete-300"
            disabled={activeEstimateStepIndex >= estimateWorkflowSteps.length - 1}
            type="button"
            onClick={goToNextEstimateStep}
          >
            Next Step
          </button>
        </section>
      ) : null}

      <CollapsibleSection
        title="Assemblies"
        open={openEstimateSections.assemblies}
        className={
          activeBuilderTab === "estimate"
            ? "order-6"
            : "hidden"
        }
        onToggle={() => toggleEstimateSection("assemblies")}
      >
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-xl font-semibold text-concrete-900">
            Assemblies
          </h2>
          <div className="flex flex-wrap items-end gap-3">
            <label
              className={`h-11 items-center gap-2 rounded-md border border-concrete-100 px-3 text-sm font-semibold text-concrete-900 ${
                quickEntryMode ? "hidden" : "flex"
              }`}
            >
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
            <div className="flex h-11 overflow-hidden rounded-md border border-durata-green/20 bg-white text-sm font-semibold">
              <button
                className={`px-3 ${quickEntryMode ? "bg-durata-green text-white" : "text-concrete-700 hover:bg-concrete-50"}`}
                type="button"
                onClick={() => setQuickEntryMode(true)}
              >
                Beginner Mode
              </button>
              <button
                className={`border-l border-durata-green/20 px-3 ${!quickEntryMode ? "bg-concrete-900 text-white" : "text-concrete-700 hover:bg-concrete-50"}`}
                type="button"
                onClick={() => setQuickEntryMode(false)}
              >
                Advanced Mode
              </button>
            </div>
            <label className="space-y-2 text-sm font-medium text-concrete-900">
              <span>Assembly template</span>
              <select
                className="h-11 min-w-0 max-w-full rounded-md border border-concrete-100 bg-white px-3 text-sm font-semibold text-concrete-900 outline-none focus:border-durata-green sm:w-56"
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

        {assembliesWithTotals.length === 0 ? (
          <div className="rounded-lg border border-dashed border-concrete-200 bg-white p-5 text-sm font-semibold text-concrete-600">
            Add your first assembly or import takeoff quantities.
          </div>
        ) : null}

        {assembliesWithTotals.map((assembly, index) => {
          const equipmentItems = equipmentLineItemsForAssembly(assembly, rates);
          const rentedEquipmentSubtotal = equipmentSubtotalByCategory(
            equipmentItems,
            "rented",
          );
          const ownedEquipmentSubtotal = equipmentSubtotalByCategory(
            equipmentItems,
            "owned",
          );
          const totalEquipmentSubtotal =
            rentedEquipmentSubtotal + ownedEquipmentSubtotal;
          const scanBadges = assemblyScanBadges(assembly, estimate);
          const assemblyWarnings = assemblyGuardrails[assembly.id] ?? [];
          const seniorReviewItems = createSeniorEstimatorReview(assembly, {
            projectPumpCovered:
              estimate.projectPumpTruckInputs.mobilizations > 0 ||
              estimate.projectPumpTruckInputs.tiedToPourCount,
            riskFlags: estimate.riskFlags,
          });
          const assemblyBenchmarks = getAssemblyBenchmarks(assembly);
          const workflowIntelligence = getAssemblyWorkflowIntelligence(assembly);
          const criticalWarningCount = assemblyWarnings.filter(
            (warning) => warning.severity === "critical",
          ).length;
          const warningCount = assemblyWarnings.filter(
            (warning) => (warning.severity ?? "warning") === "warning",
          ).length;
          const infoWarningCount = assemblyWarnings.filter(
            (warning) => warning.severity === "info",
          ).length;

          return (
          <article
            id={`assembly-${assembly.id}`}
            key={assembly.id}
            className={`min-w-0 w-full max-w-full rounded-lg border p-3.5 shadow-sm ${
              assemblyWarnings.length
                ? "border-amber-200 bg-amber-50"
                : "border-concrete-100 bg-white"
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-2.5">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold uppercase tracking-wide text-concrete-500">
                  Assembly {index + 1}
                  {assemblyWarnings.length ? (
                    <span className="ml-2 rounded-full bg-amber-100 px-2 py-1 text-xs font-semibold normal-case tracking-normal text-amber-800">
                      {assemblyWarnings.length} warnings
                    </span>
                  ) : null}
                  {isImportedTakeoffAssembly(assembly) ? (
                    <span className="ml-2 rounded-full bg-durata-green/10 px-2 py-1 text-xs font-semibold normal-case tracking-normal text-durata-green">
                      Imported
                    </span>
                  ) : null}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {scanBadges.map((badge) => (
                    <span
                      key={badge}
                      className="rounded-sm border border-concrete-200 bg-concrete-900 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-white"
                    >
                      {badge}
                    </span>
                  ))}
                </div>
                {isImportedTakeoffAssembly(assembly) &&
                (!quickEntryMode || expandedQuickAssemblies[assembly.id]) ? (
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
                <div className="mt-2.5 grid gap-2.5 lg:grid-cols-3">
                  <label className="space-y-2 text-sm font-medium text-concrete-900">
                    <span>Assembly name</span>
                    <input
                      className="h-11 w-full rounded-md border border-concrete-100 px-3 text-sm font-semibold text-concrete-900 outline-none focus:border-durata-green"
                      value={assembly.name}
                      onChange={(event) =>
                        updateAssembly(assembly.id, (current) => ({
                          ...current,
                          name: event.target.value,
                        }))
                      }
                    />
                  </label>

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
                <p className="mt-2 text-xs font-semibold text-concrete-500">
                  Defaults are starter assumptions only. Verify against drawings
                  and specifications.
                </p>
                {assembly.pricingMode === "subcontractedLaborOnly" ? (
                  <div className="mt-2.5 rounded-md border border-red-200 bg-red-50 p-2.5 text-sm font-semibold text-red-700">
                    Material costs (concrete, rebar, accessories) are NOT
                    included in this estimate
                  </div>
                ) : null}
                <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
                  <MiniTotal label="CY" value={assembly.quantityInputs.concreteCy} plain />
                  <MiniTotal label="Rebar tons" value={assemblyRebarTonsCarried(assembly)} plain />
                  <MiniTotal label="SF" value={assembly.quantityInputs.squareFeet} plain />
                  <MiniTotal label="LF" value={assembly.quantityInputs.linearFeet} plain />
                  <MiniTotal label="Assembly cost" value={assembly.calculatedTotals.totalCost} />
                </div>
                {assemblyWarnings.length ? (
                  <details className="mt-2.5 rounded-md border border-amber-200 bg-white/70 p-2.5">
                    <summary className="cursor-pointer text-sm font-semibold text-amber-900">
                      Review Warnings ({assemblyWarnings.length})
                      {criticalWarningCount > 0 ? ` | Critical: ${criticalWarningCount}` : ""}
                      {warningCount > 0 ? ` | Warning: ${warningCount}` : ""}
                      {infoWarningCount > 0 ? ` | Info: ${infoWarningCount}` : ""}
                    </summary>
                    <ul className="mt-1.5 space-y-1 text-sm font-medium">
                      {assemblyWarnings.map((warning) => (
                        <li key={warning.id} className={`rounded-md border px-2 py-1 ${warningSeverityClass(warning.severity)}`}>
                          <WarningMessage warning={warning} compact />
                        </li>
                      ))}
                    </ul>
                  </details>
                ) : null}
                <SeniorEstimatorReviewPanel
                  benchmarks={assemblyBenchmarks}
                  mode={quickEntryMode ? "beginner" : "advanced"}
                  reviewItems={seniorReviewItems}
                  workflow={workflowIntelligence}
                />
              </div>

              <div className="text-right">
                <p className="text-sm font-bold uppercase tracking-wide text-concrete-700">
                  Assembly Total:
                </p>
                <p className="mt-1 text-4xl font-bold text-concrete-900">
                  {money(assembly.calculatedTotals.totalCost)}
                </p>
                <div className="mt-2 flex flex-wrap justify-end gap-3">
                  <button
                    className="text-sm font-semibold text-concrete-700 hover:text-durata-green"
                    type="button"
                    onClick={() =>
                      scrollToAssembly(
                        assembliesWithTotals[index + 1]?.id ??
                          assembliesWithTotals[0]?.id,
                      )
                    }
                  >
                    Next Assembly
                  </button>
                  <button
                    aria-expanded={!collapsedAssemblies[assembly.id]}
                    className="text-sm font-semibold text-concrete-700 hover:text-durata-green"
                    type="button"
                    onClick={() => toggleAssemblyCollapsed(assembly.id)}
                  >
                    {collapsedAssemblies[assembly.id] ? "Expand" : "Collapse"}
                  </button>
                  <button
                    className="text-sm font-semibold text-concrete-700 hover:text-durata-green"
                    type="button"
                    onClick={() => duplicateAssembly(assembly.id)}
                  >
                    Duplicate
                  </button>
                  <button
                    className="text-sm font-semibold text-concrete-700 hover:text-durata-green"
                    type="button"
                    onClick={() => resetAssembly(assembly.id)}
                  >
                    Reset
                  </button>
                  {estimate.assemblies.length > 1 ? (
                    <button
                      className="text-sm font-semibold text-red-700"
                      type="button"
                      onClick={() => removeAssembly(assembly.id)}
                    >
                      Remove
                    </button>
                  ) : null}
                </div>
              </div>
            </div>

            {collapsedAssemblies[assembly.id] ? (
              <div className="mt-4 grid gap-3 border-t border-concrete-100 pt-4 sm:grid-cols-2 lg:grid-cols-4">
                <MiniTotal label="Concrete CY" value={assembly.quantityInputs.concreteCy} plain />
                <MiniTotal label="Slab / wall SF" value={assembly.quantityInputs.squareFeet} plain />
                <MiniTotal label="Footing / wall LF" value={assembly.quantityInputs.linearFeet} plain />
                <MiniTotal label="Assembly cost" value={assembly.calculatedTotals.totalCost} />
              </div>
            ) : (
              <>
            {activeBuilderTab !== "estimate" &&
            (!quickEntryMode || expandedQuickAssemblies[assembly.id]) ? (
              <div className="mt-6 flex flex-wrap gap-2 rounded-lg border border-concrete-100 bg-white p-2">
                {assemblyDetailTabs.map((tab) => {
                  const activeTab = activeAssemblyTabs[assembly.id] ?? "Takeoff";

                  return (
                    <button
                      key={tab}
                      className={`rounded-md px-3 py-2 text-sm font-semibold ${
                        activeTab === tab
                          ? "bg-durata-green text-white"
                          : "bg-white text-concrete-700 hover:bg-concrete-100"
                      }`}
                      type="button"
                      onClick={() => updateAssemblyTab(assembly.id, tab)}
                    >
                      {tab}
                    </button>
                  );
                })}
              </div>
            ) : null}

            {true ? (
            <AssemblyDetailsSection title="Geometry / Takeoff">
              <PrimaryTakeoffInputsPanel
                assembly={assembly}
                nextAssemblyId={
                  assembliesWithTotals[index + 1]?.id ?? assembliesWithTotals[0]?.id
                }
                isImportedQuantityLocked={(field) =>
                  isImportedQuantityLocked(assembly, field)
                }
                updateAssembly={updateAssembly}
                updateQuantityInput={updateQuantityInput}
                rates={rates}
                showSuggestions
                suggestionsOnly={false}
                quickTakeoffMode={false}
              />
              <FootingStepsPanel
                assembly={assembly}
                updateAssembly={updateAssembly}
              />
              <AssemblyRecommendationsPanel
                assembly={assembly}
                rates={rates}
                updateAssembly={updateAssembly}
              />
            </AssemblyDetailsSection>
            ) : null}

            {true ? (
              <>
              {!quickEntryMode ? (
              <AssemblyDetailsSection title="Labor / Production">
                <div className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-2">
                <label className="space-y-2 text-sm font-medium text-concrete-900">
                  <span>Concrete mix</span>
                  <select
                    className="h-11 w-full rounded-md border border-concrete-100 px-3 text-sm font-semibold text-concrete-900 outline-none focus:border-durata-green disabled:bg-concrete-100"
                    disabled={assembly.pricingMode === "subcontractedTurnkey"}
                    value={assembly.selectedConcreteMix}
                    onChange={(event) =>
                      updateAssemblyConcreteMix(
                        assembly.id,
                        event.target.value as ConcreteMixKey,
                      )
                    }
                  >
                    {concreteMixOptions.map((mix) => (
                      <option key={mix} value={mix}>
                        {concreteMixLabels[mix]}
                      </option>
                    ))}
                  </select>
                </label>
                <NumberInput
                  label="$/CY concrete"
                  value={assembly.unitCosts.concretePerCy}
                  sourceTag={costSourceTag(
                    assembly.unitCosts.concretePerCy,
                    rates.concreteMixPrices[assembly.selectedConcreteMix] ??
                      rates.concretePerCy,
                    defaultPricingSourceTag,
                  )}
                  disabled={assembly.pricingMode === "subcontractedTurnkey"}
                  formatOnBlur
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
                  sourceTag={costSourceTag(
                    assembly.unitCosts.rebarPerTon,
                    rates.rebarPerTon,
                    defaultPricingSourceTag,
                  )}
                  disabled={assembly.pricingMode === "subcontractedTurnkey"}
                  formatOnBlur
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
                  sourceTag={costSourceTag(
                    assembly.unitCosts.laborRatePerHour,
                    rates.laborRatePerHour,
                    defaultPricingSourceTag,
                  )}
                  disabled={assembly.pricingMode !== "selfPerform"}
                  formatOnBlur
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
                  label={
                    assembly.pricingMode === "subcontractedTurnkey"
                      ? "Turnkey subcontract"
                      : "Sub labor/form/equip"
                  }
                  value={assembly.unitCosts.subcontractor}
                  sourceTag={
                    assembly.unitCosts.subcontractor > 0
                      ? "manual override"
                      : defaultPricingSourceTag
                  }
                  disabled={assembly.pricingMode === "selfPerform"}
                  formatOnBlur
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
                </div>
              </AssemblyDetailsSection>
              ) : null}
              <AssemblyDetailsSection title="Reinforcement">
                <div className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-2">
                  <RebarAssemblyPanel
                    assembly={assembly}
                    rates={rates}
                    updateAssembly={updateAssembly}
                  />
                  <AssemblyAccessoryLineItemsPanel
                    assembly={assembly}
                    rates={rates}
                    updateAssembly={updateAssembly}
                    title="Reinforcement Accessories"
                    description="WWF, dowels, chairs, bolsters, caps, embeds, anchor bolts, and reinforcing support items carried with this assembly."
                    allowedTypes={[
                      "wwfWireMesh",
                      "dowels",
                      "anchorBolts",
                      "reinforcementAccessory",
                    ]}
                    defaultType="reinforcementAccessory"
                  />
                </div>
              </AssemblyDetailsSection>
              {!quickEntryMode ? (
              <AssemblyDetailsSection title="Accessories">
                <div className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-2">
                  <AssemblyAccessoryLineItemsPanel
                    assembly={assembly}
                    rates={rates}
                    updateAssembly={updateAssembly}
                    title="Concrete Accessories"
                    description="Vapor barrier, cure, waterstop, keyway, chamfer, joint filler, sleeves/blockouts, fiber, washout, and consumables."
                    allowedTypes={coreAccessoryTypes}
                  />
                  <AssemblyAccessoryLineItemsPanel
                    assembly={assembly}
                    rates={rates}
                    updateAssembly={updateAssembly}
                    title="Sawcut / Joint Systems"
                    description="Sawcutting, expansion joints, control joint filler, isolation joints, sealant, and related joint systems."
                    allowedTypes={[
                      "sawcutting",
                      "expansionJoint",
                      "controlJointFiller",
                      "jointSystem",
                    ]}
                    defaultType="jointSystem"
                  />
                </div>
                <div className="mt-3 grid min-w-0 grid-cols-1 gap-3 xl:grid-cols-2">
                  <AccessoryInputsPanel
                    assembly={assembly}
                    rates={rates}
                    defaultPricingSourceTag={defaultPricingSourceTag}
                    updateAssembly={updateAssembly}
                  />
                  <ConcreteAddersFiberPanel
                    assembly={assembly}
                    rates={rates}
                    defaultPricingSourceTag={defaultPricingSourceTag}
                    updateAssembly={updateAssembly}
                  />
                </div>
              </AssemblyDetailsSection>
              ) : null}
              {!quickEntryMode ? (
              <AssemblyDetailsSection title="Formwork">
                <div className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-2">
                  <ProductionAssumptionsPanel
                    assembly={assembly}
                    updateAssembly={updateAssembly}
                  />
                  <AssemblyAccessoryLineItemsPanel
                    assembly={assembly}
                    rates={rates}
                    updateAssembly={updateAssembly}
                    title="Formwork Accessories"
                    description="Form release, chamfer, ties, stakes, fasteners, plywood, lumber, strongbacks, and walers."
                    allowedTypes={["formworkAccessory"]}
                    defaultType="formworkAccessory"
                  />
                </div>
              </AssemblyDetailsSection>
              ) : null}
              <AssemblyDetailsSection title="Pump / Placement">
                <PumpPlacementPanel
                  assembly={assembly}
                  rates={rates}
                  updateAssembly={updateAssembly}
                />
              </AssemblyDetailsSection>
              {!quickEntryMode ? (
              <AssemblyDetailsSection title="Mix Design Adders">
                <MixAdderLineItemsPanel
                  assembly={assembly}
                  rates={rates}
                  updateAssembly={updateAssembly}
                />
              </AssemblyDetailsSection>
              ) : null}
              {!quickEntryMode ? (
              <AssemblyDetailsSection title="Equipment">
                <AssemblyEquipmentPanel
                  assembly={assembly}
                  rates={rates}
                  pumpCostSourceTag={costSourceTag(
                    assembly.pumpTruckInputs.costPerMobilization,
                    rates.pumpMobilizationEach,
                    defaultPricingSourceTag,
                  )}
                  updateAssembly={updateAssembly}
                />
              </AssemblyDetailsSection>
              ) : null}
              {!quickEntryMode ? (
              <AssemblyDetailsSection title="Cost Audit">
                <CalculationAuditPanel assembly={assembly} />
              </AssemblyDetailsSection>
              ) : null}
              <AssemblyDetailsSection title="QA / Warnings">
                {assemblyWarnings.length ? (
                  <ul className="grid gap-2 text-sm font-semibold md:grid-cols-2">
                    {assemblyWarnings.map((warning) => (
                      <li
                        key={warning.id}
                        className={`rounded-md border p-2.5 ${warningSeverityClass(warning.severity)}`}
                      >
                        <WarningMessage warning={warning} />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="rounded-md border border-durata-green/20 bg-durata-green/5 p-3 text-sm font-semibold text-durata-green">
                    No assembly-level warnings flagged.
                  </p>
                )}
              </AssemblyDetailsSection>
              <div className="mt-4">
                <h3 className="text-sm font-semibold uppercase tracking-wide text-durata-green">
                  Assembly Summary
                </h3>
                <div className="mt-3 grid min-w-0 gap-3 border-t border-concrete-100 pt-4 sm:grid-cols-2 lg:grid-cols-4">
                  <MiniTotal label="Concrete" value={assembly.calculatedTotals.concreteCost} />
                  <MiniTotal label="Rebar" value={assembly.calculatedTotals.rebarCost} />
                  <MiniTotal label="Labor" value={assembly.calculatedTotals.laborCost} />
                  <MiniTotal label="Footing Steps" value={assembly.calculatedTotals.footingStepsCost} />
                  <MiniTotal label="Accessories" value={assembly.calculatedTotals.accessoriesCost} />
                  <MiniTotal label="Rented Equipment" value={rentedEquipmentSubtotal} />
                  <MiniTotal label="Owned Equipment" value={ownedEquipmentSubtotal} />
                  <MiniTotal label="Total Equipment" value={totalEquipmentSubtotal} />
                  <MiniTotal label="Pump" value={assembly.calculatedTotals.pumpTruckCost} />
                  <MiniTotal label="Subcontractor" value={assembly.calculatedTotals.subcontractorCost} />
                  <MiniTotal label="Total" value={assembly.calculatedTotals.totalCost} />
                </div>
              </div>
              </>
            ) : null}

            {activeBuilderTab !== "estimate" &&
            (!quickEntryMode || expandedQuickAssemblies[assembly.id]) &&
            (activeAssemblyTabs[assembly.id] ?? "Takeoff") === "Accessories" ? (
            <AssemblyDetailsSection title="Accessories">
              <AssemblyAccessoryLineItemsPanel
                assembly={assembly}
                rates={rates}
                updateAssembly={updateAssembly}
                allowedTypes={coreAccessoryTypes}
              />
              <div className="mt-3 grid min-w-0 grid-cols-1 gap-3 xl:grid-cols-2">
                <AssemblyAccessoryLineItemsPanel
                  assembly={assembly}
                  rates={rates}
                  updateAssembly={updateAssembly}
                  title="Reinforcement Accessories"
                  description="Tie wire, chairs, bolsters, dobies, caps, dowel baskets, and dowel accessory costs."
                  allowedTypes={["reinforcementAccessory"]}
                  defaultType="reinforcementAccessory"
                />
                <AssemblyAccessoryLineItemsPanel
                  assembly={assembly}
                  rates={rates}
                  updateAssembly={updateAssembly}
                  title="Formwork Accessories"
                  description="Form release, chamfers, ties, stakes, fasteners, plywood, lumber, and walers tied to formwork decisions."
                  allowedTypes={["formworkAccessory"]}
                  defaultType="formworkAccessory"
                />
              </div>
              <AccessoryInputsPanel
                assembly={assembly}
                rates={rates}
                defaultPricingSourceTag={defaultPricingSourceTag}
                updateAssembly={updateAssembly}
              />
              <ConcreteAddersFiberPanel
                assembly={assembly}
                rates={rates}
                defaultPricingSourceTag={defaultPricingSourceTag}
                updateAssembly={updateAssembly}
              />
              <PumpAndTaxPanel
                assembly={assembly}
                pumpPricingMode={estimate.pumpPricingMode}
                pumpCostSourceTag={costSourceTag(
                  assembly.pumpTruckInputs.costPerMobilization,
                  rates.pumpMobilizationEach,
                  defaultPricingSourceTag,
                )}
                updateAssembly={updateAssembly}
              />
            </AssemblyDetailsSection>
            ) : null}

            {activeBuilderTab !== "estimate" &&
            (!quickEntryMode || expandedQuickAssemblies[assembly.id]) &&
            (activeAssemblyTabs[assembly.id] ?? "Takeoff") === "Pump" ? (
            <AssemblyDetailsSection title="Pump / Placement Equipment">
              <PumpPlacementPanel
                assembly={assembly}
                rates={rates}
                updateAssembly={updateAssembly}
              />
              <PumpAndTaxPanel
                assembly={assembly}
                pumpPricingMode={estimate.pumpPricingMode}
                pumpCostSourceTag={costSourceTag(
                  assembly.pumpTruckInputs.costPerMobilization,
                  rates.pumpMobilizationEach,
                  defaultPricingSourceTag,
                )}
                updateAssembly={updateAssembly}
              />
            </AssemblyDetailsSection>
            ) : null}

            {activeBuilderTab !== "estimate" &&
            (!quickEntryMode || expandedQuickAssemblies[assembly.id]) &&
            (activeAssemblyTabs[assembly.id] ?? "Takeoff") === "Joints" ? (
            <AssemblyDetailsSection title="Sawcut / Joint Systems">
              <AssemblyAccessoryLineItemsPanel
                assembly={assembly}
                rates={rates}
                updateAssembly={updateAssembly}
                title="Sawcut / Joint Systems"
                description="Early-entry sawcut, conventional sawcut, expansion, isolation, filler, and sealant systems."
                allowedTypes={["jointSystem"]}
                defaultType="jointSystem"
              />
            </AssemblyDetailsSection>
            ) : null}

            {activeBuilderTab !== "estimate" &&
            (!quickEntryMode || expandedQuickAssemblies[assembly.id]) &&
            (activeAssemblyTabs[assembly.id] ?? "Takeoff") === "Mix Adders" ? (
            <AssemblyDetailsSection title="Mix Design Adders">
              <MixAdderLineItemsPanel
                assembly={assembly}
                rates={rates}
                updateAssembly={updateAssembly}
              />
            </AssemblyDetailsSection>
            ) : null}

            {activeBuilderTab !== "estimate" &&
            (!quickEntryMode || expandedQuickAssemblies[assembly.id]) &&
            (activeAssemblyTabs[assembly.id] ?? "Takeoff") === "Rebar" ? (
            <AssemblyDetailsSection title="Rebar">
              <RebarAssemblyPanel
                assembly={assembly}
                rates={rates}
                updateAssembly={updateAssembly}
              />
            </AssemblyDetailsSection>
            ) : null}

            {activeBuilderTab !== "estimate" &&
            (!quickEntryMode || expandedQuickAssemblies[assembly.id]) &&
            (activeAssemblyTabs[assembly.id] ?? "Takeoff") === "Equipment" ? (
            <AssemblyDetailsSection title="Equipment">
              <AssemblyEquipmentPanel
                assembly={assembly}
                rates={rates}
                pumpCostSourceTag={costSourceTag(
                  assembly.pumpTruckInputs.costPerMobilization,
                  rates.pumpMobilizationEach,
                  defaultPricingSourceTag,
                )}
                updateAssembly={updateAssembly}
              />
            </AssemblyDetailsSection>
            ) : null}

            {activeBuilderTab !== "estimate" &&
            (!quickEntryMode || expandedQuickAssemblies[assembly.id]) &&
            (activeAssemblyTabs[assembly.id] ?? "Takeoff") === "Scope Check" ? (
            <AssemblyDetailsSection title="Scope Check">
              <PrimaryTakeoffInputsPanel
                assembly={assembly}
                nextAssemblyId={
                  assembliesWithTotals[index + 1]?.id ?? assembliesWithTotals[0]?.id
                }
                isImportedQuantityLocked={(field) =>
                  isImportedQuantityLocked(assembly, field)
                }
                updateAssembly={updateAssembly}
                updateQuantityInput={updateQuantityInput}
                rates={rates}
                showSuggestions
                suggestionsOnly
              />
              <FootingStepsPanel
                assembly={assembly}
                updateAssembly={updateAssembly}
              />
            </AssemblyDetailsSection>
            ) : null}

            {activeBuilderTab !== "estimate" &&
            (!quickEntryMode || expandedQuickAssemblies[assembly.id]) &&
            (activeAssemblyTabs[assembly.id] ?? "Takeoff") === "Calculations" ? (
            <AssemblyDetailsSection title="Calculated Quantities">
              <QuantityCalculatorPanel
                assembly={assembly}
                showInputFields={false}
                updateAssembly={updateAssembly}
              />
              <FootingStepsPanel
                assembly={assembly}
                updateAssembly={updateAssembly}
              />
            </AssemblyDetailsSection>
            ) : null}

            {activeBuilderTab !== "estimate" &&
            (!quickEntryMode || expandedQuickAssemblies[assembly.id]) &&
            (activeAssemblyTabs[assembly.id] ?? "Takeoff") === "Audit" ? (
            <AssemblyDetailsSection title="Calculation Audit">
              <CalculationAuditPanel assembly={assembly} />
            </AssemblyDetailsSection>
            ) : null}

            {activeBuilderTab !== "estimate" &&
            (!quickEntryMode || expandedQuickAssemblies[assembly.id]) &&
            (activeAssemblyTabs[assembly.id] ?? "Takeoff") === "Calculations" &&
            assembly.templateId === "slab-on-grade" ? (
              <div className="mt-4">
                <SlabOptionsPanel
                  assembly={assembly}
                  updateAssembly={updateAssembly}
                />
              </div>
            ) : null}

            {activeBuilderTab !== "estimate" &&
            (!quickEntryMode || expandedQuickAssemblies[assembly.id]) &&
            (activeAssemblyTabs[assembly.id] ?? "Takeoff") === "Calculations" ? (
            <div className="mt-4 grid gap-3 border-t border-concrete-100 pt-4 lg:grid-cols-2">
              <TagList
                label="Default cost categories"
                values={assembly.defaultCostCategories.map(
                  (category) => costCategoryLabels[category],
                )}
              />
              <TagList label="Common template risk flags" values={assembly.commonRiskFlags} />
            </div>
            ) : null}

            {activeBuilderTab !== "estimate" &&
            (!quickEntryMode || expandedQuickAssemblies[assembly.id]) &&
            (activeAssemblyTabs[assembly.id] ?? "Takeoff") === "Summary" ? (
            <div className="mt-4">
              <h3 className="text-sm font-semibold uppercase tracking-wide text-durata-green">
                Summary
              </h3>
            <div className="mt-3 grid min-w-0 gap-3 border-t border-concrete-100 pt-4 sm:grid-cols-2 lg:grid-cols-4">
              <MiniTotal label="Concrete" value={assembly.calculatedTotals.concreteCost} />
              <MiniTotal label="Rebar" value={assembly.calculatedTotals.rebarCost} />
              <MiniTotal label="Labor" value={assembly.calculatedTotals.laborCost} />
              <MiniTotal label="Footing Steps" value={assembly.calculatedTotals.footingStepsCost} />
              <MiniTotal label="Accessories" value={assembly.calculatedTotals.accessoriesCost} />
              <MiniTotal label="Rented Equipment" value={rentedEquipmentSubtotal} />
              <MiniTotal label="Owned Equipment" value={ownedEquipmentSubtotal} />
              <MiniTotal label="Total Equipment" value={totalEquipmentSubtotal} />
              <MiniTotal label="Pump" value={assembly.calculatedTotals.pumpTruckCost} />
              <MiniTotal label="Subcontractor" value={assembly.calculatedTotals.subcontractorCost} />
              <MiniTotal label="Total" value={assembly.calculatedTotals.totalCost} />
            </div>
            {(assembly.accessoryLineItems ?? []).filter((line) => line.included).length >
            0 ? (
              <div className="mt-4 rounded-md border border-concrete-100 bg-white p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-concrete-500">
                  Accessory selections
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {(assembly.accessoryLineItems ?? [])
                    .filter((line) => line.included)
                    .map((line) => (
                      <span
                        key={line.id}
                        className="rounded-full bg-concrete-50 px-3 py-1 text-xs font-semibold text-concrete-700"
                      >
                        {assemblyAccessoryTypeLabels[line.type]}:{" "}
                        {accessorySubtypeLabel(line.type, line.subtype)} (
                        {money(calculateAccessoryLineCost(assembly, line))})
                      </span>
                    ))}
                </div>
              </div>
            ) : null}
            </div>
            ) : null}

              </>
            )}
          </article>
          );
        })}
      </section>
      </CollapsibleSection>
    </main>
  );
}

type QuantityCalculatorResultKey = keyof QuantityCalculatorModes;

type QuantityCalculatorResult = {
  key: QuantityCalculatorResultKey;
  label: string;
  unit: string;
  baseValue: number;
  value: number;
  formula: string;
  appliesToEstimate: boolean;
};

type CalculationAuditRow = {
  label: string;
  formula: string;
  inputsUsed: string;
  baseQuantity: string;
  wasteFactor: string;
  finalQuantity: string;
  unitPrice: string;
  extendedCost: string;
  warnings: string[];
};

type FormulaAuditExample = {
  label: string;
  formula: string;
  inputs: string;
  baseQuantity: number;
  expectedBaseQuantity: number;
  wastePercent: number;
  finalQuantity: number;
  expectedFinalQuantity: number;
  unit: string;
  passed: boolean;
};

type AssemblySuggestion = {
  label: string;
  value: number;
  unit: string;
  description: string;
  confidence: QuantityConfidence;
  displayValue?: string;
};

type AssemblySuggestionSet = {
  suggestions: AssemblySuggestion[];
  apply: (assembly: Assembly) => Assembly;
};

type QuantityConfidence = "High" | "Medium" | "Low";

type EstimatorReviewItem = {
  category: string;
  message: string;
};

function roundQuantity(value: number, decimals = 2) {
  if (!Number.isFinite(value)) {
    return 0;
  }

  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function defaultWasteFactorForResult(
  assembly: Assembly,
  key: QuantityCalculatorResultKey,
) {
  const kind = assemblyCalculatorKind(assembly);

  if (key === "concreteCy") {
    const assemblyText = `${assembly.templateId} ${assembly.name}`.toLowerCase();

    if (
      assemblyText.includes("equipment") ||
      assemblyText.includes("housekeeping") ||
      assemblyText.includes("stair") ||
      assemblyText.includes("sidewalk")
    ) {
      return 7;
    }

    if (kind === "slab") {
      return 3;
    }

    if (kind === "metalDeck" || kind === "elevatedForms") {
      return 5;
    }

    return 5;
  }

  if (key === "rebarTons") {
    return kind === "wall" || kind === "column" || kind === "pier" ? 8 : 5;
  }

  if (key === "weldedWireFabricSf" || key === "wwfSheets") {
    return kind === "slab" ? 10 : 12;
  }

  if (key === "vaporBarrierSf" || key === "vaporBarrierRolls") {
    return 10;
  }

  if (key === "formworkLf") {
    return 8;
  }

  if (key === "formworkSf") {
    return kind === "wall" || kind === "column" || kind === "pier" ? 10 : 8;
  }

  if (key === "sawcutLf" || key === "expansionJointLf") {
    return 5;
  }

  if (key === "waterstopLf") {
    return 10;
  }

  if (key === "curingCompoundSf") {
    return 5;
  }

  if (key === "dowelsCount") {
    return 5;
  }

  if (key === "slabBolstersLf") {
    return 10;
  }

  return 0;
}

function calculatorWasteFactor(
  assembly: Assembly,
  calculator: QuantityCalculator,
  key: QuantityCalculatorResultKey,
) {
  const storedWaste = calculator.wasteFactors[key];

  return typeof storedWaste === "number" && Number.isFinite(storedWaste)
    ? Math.max(0, storedWaste)
    : defaultWasteFactorForResult(assembly, key);
}

function withWaste(baseValue: number, wastePercent: number) {
  return baseValue * (1 + wastePercent / 100);
}

function roundedWithWaste(baseValue: number, wastePercent: number) {
  return roundQuantity(withWaste(roundQuantity(baseValue), wastePercent));
}

function formulaCheckPassed(actual: number, expected: number, tolerance = 0.02) {
  return Math.abs(actual - expected) <= tolerance;
}

function buildFormulaAuditExamples(): FormulaAuditExample[] {
  const examples = [
    {
      label: "Spread footing concrete",
      formula: "Length LF x width in x depth in / 144 / 27",
      inputs: "200 LF, 24 in wide, 12 in deep",
      baseQuantity: roundQuantity((200 * 24 * 12) / 144 / 27),
      expectedBaseQuantity: 14.81,
      wastePercent: 5,
      expectedFinalQuantity: 15.55,
      unit: "CY",
    },
    {
      label: "Slab-on-grade concrete",
      formula: "SF x thickness in / 324",
      inputs: "8,000 SF, 5 in thick",
      baseQuantity: roundQuantity((8000 * 5) / 324),
      expectedBaseQuantity: 123.46,
      wastePercent: 3,
      expectedFinalQuantity: 127.16,
      unit: "CY",
    },
    {
      label: "Wall concrete",
      formula: "Wall LF x height FT x thickness in / 324",
      inputs: "100 LF, 10 FT high, 8 in thick",
      baseQuantity: roundQuantity((100 * 10 * 8) / 324),
      expectedBaseQuantity: 24.69,
      wastePercent: 5,
      expectedFinalQuantity: 25.93,
      unit: "CY",
    },
    {
      label: "Wall formwork",
      formula: "Wall LF x height FT x two faces",
      inputs: "100 LF, 10 FT high, two faces",
      baseQuantity: roundQuantity(100 * 10 * 2),
      expectedBaseQuantity: 2000,
      wastePercent: 0,
      expectedFinalQuantity: 2000,
      unit: "SF",
    },
    {
      label: "Vapor barrier",
      formula: "Slab SF",
      inputs: "8,000 SF slab",
      baseQuantity: 8000,
      expectedBaseQuantity: 8000,
      wastePercent: 10,
      expectedFinalQuantity: 8800,
      unit: "SF",
    },
    {
      label: "Sawcut",
      formula: "Manual sawcut LF",
      inputs: "2,000 LF",
      baseQuantity: 2000,
      expectedBaseQuantity: 2000,
      wastePercent: 5,
      expectedFinalQuantity: 2100,
      unit: "LF",
    },
    {
      label: "Expansion joint",
      formula: "Manual expansion joint LF",
      inputs: "400 LF",
      baseQuantity: 400,
      expectedBaseQuantity: 400,
      wastePercent: 5,
      expectedFinalQuantity: 420,
      unit: "LF",
    },
    {
      label: "Rebar tons",
      formula: "Manual rebar tons",
      inputs: "2.0 tons",
      baseQuantity: 2,
      expectedBaseQuantity: 2,
      wastePercent: 5,
      expectedFinalQuantity: 2.1,
      unit: "tons",
    },
  ];

  return examples.map((example) => {
    const finalQuantity = roundedWithWaste(
      example.baseQuantity,
      example.wastePercent,
    );

    return {
      ...example,
      finalQuantity,
      passed:
        formulaCheckPassed(example.baseQuantity, example.expectedBaseQuantity) &&
        formulaCheckPassed(finalQuantity, example.expectedFinalQuantity),
    };
  });
}

function assemblyCalculatorKind(assembly: Assembly) {
  const text = `${assembly.templateId} ${assembly.name}`.toLowerCase();

  if (text.includes("footing") || text.includes("grade beam")) {
    return "footing";
  }

  if (text.includes("wall")) {
    return "wall";
  }

  if (text.includes("stair")) {
    return "stair";
  }

  if (text.includes("pier")) {
    return "pier";
  }

  if (text.includes("column")) {
    return "column";
  }

  if (text.includes("sidewalk")) {
    return "sidewalk";
  }

  if (text.includes("equipment pad") || text.includes("housekeeping pad")) {
    return "pad";
  }

  if (
    text.includes("slab-on-deck") ||
    text.includes("slab on deck") ||
    text.includes("metal deck") ||
    text.includes("deck slab")
  ) {
    return "metalDeck";
  }

  if (
    text.includes("elevated-slab") ||
    text.includes("slab-on-forms") ||
    text.includes("slab on forms") ||
    text.includes("elevated slab")
  ) {
    return "elevatedForms";
  }

  return "slab";
}

function resultValue(
  calculator: QuantityCalculator,
  result: QuantityCalculatorResult,
) {
  return calculator.modes[result.key] === "manual"
    ? calculator.overrides[result.key]
    : result.value;
}

function calculateQuantityCalculatorResults(
  assembly: Assembly,
): QuantityCalculatorResult[] {
  const calculator = cloneQuantityCalculator(assembly.quantityCalculator);
  const inputs = calculator.inputs;
  const kind = assemblyCalculatorKind(assembly);
  const squareFeet = assembly.quantityInputs.squareFeet;
  const linearFeet = assembly.quantityInputs.linearFeet;
  const pourCount = Math.max(0, assembly.pourCount);
  const results: QuantityCalculatorResult[] = [];

  function add(result: Omit<QuantityCalculatorResult, "baseValue" | "value"> & { value: number }) {
    const baseValue = roundQuantity(result.value);
    const wastePercent = calculatorWasteFactor(assembly, calculator, result.key);

    results.push({
      ...result,
      baseValue,
      value: roundQuantity(withWaste(baseValue, wastePercent)),
    });
  }

  if (kind === "footing") {
    const concreteCy =
      (linearFeet * inputs.footingWidthInches * inputs.footingDepthInches) /
      144 /
      27;
    const continuousRebarLf = linearFeet * inputs.continuousBarCount;
    const tieCount =
      inputs.stirrupTieSpacingInches > 0
        ? Math.ceil((linearFeet * 12) / inputs.stirrupTieSpacingInches)
        : 0;
    const tieLf = tieCount * ((inputs.footingWidthInches + inputs.footingDepthInches) * 2 / 12);
    const dowelLf = assembly.accessoryInputs.dowelsCount * 2;
    const rebarLf = continuousRebarLf + tieLf + dowelLf;
    const rebarTons = rebarLf * rebarWeightPerFoot[inputs.footingBarSize] / 2000;

    add({
      key: "concreteCy",
      label: "Concrete volume",
      unit: "CY",
      value: concreteCy,
      formula: "Length LF x width in x depth in / 144 / 27",
      appliesToEstimate: true,
    });
    add({
      key: "linearFeet",
      label: "Footing length",
      unit: "LF",
      value: linearFeet,
      formula: "Existing LF quantity input",
      appliesToEstimate: true,
    });
    add({
      key: "formworkSf",
      label: "Footing side formwork",
      unit: "SF",
      value: calculateFootingSideFormworkSf(assembly),
      formula:
        formworkMethodForAssembly(assembly) === "formedOneSide"
          ? "1 x LF x footing depth FT"
          : formworkMethodForAssembly(assembly) === "earthFormed"
            ? "Earth formed - no side form SF"
            : formworkMethodForAssembly(assembly) === "formedAllSides"
              ? "2 x LF x footing depth FT + 2 x footing width FT x footing depth FT"
              : "2 x LF x footing depth FT",
      appliesToEstimate: false,
    });
    add({
      key: "rebarTons",
      label: "Approx. reinforcing",
      unit: "tons",
      value: rebarTons,
      formula: "Continuous bars + optional ties/dowels x bar weight",
      appliesToEstimate: false,
    });
    add({
      key: "dowelsCount",
      label: "Dowels",
      unit: "EA",
      value: assembly.accessoryInputs.dowelsCount,
      formula: "Existing dowel count",
      appliesToEstimate: true,
    });
  } else if (kind === "wall") {
    const wallSf = linearFeet * inputs.wallHeightFeet;
    const concreteCy = wallSf * inputs.wallThicknessInches / 324;
    const verticalBarCount =
      inputs.verticalBarSpacingInches > 0
        ? Math.ceil((linearFeet * 12) / inputs.verticalBarSpacingInches) + 1
        : 0;
    const horizontalBarCount =
      inputs.horizontalBarSpacingInches > 0
        ? Math.ceil((inputs.wallHeightFeet * 12) / inputs.horizontalBarSpacingInches) + 1
        : 0;
    const rebarLf =
      verticalBarCount * inputs.wallHeightFeet +
      horizontalBarCount * linearFeet;
    const rebarTons = rebarLf * rebarWeightPerFoot[inputs.footingBarSize] / 2000;

    add({
      key: "squareFeet",
      label: "Wall area",
      unit: "SF",
      value: wallSf,
      formula: "Wall LF x wall height",
      appliesToEstimate: true,
    });
    add({
      key: "concreteCy",
      label: "Concrete volume",
      unit: "CY",
      value: concreteCy,
      formula: "Wall SF x thickness (in) / 324",
      appliesToEstimate: true,
    });
    add({
      key: "formworkSf",
      label: "Two-face formwork",
      unit: "SF",
      value: wallSf * 2,
      formula: "Wall SF x two faces",
      appliesToEstimate: false,
    });
    add({
      key: "rebarTons",
      label: "Approx. reinforcing",
      unit: "tons",
      value: rebarTons,
      formula: "Vertical + horizontal bars x bar weight",
      appliesToEstimate: false,
    });
    add({
      key: "waterstopLf",
      label: "Waterstop",
      unit: "LF",
      value: inputs.waterstopLf || assembly.accessoryInputs.waterstopLf,
      formula: "Manual waterstop LF",
      appliesToEstimate: true,
    });
  } else if (kind === "stair") {
    const rise = inputs.stairOverallRiseFeet;
    const run = inputs.stairOverallRunFeet;
    const width = inputs.stairTreadWidthFeet;
    const riserCount =
      inputs.stairRiserHeightInches > 0
        ? Math.ceil((rise * 12) / inputs.stairRiserHeightInches)
        : 0;
    const concreteCy = (rise * run * width) / 2 / 27;

    add({
      key: "concreteCy",
      label: "Stair concrete volume",
      unit: "CY",
      value: concreteCy,
      formula: "Overall rise FT x overall run FT x tread width FT / 2 / 27",
      appliesToEstimate: true,
    });
    add({
      key: "formworkSf",
      label: "Approx. stair side formwork",
      unit: "SF",
      value: rise * run,
      formula: "Approx. side profile area for one side",
      appliesToEstimate: false,
    });
    add({
      key: "rebarTons",
      label: "Approx. reinforcing",
      unit: "tons",
      value: (concreteCy * 35) / 2000,
      formula: "Stair concrete CY x 35 lb/CY / 2,000",
      appliesToEstimate: false,
    });
    add({
      key: "linearFeet",
      label: "Approx. risers",
      unit: "EA",
      value: riserCount,
      formula: "Overall rise / riser height",
      appliesToEstimate: false,
    });
  } else if (kind === "column") {
    const count = inputs.pierColumnCount;
    const height = inputs.pierColumnHeightFeet;
    const concreteCy =
      (inputs.pierColumnWidthInches / 12) *
      (inputs.pierColumnDepthInches / 12) *
      height *
      count /
      27;
    const formworkSf =
      ((inputs.pierColumnWidthInches + inputs.pierColumnDepthInches) * 2 / 12) *
        height *
        count;
    const tieCount =
      inputs.tieSpacingInches > 0
        ? Math.ceil((height * 12) / inputs.tieSpacingInches) * count
        : 0;
    const tieLf = tieCount * ((inputs.pierColumnWidthInches + inputs.pierColumnDepthInches) * 2 / 12);
    const rebarLf = inputs.verticalBarCount * height * count + tieLf;
    const rebarTons = rebarLf * rebarWeightPerFoot[inputs.columnBarSize] / 2000;

    add({
      key: "concreteCy",
      label: "Concrete volume",
      unit: "CY",
      value: concreteCy,
      formula: "Count x width in / 12 x length in / 12 x height FT / 27",
      appliesToEstimate: true,
    });
    add({
      key: "formworkSf",
      label: "Column formwork",
      unit: "SF",
      value: formworkSf,
      formula: "Column perimeter x height x count",
      appliesToEstimate: false,
    });
    add({
      key: "rebarTons",
      label: "Approx. reinforcing",
      unit: "tons",
      value: rebarTons,
      formula: "Vertical bars + ties x bar weight",
      appliesToEstimate: false,
    });
  } else if (kind === "pier") {
    const count = inputs.pierColumnCount;
    const height = inputs.pierColumnHeightFeet;
    const useRound = inputs.diameterInches > 0;
    const concreteCy = useRound
      ? Math.PI * (inputs.diameterInches / 24) ** 2 * height * count / 27
      : (inputs.pierColumnWidthInches / 12) *
        (inputs.pierColumnDepthInches / 12) *
        height *
        count /
        27;
    const formworkSf = useRound
      ? Math.PI * (inputs.diameterInches / 12) * height * count
      : ((inputs.pierColumnWidthInches + inputs.pierColumnDepthInches) * 2 / 12) *
        height *
        count;
    const tieCount =
      inputs.tieSpacingInches > 0
        ? Math.ceil((height * 12) / inputs.tieSpacingInches) * count
        : 0;
    const tieLf = useRound
      ? tieCount * Math.PI * (inputs.diameterInches / 12)
      : tieCount * ((inputs.pierColumnWidthInches + inputs.pierColumnDepthInches) * 2 / 12);
    const rebarLf = inputs.verticalBarCount * height * count + tieLf;
    const rebarTons = rebarLf * rebarWeightPerFoot[inputs.columnBarSize] / 2000;

    add({
      key: "concreteCy",
      label: "Pier concrete volume",
      unit: "CY",
      value: concreteCy,
      formula: useRound
        ? "Count x pi x (diameter in / 24)^2 x height FT / 27"
        : "Count x width in / 12 x length in / 12 x height FT / 27",
      appliesToEstimate: true,
    });
    add({
      key: "formworkSf",
      label: "Pier formwork",
      unit: "SF",
      value: formworkSf,
      formula: "Pier perimeter/circumference x height/depth x count",
      appliesToEstimate: false,
    });
    add({
      key: "rebarTons",
      label: "Approx. reinforcing",
      unit: "tons",
      value: rebarTons,
      formula: "Vertical bars + ties x bar weight",
      appliesToEstimate: false,
    });
  } else if (kind === "sidewalk") {
    const autoSquareFeet = inputs.sidewalkLengthFeet * inputs.sidewalkWidthFeet;
    const sidewalkSf =
      calculator.modes.squareFeet === "manual" && squareFeet > 0
        ? squareFeet
        : autoSquareFeet;
    const concreteCy = sidewalkSf * inputs.sidewalkThicknessInches / 324;

    add({
      key: "squareFeet",
      label: "Sidewalk area",
      unit: "SF",
      value: sidewalkSf,
      formula:
        calculator.modes.squareFeet === "manual"
          ? "Manual SF override"
          : "Length FT x width FT",
      appliesToEstimate: true,
    });
    add({
      key: "concreteCy",
      label: "Sidewalk concrete volume",
      unit: "CY",
      value: concreteCy,
      formula: "Sidewalk SF x thickness in / 324",
      appliesToEstimate: true,
    });
    add({
      key: "sawcutLf",
      label: "Sawcut",
      unit: "LF",
      value: assembly.accessoryInputs.sawcutLf,
      formula: "Existing sawcut LF input",
      appliesToEstimate: true,
    });
    add({
      key: "curingCompoundSf",
      label: "Curing compound",
      unit: "SF",
      value: sidewalkSf,
      formula: "Sidewalk SF",
      appliesToEstimate: true,
    });
  } else if (kind === "pad") {
    const autoSquareFeet = inputs.equipmentPadLengthFeet * inputs.equipmentPadWidthFeet;
    const padSf =
      calculator.modes.squareFeet === "manual" && squareFeet > 0
        ? squareFeet
        : autoSquareFeet;
    const concreteCy = padSf * inputs.equipmentPadThicknessInches / 324;

    add({
      key: "squareFeet",
      label: "Pad area",
      unit: "SF",
      value: padSf,
      formula:
        calculator.modes.squareFeet === "manual"
          ? "Manual SF override"
          : "Length FT x width FT",
      appliesToEstimate: true,
    });
    add({
      key: "concreteCy",
      label: "Pad concrete volume",
      unit: "CY",
      value: concreteCy,
      formula: "Pad SF x thickness in / 324",
      appliesToEstimate: true,
    });
    add({
      key: "rebarTons",
      label: "Approx. reinforcing",
      unit: "tons",
      value: inputs.slabReinforcementOption === "rebar" ? (concreteCy * 35) / 2000 : 0,
      formula: "Pad concrete CY x 35 lb/CY / 2,000 when rebar selected",
      appliesToEstimate: false,
    });
  } else {
    const thickness =
      kind === "metalDeck" ? inputs.slabThicknessInches : inputs.slabThicknessInches;
    const concreteCy = squareFeet * thickness / 324;
    const vaporBarrierSf = kind === "slab" ? squareFeet : 0;
    const weldedWireFabricSf =
      inputs.slabReinforcementOption === "wwf" ? squareFeet : 0;
    const wwfSheets = weldedWireFabricSf > 0 ? Math.ceil(weldedWireFabricSf / 50) : 0;
    const curingCompoundSf = kind === "slab" ? squareFeet : inputs.finishingSf || squareFeet;

    add({
      key: "squareFeet",
      label:
        kind === "metalDeck"
          ? "Slab-on-deck area"
          : kind === "elevatedForms"
            ? "Elevated slab-on-forms area"
            : "Slab area",
      unit: "SF",
      value: squareFeet,
      formula: "Existing SF quantity input",
      appliesToEstimate: true,
    });
    add({
      key: "concreteCy",
      label: "Concrete volume",
      unit: "CY",
      value: concreteCy,
      formula: "SF x thickness (in) / 324",
      appliesToEstimate: true,
    });
    if (kind === "elevatedForms") {
      add({
        key: "formworkSf",
        label: "Elevated slab formwork/shoring area",
        unit: "SF",
        value: squareFeet,
        formula: "Elevated slab-on-forms SF",
        appliesToEstimate: false,
      });
    }
    add({
      key: "vaporBarrierSf",
      label: "Vapor barrier",
      unit: "SF",
      value: vaporBarrierSf,
      formula: kind === "slab" ? "Slab SF" : "Not typical for deck slabs",
      appliesToEstimate: true,
    });
    add({
      key: "vaporBarrierRolls",
      label: "Vapor barrier rolls",
      unit: "rolls",
      value: vaporBarrierSf > 0 ? Math.ceil(vaporBarrierSf / 2000) : 0,
      formula: "Vapor barrier SF / 2,000 SF per roll",
      appliesToEstimate: false,
    });
    add({
      key: "weldedWireFabricSf",
      label: "WWF",
      unit: "SF",
      value: weldedWireFabricSf,
      formula: "Slab SF when WWF is selected",
      appliesToEstimate: true,
    });
    add({
      key: "wwfSheets",
      label: "WWF sheets",
      unit: "sheets",
      value: wwfSheets,
      formula: "WWF SF / 50 SF per 5x10 sheet",
      appliesToEstimate: false,
    });
    add({
      key: "sawcutLf",
      label: "Sawcut",
      unit: "LF",
      value: assembly.accessoryInputs.sawcutLf,
      formula: "Existing sawcut LF input",
      appliesToEstimate: true,
    });
    add({
      key: "expansionJointLf",
      label: "Expansion joint",
      unit: "LF",
      value: inputs.expansionJointLf,
      formula: "Manual expansion joint LF",
      appliesToEstimate: false,
    });
    add({
      key: "curingCompoundSf",
      label: "Curing compound",
      unit: "SF",
      value: curingCompoundSf,
      formula: "Finished slab SF",
      appliesToEstimate: true,
    });
    add({
      key: "slabBolstersLf",
      label: "Slab bolsters/chairs",
      unit: "LF",
      value: weldedWireFabricSf > 0 ? weldedWireFabricSf / 5 : 0,
      formula: "WWF SF / 5 estimating allowance",
      appliesToEstimate: false,
    });
    add({
      key: "pumpMobilizations",
      label: "Pump mobilizations",
      unit: "EA",
      value: inputs.pumpRequired ? Math.max(1, pourCount) : 0,
      formula: "Pump required uses pour count",
      appliesToEstimate: true,
    });
  }

  return results;
}

function applyQuantityCalculatorToAssembly(assembly: Assembly): Assembly {
  const calculator = cloneQuantityCalculator(assembly.quantityCalculator);
  const results = calculateQuantityCalculatorResults({
    ...assembly,
    quantityCalculator: calculator,
  });
  const values = results.reduce(
    (resultMap, result) => ({
      ...resultMap,
      [result.key]: resultValue(calculator, result),
    }),
    {} as Record<QuantityCalculatorResultKey, number>,
  );

  return {
    ...assembly,
    fiberIncluded: assembly.fiberIncluded || calculator.inputs.slabReinforcementOption === "rebar",
    quantityCalculator: calculator,
    quantityInputs: {
      ...assembly.quantityInputs,
      concreteCy:
        values.concreteCy !== undefined
          ? values.concreteCy
          : assembly.quantityInputs.concreteCy,
      rebarTons:
        values.rebarTons !== undefined
          ? values.rebarTons
          : assembly.quantityInputs.rebarTons,
      squareFeet:
        values.squareFeet !== undefined
          ? values.squareFeet
          : assembly.quantityInputs.squareFeet,
      linearFeet:
        values.linearFeet !== undefined
          ? values.linearFeet
          : assembly.quantityInputs.linearFeet,
    },
    accessoryInputs: {
      ...assembly.accessoryInputs,
      vaporBarrierSf:
        values.vaporBarrierSf !== undefined
          ? values.vaporBarrierSf
          : assembly.accessoryInputs.vaporBarrierSf,
      weldedWireFabricSf:
        values.weldedWireFabricSf !== undefined
          ? values.weldedWireFabricSf
          : assembly.accessoryInputs.weldedWireFabricSf,
      dowelsCount:
        values.dowelsCount !== undefined
          ? values.dowelsCount
          : assembly.accessoryInputs.dowelsCount,
      waterstopLf:
        values.waterstopLf !== undefined
          ? values.waterstopLf
          : assembly.accessoryInputs.waterstopLf,
      sawcutLf:
        values.sawcutLf !== undefined
          ? values.sawcutLf
          : assembly.accessoryInputs.sawcutLf,
      curingCompoundSf:
        values.curingCompoundSf !== undefined
          ? values.curingCompoundSf
          : assembly.accessoryInputs.curingCompoundSf,
    },
    pumpTruckInputs: {
      ...assembly.pumpTruckInputs,
      mobilizations:
        values.pumpMobilizations !== undefined
          ? values.pumpMobilizations
          : assembly.pumpTruckInputs.mobilizations,
    },
  };
}

function enforceConcreteCySourceOfTruth(assembly: Assembly): Assembly {
  const calculator = cloneQuantityCalculator(assembly.quantityCalculator);

  if (calculator.modes.concreteCy === "manual") {
    return {
      ...assembly,
      quantityCalculator: {
        ...calculator,
        overrides: {
          ...calculator.overrides,
          concreteCy: assembly.quantityInputs.concreteCy,
        },
      },
    };
  }

  const concreteResult = calculateQuantityCalculatorResults({
    ...assembly,
    quantityCalculator: {
      ...calculator,
      modes: {
        ...calculator.modes,
        concreteCy: "auto",
      },
    },
  }).find((result) => result.key === "concreteCy");

  if (!concreteResult) {
    return {
      ...assembly,
      quantityCalculator: {
        ...calculator,
        modes: {
          ...calculator.modes,
          concreteCy: "auto",
        },
      },
    };
  }

  const concreteCy = resultValue(
    {
      ...calculator,
      modes: {
        ...calculator.modes,
        concreteCy: "auto",
      },
    },
    concreteResult,
  );

  return {
    ...assembly,
    quantityCalculator: {
      ...calculator,
      modes: {
        ...calculator.modes,
        concreteCy: "auto",
      },
    },
    quantityInputs: {
      ...assembly.quantityInputs,
      concreteCy,
    },
  };
}

function buildAssemblySuggestions(assembly: Assembly): AssemblySuggestionSet | null {
  const calculator = cloneQuantityCalculator(assembly.quantityCalculator);
  const inputs = calculator.inputs;
  const kind = assemblyCalculatorKind(assembly);
  const suggestions: AssemblySuggestion[] = [];

  if (
    kind === "footing" &&
    assembly.quantityInputs.linearFeet > 0 &&
    inputs.footingWidthInches > 0 &&
    inputs.footingDepthInches > 0
  ) {
    const footingConcreteCy =
      (assembly.quantityInputs.linearFeet *
        inputs.footingWidthInches *
        inputs.footingDepthInches) /
      144 /
      27;
    const rebarLowTons = roundQuantity((footingConcreteCy * 25) / 2000);
    const rebarHighTons = roundQuantity((footingConcreteCy * 40) / 2000);
    const rebarTons = roundQuantity((footingConcreteCy * 32.5) / 2000);
    const chairBolsterLf = roundQuantity(assembly.quantityInputs.linearFeet);

    suggestions.push(
      {
        label: "Suggested rebar",
        value: rebarTons,
        unit: "tons",
        confidence: "Medium",
        displayValue: `${rebarLowTons.toFixed(2)}-${rebarHighTons.toFixed(2)} tons`,
        description: `Typical footing range: ${rebarLowTons.toFixed(
          2,
        )}-${rebarHighTons.toFixed(2)} tons at 25-40 lbs/CY. Apply uses midpoint 32.5 lbs/CY.`,
      },
      {
        label: "Suggested chairs",
        value: chairBolsterLf,
        unit: "LF",
        confidence: "Medium",
        description:
          "Typical allowance: 1 LF of chairs/bolsters per 1-2 LF of footing.",
      },
    );

    return {
      suggestions,
      apply: (current) => {
        const currentCalculator = cloneQuantityCalculator(
          current.quantityCalculator,
        );

        return {
          ...current,
          quantityInputs: {
            ...current.quantityInputs,
            rebarTons,
          },
          quantityCalculator: {
            ...currentCalculator,
            modes: {
              ...currentCalculator.modes,
              slabBolstersLf: "manual",
            },
            overrides: {
              ...currentCalculator.overrides,
              slabBolstersLf: chairBolsterLf,
            },
          },
        };
      },
    };
  }

  if (
    (kind === "slab" || kind === "metalDeck" || kind === "elevatedForms") &&
    assembly.quantityInputs.squareFeet > 0 &&
    inputs.slabThicknessInches > 0
  ) {
    const slabSf = assembly.quantityInputs.squareFeet;
    const suggestedVaporBarrierSf = kind === "slab" ? slabSf : 0;
    const suggestedSawcutLf = kind === "slab" ? roundQuantity(slabSf / 5) : 0;
    const suggestedExpansionJointLf = kind === "slab"
      ? roundQuantity(Math.sqrt(slabSf) * 4)
      : 0;

    if (suggestedVaporBarrierSf > 0) {
      suggestions.push({
        label: "Suggested vapor barrier",
        value: suggestedVaporBarrierSf,
        unit: "SF",
        confidence: "High",
        description: "Matched to slab area.",
      });
    }

    if (suggestedSawcutLf > 0) {
      suggestions.push({
        label: "Suggested sawcut",
        value: suggestedSawcutLf,
        unit: "LF",
        confidence: "Medium",
        description: "Approx. 1 LF per 5 SF.",
      });
    }

    if (suggestedExpansionJointLf > 0) {
      suggestions.push({
        label: "Suggested expansion joint",
        value: suggestedExpansionJointLf,
        unit: "LF",
        confidence: "Low",
        description: "Estimated square-slab perimeter from SF.",
      });
    }

    return {
      suggestions,
      apply: (current) => {
        const currentCalculator = cloneQuantityCalculator(
          current.quantityCalculator,
        );

        return {
          ...current,
          accessoryInputs: {
            ...current.accessoryInputs,
            vaporBarrierSf:
              suggestedVaporBarrierSf > 0
                ? suggestedVaporBarrierSf
                : current.accessoryInputs.vaporBarrierSf,
            sawcutLf:
              suggestedSawcutLf > 0
                ? suggestedSawcutLf
                : current.accessoryInputs.sawcutLf,
          },
          quantityCalculator: {
            ...currentCalculator,
            inputs: {
              ...currentCalculator.inputs,
              expansionJointLf:
                suggestedExpansionJointLf > 0
                  ? suggestedExpansionJointLf
                  : currentCalculator.inputs.expansionJointLf,
            },
          },
        };
      },
    };
  }

  if (
    kind === "wall" &&
    assembly.quantityInputs.linearFeet > 0 &&
    inputs.wallHeightFeet > 0
  ) {
    const wallSf = assembly.quantityInputs.linearFeet * inputs.wallHeightFeet;
    const formworkSf = roundQuantity(wallSf * 2);
    const verticalBarCount =
      inputs.verticalBarSpacingInches > 0
        ? Math.ceil(
            (assembly.quantityInputs.linearFeet * 12) /
              inputs.verticalBarSpacingInches,
          ) + 1
        : 0;
    const horizontalBarCount =
      inputs.horizontalBarSpacingInches > 0
        ? Math.ceil((inputs.wallHeightFeet * 12) / inputs.horizontalBarSpacingInches) +
          1
        : 0;
    const rebarLf =
      verticalBarCount * inputs.wallHeightFeet +
      horizontalBarCount * assembly.quantityInputs.linearFeet;
    const rebarTons = roundQuantity(
      (rebarLf * rebarWeightPerFoot[inputs.footingBarSize] * 1.08) / 2000,
    );

    suggestions.push(
      {
        label: "Suggested formwork",
        value: formworkSf,
        unit: "SF",
        confidence: "High",
        description: "Two-face formwork: 2 x LF x height.",
      },
      {
        label: "Suggested rebar",
        value: rebarTons,
        unit: "tons",
        confidence: "Medium",
        description:
          "Based on vertical/horizontal bar spacing assumptions. Verify spacing against drawings.",
      },
    );

    return {
      suggestions,
      apply: (current) => {
        const currentCalculator = cloneQuantityCalculator(
          current.quantityCalculator,
        );

        return {
          ...current,
          quantityInputs: {
            ...current.quantityInputs,
            squareFeet: roundQuantity(wallSf),
            rebarTons,
          },
          quantityCalculator: {
            ...currentCalculator,
            modes: {
              ...currentCalculator.modes,
              formworkSf: "manual",
            },
            overrides: {
              ...currentCalculator.overrides,
              formworkSf,
            },
          },
        };
      },
    };
  }

  return null;
}

function confidenceClass(confidence: QuantityConfidence) {
  return confidence === "High"
    ? "bg-durata-green/10 text-durata-green"
    : confidence === "Medium"
      ? "bg-amber-50 text-amber-800"
      : "bg-red-50 text-red-700";
}

function concreteConfidence(assembly: Assembly): QuantityConfidence {
  const calculator = cloneQuantityCalculator(assembly.quantityCalculator);

  return calculator.modes.concreteCy === "manual" ? "Low" : "High";
}

function rebarConfidence(assembly: Assembly): QuantityConfidence {
  if ((assembly.rebarAssemblyLines ?? []).some((line) => line.included)) {
    return "Medium";
  }

  return assembly.quantityInputs.rebarTons > 0 ? "Low" : "Medium";
}

function formworkConfidence(assembly: Assembly): QuantityConfidence {
  const kind = assemblyCalculatorKind(assembly);

  return kind === "wall" || kind === "column" || kind === "footing"
    ? "Medium"
    : "Low";
}

function accessoriesConfidence(assembly: Assembly): QuantityConfidence {
  const accessoryTotal = Object.values(assembly.accessoryInputs).reduce(
    (total, value) => total + value,
    0,
  );

  return accessoryTotal > 0 ? "Low" : "Medium";
}

function ConfidenceBadge({ confidence }: { confidence: QuantityConfidence }) {
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-xs font-semibold ${confidenceClass(
        confidence,
      )}`}
    >
      {confidence} confidence
    </span>
  );
}

function auditQuantityText(value: number, unit: string) {
  return `${roundQuantity(value).toLocaleString()} ${unit}`;
}

function auditWarnings(
  result: QuantityCalculatorResult | null,
  finalQuantity: number,
  wasteFactor: number | null,
) {
  const warnings: string[] = [];
  const formula = result?.formula.toLowerCase() ?? "";

  if (finalQuantity <= 0) {
    warnings.push("Quantity is zero");
  }

  if (wasteFactor === 0) {
    warnings.push("Waste is zero");
  }

  if (
    formula.includes(" in") &&
    (formula.includes(" lf") ||
      formula.includes(" sf") ||
      formula.includes(" ft") ||
      formula.includes("height"))
  ) {
    warnings.push("Units are mixed - verify conversion");
  }

  if (finalQuantity > 100000 || (finalQuantity > 0 && finalQuantity < 0.01)) {
    warnings.push("Final quantity seems unusually low or high");
  }

  return warnings;
}

function getAuditInputsUsed(assembly: Assembly, key: string) {
  const inputs = cloneQuantityCalculator(assembly.quantityCalculator).inputs;

  if (key === "concreteCy") {
    const kind = assemblyCalculatorKind(assembly);

    if (kind === "footing") {
      return `Length ${assembly.quantityInputs.linearFeet} LF; width ${inputs.footingWidthInches} in; depth ${inputs.footingDepthInches} in`;
    }

    if (kind === "wall") {
      return `Wall LF ${assembly.quantityInputs.linearFeet}; height ${inputs.wallHeightFeet} FT; thickness ${inputs.wallThicknessInches} in`;
    }

    if (kind === "column") {
      return `Count ${inputs.pierColumnCount}; width ${inputs.pierColumnWidthInches} in; length ${inputs.pierColumnDepthInches} in; height ${inputs.pierColumnHeightFeet} FT`;
    }

    if (kind === "pier") {
      return `Count ${inputs.pierColumnCount}; diameter ${inputs.diameterInches} in or ${inputs.pierColumnWidthInches} in x ${inputs.pierColumnDepthInches} in; depth/height ${inputs.pierColumnHeightFeet} FT`;
    }

    if (kind === "stair") {
      return `Rise ${inputs.stairOverallRiseFeet} FT; run ${inputs.stairOverallRunFeet} FT; tread width ${inputs.stairTreadWidthFeet} FT`;
    }

    if (kind === "sidewalk") {
      return `Length ${inputs.sidewalkLengthFeet} FT; width ${inputs.sidewalkWidthFeet} FT; thickness ${inputs.sidewalkThicknessInches} in; SF ${assembly.quantityInputs.squareFeet}`;
    }

    if (kind === "pad") {
      return `Length ${inputs.equipmentPadLengthFeet} FT; width ${inputs.equipmentPadWidthFeet} FT; thickness ${inputs.equipmentPadThicknessInches} in; SF ${assembly.quantityInputs.squareFeet}`;
    }

    return `Area ${assembly.quantityInputs.squareFeet} SF; thickness ${inputs.slabThicknessInches} in`;
  }

  if (key === "rebarTons") {
    return `Rebar ${assembly.quantityInputs.rebarTons} tons; calculator bar assumptions if auto`;
  }

  if (key === "formworkSf" || key === "formworkLf") {
    return `Assembly geometry and formwork assumptions`;
  }

  if (key === "pumpMobilizations") {
    return `Pours ${assembly.pourCount}; pump required ${inputs.pumpRequired ? "yes" : "no"}`;
  }

  return "Current assembly quantity inputs";
}

function buildResultAuditRow({
  assembly,
  result,
  label,
  unitPrice,
  extendedCost,
  unitPriceLabel,
}: {
  assembly: Assembly;
  result: QuantityCalculatorResult | null;
  label: string;
  unitPrice: number | null;
  extendedCost: number;
  unitPriceLabel?: string;
}): CalculationAuditRow {
  const calculator = cloneQuantityCalculator(assembly.quantityCalculator);
  const finalQuantity = result ? resultValue(calculator, result) : 0;
  const wasteFactor = result
    ? calculatorWasteFactor(assembly, calculator, result.key)
    : null;
  const unit = result?.unit ?? "";

  return {
    label,
    formula: result?.formula ?? "Manual or allowance input",
    inputsUsed: result ? getAuditInputsUsed(assembly, result.key) : "Current assembly inputs",
    baseQuantity: result ? auditQuantityText(result.baseValue, unit) : "N/A",
    wasteFactor: wasteFactor === null ? "N/A" : `${wasteFactor}%`,
    finalQuantity: result ? auditQuantityText(finalQuantity, unit) : "N/A",
    unitPrice:
      unitPrice === null
        ? (unitPriceLabel ?? "Varies")
        : `${money(unitPrice)} / ${unit || "unit"}`,
    extendedCost: money(extendedCost),
    warnings: auditWarnings(result, finalQuantity, wasteFactor),
  };
}

function getCalculationAuditRows(assembly: Assembly): CalculationAuditRow[] {
  const calculator = cloneQuantityCalculator(assembly.quantityCalculator);
  const results = calculateQuantityCalculatorResults(assembly);
  const resultByKey = results.reduce<
    Partial<Record<QuantityCalculatorResultKey, QuantityCalculatorResult>>
  >(
    (map, result) => ({
      ...map,
      [result.key]: result,
    }),
    {},
  );
  const formworkResult = resultByKey.formworkSf ?? resultByKey.formworkLf ?? null;
  const vaporResult = resultByKey.vaporBarrierSf ?? null;
  const sawcutResult = resultByKey.sawcutLf ?? null;
  const expansionJointResult = resultByKey.expansionJointLf ?? null;
  const waterstopResult = resultByKey.waterstopLf ?? null;
  const pumpMobilizations = assembly.pumpTruckInputs.tiedToPourCount
    ? assembly.pourCount
    : assembly.pumpTruckInputs.mobilizations;
  const laborHours =
    assembly.pricingMode === "selfPerform"
      ? assembly.quantityInputs.concreteCy * assembly.unitCosts.laborHoursPerCy
      : 0;
  const productionEstimate = createProductionEstimate(assembly);
  const footingStepInputs = normalizeFootingStepInputs(assembly.footingStepInputs);
  const footingStepBaseConcreteCy =
    calculateFootingStepBaseConcreteCy(footingStepInputs);
  const footingStepConcreteCy = calculateFootingStepConcreteCy({
    ...assembly,
    footingStepInputs,
  });
  const footingStepBaseFormworkSf =
    calculateFootingStepBaseFormworkSf(footingStepInputs);
  const footingStepFormworkSf = calculateFootingStepFormworkSf({
    ...assembly,
    footingStepInputs,
  });
  const footingStepLaborHours = calculateFootingStepLaborHours({
    ...assembly,
    footingStepInputs,
  });
  const rows = [
    {
      ...buildResultAuditRow({
        assembly,
        result: resultByKey.concreteCy ?? null,
        label: "Concrete CY",
        unitPrice: assembly.unitCosts.concretePerCy,
        extendedCost: assembly.calculatedTotals.concreteCost,
      }),
      label: `Concrete CY (${concreteConfidence(assembly)} confidence)`,
    },
    {
      ...buildResultAuditRow({
        assembly,
        result: resultByKey.rebarTons ?? null,
        label: "Rebar tons",
        unitPrice: assembly.unitCosts.rebarPerTon,
        extendedCost: assembly.calculatedTotals.rebarCost,
      }),
      label: `Rebar (${rebarConfidence(assembly)} confidence)`,
    },
    ...(isFootingAssembly(assembly)
      ? [
          {
            label: "Footing rebar mode",
            formula:
              spreadFootingRebarMode(assembly) === "fullCage"
                ? "Longitudinal bars + transverse ties/stirrups"
                : "Continuous longitudinal bars only",
            inputsUsed: footingRebarModeLabel(assembly),
            baseQuantity: `${(assembly.rebarAssemblyLines ?? []).length} rebar line(s)`,
            wasteFactor: "Varies by rebar line",
            finalQuantity: auditQuantityText(
              assemblyRebarTonsCarried(assembly),
              "tons",
            ),
            unitPrice: `${money(assembly.unitCosts.rebarPerTon)} / ton`,
            extendedCost: money(assembly.calculatedTotals.rebarCost),
            warnings: [
              spreadFootingRebarMode(assembly) === "longitudinalOnly"
                ? "Transverse ties/stirrups not included in selected mode"
                : "",
            ].filter(Boolean),
          },
        ]
      : []),
    {
      ...buildResultAuditRow({
        assembly,
        result: formworkResult,
        label: "Formwork",
        unitPrice: null,
        unitPriceLabel: "Equipment/formwork allowance",
        extendedCost: assembly.calculatedTotals.equipmentCost,
      }),
      label: `Formwork (${formworkConfidence(assembly)} confidence)`,
    },
    ...(isFootingAssembly(assembly)
      ? [
          {
            label: "Footing Steps",
            formula:
              "Concrete: steps x height in x width in x length in / 1728 / 27; formwork: step face area / 144",
            inputsUsed: `${footingStepInputs.count} steps; ${footingStepInputs.stepHeightInches}" high x ${footingStepInputs.stepWidthInches}" wide x ${footingStepInputs.stepLengthInches}" length / formed width`,
            baseQuantity: `${footingStepBaseConcreteCy.toFixed(2)} CY; ${footingStepBaseFormworkSf.toFixed(2)} SF`,
            wasteFactor: "N/A",
            finalQuantity: `${footingStepConcreteCy.toFixed(2)} CY; ${footingStepFormworkSf.toFixed(2)} SF; ${footingStepLaborHours.toFixed(2)} HRS`,
            unitPrice: `${money(assembly.unitCosts.concretePerCy)} / CY; ${money(assembly.unitCosts.laborRatePerHour)} / HR`,
            extendedCost: money(assembly.calculatedTotals.footingStepsCost),
            warnings: [
              footingStepInputs.count > 0 && footingStepConcreteCy <= 0
                ? "Step concrete quantity is zero"
                : "",
              footingStepInputs.count > 0 && footingStepFormworkSf <= 0
                ? "Step formwork quantity is zero"
                : "",
              footingStepInputs.count > 0 && footingStepLaborHours <= 0
                ? "Step labor hours are zero"
                : "",
              footingStepInputs.extraConcreteCyOverride > 0
                ? "Manual concrete CY override"
                : "",
              footingStepInputs.extraFormworkSfOverride > 0
                ? "Manual formwork SF override"
                : "",
              footingStepInputs.laborHoursPerStepOverride > 0
                ? "Manual labor hours per step override"
                : "",
            ].filter(Boolean),
          },
        ]
      : []),
    buildResultAuditRow({
      assembly,
      result: vaporResult,
      label: "Vapor barrier",
      unitPrice: assembly.unitCosts.accessories.vaporBarrierPerSf,
      extendedCost:
        assembly.accessoryInputs.vaporBarrierSf *
        assembly.unitCosts.accessories.vaporBarrierPerSf,
    }),
    buildResultAuditRow({
      assembly,
      result: sawcutResult,
      label: "Sawcut",
      unitPrice: assembly.unitCosts.accessories.sawcutPerLf,
      extendedCost:
        assembly.accessoryInputs.sawcutLf *
        assembly.unitCosts.accessories.sawcutPerLf,
    }),
    buildResultAuditRow({
      assembly,
      result: expansionJointResult,
      label: "Expansion joint",
      unitPrice: null,
      unitPriceLabel: "Not priced separately",
      extendedCost: 0,
    }),
    buildResultAuditRow({
      assembly,
      result: waterstopResult,
      label: "Waterstop",
      unitPrice: assembly.unitCosts.accessories.waterstopPerLf,
      extendedCost:
        assembly.accessoryInputs.waterstopLf *
        assembly.unitCosts.accessories.waterstopPerLf,
    }),
    {
      label: `Accessories (${accessoriesConfidence(assembly)} confidence)`,
      formula: "Sum accessory quantities x accessory unit prices",
      inputsUsed: "Vapor barrier, insulation, WWF, dowels, anchors, embeds, waterstop, keyway, sawcut, curing",
      baseQuantity: "Various",
      wasteFactor: "Varies by item",
      finalQuantity: "Various",
      unitPrice: "Varies",
      extendedCost: money(assembly.calculatedTotals.accessoriesCost),
      warnings:
        assembly.calculatedTotals.accessoriesCost <= 0
          ? ["Quantity is zero"]
          : [],
    },
    ...(assembly.accessoryLineItems ?? []).map((line) => {
      const baseQuantity = calculateAccessoryLineBaseQuantity(assembly, line);
      const finalQuantity = calculateAccessoryLineFinalQuantity(assembly, line);
      const subtypeName = accessorySubtypeLabel(line.type, line.subtype);

      return {
        label: `Accessory - ${assemblyAccessoryTypeLabels[line.type]} (${subtypeName})`,
        formula: accessoryQuantityModeLabels[line.quantityMode],
        inputsUsed: line.note || `${subtypeName} accessory line item`,
        baseQuantity: auditQuantityText(baseQuantity, line.unit),
        wasteFactor: line.quantityMode === "allowance" ? "N/A" : `${line.wastePercent}%`,
        finalQuantity: auditQuantityText(finalQuantity, line.unit),
        unitPrice:
          line.quantityMode === "allowance" || line.unit === "ALLOW"
            ? "Allowance"
            : `${money(line.unitCost)} / ${line.unit}`,
        extendedCost: money(calculateAccessoryLineCost(assembly, line)),
        warnings: [
          !line.included ? "Excluded" : "",
          line.quantityMode === "manual" ? "Manual override" : "",
          line.unitCost <= 0 && line.included ? `${subtypeName} needs pricing` : "",
          finalQuantity <= 0 && line.included ? "Quantity is zero" : "",
          line.wastePercent === 0 && line.quantityMode !== "allowance" ? "Waste is zero" : "",
        ].filter(Boolean),
      };
    }),
    ...(assembly.rebarAssemblyLines ?? []).map((line) => {
      const pounds = calculateRebarLinePounds(assembly, line);
      const tons = calculateRebarLineTons(assembly, line);

      return {
        label: `Rebar - ${rebarCalculationTypeLabels[line.calculationType]}`,
        formula: `${line.barSize} @ ${line.spacingInches}" where applicable; pounds / 2000 = tons`,
        inputsUsed: `LF ${line.lengthLf || assembly.quantityInputs.linearFeet}; SF ${line.areaSf || assembly.quantityInputs.squareFeet}; bars ${line.numberOfBars}; layers ${line.matsLayers}`,
        baseQuantity: auditQuantityText(pounds, "LB"),
        wasteFactor: `${line.lapWastePercent}%`,
        finalQuantity: auditQuantityText(tons, "tons"),
        unitPrice: `${money(line.unitCostPerTon)} / ton`,
        extendedCost: money(calculateRebarLineCost(assembly, line)),
        warnings: [
          !line.included ? "Excluded" : "",
          line.calculationType === "manualTonnage" ? "Manual override" : "",
          tons <= 0 && line.included ? "Quantity is zero" : "",
          line.lapWastePercent === 0 ? "Waste is zero" : "",
        ].filter(Boolean),
      };
    }),
    ...(assembly.mixAdderLineItems ?? []).map((line) => ({
      label: `Mix adder - ${line.type}`,
      formula: "Concrete CY x mix adder $/CY",
      inputsUsed: `${assembly.quantityInputs.concreteCy.toFixed(2)} CY x ${money(line.unitCostPerCy)} / CY`,
      baseQuantity: auditQuantityText(assembly.quantityInputs.concreteCy, "CY"),
      wasteFactor: "N/A",
      finalQuantity: auditQuantityText(assembly.quantityInputs.concreteCy, "CY"),
      unitPrice: `${money(line.unitCostPerCy)} / CY`,
      extendedCost: money(calculateMixAdderLineCost(assembly, line)),
      warnings: [
        !line.included ? "Excluded" : "",
        line.included && line.unitCostPerCy <= 0 ? "Needs pricing" : "",
        assembly.quantityInputs.concreteCy <= 0 ? "Quantity is zero" : "",
      ].filter(Boolean),
    })),
    ...(assembly.pumpPlacementLineItems ?? []).map((line) => ({
      label: `Pump / placement - ${line.type}`,
      formula: "Quantity x unit cost",
      inputsUsed: line.notes || `${line.quantity} ${line.unit}`,
      baseQuantity: auditQuantityText(line.quantity, line.unit),
      wasteFactor: "N/A",
      finalQuantity: auditQuantityText(line.quantity, line.unit),
      unitPrice: `${money(line.unitCost)} / ${line.unit}`,
      extendedCost: money(calculatePumpPlacementLineCost(line)),
      warnings: [
        line.unitCost <= 0 ? "Needs pricing" : "",
        line.quantity <= 0 ? "Quantity is zero" : "",
      ].filter(Boolean),
    })),
    {
      label: "Pump mobilizations",
      formula: assembly.pumpTruckInputs.tiedToPourCount
        ? "Number of pours"
        : "Manual pump mobilizations",
      inputsUsed: `Pours ${assembly.pourCount}; tied to pours ${assembly.pumpTruckInputs.tiedToPourCount ? "yes" : "no"}`,
      baseQuantity: auditQuantityText(pumpMobilizations, "EA"),
      wasteFactor: "N/A",
      finalQuantity: auditQuantityText(pumpMobilizations, "EA"),
      unitPrice: `${money(assembly.pumpTruckInputs.costPerMobilization)} / EA`,
      extendedCost: money(assembly.calculatedTotals.pumpTruckCost),
      warnings:
        pumpMobilizations <= 0 ? ["Quantity is zero"] : [],
    },
    {
      label: "Labor hours",
      formula: "Final concrete CY x labor HRS/CY",
      inputsUsed: `${assembly.quantityInputs.concreteCy.toFixed(2)} CY x ${assembly.unitCosts.laborHoursPerCy} HRS/CY`,
      baseQuantity: auditQuantityText(laborHours, "HRS"),
      wasteFactor: "N/A",
      finalQuantity: auditQuantityText(laborHours, "HRS"),
      unitPrice: `${money(assembly.unitCosts.laborRatePerHour)} / HR`,
      extendedCost: money(assembly.calculatedTotals.laborCost),
      warnings:
        assembly.pricingMode !== "selfPerform"
          ? ["Labor not priced in self-perform mode"]
          : laborHours <= 0
            ? ["Quantity is zero"]
            : [],
    },
    {
      label: "Production labor model",
      formula: "Production days x crew x 8 + setup/strip + supervision",
      inputsUsed: `${productionEstimate.crewSize}-person crew; ${productionEstimate.productionDays.toFixed(2)} production day(s); ${productionEstimate.setupStripHours.toFixed(1)} setup/strip HRS; ${productionEstimate.supervisionHours.toFixed(1)} supervision HRS`,
      baseQuantity: `${productionEstimate.productionDays.toFixed(2)} day(s)`,
      wasteFactor: "N/A",
      finalQuantity: auditQuantityText(productionEstimate.derivedLaborHours, "HRS"),
      unitPrice: `${money(assembly.unitCosts.laborRatePerHour)} / HR`,
      extendedCost: money(
        productionEstimate.derivedLaborHours * assembly.unitCosts.laborRatePerHour,
      ),
      warnings: productionEstimate.sanityWarnings.map((warning) => warning.message),
    },
  ];

  return rows.map((row) => ({
    ...row,
    warnings: Array.from(new Set(row.warnings)),
  }));
}

function PrimaryTakeoffInputsPanel({
  assembly,
  nextAssemblyId,
  isImportedQuantityLocked,
  quickTakeoffMode = false,
  showSuggestions = true,
  suggestionsOnly = false,
  updateAssembly,
  updateQuantityInput,
  rates,
}: {
  assembly: Assembly;
  nextAssemblyId?: string;
  isImportedQuantityLocked: (field: QuantityField) => boolean;
  quickTakeoffMode?: boolean;
  showSuggestions?: boolean;
  suggestionsOnly?: boolean;
  updateAssembly: (assemblyId: string, updater: (assembly: Assembly) => Assembly) => void;
  rates: DefaultRateTable;
  updateQuantityInput: (
    assemblyId: string,
    field: QuantityField,
    value: string,
  ) => void;
}) {
  const calculator = cloneQuantityCalculator(assembly.quantityCalculator);
  const inputs = calculator.inputs;
  const kind = assemblyCalculatorKind(assembly);
  const [cyFieldHighlighted, setCyFieldHighlighted] = useState(false);
  const calculatedResults = calculateQuantityCalculatorResults(assembly);
  const formworkSf =
    calculatedResults.find((result) => result.key === "formworkSf")?.value ?? 0;
  const concreteResult = calculatedResults.find(
    (result) => result.key === "concreteCy",
  );
  const concreteMode = calculator.modes.concreteCy ?? "auto";
  const concreteDisplayValue =
    concreteMode === "manual"
      ? assembly.quantityInputs.concreteCy
      : concreteResult
        ? resultValue(calculator, concreteResult)
        : assembly.quantityInputs.concreteCy;
  const concreteBaseValue = concreteResult?.baseValue ?? concreteDisplayValue;
  const concreteWastePercent = calculatorWasteFactor(
    assembly,
    calculator,
    "concreteCy",
  );
  const squareFeetMode = calculator.modes.squareFeet ?? "auto";
  const suggestionSet = buildAssemblySuggestions(assembly);
  const [selectedSuggestionActions, setSelectedSuggestionActions] = useState<
    Record<string, boolean>
  >({});
  const formworkMethod = formworkMethodForAssembly(assembly);
  const formworkDecisionRequired = requiresFormworkDecision(assembly);
  const concreteGeometryMissing =
    concreteMode === "auto" &&
    ((kind === "footing" &&
      (assembly.quantityInputs.linearFeet <= 0 ||
        inputs.footingWidthInches <= 0 ||
        inputs.footingDepthInches <= 0)) ||
      (kind === "stair" &&
        (inputs.stairOverallRiseFeet <= 0 ||
          inputs.stairOverallRunFeet <= 0 ||
          inputs.stairTreadWidthFeet <= 0)) ||
      (kind === "column" &&
        (inputs.pierColumnCount <= 0 ||
          inputs.pierColumnWidthInches <= 0 ||
          inputs.pierColumnDepthInches <= 0 ||
          inputs.pierColumnHeightFeet <= 0)) ||
      (kind === "pier" &&
        (inputs.pierColumnCount <= 0 ||
          inputs.pierColumnHeightFeet <= 0 ||
          (inputs.diameterInches <= 0 &&
            (inputs.pierColumnWidthInches <= 0 ||
              inputs.pierColumnDepthInches <= 0)))) ||
      (kind === "sidewalk" &&
        squareFeetMode !== "manual" &&
        (inputs.sidewalkLengthFeet <= 0 ||
          inputs.sidewalkWidthFeet <= 0 ||
          inputs.sidewalkThicknessInches <= 0)) ||
      (kind === "pad" &&
        squareFeetMode !== "manual" &&
        (inputs.equipmentPadLengthFeet <= 0 ||
          inputs.equipmentPadWidthFeet <= 0 ||
          inputs.equipmentPadThicknessInches <= 0)));

  function focusTakeoffInput(targetId?: string) {
    if (!targetId) {
      return;
    }

    requestAnimationFrame(() => {
      const input = globalThis.document?.getElementById(targetId);

      if (input instanceof HTMLInputElement) {
        input.focus();
        input.select();
      }
    });
  }

  function takeoffInputId(field: string, targetAssemblyId = assembly.id) {
    return `takeoff-${targetAssemblyId}-${field}`;
  }

  function focusNextAssembly() {
    if (!nextAssemblyId || nextAssemblyId === assembly.id) {
      return;
    }

    focusTakeoffInput(takeoffInputId("primary", nextAssemblyId));
  }

  function nextFieldFor(field: string) {
    if (field === "linearFeet" && kind === "footing") {
      return takeoffInputId("footingWidthInches");
    }

    if (field === "footingWidthInches") {
      return takeoffInputId("footingDepthInches");
    }

    if (field === "footingDepthInches") {
      return takeoffInputId("rebarTons");
    }

    if (
      field === "squareFeet" &&
      (kind === "slab" || kind === "metalDeck" || kind === "elevatedForms")
    ) {
      return takeoffInputId("slabThicknessInches");
    }

    if (field === "slabThicknessInches") {
      return takeoffInputId("rebarTons");
    }

    if (field === "linearFeet" && kind === "wall") {
      return takeoffInputId("wallHeightFeet");
    }

    if (field === "wallHeightFeet") {
      return takeoffInputId("wallThicknessInches");
    }

    if (field === "wallThicknessInches") {
      return takeoffInputId("rebarTons");
    }

    if (field === "stairOverallRiseFeet") {
      return takeoffInputId("stairOverallRunFeet");
    }

    if (field === "stairOverallRunFeet") {
      return takeoffInputId("stairTreadWidthFeet");
    }

    if (field === "stairTreadWidthFeet") {
      return takeoffInputId("stairRiserHeightInches");
    }

    if (field === "stairRiserHeightInches") {
      return takeoffInputId("rebarTons");
    }

    if (field === "pierColumnCount") {
      return kind === "pier"
        ? takeoffInputId("diameterInches")
        : takeoffInputId("pierColumnWidthInches");
    }

    if (field === "diameterInches" && kind === "pier") {
      return takeoffInputId("pierColumnHeightFeet");
    }

    if (field === "pierColumnWidthInches") {
      return takeoffInputId("pierColumnDepthInches");
    }

    if (field === "pierColumnDepthInches") {
      return takeoffInputId("pierColumnHeightFeet");
    }

    if (field === "pierColumnHeightFeet") {
      return takeoffInputId("rebarTons");
    }

    if (field === "sidewalkLengthFeet") {
      return takeoffInputId("sidewalkWidthFeet");
    }

    if (field === "sidewalkWidthFeet") {
      return takeoffInputId("sidewalkThicknessInches");
    }

    if (field === "sidewalkThicknessInches") {
      return takeoffInputId("rebarTons");
    }

    if (field === "equipmentPadLengthFeet") {
      return takeoffInputId("equipmentPadWidthFeet");
    }

    if (field === "equipmentPadWidthFeet") {
      return takeoffInputId("equipmentPadThicknessInches");
    }

    if (field === "equipmentPadThicknessInches") {
      return takeoffInputId("rebarTons");
    }

    if (field === "rebarTons") {
      return takeoffInputId("pourCount");
    }

    return undefined;
  }

  function handleTakeoffEnter(field: string) {
    const nextFieldId = nextFieldFor(field);

    if (nextFieldId) {
      focusTakeoffInput(nextFieldId);
      return;
    }

    focusNextAssembly();
  }

  function flashConcreteAutoField() {
    if (concreteMode !== "auto") {
      return;
    }

    setCyFieldHighlighted(true);
    globalThis.setTimeout(() => setCyFieldHighlighted(false), 650);
  }

  function syncAutoConcreteQuantity(updatedAssembly: Assembly) {
    const updatedCalculator = cloneQuantityCalculator(
      updatedAssembly.quantityCalculator,
    );
    const nextQuantityInputs = { ...updatedAssembly.quantityInputs };

    if (updatedCalculator.modes.squareFeet === "auto") {
      const updatedSquareFeetResult = calculateQuantityCalculatorResults(
        updatedAssembly,
      ).find((result) => result.key === "squareFeet");

      if (updatedSquareFeetResult) {
        nextQuantityInputs.squareFeet = resultValue(
          updatedCalculator,
          updatedSquareFeetResult,
        );
      }
    }

    if (updatedCalculator.modes.concreteCy === "auto") {
      const updatedConcreteResult = calculateQuantityCalculatorResults({
        ...updatedAssembly,
        quantityInputs: nextQuantityInputs,
      }).find((result) => result.key === "concreteCy");

      if (updatedConcreteResult) {
        nextQuantityInputs.concreteCy = resultValue(
          updatedCalculator,
          updatedConcreteResult,
        );
      }
    }

    return {
      ...updatedAssembly,
      quantityInputs: nextQuantityInputs,
    };
  }

  function updateCalculatorInput<K extends keyof QuantityCalculatorInputs>(
    field: K,
    value: QuantityCalculatorInputs[K],
  ) {
    updateAssembly(assembly.id, (current) => {
      const currentCalculator = cloneQuantityCalculator(current.quantityCalculator);

      const updatedAssembly = {
        ...current,
        quantityCalculator: {
          ...currentCalculator,
          inputs: {
            ...currentCalculator.inputs,
            [field]: value,
          },
        },
      };

      return syncAutoConcreteQuantity(updatedAssembly);
    });

    if (
      [
        "footingWidthInches",
        "footingDepthInches",
        "slabThicknessInches",
        "wallHeightFeet",
        "wallThicknessInches",
        "pierColumnCount",
        "diameterInches",
        "pierColumnWidthInches",
        "pierColumnDepthInches",
        "pierColumnHeightFeet",
        "stairOverallRiseFeet",
        "stairOverallRunFeet",
        "stairTreadWidthFeet",
        "stairRiserHeightInches",
        "sidewalkWidthFeet",
        "sidewalkLengthFeet",
        "sidewalkThicknessInches",
        "equipmentPadLengthFeet",
        "equipmentPadWidthFeet",
        "equipmentPadThicknessInches",
      ].includes(field)
    ) {
      flashConcreteAutoField();
    }
  }

  function updateTakeoffQuantityInput(field: QuantityField, value: string) {
    const nextValue = numberValue(value);

    updateAssembly(assembly.id, (current) => {
      const updatedAssembly = {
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
      };

      return syncAutoConcreteQuantity(updatedAssembly);
    });

    if (field === "linearFeet") {
      flashConcreteAutoField();
    }
  }

  function updateConcreteMode(mode: QuantityCalcMode) {
    updateAssembly(assembly.id, (current) => {
      const currentCalculator = cloneQuantityCalculator(current.quantityCalculator);
      const updatedAssembly = {
        ...current,
        quantityCalculator: {
          ...currentCalculator,
          modes: {
            ...currentCalculator.modes,
            concreteCy: mode,
          },
          overrides: {
            ...currentCalculator.overrides,
            concreteCy: current.quantityInputs.concreteCy,
          },
        },
      };

      return syncAutoConcreteQuantity(updatedAssembly);
    });
  }

  function updateSquareFeetMode(mode: QuantityCalcMode) {
    updateAssembly(assembly.id, (current) => {
      const currentCalculator = cloneQuantityCalculator(current.quantityCalculator);
      const updatedAssembly = {
        ...current,
        quantityCalculator: {
          ...currentCalculator,
          modes: {
            ...currentCalculator.modes,
            squareFeet: mode,
          },
          overrides: {
            ...currentCalculator.overrides,
            squareFeet: current.quantityInputs.squareFeet,
          },
        },
      };

      return syncAutoConcreteQuantity(updatedAssembly);
    });
  }

  function updateManualConcrete(value: string) {
    const nextValue = numberValue(value);

    updateAssembly(assembly.id, (current) => {
      const currentCalculator = cloneQuantityCalculator(current.quantityCalculator);

      return {
        ...current,
        quantityInputs: {
          ...current.quantityInputs,
          concreteCy: nextValue,
        },
        quantityCalculator: {
          ...currentCalculator,
          modes: {
            ...currentCalculator.modes,
            concreteCy: "manual",
          },
          overrides: {
            ...currentCalculator.overrides,
            concreteCy: nextValue,
          },
        },
      };
    });
  }

  function squareFeetModeControl(autoLabel: string) {
    return (
      <div className="rounded-md border border-concrete-100 bg-white p-3">
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="text-sm font-medium text-concrete-900">
            Area SF source
          </span>
          <div className="inline-flex rounded-md border border-concrete-100 bg-concrete-50 p-1 text-xs font-semibold">
            {(["auto", "manual"] as QuantityCalcMode[]).map((mode) => (
              <button
                key={mode}
                className={`rounded px-2 py-1 ${
                  squareFeetMode === mode
                    ? "bg-durata-green text-white"
                    : "text-concrete-600 hover:bg-white"
                }`}
                type="button"
                onClick={() => updateSquareFeetMode(mode)}
              >
                {mode === "auto" ? autoLabel : "Manual SF"}
              </button>
            ))}
          </div>
        </div>
        {squareFeetMode === "manual" ? (
          quantityInput("squareFeet", "Manual SF override")
        ) : (
          <NumberInput
            label="Calculated SF"
            value={assembly.quantityInputs.squareFeet}
            readOnly
            onChange={() => undefined}
          />
        )}
      </div>
    );
  }

  function quantityInput(field: QuantityField, label = quantityFieldLabels[field]) {
    const isPrimaryRequired =
      (field === "linearFeet" && (kind === "footing" || kind === "wall")) ||
      (field === "squareFeet" &&
        (kind === "slab" || kind === "metalDeck" || kind === "elevatedForms"));
    const hasSuggestion =
      field === "rebarTons" &&
      Boolean(
        suggestionSet?.suggestions.some(
          (suggestion) => suggestion.label === "Suggested rebar",
        ),
      );

    return (
      <NumberInput
        key={field}
        label={label}
        inputId={
          field === "linearFeet" || field === "squareFeet"
            ? takeoffInputId("primary")
            : takeoffInputId(field)
        }
        imported={isImportedQuantityLocked(field)}
        readOnly={isImportedQuantityLocked(field)}
        required={isPrimaryRequired}
        missing={isPrimaryRequired && assembly.quantityInputs[field] <= 0}
        suggested={hasSuggestion}
        value={assembly.quantityInputs[field]}
        onEnterKey={() => handleTakeoffEnter(field)}
        onChange={(value) => updateTakeoffQuantityInput(field, value)}
      />
    );
  }

  function concreteCyInput() {
    const isLocked = isImportedQuantityLocked("concreteCy");
    const isAuto = concreteMode === "auto";

    return (
      <div
        className={`space-y-2 rounded-md border p-3 transition-colors ${
          cyFieldHighlighted
            ? "border-durata-green bg-durata-green/10"
            : "border-concrete-100 bg-white"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-medium text-concrete-900">
            Concrete Volume (CY)
          </span>
          <span
            className={`rounded-full px-2 py-1 text-xs font-semibold ${
              isAuto
                ? "bg-durata-green text-white"
                : "bg-concrete-200 text-concrete-700"
            }`}
          >
            {isAuto ? "AUTO" : "MANUAL"}
          </span>
          <div className="inline-flex rounded-md border border-concrete-100 bg-concrete-50 p-1 text-xs font-semibold">
            {(["auto", "manual"] as QuantityCalcMode[]).map((mode) => (
              <button
                key={mode}
                className={`rounded px-2 py-1 ${
                  concreteMode === mode
                    ? "bg-durata-green text-white"
                    : "text-concrete-600 hover:bg-white"
                }`}
                type="button"
                onClick={() => updateConcreteMode(mode)}
              >
                {mode === "auto" ? "Auto" : "Manual override"}
              </button>
            ))}
          </div>
        </div>
        <NumberInput
          label="Concrete Volume (CY)"
          inputId={takeoffInputId("concreteCy")}
          value={concreteDisplayValue}
          disabled={isAuto}
          imported={isLocked}
          readOnly={isLocked}
          onEnterKey={() => handleTakeoffEnter("concreteCy")}
          onChange={updateManualConcrete}
        />
        {isAuto && quickTakeoffMode ? (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <p className="font-semibold text-durata-green">
              Concrete Volume: {concreteDisplayValue.toFixed(2)} CY (Base:{" "}
              {concreteBaseValue.toFixed(2)} | Waste: {concreteWastePercent}%)
            </p>
            <ConfidenceBadge confidence={concreteConfidence(assembly)} />
          </div>
        ) : null}
        {isAuto && !quickTakeoffMode ? (
          <div className="space-y-1 text-sm">
            <p className="font-medium text-concrete-600">
              Base CY: {concreteBaseValue.toFixed(2)}
            </p>
            <p className="font-medium text-concrete-600">
              Concrete waste: {concreteWastePercent}%
            </p>
            <p className="font-semibold text-durata-green">
              Final CY used for pricing: {concreteDisplayValue.toFixed(2)}
            </p>
            <ConfidenceBadge confidence={concreteConfidence(assembly)} />
          </div>
        ) : null}
        {isAuto && kind === "footing" && !quickTakeoffMode ? (
          <p className="text-xs font-medium text-concrete-500">
            Length LF x Width in x Depth in / 144 / 27 ={" "}
            {concreteBaseValue.toFixed(2)} Base CY
          </p>
        ) : null}
        {concreteGeometryMissing ? (
          <p className="text-xs font-semibold text-amber-700">
            Enter the required geometry inputs to calculate volume
          </p>
        ) : null}
        {!quickTakeoffMode ? (
        <p className="text-xs font-medium text-concrete-500">
          Base CY is calculated from geometry. Final CY includes waste and is
          used for pricing.
        </p>
        ) : null}
      </div>
    );
  }

  function applySelectedSuggestions(selectedSuggestions: AssemblySuggestion[]) {
    if (selectedSuggestions.length === 0) {
      return;
    }

    updateAssembly(assembly.id, (current) => {
      let nextAssembly = current;
      const nextCalculator = cloneQuantityCalculator(
        nextAssembly.quantityCalculator,
      );

      selectedSuggestions.forEach((suggestion) => {
        const normalizedLabel = suggestion.label.toLowerCase();

        if (normalizedLabel.includes("rebar")) {
          nextAssembly = {
            ...nextAssembly,
            quantityInputs: {
              ...nextAssembly.quantityInputs,
              rebarTons: suggestion.value,
            },
          };
        }

        if (normalizedLabel.includes("formwork")) {
          nextAssembly = {
            ...nextAssembly,
            quantityCalculator: {
              ...nextCalculator,
              modes: {
                ...nextCalculator.modes,
                formworkSf: "manual",
              },
              overrides: {
                ...nextCalculator.overrides,
                formworkSf: suggestion.value,
              },
            },
          };
        }

        if (normalizedLabel.includes("vapor barrier")) {
          nextAssembly = {
            ...nextAssembly,
            accessoryInputs: {
              ...nextAssembly.accessoryInputs,
              vaporBarrierSf: suggestion.value,
            },
          };
        }

        if (normalizedLabel.includes("sawcut")) {
          nextAssembly = {
            ...nextAssembly,
            accessoryInputs: {
              ...nextAssembly.accessoryInputs,
              sawcutLf: suggestion.value,
            },
          };
        }
      });

      return nextAssembly;
    });
  }

  const suggestionActionRows = suggestionSet
    ? [
        { label: "Rebar", match: "rebar" },
        { label: "Formwork", match: "formwork" },
        { label: "Vapor barrier", match: "vapor barrier" },
        { label: "Sawcut", match: "sawcut" },
      ].map((action) => ({
        ...action,
        suggestion: suggestionSet.suggestions.find((item) =>
          item.label.toLowerCase().includes(action.match),
        ),
      }))
    : [];
  const selectedSuggestions = suggestionActionRows
    .filter(
      (action) =>
        action.suggestion &&
        selectedSuggestionActions[action.label] !== false,
    )
    .map((action) => action.suggestion as AssemblySuggestion);

  const suggestionPanel = suggestionSet && suggestionSet.suggestions.length > 0 ? (
    <div className="rounded-md border border-concrete-100 bg-white p-4 sm:col-span-2">
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div>
          <p className="text-sm font-semibold text-concrete-900">
            Suggested Actions
          </p>
          <p className="mt-1 text-xs font-medium text-concrete-500">
            Suggestions based on typical construction practices. Verify against
            drawings.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            className="rounded-md bg-durata-green px-3 py-2 text-xs font-semibold text-white hover:bg-concrete-900"
            type="button"
            onClick={() =>
              updateAssembly(assembly.id, (current) =>
                suggestionSet.apply(current),
              )
            }
          >
            Apply All
          </button>
          <button
            className="rounded-md border border-durata-green px-3 py-2 text-xs font-semibold text-durata-green hover:bg-durata-green/5 disabled:cursor-not-allowed disabled:border-concrete-200 disabled:text-concrete-400"
            disabled={selectedSuggestions.length === 0}
            type="button"
            onClick={() => applySelectedSuggestions(selectedSuggestions)}
          >
            Apply Selected
          </button>
        </div>
      </div>
      <div className="mt-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-concrete-500">
          Suggested:
        </p>
        <ul className="mt-2 grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
          {suggestionActionRows.map(({ label, suggestion }) => {
            const selected = selectedSuggestionActions[label] !== false;
            return (
              <li
                key={label}
                className={`rounded-md border px-3 py-2 ${
                  suggestion
                    ? "border-durata-green/20 bg-durata-green/5 text-durata-green"
                    : "border-amber-200 bg-amber-50 text-amber-800"
                }`}
              >
                <label className="flex items-start gap-2">
                  <input
                    checked={selected}
                    className="mt-1 h-4 w-4 accent-durata-green"
                    disabled={!suggestion}
                    type="checkbox"
                    onChange={(event) =>
                      setSelectedSuggestionActions((current) => ({
                        ...current,
                        [label]: event.target.checked,
                      }))
                    }
                  />
                  <span>
                    <span className="font-semibold">{label}: </span>
                {suggestion ? (
                  <>
                    <span className="font-bold">
                      {suggestion.displayValue ??
                        `${suggestion.value.toLocaleString()} ${suggestion.unit}`}
                    </span>
                    <span className="ml-1 text-xs font-semibold">
                      ({suggestion.confidence} confidence)
                    </span>
                  </>
                ) : (
                  <span className="font-bold">Missing</span>
                )}
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      </div>
      <details className="mt-3 rounded-md border border-concrete-100 bg-white p-3">
        <summary className="cursor-pointer text-xs font-semibold uppercase tracking-wide text-concrete-600">
          Review Details
        </summary>
        <div className="mt-3 grid gap-2 md:grid-cols-3">
          {suggestionSet.suggestions.map((suggestion) => (
            <div
              key={suggestion.label}
              className="rounded-md border border-concrete-100 bg-white p-3"
            >
              <p className="text-xs font-semibold uppercase tracking-wide text-durata-green">
                {suggestion.label}
              </p>
              <p className="mt-1 text-lg font-semibold text-concrete-900">
                {suggestion.value.toLocaleString()} {suggestion.unit}
              </p>
              <p className="mt-1">
                <ConfidenceBadge confidence={suggestion.confidence} />
              </p>
              <p className="mt-1 text-xs text-concrete-500">
                {suggestion.description}
              </p>
            </div>
          ))}
        </div>
      </details>
    </div>
  ) : null;

  const formworkDecisionPanel =
    showSuggestions && formworkDecisionRequired ? (
      <div
        className={`rounded-md border p-4 sm:col-span-2 ${
          formworkMethod
            ? "border-durata-green/30 bg-durata-green/5"
            : "border-amber-200 bg-amber-50"
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-2.5">
          <div>
            <p className="text-sm font-semibold text-concrete-900">
              Formwork Method
            </p>
            <p className="mt-1 text-xs font-medium text-concrete-600">
              Required for formed footings, columns, and concrete piers before
              pricing.
            </p>
          </div>
          {!formworkMethod ? (
            <span className="rounded-full bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-800">
              Required before pricing
            </span>
          ) : null}
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-3">
          {(Object.keys(formworkMethodLabels) as FormworkMethod[]).map(
            (method) => (
              <label
                key={method}
                className={`flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm font-semibold ${
                  formworkMethod === method
                    ? "border-durata-green bg-white text-durata-green"
                    : "border-concrete-100 bg-white text-concrete-700 hover:border-durata-green/40"
                }`}
              >
                <input
                  checked={formworkMethod === method}
                  className="h-4 w-4 accent-durata-green"
                  name={`formwork-method-${assembly.id}`}
                  type="radio"
                  onChange={() =>
                    updateAssembly(assembly.id, (current) =>
                      withFormedFootingAccessoryDefaults(
                        {
                          ...current,
                          formworkMethod: method,
                        } as Assembly,
                        rates,
                        method,
                      ),
                    )
                  }
                />
                {formworkMethodLabels[method]}
              </label>
            ),
          )}
        </div>
        {!formworkMethod ? (
          <p className="mt-3 text-sm font-semibold text-amber-800">
            Formwork method not defined
          </p>
        ) : null}
        {kind === "footing" ? (
          <div className="mt-3 rounded-md border border-concrete-100 bg-white p-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-concrete-500">
                  Side formwork SF
                </p>
                <p className="mt-1 text-xl font-bold text-concrete-900">
                  {formworkSf.toLocaleString(undefined, {
                    maximumFractionDigits: 2,
                  })}{" "}
                  SF
                </p>
              </div>
              <span className="rounded-full bg-concrete-100 px-2 py-1 text-xs font-semibold text-concrete-700">
                Normal footing run only
              </span>
            </div>
            <p className="mt-2 text-xs font-medium text-concrete-600">
              {footingSideFormworkFormulaText(assembly)}
            </p>
            <p className="mt-1 text-xs font-medium text-concrete-500">
              Footing step formwork is calculated separately in Footing Steps.
            </p>
          </div>
        ) : null}
      </div>
    ) : null;

  return (
    <InputPanel title="Primary Takeoff Inputs" columns="wide">
      {showSuggestions ? suggestionPanel : null}
      {formworkDecisionPanel}

      {!suggestionsOnly ? (
      <>
      {kind === "footing" ? (
        <>
          {quantityInput("linearFeet", "Length LF")}
          <NumberInput
            label="Width inches"
            inputId={takeoffInputId("footingWidthInches")}
            value={inputs.footingWidthInches}
            onEnterKey={() => handleTakeoffEnter("footingWidthInches")}
            onChange={(value) =>
              updateCalculatorInput("footingWidthInches", numberValue(value))
            }
          />
          <NumberInput
            label="Depth inches"
            inputId={takeoffInputId("footingDepthInches")}
            value={inputs.footingDepthInches}
            onEnterKey={() => handleTakeoffEnter("footingDepthInches")}
            onChange={(value) =>
              updateCalculatorInput("footingDepthInches", numberValue(value))
            }
          />
          {concreteCyInput()}
          {quantityInput("rebarTons", "Manual rebar tons override")}
        </>
      ) : null}

      {kind === "slab" || kind === "metalDeck" || kind === "elevatedForms" ? (
        <>
          {quantityInput(
            "squareFeet",
            kind === "metalDeck"
              ? "Metal deck slab SF"
              : kind === "elevatedForms"
                ? "Elevated slab-on-forms SF"
                : "Slab SF",
          )}
          <NumberInput
            label="Thickness inches"
            inputId={takeoffInputId("slabThicknessInches")}
            value={inputs.slabThicknessInches}
            onEnterKey={() => handleTakeoffEnter("slabThicknessInches")}
            onChange={(value) =>
              updateCalculatorInput("slabThicknessInches", numberValue(value))
            }
          />
          {concreteCyInput()}
          {!quickTakeoffMode ? (
          <NumberInput
            label="Sawcut LF"
            value={assembly.accessoryInputs.sawcutLf}
            onChange={(value) =>
              updateAssembly(assembly.id, (current) => ({
                ...current,
                accessoryInputs: {
                  ...current.accessoryInputs,
                  sawcutLf: numberValue(value),
                },
              }))
            }
          />
          ) : null}
          {!quickTakeoffMode ? (
          <NumberInput
            label="Expansion joint LF"
            value={inputs.expansionJointLf}
            onChange={(value) =>
              updateCalculatorInput("expansionJointLf", numberValue(value))
            }
          />
          ) : null}
          {!quickTakeoffMode ? (
          <NumberInput
            label="Vapor barrier SF"
            value={assembly.accessoryInputs.vaporBarrierSf}
            onChange={(value) =>
              updateAssembly(assembly.id, (current) => ({
                ...current,
                accessoryInputs: {
                  ...current.accessoryInputs,
                  vaporBarrierSf: numberValue(value),
                },
              }))
            }
          />
          ) : null}
          {quantityInput("rebarTons", "Manual rebar tons override")}
          {!quickTakeoffMode ? (
          <CalculatorSelect
            label="WWF / rebar option"
            value={inputs.slabReinforcementOption}
            options={["none", "wwf", "rebar"]}
            onChange={(value) =>
              updateCalculatorInput(
                "slabReinforcementOption",
                value as SlabReinforcementOption,
              )
            }
          />
          ) : null}
        </>
      ) : null}

      {kind === "wall" ? (
        <>
          {quantityInput("linearFeet", "Wall LF")}
          <NumberInput
            label="Height FT"
            inputId={takeoffInputId("wallHeightFeet")}
            value={inputs.wallHeightFeet}
            onEnterKey={() => handleTakeoffEnter("wallHeightFeet")}
            onChange={(value) =>
              updateCalculatorInput("wallHeightFeet", numberValue(value))
            }
          />
          <NumberInput
            label="Thickness inches"
            inputId={takeoffInputId("wallThicknessInches")}
            value={inputs.wallThicknessInches}
            onEnterKey={() => handleTakeoffEnter("wallThicknessInches")}
            onChange={(value) =>
              updateCalculatorInput("wallThicknessInches", numberValue(value))
            }
          />
          {concreteCyInput()}
          {!quickTakeoffMode ? (
          <NumberInput
            label="Formwork SF"
            value={formworkSf}
            readOnly
            onChange={() => undefined}
          />
          ) : null}
          {quantityInput("rebarTons", "Manual rebar tons override")}
          {!quickTakeoffMode ? (
          <NumberInput
            label="Waterstop LF"
            value={assembly.accessoryInputs.waterstopLf}
            onChange={(value) =>
              updateAssembly(assembly.id, (current) => ({
                ...current,
                accessoryInputs: {
                  ...current.accessoryInputs,
                  waterstopLf: numberValue(value),
                },
              }))
            }
          />
          ) : null}
        </>
      ) : null}

      {kind === "column" ? (
        <>
          <NumberInput
            label="Count"
            inputId={takeoffInputId("pierColumnCount")}
            value={inputs.pierColumnCount}
            onEnterKey={() => handleTakeoffEnter("pierColumnCount")}
            onChange={(value) =>
              updateCalculatorInput("pierColumnCount", numberValue(value))
            }
          />
          <NumberInput
            label="Width inches"
            inputId={takeoffInputId("pierColumnWidthInches")}
            value={inputs.pierColumnWidthInches}
            onEnterKey={() => handleTakeoffEnter("pierColumnWidthInches")}
            onChange={(value) =>
              updateCalculatorInput("pierColumnWidthInches", numberValue(value))
            }
          />
          <NumberInput
            label="Length inches"
            inputId={takeoffInputId("pierColumnDepthInches")}
            value={inputs.pierColumnDepthInches}
            onEnterKey={() => handleTakeoffEnter("pierColumnDepthInches")}
            onChange={(value) =>
              updateCalculatorInput("pierColumnDepthInches", numberValue(value))
            }
          />
          <NumberInput
            label="Height FT"
            inputId={takeoffInputId("pierColumnHeightFeet")}
            value={inputs.pierColumnHeightFeet}
            onEnterKey={() => handleTakeoffEnter("pierColumnHeightFeet")}
            onChange={(value) =>
              updateCalculatorInput("pierColumnHeightFeet", numberValue(value))
            }
          />
          {concreteCyInput()}
          {quantityInput("rebarTons", "Manual rebar tons override")}
        </>
      ) : null}

      {kind === "pier" ? (
        <>
          <NumberInput
            label="Pier quantity"
            inputId={takeoffInputId("pierColumnCount")}
            value={inputs.pierColumnCount}
            onEnterKey={() => handleTakeoffEnter("pierColumnCount")}
            onChange={(value) =>
              updateCalculatorInput("pierColumnCount", numberValue(value))
            }
          />
          <NumberInput
            label="Diameter inches"
            inputId={takeoffInputId("diameterInches")}
            value={inputs.diameterInches}
            onEnterKey={() => handleTakeoffEnter("diameterInches")}
            onChange={(value) =>
              updateCalculatorInput("diameterInches", numberValue(value))
            }
          />
          {!quickTakeoffMode ? (
            <>
              <NumberInput
                label="Width inches (if rectangular)"
                inputId={takeoffInputId("pierColumnWidthInches")}
                value={inputs.pierColumnWidthInches}
                onEnterKey={() => handleTakeoffEnter("pierColumnWidthInches")}
                onChange={(value) =>
                  updateCalculatorInput("pierColumnWidthInches", numberValue(value))
                }
              />
              <NumberInput
                label="Length inches (if rectangular)"
                inputId={takeoffInputId("pierColumnDepthInches")}
                value={inputs.pierColumnDepthInches}
                onEnterKey={() => handleTakeoffEnter("pierColumnDepthInches")}
                onChange={(value) =>
                  updateCalculatorInput("pierColumnDepthInches", numberValue(value))
                }
              />
            </>
          ) : null}
          <NumberInput
            label="Depth / height FT"
            inputId={takeoffInputId("pierColumnHeightFeet")}
            value={inputs.pierColumnHeightFeet}
            onEnterKey={() => handleTakeoffEnter("pierColumnHeightFeet")}
            onChange={(value) =>
              updateCalculatorInput("pierColumnHeightFeet", numberValue(value))
            }
          />
          {concreteCyInput()}
          {quantityInput("rebarTons", "Manual rebar tons override")}
        </>
      ) : null}

      {kind === "stair" ? (
        <>
          <NumberInput
            label="Overall rise FT"
            inputId={takeoffInputId("stairOverallRiseFeet")}
            value={inputs.stairOverallRiseFeet}
            onEnterKey={() => handleTakeoffEnter("stairOverallRiseFeet")}
            onChange={(value) =>
              updateCalculatorInput("stairOverallRiseFeet", numberValue(value))
            }
          />
          <NumberInput
            label="Overall run FT"
            inputId={takeoffInputId("stairOverallRunFeet")}
            value={inputs.stairOverallRunFeet}
            onEnterKey={() => handleTakeoffEnter("stairOverallRunFeet")}
            onChange={(value) =>
              updateCalculatorInput("stairOverallRunFeet", numberValue(value))
            }
          />
          <NumberInput
            label="Tread width FT"
            inputId={takeoffInputId("stairTreadWidthFeet")}
            value={inputs.stairTreadWidthFeet}
            onEnterKey={() => handleTakeoffEnter("stairTreadWidthFeet")}
            onChange={(value) =>
              updateCalculatorInput("stairTreadWidthFeet", numberValue(value))
            }
          />
          <NumberInput
            label="Riser height inches"
            inputId={takeoffInputId("stairRiserHeightInches")}
            value={inputs.stairRiserHeightInches}
            onEnterKey={() => handleTakeoffEnter("stairRiserHeightInches")}
            onChange={(value) =>
              updateCalculatorInput("stairRiserHeightInches", numberValue(value))
            }
          />
          {concreteCyInput()}
          {quantityInput("rebarTons", "Manual rebar tons override")}
        </>
      ) : null}

      {kind === "sidewalk" ? (
        <>
          <NumberInput
            label="Length FT"
            inputId={takeoffInputId("sidewalkLengthFeet")}
            value={inputs.sidewalkLengthFeet}
            onEnterKey={() => handleTakeoffEnter("sidewalkLengthFeet")}
            onChange={(value) =>
              updateCalculatorInput("sidewalkLengthFeet", numberValue(value))
            }
          />
          <NumberInput
            label="Width FT"
            inputId={takeoffInputId("sidewalkWidthFeet")}
            value={inputs.sidewalkWidthFeet}
            onEnterKey={() => handleTakeoffEnter("sidewalkWidthFeet")}
            onChange={(value) =>
              updateCalculatorInput("sidewalkWidthFeet", numberValue(value))
            }
          />
          <NumberInput
            label="Thickness inches"
            inputId={takeoffInputId("sidewalkThicknessInches")}
            value={inputs.sidewalkThicknessInches}
            onEnterKey={() => handleTakeoffEnter("sidewalkThicknessInches")}
            onChange={(value) =>
              updateCalculatorInput("sidewalkThicknessInches", numberValue(value))
            }
          />
          {squareFeetModeControl("Auto SF")}
          {concreteCyInput()}
          {quantityInput("rebarTons", "Manual rebar tons override")}
        </>
      ) : null}

      {kind === "pad" ? (
        <>
          <NumberInput
            label="Length FT"
            inputId={takeoffInputId("equipmentPadLengthFeet")}
            value={inputs.equipmentPadLengthFeet}
            onEnterKey={() => handleTakeoffEnter("equipmentPadLengthFeet")}
            onChange={(value) =>
              updateCalculatorInput("equipmentPadLengthFeet", numberValue(value))
            }
          />
          <NumberInput
            label="Width FT"
            inputId={takeoffInputId("equipmentPadWidthFeet")}
            value={inputs.equipmentPadWidthFeet}
            onEnterKey={() => handleTakeoffEnter("equipmentPadWidthFeet")}
            onChange={(value) =>
              updateCalculatorInput("equipmentPadWidthFeet", numberValue(value))
            }
          />
          <NumberInput
            label="Thickness inches"
            inputId={takeoffInputId("equipmentPadThicknessInches")}
            value={inputs.equipmentPadThicknessInches}
            onEnterKey={() => handleTakeoffEnter("equipmentPadThicknessInches")}
            onChange={(value) =>
              updateCalculatorInput("equipmentPadThicknessInches", numberValue(value))
            }
          />
          {squareFeetModeControl("Auto SF")}
          {concreteCyInput()}
          {quantityInput("rebarTons", "Manual rebar tons override")}
        </>
      ) : null}

      {kind !== "footing" && kind !== "slab" && kind !== "metalDeck" && kind !== "elevatedForms" && kind !== "wall" && kind !== "column" && kind !== "pier" && kind !== "stair" && kind !== "sidewalk" && kind !== "pad"
        ? assembly.typicalQuantityFields.map((field) => quantityInput(field))
        : null}

      <NumberInput
        label="Number of pours"
        inputId={takeoffInputId("pourCount")}
        value={assembly.pourCount}
        onEnterKey={focusNextAssembly}
        onChange={(value) =>
          updateAssembly(assembly.id, (current) => ({
            ...current,
            pourCount: numberValue(value),
          }))
        }
      />
      </>
      ) : null}
    </InputPanel>
  );
}

function CalculationAuditPanel({ assembly }: { assembly: Assembly }) {
  const rows = getCalculationAuditRows(assembly);
  const benchmarks = getAssemblyBenchmarks(assembly);
  const aiReviewObject = createAssemblyAiReviewObject(assembly);
  const formulaExamples = buildFormulaAuditExamples();
  const warningCount = rows.reduce(
    (total, row) => total + row.warnings.length,
    0,
  );
  const formulaCheckFailed = formulaExamples.some((example) => !example.passed);

  return (
    <section className="rounded-lg border border-concrete-100 bg-white p-3">
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div>
          <h3 className="text-base font-semibold text-concrete-900">
            Calculation Audit
          </h3>
          <p className="mt-1 text-sm text-concrete-500">
            Review formulas, inputs, waste, final pricing quantities, and
            extended costs. Advisory only.
          </p>
        </div>
        <span
          className={`rounded-full px-3 py-1 text-xs font-semibold ${
            warningCount > 0
              ? "bg-amber-50 text-amber-800"
              : "bg-durata-green/10 text-durata-green"
          }`}
        >
          {warningCount} warnings
        </span>
      </div>
      <div
        className={`mt-4 rounded-md border p-3 text-sm ${
          formulaCheckFailed
            ? "border-red-200 bg-red-50 text-red-800"
            : "border-amber-200 bg-amber-50 text-amber-800"
        }`}
      >
        <p className="font-semibold">
          {formulaCheckFailed ? "Formula check failed." : "Formula checks passed."}
        </p>
        <p className="mt-1">
          Verify all auto-calculated quantities against drawings before bidding.
        </p>
      </div>
      <div className="mt-4 rounded-lg border border-concrete-100 bg-concrete-50 p-3">
        <p className="text-sm font-semibold uppercase tracking-wide text-durata-green">
          Estimator benchmark metrics
        </p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {benchmarks.map((benchmark) => (
            <div
              key={benchmark.id}
              className="rounded-md border border-concrete-100 bg-white p-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-concrete-500">
                  {benchmark.label}
                </p>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                    benchmark.status === "normal"
                      ? "bg-durata-green/10 text-durata-green"
                      : benchmark.status === "not-applicable"
                        ? "bg-concrete-100 text-concrete-500"
                        : "bg-amber-50 text-amber-800"
                  }`}
                >
                  {benchmark.status}
                </span>
              </div>
              <p className="mt-1 text-lg font-semibold text-concrete-900">
                {benchmark.value === null
                  ? "N/A"
                  : `${benchmark.value.toFixed(2)} ${benchmark.unit}`}
              </p>
              <p className="mt-1 text-xs text-concrete-500">
                Typical: {benchmark.low}-{benchmark.high} {benchmark.unit}
              </p>
            </div>
          ))}
        </div>
      </div>
      <div className="mt-4 overflow-hidden rounded-lg border border-concrete-100">
        <table className="w-full border-collapse text-left text-xs [&_td]:break-words [&_th]:break-words">
          <thead className="bg-concrete-50 text-concrete-600">
            <tr>
              <th className="border-b border-concrete-100 px-2.5 py-2">Item</th>
              <th className="border-b border-concrete-100 px-2.5 py-2">Formula</th>
              <th className="border-b border-concrete-100 px-2.5 py-2">Base Qty</th>
              <th className="border-b border-concrete-100 px-2.5 py-2">Waste %</th>
              <th className="border-b border-concrete-100 px-2.5 py-2">Final Qty</th>
              <th className="border-b border-concrete-100 px-2.5 py-2">Unit Price</th>
              <th className="border-b border-concrete-100 px-2.5 py-2">Cost</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={row.label}
                className={row.warnings.length > 0 ? "bg-amber-50/60" : "bg-white"}
              >
                <td className="border-b border-concrete-100 px-2.5 py-2 font-semibold text-concrete-900">
                  {row.label}
                </td>
                <td className="border-b border-concrete-100 px-2.5 py-2 text-concrete-600">
                  {row.formula}
                </td>
                <td className="border-b border-concrete-100 px-2.5 py-2 font-medium text-concrete-900">
                  {row.baseQuantity}
                </td>
                <td className="border-b border-concrete-100 px-2.5 py-2 text-concrete-600">
                  {row.wasteFactor}
                </td>
                <td className="border-b border-concrete-100 px-2.5 py-2 font-semibold text-durata-green">
                  {row.finalQuantity}
                </td>
                <td className="border-b border-concrete-100 px-2.5 py-2 text-concrete-600">
                  {row.unitPrice}
                </td>
                <td className="border-b border-concrete-100 px-2.5 py-2 font-semibold text-concrete-900">
                  {row.extendedCost}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <details className="mt-4 rounded-lg border border-concrete-100 bg-concrete-50 p-3">
        <summary className="cursor-pointer text-sm font-semibold uppercase tracking-wide text-durata-green">
          Formula Audit
        </summary>
        <div className="mt-4 overflow-hidden rounded-lg border border-concrete-100 bg-white">
          <table className="w-full border-collapse text-left text-xs [&_td]:break-words [&_th]:break-words">
            <thead className="bg-concrete-50 text-concrete-600">
              <tr>
                <th className="border-b border-concrete-100 px-2.5 py-2">Check</th>
                <th className="border-b border-concrete-100 px-2.5 py-2">Formula</th>
                <th className="border-b border-concrete-100 px-2.5 py-2">Inputs</th>
                <th className="border-b border-concrete-100 px-2.5 py-2">Base quantity</th>
                <th className="border-b border-concrete-100 px-2.5 py-2">Waste %</th>
                <th className="border-b border-concrete-100 px-2.5 py-2">Final quantity used for pricing</th>
                <th className="border-b border-concrete-100 px-2.5 py-2">Status</th>
              </tr>
            </thead>
            <tbody>
              {formulaExamples.map((example) => (
                <tr
                  key={example.label}
                  className={example.passed ? "bg-white" : "bg-red-50"}
                >
                  <td className="border-b border-concrete-100 px-2.5 py-2 font-semibold text-concrete-900">
                    {example.label}
                  </td>
                  <td className="border-b border-concrete-100 px-2.5 py-2 text-concrete-600">
                    {example.formula}
                  </td>
                  <td className="border-b border-concrete-100 px-2.5 py-2 text-concrete-600">
                    {example.inputs}
                  </td>
                  <td className="border-b border-concrete-100 px-2.5 py-2 font-medium text-concrete-900">
                    {example.baseQuantity.toFixed(2)} {example.unit}
                    <span className="ml-1 text-concrete-500">
                      expected {example.expectedBaseQuantity.toFixed(2)}
                    </span>
                  </td>
                  <td className="border-b border-concrete-100 px-2.5 py-2 text-concrete-600">
                    {example.wastePercent}%
                  </td>
                  <td className="border-b border-concrete-100 px-2.5 py-2 font-semibold text-durata-green">
                    {example.finalQuantity.toFixed(2)} {example.unit}
                    <span className="ml-1 text-concrete-500">
                      expected {example.expectedFinalQuantity.toFixed(2)}
                    </span>
                  </td>
                  <td className="border-b border-concrete-100 px-2.5 py-2">
                    {example.passed ? (
                      <span className="font-semibold text-durata-green">Pass</span>
                    ) : (
                      <span className="font-semibold text-red-700">
                        Formula check failed.
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
      <details className="mt-4 rounded-lg border border-concrete-100 bg-white p-3">
        <summary className="cursor-pointer text-sm font-semibold uppercase tracking-wide text-durata-green">
          AI-ready review JSON
        </summary>
        <pre className="mt-3 max-h-96 overflow-auto rounded-md bg-concrete-900 p-3 text-xs text-white">
          {JSON.stringify(aiReviewObject, null, 2)}
        </pre>
      </details>
    </section>
  );
}

function HardVerificationPanel() {
  const hardCases = buildFormulaAuditExamples().filter((example) =>
    ["Spread footing concrete", "Slab-on-grade concrete", "Wall concrete"].includes(
      example.label,
    ),
  );
  const rows = hardCases.map((example) => {
    const baseDifference = Math.abs(
      example.baseQuantity - example.expectedBaseQuantity,
    );
    const finalDifference = Math.abs(
      example.finalQuantity - example.expectedFinalQuantity,
    );
    const mismatch = baseDifference > 0.1 || finalDifference > 0.1;

    return {
      ...example,
      baseDifference,
      finalDifference,
      mismatch,
    };
  });
  const hasMismatch = rows.some((row) => row.mismatch);

  return (
    <section
      className={`rounded-lg border p-4 shadow-sm ${
        hasMismatch ? "border-red-200 bg-red-50" : "border-durata-green/20 bg-white"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div>
          <p className="text-sm font-semibold uppercase tracking-wide text-durata-green">
            Verification Mode
          </p>
          <h2 className="mt-1 text-xl font-semibold text-concrete-900">
            Hard Quantity Formula Checks
          </h2>
          <p className="mt-1 text-sm text-concrete-600">
            Verification mode ensures formulas are correct before use in real
            estimates.
          </p>
        </div>
        <span
          className={`rounded-full px-3 py-1 text-xs font-semibold ${
            hasMismatch
              ? "bg-red-100 text-red-700"
              : "bg-durata-green/10 text-durata-green"
          }`}
        >
          {hasMismatch ? "Calculation mismatch" : "Calculation verified"}
        </span>
      </div>
      <div className="mt-4 overflow-hidden rounded-lg border border-concrete-100 bg-white">
        <table className="w-full border-collapse text-left text-sm [&_td]:break-words [&_th]:break-words">
          <thead className="bg-concrete-50 text-concrete-600">
            <tr>
              <th className="border-b border-concrete-100 px-2.5 py-2">Case</th>
              <th className="border-b border-concrete-100 px-2.5 py-2">Inputs</th>
              <th className="border-b border-concrete-100 px-2.5 py-2">Base CY actual / expected</th>
              <th className="border-b border-concrete-100 px-2.5 py-2">Final CY actual / expected</th>
              <th className="border-b border-concrete-100 px-2.5 py-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.label} className={row.mismatch ? "bg-red-50" : "bg-white"}>
                <td className="border-b border-concrete-100 px-2.5 py-2 font-semibold text-concrete-900">
                  {row.label}
                </td>
                <td className="border-b border-concrete-100 px-2.5 py-2 text-concrete-600">
                  {row.inputs}
                </td>
                <td className="border-b border-concrete-100 px-2.5 py-2 text-concrete-900">
                  {row.baseQuantity.toFixed(2)} /{" "}
                  {row.expectedBaseQuantity.toFixed(2)}
                </td>
                <td className="border-b border-concrete-100 px-2.5 py-2 text-concrete-900">
                  {row.finalQuantity.toFixed(2)} /{" "}
                  {row.expectedFinalQuantity.toFixed(2)}
                </td>
                <td className="border-b border-concrete-100 px-2.5 py-2">
                  {row.mismatch ? (
                    <span className="font-semibold text-red-700">
                      Calculation mismatch
                    </span>
                  ) : (
                    <span className="font-semibold text-durata-green">
                      Calculation verified
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function QuantityCalculatorPanel({
  assembly,
  showInputFields = true,
  updateAssembly,
}: {
  assembly: Assembly;
  showInputFields?: boolean;
  updateAssembly: (assemblyId: string, updater: (assembly: Assembly) => Assembly) => void;
}) {
  const calculator = cloneQuantityCalculator(assembly.quantityCalculator);
  const inputs = calculator.inputs;
  const kind = assemblyCalculatorKind(assembly);
  const results = calculateQuantityCalculatorResults({
    ...assembly,
    quantityCalculator: calculator,
  });

  function updateCalculatorInput<K extends keyof QuantityCalculatorInputs>(
    field: K,
    value: QuantityCalculatorInputs[K],
  ) {
    updateAssembly(assembly.id, (current) => ({
      ...current,
      quantityCalculator: {
        ...cloneQuantityCalculator(current.quantityCalculator),
        inputs: {
          ...cloneQuantityCalculator(current.quantityCalculator).inputs,
          [field]: value,
        },
      },
    }));
  }

  function updateCalculatorMode(
    key: QuantityCalculatorResultKey,
    mode: QuantityCalcMode,
  ) {
    updateAssembly(assembly.id, (current) => ({
      ...current,
      quantityCalculator: {
        ...cloneQuantityCalculator(current.quantityCalculator),
        modes: {
          ...cloneQuantityCalculator(current.quantityCalculator).modes,
          [key]: mode,
        },
      },
    }));
  }

  function updateCalculatorOverride(
    key: QuantityCalculatorResultKey,
    value: string,
  ) {
    updateAssembly(assembly.id, (current) => ({
      ...current,
      quantityCalculator: {
        ...cloneQuantityCalculator(current.quantityCalculator),
        overrides: {
          ...cloneQuantityCalculator(current.quantityCalculator).overrides,
          [key]: numberValue(value),
        },
      },
    }));
  }

  function updateCalculatorWasteFactor(
    key: QuantityCalculatorResultKey,
    value: string,
  ) {
    updateAssembly(assembly.id, (current) => {
      const currentCalculator = cloneQuantityCalculator(current.quantityCalculator);

      return {
        ...current,
        quantityCalculator: {
          ...currentCalculator,
          wasteFactors: {
            ...currentCalculator.wasteFactors,
            [key]: numberValue(value),
          },
        },
      };
    });
  }

  return (
    <section className="rounded-lg border border-durata-green/20 bg-durata-green/5 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div>
          <h3 className="text-base font-semibold text-concrete-900">
            Calculated Quantities
          </h3>
          <p className="mt-1 text-sm text-concrete-600">
            Final quantities include waste. Verify project-specific conditions.
          </p>
        </div>
        <button
          className="rounded-md bg-durata-green px-4 py-2 text-sm font-semibold text-white hover:bg-durata-green-dark"
          type="button"
          onClick={() =>
            updateAssembly(assembly.id, (current) =>
              applyQuantityCalculatorToAssembly(current),
            )
          }
        >
          Apply calculated quantities
        </button>
      </div>

      {showInputFields ? (
      <div className="mt-4 rounded-md border border-concrete-100 bg-white p-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-concrete-500">
          Assembly calculator inputs
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {kind === "footing" ? (
            <>
              <NumberInput
                label="Footing width inches"
                value={inputs.footingWidthInches}
                onChange={(value) =>
                  updateCalculatorInput("footingWidthInches", numberValue(value))
                }
              />
              <NumberInput
                label="Footing depth inches"
                value={inputs.footingDepthInches}
                onChange={(value) =>
                  updateCalculatorInput("footingDepthInches", numberValue(value))
                }
              />
              <NumberInput
                label="Continuous bars"
                value={inputs.continuousBarCount}
                onChange={(value) =>
                  updateCalculatorInput("continuousBarCount", numberValue(value))
                }
              />
              <CalculatorSelect
                label="Bar size"
                value={inputs.footingBarSize}
                options={["#3", "#4", "#5", "#6", "#7", "#8"]}
                onChange={(value) =>
                  updateCalculatorInput("footingBarSize", value as BarSize)
                }
              />
              <NumberInput
                label="Stirrup/tie spacing inches"
                value={inputs.stirrupTieSpacingInches}
                onChange={(value) =>
                  updateCalculatorInput("stirrupTieSpacingInches", numberValue(value))
                }
              />
            </>
          ) : null}

          {kind === "slab" || kind === "metalDeck" || kind === "elevatedForms" ? (
            <>
              <NumberInput
                label="Slab thickness inches"
                value={inputs.slabThicknessInches}
                onChange={(value) =>
                  updateCalculatorInput("slabThicknessInches", numberValue(value))
                }
              />
              <CalculatorSelect
                label="Reinforcement option"
                value={inputs.slabReinforcementOption}
                options={["none", "wwf", "rebar"]}
                onChange={(value) =>
                  updateCalculatorInput(
                    "slabReinforcementOption",
                    value as SlabReinforcementOption,
                  )
                }
              />
              <NumberInput
                label="Expansion joint LF"
                value={inputs.expansionJointLf}
                onChange={(value) =>
                  updateCalculatorInput("expansionJointLf", numberValue(value))
                }
              />
              <NumberInput
                label="Finishing SF"
                value={inputs.finishingSf}
                onChange={(value) =>
                  updateCalculatorInput("finishingSf", numberValue(value))
                }
              />
              <Checkbox
                label="Pump required"
                checked={inputs.pumpRequired}
                onChange={(checked) => updateCalculatorInput("pumpRequired", checked)}
              />
            </>
          ) : null}

          {kind === "wall" ? (
            <>
              <NumberInput
                label="Wall height FT"
                value={inputs.wallHeightFeet}
                onChange={(value) =>
                  updateCalculatorInput("wallHeightFeet", numberValue(value))
                }
              />
              <NumberInput
                label="Wall thickness inches"
                value={inputs.wallThicknessInches}
                onChange={(value) =>
                  updateCalculatorInput("wallThicknessInches", numberValue(value))
                }
              />
              <NumberInput
                label="Vertical bar spacing inches"
                value={inputs.verticalBarSpacingInches}
                onChange={(value) =>
                  updateCalculatorInput("verticalBarSpacingInches", numberValue(value))
                }
              />
              <NumberInput
                label="Horizontal bar spacing inches"
                value={inputs.horizontalBarSpacingInches}
                onChange={(value) =>
                  updateCalculatorInput("horizontalBarSpacingInches", numberValue(value))
                }
              />
              <NumberInput
                label="Waterstop LF"
                value={inputs.waterstopLf}
                onChange={(value) =>
                  updateCalculatorInput("waterstopLf", numberValue(value))
                }
              />
            </>
          ) : null}

          {kind === "column" ? (
            <>
              <NumberInput
                label="Column count"
                value={inputs.pierColumnCount}
                onChange={(value) =>
                  updateCalculatorInput("pierColumnCount", numberValue(value))
                }
              />
              <NumberInput
                label="Width inches"
                value={inputs.pierColumnWidthInches}
                onChange={(value) =>
                  updateCalculatorInput("pierColumnWidthInches", numberValue(value))
                }
              />
              <NumberInput
                label="Length inches"
                value={inputs.pierColumnDepthInches}
                onChange={(value) =>
                  updateCalculatorInput("pierColumnDepthInches", numberValue(value))
                }
              />
              <NumberInput
                label="Height FT"
                value={inputs.pierColumnHeightFeet}
                onChange={(value) =>
                  updateCalculatorInput("pierColumnHeightFeet", numberValue(value))
                }
              />
              <NumberInput
                label="Vertical bars"
                value={inputs.verticalBarCount}
                onChange={(value) =>
                  updateCalculatorInput("verticalBarCount", numberValue(value))
                }
              />
              <CalculatorSelect
                label="Bar size"
                value={inputs.columnBarSize}
                options={["#3", "#4", "#5", "#6", "#7", "#8"]}
                onChange={(value) =>
                  updateCalculatorInput("columnBarSize", value as BarSize)
                }
              />
              <NumberInput
                label="Tie spacing inches"
                value={inputs.tieSpacingInches}
                onChange={(value) =>
                  updateCalculatorInput("tieSpacingInches", numberValue(value))
                }
              />
            </>
          ) : null}

          {kind === "pier" ? (
            <>
              <NumberInput
                label="Pier quantity"
                value={inputs.pierColumnCount}
                onChange={(value) =>
                  updateCalculatorInput("pierColumnCount", numberValue(value))
                }
              />
              <NumberInput
                label="Diameter inches"
                value={inputs.diameterInches}
                onChange={(value) =>
                  updateCalculatorInput("diameterInches", numberValue(value))
                }
              />
              <NumberInput
                label="Width inches (if rectangular)"
                value={inputs.pierColumnWidthInches}
                onChange={(value) =>
                  updateCalculatorInput("pierColumnWidthInches", numberValue(value))
                }
              />
              <NumberInput
                label="Length inches (if rectangular)"
                value={inputs.pierColumnDepthInches}
                onChange={(value) =>
                  updateCalculatorInput("pierColumnDepthInches", numberValue(value))
                }
              />
              <NumberInput
                label="Depth / height FT"
                value={inputs.pierColumnHeightFeet}
                onChange={(value) =>
                  updateCalculatorInput("pierColumnHeightFeet", numberValue(value))
                }
              />
              <NumberInput
                label="Vertical bars"
                value={inputs.verticalBarCount}
                onChange={(value) =>
                  updateCalculatorInput("verticalBarCount", numberValue(value))
                }
              />
              <CalculatorSelect
                label="Bar size"
                value={inputs.columnBarSize}
                options={["#3", "#4", "#5", "#6", "#7", "#8"]}
                onChange={(value) =>
                  updateCalculatorInput("columnBarSize", value as BarSize)
                }
              />
              <NumberInput
                label="Tie spacing inches"
                value={inputs.tieSpacingInches}
                onChange={(value) =>
                  updateCalculatorInput("tieSpacingInches", numberValue(value))
                }
              />
            </>
          ) : null}

          {kind === "stair" ? (
            <>
              <NumberInput
                label="Overall rise FT"
                value={inputs.stairOverallRiseFeet}
                onChange={(value) =>
                  updateCalculatorInput("stairOverallRiseFeet", numberValue(value))
                }
              />
              <NumberInput
                label="Overall run FT"
                value={inputs.stairOverallRunFeet}
                onChange={(value) =>
                  updateCalculatorInput("stairOverallRunFeet", numberValue(value))
                }
              />
              <NumberInput
                label="Tread width FT"
                value={inputs.stairTreadWidthFeet}
                onChange={(value) =>
                  updateCalculatorInput("stairTreadWidthFeet", numberValue(value))
                }
              />
              <NumberInput
                label="Riser height inches"
                value={inputs.stairRiserHeightInches}
                onChange={(value) =>
                  updateCalculatorInput("stairRiserHeightInches", numberValue(value))
                }
              />
            </>
          ) : null}

          {kind === "sidewalk" ? (
            <>
              <NumberInput
                label="Sidewalk length FT"
                value={inputs.sidewalkLengthFeet}
                onChange={(value) =>
                  updateCalculatorInput("sidewalkLengthFeet", numberValue(value))
                }
              />
              <NumberInput
                label="Sidewalk width FT"
                value={inputs.sidewalkWidthFeet}
                onChange={(value) =>
                  updateCalculatorInput("sidewalkWidthFeet", numberValue(value))
                }
              />
              <NumberInput
                label="Sidewalk thickness inches"
                value={inputs.sidewalkThicknessInches}
                onChange={(value) =>
                  updateCalculatorInput("sidewalkThicknessInches", numberValue(value))
                }
              />
            </>
          ) : null}

          {kind === "pad" ? (
            <>
              <NumberInput
                label="Pad length FT"
                value={inputs.equipmentPadLengthFeet}
                onChange={(value) =>
                  updateCalculatorInput("equipmentPadLengthFeet", numberValue(value))
                }
              />
              <NumberInput
                label="Pad width FT"
                value={inputs.equipmentPadWidthFeet}
                onChange={(value) =>
                  updateCalculatorInput("equipmentPadWidthFeet", numberValue(value))
                }
              />
              <NumberInput
                label="Pad thickness inches"
                value={inputs.equipmentPadThicknessInches}
                onChange={(value) =>
                  updateCalculatorInput("equipmentPadThicknessInches", numberValue(value))
                }
              />
            </>
          ) : null}
        </div>
      </div>
      ) : null}

      <div className="mt-4 overflow-hidden rounded-md border border-concrete-100 bg-white">
        <div className="grid grid-cols-12 gap-2 border-b border-concrete-100 bg-concrete-50 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-concrete-500">
          <span className="col-span-2">Quantity</span>
          <span className="col-span-2">Formula note</span>
          <span className="col-span-1">Base</span>
          <span className="col-span-2">Waste</span>
          <span className="col-span-1">Final</span>
          <span className="col-span-2">Mode</span>
          <span className="col-span-2">Override</span>
        </div>
        {results.map((result) => {
          const mode = calculator.modes[result.key];
          const selectedValue = resultValue(calculator, result);
          const wastePercent = calculatorWasteFactor(assembly, calculator, result.key);

          return (
            <div
              className="grid grid-cols-12 items-center gap-2 border-b border-concrete-100 px-3 py-2 last:border-b-0"
              key={result.key}
            >
              <div className="col-span-2">
                <p className="text-sm font-semibold text-concrete-900">
                  {result.label}
                </p>
                {result.appliesToEstimate ? (
                  <p className="text-xs text-durata-green">Applies to estimate</p>
                ) : (
                  <p className="text-xs text-concrete-500">Reference quantity</p>
                )}
              </div>
              <p className="col-span-2 text-xs text-concrete-600">
                {result.formula}
              </p>
              <p className="col-span-1 text-sm font-semibold text-concrete-900">
                {roundQuantity(result.baseValue)} {result.unit}
              </p>
              <div className="col-span-2">
                <NumberInput
                  label={`${result.label} waste %`}
                  value={wastePercent}
                  onChange={(value) => updateCalculatorWasteFactor(result.key, value)}
                />
                {wastePercent === 0 ? (
                  <p className="mt-1 text-xs font-semibold text-amber-700">
                    No waste carried for this item.
                  </p>
                ) : null}
              </div>
              <p className="col-span-1 text-sm font-semibold text-concrete-900">
                {roundQuantity(result.value)} {result.unit}
              </p>
              <label className="col-span-2">
                <span className="sr-only">{result.label} mode</span>
                <select
                  className="h-10 w-full rounded-md border border-concrete-100 px-2 text-sm font-semibold text-concrete-900 outline-none focus:border-durata-green"
                  value={mode}
                  onChange={(event) =>
                    updateCalculatorMode(
                      result.key,
                      event.target.value as QuantityCalcMode,
                    )
                  }
                >
                  <option value="auto">Auto calculated</option>
                  <option value="manual">Manual override</option>
                </select>
              </label>
              <div className="col-span-2">
                <NumberInput
                  label={`${result.label} override`}
                  value={mode === "manual" ? selectedValue : calculator.overrides[result.key]}
                  disabled={mode !== "manual"}
                  onChange={(value) => updateCalculatorOverride(result.key, value)}
                />
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function CalculatorSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
}) {
  return (
    <label className="min-w-0 max-w-full space-y-2 text-sm font-medium text-concrete-900">
      <span className="block min-w-0 break-words">{label}</span>
      <select
        className="h-11 w-full min-w-0 max-w-full rounded-md border border-concrete-100 px-3 text-sm font-semibold text-concrete-900 outline-none focus:border-durata-green"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </label>
  );
}

function ConcreteAddersFiberPanel({
  assembly,
  rates,
  defaultPricingSourceTag,
  updateAssembly,
}: {
  assembly: Assembly;
  rates: DefaultRateTable;
  defaultPricingSourceTag: PricingSourceTag;
  updateAssembly: (assemblyId: string, updater: (assembly: Assembly) => Assembly) => void;
}) {
  const disabled = assembly.pricingMode === "subcontractedTurnkey";
  const selectedAdditiveTotal = assembly.selectedConcreteAdditives.reduce(
    (total, additive) => total + (rates.concreteAdditivePrices[additive] ?? 0),
    0,
  );
  const selectedFiberCost = assembly.fiberIncluded ? assembly.fiberCostPerCy : 0;

  function toggleAdditive(additive: ConcreteAdditiveKey, checked: boolean) {
    updateAssembly(assembly.id, (current) => ({
      ...current,
      selectedConcreteAdditives: checked
        ? Array.from(new Set([...current.selectedConcreteAdditives, additive]))
        : current.selectedConcreteAdditives.filter((item) => item !== additive),
    }));
  }

  function updateFiberType(fiber: FiberReinforcementKey) {
    updateAssembly(assembly.id, (current) => ({
      ...current,
      selectedFiberType: fiber,
      fiberCostPerCy: rates.fiberReinforcementPrices[fiber],
    }));
  }

  function applyAddersToConcreteUnitCost() {
    updateAssembly(assembly.id, (current) => ({
      ...current,
      unitCosts: {
        ...current.unitCosts,
        concretePerCy:
          current.unitCosts.concretePerCy + selectedAdditiveTotal + selectedFiberCost,
      },
    }));
  }

  return (
    <div className="min-w-0 w-full max-w-full rounded-lg border border-concrete-100 bg-concrete-50 p-3">
      <h3 className="text-sm font-semibold uppercase tracking-wide text-durata-green">
        Concrete Mix Adders / Fiber / Accessories
      </h3>
      <p className="mt-1 text-xs text-concrete-500">
        Template pricing is a starting reference only. Verify against supplier
        quotes and project specifications.
      </p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {concreteAdditiveOptions.map((additive) => (
          <Checkbox
            key={additive}
            label={`${concreteAdditiveLabels[additive]} (${money(
              rates.concreteAdditivePrices[additive],
            )}/CY)`}
            checked={assembly.selectedConcreteAdditives.includes(additive)}
            disabled={disabled}
            onChange={(checked) => toggleAdditive(additive, checked)}
          />
        ))}
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <Checkbox
          label="Fiber included?"
          checked={assembly.fiberIncluded}
          disabled={disabled}
          onChange={(checked) =>
            updateAssembly(assembly.id, (current) => ({
              ...current,
              fiberIncluded: checked,
            }))
          }
        />
        <label className="space-y-2 text-sm font-medium text-concrete-900">
          <span>Fiber type</span>
          <select
            className="h-11 w-full rounded-md border border-concrete-100 px-3 text-sm outline-none focus:border-durata-green disabled:bg-concrete-100"
            disabled={disabled || !assembly.fiberIncluded}
            value={assembly.selectedFiberType}
            onChange={(event) =>
              updateFiberType(event.target.value as FiberReinforcementKey)
            }
          >
            {fiberReinforcementOptions.map((fiber) => (
              <option key={fiber} value={fiber}>
                {fiberReinforcementLabels[fiber]}
              </option>
            ))}
          </select>
        </label>
        <NumberInput
          label="Fiber $/CY"
          value={assembly.fiberCostPerCy}
          sourceTag={costSourceTag(
            assembly.fiberCostPerCy,
            rates.fiberReinforcementPrices[assembly.selectedFiberType],
            defaultPricingSourceTag,
          )}
          disabled={disabled || !assembly.fiberIncluded}
          formatOnBlur
          onChange={(value) =>
            updateAssembly(assembly.id, (current) => ({
              ...current,
              fiberCostPerCy: numberValue(value),
            }))
          }
        />
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          className="rounded-md bg-durata-green px-3 py-2 text-xs font-semibold text-white hover:bg-concrete-900 disabled:cursor-not-allowed disabled:bg-concrete-300"
          disabled={disabled || selectedAdditiveTotal + selectedFiberCost <= 0}
          type="button"
          onClick={applyAddersToConcreteUnitCost}
        >
          Apply {money(selectedAdditiveTotal + selectedFiberCost)}/CY to concrete
          $/CY
        </button>
        <p className="text-xs text-concrete-500">
          Selected adders are advisory until applied or manually included in the
          concrete $/CY override.
        </p>
      </div>
    </div>
  );
}

function AccessoryInputsPanel({
  assembly,
  rates,
  defaultPricingSourceTag,
  updateAssembly,
}: {
  assembly: Assembly;
  rates: DefaultRateTable;
  defaultPricingSourceTag: PricingSourceTag;
  updateAssembly: (assemblyId: string, updater: (assembly: Assembly) => Assembly) => void;
}) {
  const disabled = assembly.pricingMode === "subcontractedTurnkey";
  const [selectedMaterial, setSelectedMaterial] =
    useState<AccessoryMaterialKey>("mesh6x6W14");
  const selectedMaterialPrice = rates.accessoryMaterialPrices[selectedMaterial];
  const selectedMaterialTarget = accessoryMaterialTarget(selectedMaterial);
  const selectedMaterialPerSf = accessoryMaterialPerSf(
    selectedMaterial,
    selectedMaterialPrice,
  );
  const appliedMaterialUnitCost =
    selectedMaterialTarget && selectedMaterialPerSf !== null
      ? selectedMaterialPerSf
      : selectedMaterialTarget
        ? selectedMaterialPrice
        : null;
  const minimumAllowance = minimumAccessoriesAllowance(
    assembly.calculatedTotals.concreteCost,
  );
  const otherAccessoryTotals = calculateAssemblyTotals({
    ...assembly,
    accessoryInputs: {
      ...assembly.accessoryInputs,
      embedsAllowance: 0,
    },
  }).accessoriesCost;
  const showMinimumAccessoriesAllowance =
    assembly.calculatedTotals.concreteCost > 0 ||
    assembly.accessoryInputs.embedsAllowance > 0;
  const canRemoveMinimumAllowance = otherAccessoryTotals > 0;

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

  function applySelectedMaterialToAccessoryCost() {
    if (!selectedMaterialTarget || appliedMaterialUnitCost === null) {
      return;
    }

    updateAssembly(assembly.id, (current) => ({
      ...current,
      unitCosts: {
        ...current.unitCosts,
        accessories: {
          ...current.unitCosts.accessories,
          [selectedMaterialTarget]: appliedMaterialUnitCost,
        },
      },
    }));
  }

  function addSelectedMaterialAsAllowance() {
    updateAssembly(assembly.id, (current) => ({
      ...current,
      accessoryInputs: {
        ...current.accessoryInputs,
        embedsAllowance:
          current.accessoryInputs.embedsAllowance + selectedMaterialPrice,
      },
    }));
  }

  function removeMiscAccessoriesAllowance() {
    updateAssembly(assembly.id, (current) => ({
      ...current,
      accessoryInputs: {
        ...current.accessoryInputs,
        embedsAllowance: 0,
      },
    }));
  }

  return (
    <InputPanel title="Accessories">
      {showMinimumAccessoriesAllowance ? (
        <div className="space-y-3 rounded-md border border-amber-200 bg-amber-50 p-2.5 sm:col-span-2">
          <div>
            <p className="text-sm font-semibold text-amber-900">
              Misc accessories allowance
            </p>
            <p className="mt-1 text-xs font-medium text-amber-800">
              If accessories would be $0, Durata automatically carries 3% of
              concrete material cost ({money(minimumAllowance)}). Override this
              allowance here, or remove it after another accessory cost is carried.
            </p>
          </div>
          <div className="grid min-w-0 gap-3 sm:grid-cols-2 sm:items-end">
            <NumberInput
              label="Misc accessories allowance"
              value={assembly.accessoryInputs.embedsAllowance}
              disabled={disabled}
              formatOnBlur
              onChange={(value) => updateInput("embedsAllowance", value)}
            />
            <button
              className="h-11 rounded-md border border-amber-300 px-3 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:cursor-not-allowed disabled:border-amber-100 disabled:text-amber-300"
              disabled={disabled || !canRemoveMinimumAllowance}
              type="button"
              onClick={removeMiscAccessoriesAllowance}
            >
              Remove allowance
            </button>
          </div>
          {!canRemoveMinimumAllowance ? (
            <p className="text-xs font-medium text-amber-800">
              Add another accessory cost before removing this allowance so the
              assembly does not carry $0 accessories.
            </p>
          ) : null}
        </div>
      ) : null}
      <div className="space-y-3 rounded-md border border-concrete-100 bg-white p-3 sm:col-span-2">
        <div className="flex flex-wrap items-start justify-between gap-2.5">
          <div>
            <p className="text-sm font-semibold text-concrete-900">
              White Cap accessory/material helper
            </p>
            <p className="mt-1 text-xs text-concrete-500">
              White Cap defaults are quote-based and should be verified before bid.
            </p>
          </div>
          <p className="rounded-full bg-concrete-50 px-3 py-1 text-xs font-semibold text-concrete-600">
            {accessoryMaterialGroups[selectedMaterial]}
          </p>
        </div>
        <label className="space-y-2 text-sm font-medium text-concrete-900">
          <span>Material default</span>
          <select
            className="h-11 w-full rounded-md border border-concrete-100 px-3 text-sm font-semibold text-concrete-900 outline-none focus:border-durata-green disabled:bg-concrete-100"
            disabled={disabled}
            value={selectedMaterial}
            onChange={(event) =>
              setSelectedMaterial(event.target.value as AccessoryMaterialKey)
            }
          >
            {accessoryMaterialOptions.map((material) => (
              <option key={material} value={material}>
                {accessoryMaterialLabels[material]} -{" "}
                {money(rates.accessoryMaterialPrices[material])}/
                {accessoryMaterialUnits[material]}
              </option>
            ))}
          </select>
        </label>
        <div className="flex flex-wrap items-center gap-3">
          {selectedMaterialTarget && appliedMaterialUnitCost !== null ? (
            <button
              className="rounded-md bg-durata-green px-3 py-2 text-xs font-semibold text-white hover:bg-concrete-900 disabled:cursor-not-allowed disabled:bg-concrete-300"
              disabled={disabled}
              type="button"
              onClick={applySelectedMaterialToAccessoryCost}
            >
              Apply to {accessoryCostLabels[selectedMaterialTarget]} (
              {money(appliedMaterialUnitCost)})
            </button>
          ) : null}
          <button
            className="rounded-md border border-concrete-100 px-3 py-2 text-xs font-semibold text-concrete-900 hover:bg-concrete-50 disabled:cursor-not-allowed disabled:bg-concrete-100"
            disabled={disabled}
            type="button"
            onClick={addSelectedMaterialAsAllowance}
          >
            Add {money(selectedMaterialPrice)} as accessory allowance
          </button>
          <p className="text-xs text-concrete-500">
            Material defaults are references. Assembly unit costs and allowances
            remain editable.
          </p>
        </div>
      </div>
      {accessoryInputCostPairs
        .filter(
          (pair) =>
            pair.input !== "embedsAllowance" &&
            assembly.typicalAccessoryFields.includes(pair.input),
        )
        .flatMap((pair) => {
          const input = (
            <NumberInput
              key={pair.input}
              label={accessoryFieldLabels[pair.input]}
              value={assembly.accessoryInputs[pair.input]}
              disabled={disabled}
              formatOnBlur={pair.input === "embedsAllowance"}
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
              sourceTag={costSourceTag(
                assembly.unitCosts.accessories[cost],
                accessoryCostsFromRates(rates)[cost],
                defaultPricingSourceTag,
              )}
              disabled={disabled}
              formatOnBlur
              onChange={(value) => updateCost(cost, value)}
            />,
          ];
        })}
    </InputPanel>
  );
}

function AssemblyAccessoryLineItemsPanel({
  assembly,
  rates,
  updateAssembly,
  title = "Accessory line items",
  description = "Select assembly-specific accessories. Auto quantities include waste and roll into the assembly total.",
  allowedTypes,
  defaultType = "vaporBarrier",
}: {
  assembly: Assembly;
  rates: DefaultRateTable;
  updateAssembly: (assemblyId: string, updater: (assembly: Assembly) => Assembly) => void;
  title?: string;
  description?: string;
  allowedTypes?: AssemblyAccessoryType[];
  defaultType?: AssemblyAccessoryType;
}) {
  const allLines = assembly.accessoryLineItems ?? [];
  const lineAllowed = (line: AssemblyAccessoryLineItem) =>
    !allowedTypes || allowedTypes.includes(line.type);
  const lines = allLines.filter(lineAllowed);
  const includedLines = lines.filter((line) => line.included);
  const panelTotal = lines.reduce(
    (total, line) => total + calculateAccessoryLineCost(assembly, line),
    0,
  );
  const typeOptions = allowedTypes ?? assemblyAccessoryTypeOptions;
  const hideEarthFormedFootingFormAccessories =
    isFootingAssembly(assembly) &&
    formworkMethodForAssembly(assembly) === "earthFormed" &&
    allowedTypes?.length === 1 &&
    allowedTypes[0] === "formworkAccessory";

  function commit(lines: AssemblyAccessoryLineItem[]) {
    updateAssembly(assembly.id, (current) => ({
      ...current,
      accessoryLineItems: [
        ...(current.accessoryLineItems ?? []).filter((line) => !lineAllowed(line)),
        ...lines,
      ],
    }));
  }

  function addLine() {
    commit([...lines, createAccessoryLineItem(defaultType, rates)]);
  }

  function updateLine(lineId: string, patch: Partial<AssemblyAccessoryLineItem>) {
    commit(
      lines.map((line) => {
        if (line.id !== lineId) return line;
        const nextType = patch.type ?? line.type;
        const typeChanged = patch.type && patch.type !== line.type;
        const nextSubtype =
          patch.subtype ??
          (typeChanged ? defaultAccessorySubtype(nextType) : line.subtype);
        const subtypeChanged = typeChanged || patch.subtype !== undefined;
        const defaults = subtypeChanged
          ? accessorySubtypeDefaults(nextType, nextSubtype, rates)
          : {
              subtype: line.subtype,
              quantityMode: line.quantityMode,
              unit: line.unit,
              unitCost: line.unitCost,
              wastePercent: line.wastePercent,
            };

        return {
          ...line,
          ...(subtypeChanged
            ? {
                subtype: defaults.subtype,
                quantityMode: defaults.quantityMode,
                unit: defaults.unit,
                unitCost: defaults.unitCost,
                wastePercent: defaults.wastePercent,
              }
            : {}),
          ...patch,
          type: nextType,
          subtype: patch.subtype ?? (typeChanged ? defaults.subtype : line.subtype),
          manualQuantity:
            patch.manualQuantity !== undefined
              ? Math.max(0, patch.manualQuantity)
              : line.manualQuantity,
          wastePercent:
            patch.wastePercent !== undefined
              ? Math.max(0, patch.wastePercent)
              : subtypeChanged
                ? defaults.wastePercent
                : line.wastePercent,
          unitCost:
            patch.unitCost !== undefined
              ? Math.max(0, patch.unitCost)
              : subtypeChanged
                ? defaults.unitCost
                : line.unitCost,
        };
      }),
    );
  }

  function removeLine(lineId: string) {
    commit(lines.filter((line) => line.id !== lineId));
  }

  function applyAssemblyPreset() {
    const presetLines = accessoryLinesForAssemblyPreset(assembly, rates).filter(
      (line) => lineAllowed(line),
    );

    if (presetLines.length > 0) {
      commit([...lines, ...presetLines]);
    }
  }

  const canApplyAssemblyPreset =
    !allowedTypes ||
    allowedTypes.some((type) =>
      accessoryPresetTypesForAssembly(assembly).includes(type),
    );

  if (hideEarthFormedFootingFormAccessories) {
    return (
      <section className="min-w-0 w-full max-w-full rounded-lg border border-concrete-100 bg-white p-3 shadow-sm">
        <h3 className="text-base font-semibold text-concrete-900">{title}</h3>
        <p className="mt-1 text-sm font-semibold text-concrete-600">
          Side form accessories are hidden because this footing is marked earth formed.
        </p>
      </section>
    );
  }

  return (
    <section className="min-w-0 w-full max-w-full space-y-3 rounded-lg border border-concrete-100 bg-white p-3 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div>
          <h3 className="text-base font-semibold text-concrete-900">
            {title}
          </h3>
          <p className="mt-1 text-sm text-concrete-500">
            {description}
          </p>
        </div>
        <button
          className="rounded-md bg-durata-green px-4 py-2 text-sm font-semibold text-white hover:bg-concrete-900"
          type="button"
          onClick={addLine}
        >
          Add accessory
        </button>
      </div>
      {canApplyAssemblyPreset ? (
        <div className="rounded-md border border-concrete-100 bg-concrete-50 p-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <p className="text-sm font-semibold text-concrete-700">
              Accessory rule preset:{" "}
              {accessoryPresetTypesForAssembly(assembly)
                .map((type) => assemblyAccessoryTypeLabels[type])
                .join(", ")}
            </p>
            <button
              className="rounded-md border border-concrete-100 bg-white px-3 py-2 text-xs font-semibold text-concrete-700 hover:border-durata-green hover:text-durata-green"
              type="button"
              onClick={applyAssemblyPreset}
            >
              Apply preset
            </button>
          </div>
        </div>
      ) : null}
      <div className="grid gap-3 rounded-md border border-concrete-100 bg-concrete-50 p-2.5 sm:grid-cols-3">
        <MiniTotal label="Included items" value={includedLines.length} plain />
        <MiniTotal label="Line items" value={lines.length} plain />
        <MiniTotal label="Accessory total" value={panelTotal} />
      </div>
      {lines.length === 0 ? (
        <p className="rounded-md border border-concrete-100 bg-concrete-50 p-2.5 text-sm font-semibold text-concrete-600">
          No line items in this accessory group.
        </p>
      ) : null}
      {lines.length > 0 ? (
      <details className="rounded-md border border-concrete-100 bg-white">
        <summary className="cursor-pointer bg-concrete-50 px-3 py-1.5 text-sm font-bold uppercase tracking-wide text-concrete-700">
          Detailed accessory lines ({lines.length})
        </summary>
      <div className="space-y-2.5 p-2.5">
        {lines.map((line) => {
          const baseQuantity = calculateAccessoryLineBaseQuantity(assembly, line);
          const finalQuantity = calculateAccessoryLineFinalQuantity(assembly, line);
          const totalCost = calculateAccessoryLineCost(assembly, line);
          const subtypeOptions = accessorySubtypeOptions(line.type);
          const subtypeName = accessorySubtypeLabel(line.type, line.subtype);
          const needsPricing = line.included && line.unitCost <= 0;

          return (
            <div key={line.id} className="min-w-0 w-full rounded-md border border-concrete-100 bg-concrete-50 p-2.5">
              <div className="mb-3 flex flex-wrap items-center gap-2 text-sm font-semibold text-concrete-900">
                <span>{assemblyAccessoryTypeLabels[line.type]}</span>
                <span className="rounded-full bg-white px-2 py-1 text-xs text-concrete-600">
                  {subtypeName}
                </span>
                {needsPricing ? (
                  <span className="rounded-full bg-amber-100 px-2 py-1 text-xs text-amber-800">
                    needs pricing
                  </span>
                ) : null}
              </div>
              <div className="grid items-end gap-2.5 [grid-template-columns:repeat(auto-fit,minmax(240px,1fr))]">
                <label className="space-y-1 text-sm font-medium text-concrete-900">
                  <span>Accessory type</span>
                  <select
                    className="h-10 w-full rounded-md border border-concrete-100 bg-white px-3 text-sm outline-none focus:border-durata-green"
                    value={line.type}
                    onChange={(event) =>
                      updateLine(line.id, {
                        type: event.target.value as AssemblyAccessoryType,
                      })
                    }
                  >
                    {typeOptions.map((type) => (
                      <option key={type} value={type}>
                        {assemblyAccessoryTypeLabels[type]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1 text-sm font-medium text-concrete-900">
                  <span>Material / subtype</span>
                  <select
                    className="h-10 w-full rounded-md border border-concrete-100 bg-white px-3 text-sm outline-none focus:border-durata-green"
                    value={
                      subtypeOptions.some((option) => option.value === line.subtype)
                        ? line.subtype
                        : subtypeOptions[0]?.value
                    }
                    onChange={(event) =>
                      updateLine(line.id, {
                        subtype: event.target.value,
                      })
                    }
                  >
                    {subtypeOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1 text-sm font-medium text-concrete-900">
                  <span>Quantity mode</span>
                  <select
                    className="h-10 w-full rounded-md border border-concrete-100 bg-white px-3 text-sm outline-none focus:border-durata-green"
                    value={line.quantityMode}
                    onChange={(event) =>
                      updateLine(line.id, {
                        quantityMode: event.target.value as AccessoryQuantityMode,
                      })
                    }
                  >
                    {accessoryQuantityModeOptions.map((mode) => (
                      <option key={mode} value={mode}>
                        {accessoryQuantityModeLabels[mode]}
                      </option>
                    ))}
                  </select>
                </label>
                {line.quantityMode === "manual" || line.quantityMode === "allowance" ? (
                  <NumberInput
                    label="Manual / allowance qty"
                    value={line.manualQuantity}
                    disabled={line.quantityMode !== "manual"}
                    onChange={(value) =>
                      updateLine(line.id, { manualQuantity: numberValue(value) })
                    }
                  />
                ) : null}
                <NumberInput
                  label="Waste %"
                  value={line.wastePercent}
                  disabled={line.quantityMode === "allowance"}
                  onChange={(value) =>
                    updateLine(line.id, { wastePercent: numberValue(value) })
                  }
                />
              </div>
              <div className="mt-2.5 grid items-end gap-2.5 [grid-template-columns:repeat(auto-fit,minmax(240px,1fr))]">
                <label className="space-y-1 text-sm font-medium text-concrete-900">
                  <span>Unit</span>
                  <select
                    className="h-10 w-full rounded-md border border-concrete-100 bg-white px-3 text-sm outline-none focus:border-durata-green"
                    value={line.unit}
                  onChange={(event) =>
                    updateLine(line.id, {
                      unit: event.target.value as AssemblyAccessoryLineItem["unit"],
                    })
                  }
                >
                    {["SF", "LF", "CY", "EA", "GAL", "RL", "ALLOW"].map((unit) => (
                      <option key={unit} value={unit}>
                        {unit}
                      </option>
                    ))}
                  </select>
                </label>
                <NumberInput
                  label="Unit cost"
                  value={line.unitCost}
                  formatOnBlur
                  onChange={(value) =>
                    updateLine(line.id, { unitCost: numberValue(value) })
                  }
                />
                <MiniTotal label="Base qty" value={baseQuantity} plain />
                <MiniTotal label="Final qty" value={finalQuantity} plain />
                <MiniTotal label="Total cost" value={totalCost} />
              </div>
              {needsPricing ? (
                <p className="mt-2 text-xs font-semibold text-amber-800">
                  {subtypeName} has no default price. Enter a unit cost before bidding.
                </p>
              ) : null}
              <div className="mt-2.5 grid items-end gap-2.5 [grid-template-columns:repeat(auto-fit,minmax(240px,1fr))]">
                <Checkbox
                  label="Included"
                  checked={line.included}
                  onChange={(checked) => updateLine(line.id, { included: checked })}
                />
                <label className="space-y-1 text-sm font-medium text-concrete-900 md:col-span-2">
                  <span>Note</span>
                  <input
                    className="h-10 w-full rounded-md border border-concrete-100 bg-white px-3 text-sm outline-none focus:border-durata-green"
                    value={line.note}
                    onChange={(event) => updateLine(line.id, { note: event.target.value })}
                  />
                </label>
                <button
                  className="rounded-md border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50"
                  type="button"
                  onClick={() => removeLine(line.id)}
                >
                  Remove
                </button>
              </div>
            </div>
          );
        })}
      </div>
      </details>
      ) : null}
    </section>
  );
}

function RebarAssemblyPanel({
  assembly,
  rates,
  updateAssembly,
}: {
  assembly: Assembly;
  rates: DefaultRateTable;
  updateAssembly: (assemblyId: string, updater: (assembly: Assembly) => Assembly) => void;
}) {
  const lines = assembly.rebarAssemblyLines ?? [];
  const totalPounds = lines.reduce(
    (total, line) => total + calculateRebarLinePounds(assembly, line),
    0,
  );
  const totalTons = lines.reduce(
    (total, line) => total + calculateRebarLineTons(assembly, line),
    0,
  );
  const totalCost = lines.reduce(
    (total, line) => total + calculateRebarLineCost(assembly, line),
    0,
  );
  const availablePresets = rebarPresetOptionsForAssembly(assembly);
  const showSpreadFootingRebarMode = isSpreadFootingAssembly(assembly);
  const currentSpreadFootingRebarMode = spreadFootingRebarMode(assembly);

  function commit(lines: RebarAssemblyLineItem[]) {
    updateAssembly(assembly.id, (current) => ({
      ...current,
      rebarAssemblyLines: lines,
    }));
  }

  function addLine() {
    commit([...lines, createRebarAssemblyLineItem("continuousFootingLongitudinal", rates)]);
  }

  function updateLine(lineId: string, patch: Partial<RebarAssemblyLineItem>) {
    commit(
      lines.map((line) =>
        line.id === lineId
          ? {
              ...line,
              ...patch,
              spacingInches:
                patch.spacingInches !== undefined
                  ? Math.max(0, patch.spacingInches)
                  : line.spacingInches,
              lengthLf:
                patch.lengthLf !== undefined ? Math.max(0, patch.lengthLf) : line.lengthLf,
              areaSf:
                patch.areaSf !== undefined ? Math.max(0, patch.areaSf) : line.areaSf,
              numberOfBars:
                patch.numberOfBars !== undefined
                  ? Math.max(0, patch.numberOfBars)
                  : line.numberOfBars,
              matsLayers:
                patch.matsLayers !== undefined
                  ? Math.max(1, patch.matsLayers)
                  : line.matsLayers,
              lapWastePercent:
                patch.lapWastePercent !== undefined
                  ? Math.max(0, patch.lapWastePercent)
                  : line.lapWastePercent,
              manualTons:
                patch.manualTons !== undefined
                  ? Math.max(0, patch.manualTons)
                  : line.manualTons,
              unitCostPerTon:
                patch.unitCostPerTon !== undefined
                  ? Math.max(0, patch.unitCostPerTon)
                  : line.unitCostPerTon,
            }
          : line,
      ),
    );
  }

  function removeLine(lineId: string) {
    commit(lines.filter((line) => line.id !== lineId));
  }

  function applyPreset(preset: RebarPreset) {
    const presetLines = rebarLinesForPreset(preset, rates);
    const presetAccessories = accessoryLinesForRebarPreset(preset, rates);

    updateAssembly(assembly.id, (current) => {
      const nextAssembly = {
        ...current,
        rebarAssemblyLines:
          preset === "SOG - macro fiber only"
            ? current.rebarAssemblyLines
            : [...(current.rebarAssemblyLines ?? []), ...presetLines],
        accessoryLineItems: mergeMissingAccessoryLines(
          current.accessoryLineItems ?? [],
          presetAccessories,
        ),
        ...(preset === "SOG - macro fiber only"
          ? {
              fiberIncluded: true,
              selectedFiberType: "macroSyntheticFiber" as FiberReinforcementKey,
              mixAdderLineItems: mergeMissingMixAdderLines(
                current.mixAdderLineItems ?? [],
                [createMixAdderLineItem("Fiber", rates)],
              ),
            }
          : {}),
      };

      return {
        ...nextAssembly,
        calculatedTotals: calculateAssemblyTotals(nextAssembly),
      };
    });
  }

  function applySpreadFootingRebarMode(mode: SpreadFootingRebarMode) {
    commit(spreadFootingRebarLinesForMode(mode, rates));
  }

  return (
    <section className="min-w-0 w-full max-w-full space-y-3 rounded-lg border border-concrete-100 bg-white p-3 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div>
          <h3 className="text-base font-semibold text-concrete-900">
            Rebar Assembly
          </h3>
          <p className="mt-1 text-sm text-concrete-500">
            Build reinforcing by bar size, spacing, layers, and waste. When
            lines exist, calculated line tonnage is used for rebar cost.
          </p>
        </div>
        <button
          className="rounded-md bg-durata-green px-4 py-2 text-sm font-semibold text-white hover:bg-concrete-900"
          type="button"
          onClick={addLine}
        >
          Add rebar line
        </button>
      </div>
      <div className="grid gap-3 rounded-md border border-concrete-100 bg-concrete-50 p-2.5 md:grid-cols-3">
        <MiniTotal label="Total rebar pounds" value={totalPounds} plain />
        <MiniTotal label="Total rebar tons" value={totalTons} plain />
        <MiniTotal label="Rebar cost" value={totalCost} />
      </div>
      {showSpreadFootingRebarMode ? (
        <div className="rounded-md border border-concrete-100 bg-concrete-50 p-3">
          <div className="flex flex-wrap items-start justify-between gap-2.5">
            <div>
              <p className="text-sm font-semibold text-concrete-900">
                Spread footing rebar mode
              </p>
              <p className="mt-1 text-xs font-medium text-concrete-600">
                Current mode: {footingRebarModeLabel(assembly)}
              </p>
            </div>
            <span className="rounded-full bg-white px-2 py-1 text-xs font-semibold text-concrete-700">
              Used in QA and audit
            </span>
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {[
              {
                mode: "longitudinalOnly" as const,
                label: "Longitudinal only",
                helper: "Continuous bars only; no transverse ties/stirrups.",
              },
              {
                mode: "fullCage" as const,
                label: "Full cage with ties/stirrups",
                helper:
                  "Continuous bars plus transverse ties/stirrups based on spacing.",
              },
            ].map((option) => (
              <button
                key={option.mode}
                className={`rounded-md border px-3 py-2 text-left text-sm font-semibold ${
                  currentSpreadFootingRebarMode === option.mode
                    ? "border-durata-green bg-white text-durata-green"
                    : "border-concrete-100 bg-white text-concrete-700 hover:border-durata-green/40"
                }`}
                type="button"
                onClick={() => applySpreadFootingRebarMode(option.mode)}
              >
                <span>{option.label}</span>
                <span className="mt-1 block text-xs font-medium text-concrete-500">
                  {option.helper}
                </span>
              </button>
            ))}
          </div>
        </div>
      ) : null}
      <div className="rounded-md border border-concrete-100 bg-concrete-50 p-2.5">
        <p className="text-xs font-semibold uppercase tracking-wide text-concrete-500">
          Rebar assembly presets
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          {availablePresets.map((preset) => (
            <button
              key={preset}
              className="rounded-md border border-concrete-100 bg-white px-3 py-2 text-xs font-semibold text-concrete-700 hover:border-durata-green hover:text-durata-green"
              type="button"
              onClick={() => applyPreset(preset)}
            >
              {preset}
            </button>
          ))}
        </div>
      </div>
      <p className="rounded-md border border-concrete-100 bg-concrete-50 p-2.5 text-sm font-semibold text-concrete-700">
        Rebar source:{" "}
        {lines.some((line) => line.included)
          ? "calculated from rebar assembly"
          : "manual override"}
      </p>
      {lines.length > 0 ? (
        <div className="rounded-md border border-concrete-100 bg-white p-2.5">
          <p className="text-xs font-semibold uppercase tracking-wide text-concrete-500">
            Active priced rebar lines
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {lines.map((line) => (
              <span
                key={line.id}
                className="rounded-full border border-concrete-100 bg-concrete-50 px-2.5 py-1 text-xs font-semibold text-concrete-700"
              >
                {line.included ? "" : "Excluded - "}
                {line.barSize} {rebarCalculationTypeLabels[line.calculationType]}
              </span>
            ))}
          </div>
          <p className="mt-2 text-xs text-concrete-500">
            Presets only add visible lines here. Delete or exclude any line that
            does not match the drawings.
          </p>
        </div>
      ) : null}
      {lines.length === 0 ? (
        <p className="rounded-md border border-amber-200 bg-amber-50 p-2.5 text-sm font-semibold text-amber-800">
          No rebar assembly lines. Manual rebar tons override remains available.
        </p>
      ) : null}
      {lines.length > 0 ? (
      <details className="rounded-md border border-concrete-100 bg-white">
        <summary className="cursor-pointer bg-concrete-50 px-3 py-1.5 text-sm font-bold uppercase tracking-wide text-concrete-700">
          Detailed rebar calculations ({lines.length})
        </summary>
      <div className="space-y-2.5 p-2.5">
        {lines.map((line) => {
          const pounds = calculateRebarLinePounds(assembly, line);
          const tons = calculateRebarLineTons(assembly, line);
          const cost = calculateRebarLineCost(assembly, line);
          const unitWeight = rebarWeightPerFoot[line.barSize] ?? 0;

          return (
            <div key={line.id} className="min-w-0 w-full rounded-md border border-concrete-100 bg-concrete-50 p-2.5">
              <div className="grid items-end gap-2.5 [grid-template-columns:repeat(auto-fit,minmax(240px,1fr))]">
                <label className="space-y-1 text-sm font-medium text-concrete-900">
                  <span>Bar size</span>
                  <select
                    className="h-10 w-full rounded-md border border-concrete-100 bg-white px-3 text-sm outline-none focus:border-durata-green"
                    value={line.barSize}
                    onChange={(event) =>
                      updateLine(line.id, { barSize: event.target.value as BarSize })
                    }
                  >
                    {rebarBarSizes.map((bar) => (
                      <option key={bar} value={bar}>
                        {bar}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1 text-sm font-medium text-concrete-900">
                  <span>Calculation type</span>
                  <select
                    className="h-10 w-full rounded-md border border-concrete-100 bg-white px-3 text-sm outline-none focus:border-durata-green"
                    value={line.calculationType}
                    onChange={(event) =>
                      updateLine(line.id, {
                        calculationType: event.target.value as RebarCalculationType,
                      })
                    }
                  >
                    {rebarCalculationTypeOptions.map((type) => (
                      <option key={type} value={type}>
                        {rebarCalculationTypeLabels[type]}
                      </option>
                    ))}
                  </select>
                </label>
                <NumberInput
                  label="Spacing inches"
                  value={line.spacingInches}
                  onChange={(value) => updateLine(line.id, { spacingInches: numberValue(value) })}
                />
                <NumberInput
                  label="Mats / layers"
                  value={line.matsLayers}
                  onChange={(value) => updateLine(line.id, { matsLayers: numberValue(value) })}
                />
              </div>
              <div className="mt-2.5 grid items-end gap-2.5 [grid-template-columns:repeat(auto-fit,minmax(240px,1fr))]">
                <NumberInput label="Length LF basis" value={line.lengthLf} onChange={(value) => updateLine(line.id, { lengthLf: numberValue(value) })} />
                <NumberInput label="Area SF basis" value={line.areaSf} onChange={(value) => updateLine(line.id, { areaSf: numberValue(value) })} />
                <NumberInput label="Number of bars" value={line.numberOfBars} onChange={(value) => updateLine(line.id, { numberOfBars: numberValue(value) })} />
                <NumberInput label="Lap / waste %" value={line.lapWastePercent} onChange={(value) => updateLine(line.id, { lapWastePercent: numberValue(value) })} />
                <NumberInput label="Manual tons override" value={line.manualTons} onChange={(value) => updateLine(line.id, { manualTons: numberValue(value) })} />
              </div>
              <div className="mt-2.5 grid items-end gap-2.5 [grid-template-columns:repeat(auto-fit,minmax(240px,1fr))]">
                <MiniTotal label="Unit weight lb/ft" value={unitWeight} plain />
                <NumberInput label="$/ton rebar" value={line.unitCostPerTon} formatOnBlur onChange={(value) => updateLine(line.id, { unitCostPerTon: numberValue(value) })} />
                <MiniTotal label="Calculated pounds" value={pounds} plain />
                <MiniTotal label="Calculated tons" value={tons} plain />
                <MiniTotal label="Total rebar cost" value={cost} />
                <Checkbox label="Included" checked={line.included} onChange={(checked) => updateLine(line.id, { included: checked })} />
              </div>
              <div className="mt-2.5 grid items-end gap-2.5 [grid-template-columns:repeat(auto-fit,minmax(240px,1fr))]">
                <label className="space-y-1 text-sm font-medium text-concrete-900 md:col-span-2">
                  <span>Note</span>
                  <input className="h-10 w-full rounded-md border border-concrete-100 bg-white px-3 text-sm outline-none focus:border-durata-green" value={line.note} onChange={(event) => updateLine(line.id, { note: event.target.value })} />
                </label>
                <button className="rounded-md border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50" type="button" onClick={() => removeLine(line.id)}>
                  Remove
                </button>
              </div>
            </div>
          );
        })}
      </div>
      </details>
      ) : null}
    </section>
  );
}

function FootingStepsPanel({
  assembly,
  updateAssembly,
}: {
  assembly: Assembly;
  updateAssembly: (assemblyId: string, updater: (assembly: Assembly) => Assembly) => void;
}) {
  if (!isFootingAssembly(assembly)) {
    return null;
  }

  const inputs = normalizeFootingStepInputs(assembly.footingStepInputs);
  const baseConcreteCy = calculateFootingStepBaseConcreteCy(inputs);
  const finalConcreteCy = calculateFootingStepConcreteCy({
    ...assembly,
    footingStepInputs: inputs,
  });
  const baseFormworkSf = calculateFootingStepBaseFormworkSf(inputs);
  const finalFormworkSf = calculateFootingStepFormworkSf({
    ...assembly,
    footingStepInputs: inputs,
  });
  const laborHours = calculateFootingStepLaborHours({
    ...assembly,
    footingStepInputs: inputs,
  });
  const stepConcreteCost = finalConcreteCy * assembly.unitCosts.concretePerCy;
  const stepLaborCost =
    assembly.pricingMode === "selfPerform"
      ? laborHours * assembly.unitCosts.laborRatePerHour
      : 0;
  const stepTotal = stepConcreteCost + stepLaborCost;
  const hasSteps = inputs.count > 0;

  function updateStepInput(
    field: keyof FootingStepInputs,
    value: string | number,
  ) {
    updateAssembly(assembly.id, (current) => ({
      ...current,
      footingStepInputs: {
        ...blankFootingStepInputs,
        ...normalizeFootingStepInputs(current.footingStepInputs),
        [field]: typeof value === "number" ? Math.max(0, value) : numberValue(value),
      },
    }));
  }

  return (
    <section className="mt-4 rounded-lg border border-concrete-100 bg-white p-3">
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div>
          <h3 className="text-sm font-semibold uppercase tracking-wide text-durata-green">
            Footing Steps
          </h3>
          <p className="mt-1 text-sm text-concrete-600">
            Separate step scope for extra concrete, step-face formwork, and added
            labor. Formwork method still controls the normal footing run.
          </p>
        </div>
        <MiniTotal label="Footing step total" value={stepTotal} />
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <NumberInput
          label="Number of footing steps"
          value={inputs.count}
          onChange={(value) => updateStepInput("count", value)}
        />
        <NumberInput
          label="Step height inches"
          value={inputs.stepHeightInches}
          onChange={(value) => updateStepInput("stepHeightInches", value)}
        />
        <NumberInput
          label="Step width inches"
          value={inputs.stepWidthInches}
          onChange={(value) => updateStepInput("stepWidthInches", value)}
        />
        <NumberInput
          label="Step length / formed width inches"
          value={inputs.stepLengthInches}
          onChange={(value) => updateStepInput("stepLengthInches", value)}
        />
        <NumberInput
          label="Manual extra concrete CY override"
          value={inputs.extraConcreteCyOverride}
          onChange={(value) => updateStepInput("extraConcreteCyOverride", value)}
        />
        <NumberInput
          label="Manual extra formwork SF override"
          value={inputs.extraFormworkSfOverride}
          onChange={(value) => updateStepInput("extraFormworkSfOverride", value)}
        />
        <NumberInput
          label="Labor hours per step override"
          value={inputs.laborHoursPerStepOverride}
          onChange={(value) => updateStepInput("laborHoursPerStepOverride", value)}
        />
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-3 xl:grid-cols-6">
        <MiniTotal label="Base step concrete CY" value={baseConcreteCy} plain />
        <MiniTotal label="Concrete CY carried" value={finalConcreteCy} plain />
        <MiniTotal label="Base step formwork SF" value={baseFormworkSf} plain />
        <MiniTotal label="Formwork SF carried" value={finalFormworkSf} plain />
        <MiniTotal label="Added labor hours" value={laborHours} plain />
        <MiniTotal label="Step cost" value={stepTotal} />
      </div>

      {hasSteps && (finalConcreteCy <= 0 || finalFormworkSf <= 0) ? (
        <p className="mt-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800">
          Enter step height, width, and length to calculate step concrete and
          formwork.
        </p>
      ) : null}
    </section>
  );
}

function ProductionAssumptionsPanel({
  assembly,
  updateAssembly,
}: {
  assembly: Assembly;
  updateAssembly: (assemblyId: string, updater: (assembly: Assembly) => Assembly) => void;
}) {
  const extended = assembly as Assembly & {
    productionAssumptions?: {
      crewSize?: number;
      plannedProduction?: number;
      productionUnit?: string;
      notes?: string;
    };
    meansMethods?: {
      placementMethod?: string;
      accessCondition?: string;
      excavationSubgradeCondition?: string;
      formingMethod?: string;
    };
  };
  const production = extended.productionAssumptions ?? {};
  const meansMethods = extended.meansMethods ?? {};
  const intelligence = evaluateAssemblyIntelligence(assembly);
  const productionEstimate = createProductionEstimate(assembly);

  function updateProduction(
    patch: NonNullable<typeof extended.productionAssumptions>,
  ) {
    updateAssembly(assembly.id, (current) => ({
      ...current,
      productionAssumptions: {
        ...((current as typeof extended).productionAssumptions ?? {}),
        ...patch,
      },
    } as Assembly));
  }

  function updateMeansMethods(patch: NonNullable<typeof extended.meansMethods>) {
    updateAssembly(assembly.id, (current) => ({
      ...current,
      meansMethods: {
        ...((current as typeof extended).meansMethods ?? {}),
        ...patch,
      },
    } as Assembly));
  }

  return (
    <details className="mt-4 rounded-lg border border-concrete-100 bg-white p-3">
      <summary className="cursor-pointer text-sm font-semibold uppercase tracking-wide text-durata-green">
        Production Assumptions / Means & Methods
      </summary>
      <div className="mt-3 rounded-md border border-concrete-100 bg-concrete-50 p-2.5">
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          {intelligence.productionAssumptions.map((assumption) => (
            <div key={`${assumption.label}-${assumption.value}`}>
              <p className="text-xs font-semibold uppercase tracking-wide text-concrete-500">
                {assumption.label}
              </p>
              <p className="mt-0.5 text-sm font-semibold text-concrete-900">
                {assumption.value}
              </p>
            </div>
          ))}
        </div>
        {intelligence.laborModifierHooks.length > 0 ? (
          <p className="mt-2 text-xs font-semibold text-amber-800">
            Labor modifier hooks active:{" "}
            {intelligence.laborModifierHooks.map((hook) => hook.label).join(", ")}
          </p>
        ) : (
          <p className="mt-2 text-xs font-medium text-concrete-500">
            Labor modifier hooks are ready for winter, access, heavy rebar,
            elevated work, mobilizations, finish expectations, overtime, and
            Davis-Bacon.
          </p>
        )}
      </div>
      <div className="mt-3 rounded-md border border-concrete-100 bg-white p-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm font-semibold uppercase tracking-wide text-durata-green">
              Production-based labor model
            </p>
            <p className="mt-1 text-sm text-concrete-500">
              Advisory superintendent-style check. It does not change pricing
              unless the estimator updates labor inputs.
            </p>
          </div>
          <span className="rounded-full bg-concrete-50 px-3 py-1 text-xs font-semibold text-concrete-700">
            {productionEstimate.primaryProductionRate.toLocaleString()}{" "}
            {productionEstimate.primaryProductionUnit}
          </span>
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          <MiniTotal label="Crew size" value={productionEstimate.crewSize} plain />
          <MiniTotal label="Production days" value={productionEstimate.productionDays} plain />
          <MiniTotal label="Setup / strip HRS" value={productionEstimate.setupStripHours} plain />
          <MiniTotal label="Derived labor HRS" value={productionEstimate.derivedLaborHours} plain />
          <MiniTotal label="HRS/CY from production" value={productionEstimate.derivedHoursPerCy ?? 0} plain />
          <MiniTotal label="Equipment duration days" value={productionEstimate.equipmentDurationDays} plain />
          <MiniTotal label="Pour duration days" value={productionEstimate.pourDurationDays} plain />
          <MiniTotal label="Supervision HRS" value={productionEstimate.supervisionHours} plain />
        </div>
        {productionEstimate.scheduleBasis.length > 0 ? (
          <ul className="mt-3 grid gap-1 text-xs font-medium text-concrete-600 sm:grid-cols-2">
            {productionEstimate.scheduleBasis.map((item) => (
              <li key={item}>- {item}</li>
            ))}
          </ul>
        ) : null}
        {productionEstimate.sanityWarnings.length > 0 ? (
          <div className="mt-3 rounded-md border border-amber-200 bg-amber-50 p-2 text-xs font-semibold text-amber-800">
            {productionEstimate.sanityWarnings.map((warning) => warning.message).join(" ")}
          </div>
        ) : null}
      </div>
      <div className="mt-3 grid min-w-0 grid-cols-1 gap-3 xl:grid-cols-2">
        <InputPanel title="Production Assumptions">
          <NumberInput
            label="Crew size"
            value={production.crewSize ?? 0}
            onChange={(value) => updateProduction({ crewSize: numberValue(value) })}
          />
          <NumberInput
            label="Planned production"
            value={production.plannedProduction ?? 0}
            onChange={(value) =>
              updateProduction({ plannedProduction: numberValue(value) })
            }
          />
          <label className="space-y-2 text-sm font-medium text-concrete-900">
            <span>Production unit</span>
            <select
              className="h-11 w-full rounded-md border border-concrete-100 px-3 text-sm font-semibold text-concrete-900 outline-none focus:border-durata-green"
              value={production.productionUnit ?? "CY/day"}
              onChange={(event) =>
                updateProduction({ productionUnit: event.target.value })
              }
            >
              <option>CY/day</option>
              <option>SF/day</option>
              <option>LF/day</option>
              <option>EA/day</option>
            </select>
          </label>
          <label className="space-y-2 text-sm font-medium text-concrete-900">
            <span>Notes</span>
            <input
              className="h-11 w-full rounded-md border border-concrete-100 px-3 text-sm outline-none focus:border-durata-green"
              value={production.notes ?? ""}
              onChange={(event) => updateProduction({ notes: event.target.value })}
            />
          </label>
        </InputPanel>
        <InputPanel title="Means & Methods">
          <SelectInput
            label="Placement method"
            value={meansMethods.placementMethod ?? ""}
            options={["", "Pump", "Buggy", "Telebelt", "Crane bucket", "Tailgate"]}
            onChange={(value) => updateMeansMethods({ placementMethod: value })}
          />
          <SelectInput
            label="Access condition"
            value={meansMethods.accessCondition ?? ""}
            options={["", "Good access", "Limited access", "Phased access", "Interior work"]}
            onChange={(value) => updateMeansMethods({ accessCondition: value })}
          />
          <SelectInput
            label="Excavation / subgrade condition"
            value={meansMethods.excavationSubgradeCondition ?? ""}
            options={["", "By others", "Suitable", "Needs review", "Undercut risk"]}
            onChange={(value) =>
              updateMeansMethods({ excavationSubgradeCondition: value })
            }
          />
          <SelectInput
            label="Forming method"
            value={meansMethods.formingMethod ?? formworkMethodForAssembly(assembly)}
            options={["", "Earth formed", "Formed one side", "Formed both sides", "Formed all sides"]}
            onChange={(value) => updateMeansMethods({ formingMethod: value })}
          />
        </InputPanel>
      </div>
    </details>
  );
}

function PumpAndTaxPanel({
  assembly,
  pumpPricingMode: _pumpPricingMode,
  pumpCostSourceTag,
  updateAssembly,
}: {
  assembly: Assembly;
  pumpPricingMode: PumpPricingMode;
  pumpCostSourceTag: PricingSourceTag;
  updateAssembly: (assemblyId: string, updater: (assembly: Assembly) => Assembly) => void;
}) {
  const turnkey = assembly.pricingMode === "subcontractedTurnkey";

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
    <div className="min-w-0 w-full max-w-full space-y-4">
      <InputPanel title="Pump Trucks">
        <p className="text-sm font-semibold text-concrete-700 sm:col-span-2">
          Pump mobilizations should be set per assembly (recommended).
        </p>
        <NumberInput label="Pump mobilizations" value={assembly.pumpTruckInputs.mobilizations} disabled={turnkey} onChange={(value) => updatePump("mobilizations", value)} />
        <NumberInput label="Cost per pump mob" value={assembly.pumpTruckInputs.costPerMobilization} sourceTag={pumpCostSourceTag} disabled={turnkey} formatOnBlur onChange={(value) => updatePump("costPerMobilization", value)} />
        <Checkbox label="Tie pump mobilizations to pour count" checked={assembly.pumpTruckInputs.tiedToPourCount} disabled={turnkey} onChange={(checked) => updatePump("tiedToPourCount", checked)} />
        <div className="rounded-md border border-concrete-100 bg-concrete-50 p-2.5">
          <p className="text-xs font-semibold uppercase tracking-wide text-concrete-500">
            Total pump cost
          </p>
          <p className="mt-1 text-lg font-semibold text-concrete-900">
            {money(assembly.calculatedTotals.pumpTruckCost)}
          </p>
        </div>
      </InputPanel>

      <div className="min-w-0 w-full max-w-full rounded-lg border border-concrete-100 bg-concrete-50 p-3">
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

function PumpPlacementPanel({
  assembly,
  rates,
  updateAssembly,
}: {
  assembly: Assembly;
  rates: DefaultRateTable;
  updateAssembly: (assemblyId: string, updater: (assembly: Assembly) => Assembly) => void;
}) {
  const turnkey = assembly.pricingMode === "subcontractedTurnkey";
  const lines = assembly.pumpPlacementLineItems ?? [];
  const totalCost = lines.reduce(
    (total, line) => total + calculatePumpPlacementLineCost(line),
    0,
  );

  function commit(lines: PumpPlacementLineItem[]) {
    updateAssembly(assembly.id, (current) => ({
      ...current,
      pumpPlacementLineItems: lines,
    }));
  }

  function addLine() {
    commit([...lines, createPumpPlacementLineItem("Boom pump", rates)]);
  }

  function updateLine(lineId: string, patch: Partial<PumpPlacementLineItem>) {
    commit(
      lines.map((line) => {
        if (line.id !== lineId) return line;
        const nextType = patch.type ?? line.type;
        const fallback = createPumpPlacementLineItem(nextType, rates);

        return {
          ...line,
          ...patch,
          type: nextType,
          quantity:
            patch.quantity !== undefined ? Math.max(0, patch.quantity) : line.quantity,
          unit: pumpPlacementUnits.includes(patch.unit as PumpPlacementLineItem["unit"])
            ? (patch.unit as PumpPlacementLineItem["unit"])
            : patch.type
              ? fallback.unit
              : line.unit,
          unitCost:
            patch.unitCost !== undefined
              ? Math.max(0, patch.unitCost)
              : patch.type
                ? fallback.unitCost
                : line.unitCost,
        };
      }),
    );
  }

  return (
    <section className="min-w-0 w-full max-w-full space-y-3 rounded-lg border border-concrete-100 bg-white p-3 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div>
          <h3 className="text-base font-semibold text-concrete-900">
            Concrete Placement
          </h3>
          <p className="mt-1 text-sm text-concrete-500">
            Select the placement strategy: pump, conveyor, bucket, buggy, tailgate, or no pump required.
          </p>
        </div>
        <button
          className="rounded-md bg-durata-green px-4 py-2 text-sm font-semibold text-white hover:bg-concrete-900 disabled:opacity-50"
          type="button"
          disabled={turnkey}
          onClick={addLine}
        >
          Add pump item
        </button>
      </div>
      {lines.length === 0 ? (
        <p className="rounded-md border border-amber-200 bg-amber-50 p-2.5 text-sm font-semibold text-amber-800">
          No dedicated pump / placement equipment carried.
        </p>
      ) : null}
      <MiniTotal label="Placement total" value={totalCost} />
      {lines.length > 0 ? (
      <details className="rounded-md border border-concrete-100 bg-white">
        <summary className="cursor-pointer bg-concrete-50 px-3 py-1.5 text-sm font-bold uppercase tracking-wide text-concrete-700">
          Placement line detail ({lines.length})
        </summary>
      <div className="space-y-2.5 p-2.5">
        {lines.map((line) => {
          const lineCost = calculatePumpPlacementLineCost(line);
          const needsPricing = line.unitCost <= 0;
          const noPumpRequired = line.type === "No pump required";

          return (
            <div key={line.id} className="min-w-0 w-full rounded-md border border-concrete-100 bg-concrete-50 p-2.5">
              <div className="grid items-end gap-2.5 [grid-template-columns:repeat(auto-fit,minmax(240px,1fr))]">
                <label className="space-y-1 text-sm font-medium text-concrete-900 md:col-span-2">
                  <span>Placement item</span>
                  <select
                    className="h-10 w-full rounded-md border border-concrete-100 bg-white px-3 text-sm outline-none focus:border-durata-green"
                    disabled={turnkey}
                    value={line.type}
                    onChange={(event) => updateLine(line.id, { type: event.target.value })}
                  >
                    {pumpPlacementTypeOptions.map((type) => (
                      <option key={type} value={type}>
                        {type}
                      </option>
                    ))}
                  </select>
                </label>
                {!noPumpRequired ? (
                  <>
                    <NumberInput label="Quantity" value={line.quantity} disabled={turnkey} onChange={(value) => updateLine(line.id, { quantity: numberValue(value) })} />
                    <label className="space-y-1 text-sm font-medium text-concrete-900">
                      <span>Unit</span>
                      <select
                        className="h-10 w-full rounded-md border border-concrete-100 bg-white px-3 text-sm outline-none focus:border-durata-green"
                        disabled={turnkey}
                        value={line.unit}
                        onChange={(event) => updateLine(line.id, { unit: event.target.value as PumpPlacementLineItem["unit"] })}
                      >
                        {pumpPlacementUnits.map((unit) => (
                          <option key={unit} value={unit}>{unit}</option>
                        ))}
                      </select>
                    </label>
                    <NumberInput label="Unit cost" value={line.unitCost} disabled={turnkey} formatOnBlur onChange={(value) => updateLine(line.id, { unitCost: numberValue(value) })} />
                  </>
                ) : (
                  <p className="rounded-md border border-concrete-100 bg-white p-2 text-sm font-semibold text-concrete-600">
                    Pump detail hidden because this assembly is marked no pump required.
                  </p>
                )}
              </div>
              <div className="mt-2.5 grid items-end gap-2.5 [grid-template-columns:repeat(auto-fit,minmax(240px,1fr))]">
                <label className="space-y-1 text-sm font-medium text-concrete-900 md:col-span-2">
                  <span>Notes</span>
                  <input
                    className="h-10 w-full rounded-md border border-concrete-100 bg-white px-3 text-sm outline-none focus:border-durata-green"
                    disabled={turnkey}
                    value={line.notes}
                    onChange={(event) => updateLine(line.id, { notes: event.target.value })}
                  />
                </label>
                <MiniTotal label={needsPricing ? "Needs pricing" : "Total"} value={lineCost} />
                <button
                  className="rounded-md border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                  type="button"
                  disabled={turnkey}
                  onClick={() => commit(lines.filter((item) => item.id !== line.id))}
                >
                  Remove
                </button>
              </div>
              {needsPricing ? (
                <p className="mt-2 text-xs font-semibold text-amber-800">
                  {line.type} needs pricing.
                </p>
              ) : null}
            </div>
          );
        })}
      </div>
      </details>
      ) : null}
    </section>
  );
}

function MixAdderLineItemsPanel({
  assembly,
  rates,
  updateAssembly,
}: {
  assembly: Assembly;
  rates: DefaultRateTable;
  updateAssembly: (assemblyId: string, updater: (assembly: Assembly) => Assembly) => void;
}) {
  const lines = assembly.mixAdderLineItems ?? [];
  const concreteCy = Math.max(0, assembly.quantityInputs.concreteCy);

  function commit(lines: MixAdderLineItem[]) {
    updateAssembly(assembly.id, (current) => ({
      ...current,
      mixAdderLineItems: lines,
    }));
  }

  function addLine() {
    commit([...lines, createMixAdderLineItem("Pump mix adder", rates)]);
  }

  function updateLine(lineId: string, patch: Partial<MixAdderLineItem>) {
    commit(
      lines.map((line) => {
        if (line.id !== lineId) return line;
        const fallback = patch.type ? createMixAdderLineItem(patch.type, rates) : line;

        return {
          ...line,
          ...patch,
          unitCostPerCy:
            patch.unitCostPerCy !== undefined
              ? Math.max(0, patch.unitCostPerCy)
              : patch.type
                ? fallback.unitCostPerCy
                : line.unitCostPerCy,
        };
      }),
    );
  }

  return (
    <section className="min-w-0 w-full max-w-full space-y-3 rounded-lg border border-concrete-100 bg-white p-3 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div>
          <h3 className="text-base font-semibold text-concrete-900">
            Mix Design Adders
          </h3>
          <p className="mt-1 text-sm text-concrete-500">
            CY-based adders tied to the selected concrete mix. These feed concrete material cost.
          </p>
        </div>
        <button
          className="rounded-md bg-durata-green px-4 py-2 text-sm font-semibold text-white hover:bg-concrete-900"
          type="button"
          onClick={addLine}
        >
          Add mix adder
        </button>
      </div>
      {lines.length === 0 ? (
        <p className="rounded-md border border-concrete-100 bg-concrete-50 p-2.5 text-sm font-semibold text-concrete-700">
          No mix adders carried.
        </p>
      ) : null}
      <div className="space-y-3">
        {lines.map((line) => {
          const total = calculateMixAdderLineCost(assembly, line);
          const needsPricing = line.included && line.unitCostPerCy <= 0;

          return (
            <div key={line.id} className="min-w-0 w-full rounded-md border border-concrete-100 bg-concrete-50 p-2.5">
              <div className="grid items-end gap-2.5 [grid-template-columns:repeat(auto-fit,minmax(240px,1fr))]">
                <label className="space-y-1 text-sm font-medium text-concrete-900 md:col-span-2">
                  <span>Mix adder</span>
                  <select
                    className="h-10 w-full rounded-md border border-concrete-100 bg-white px-3 text-sm outline-none focus:border-durata-green"
                    value={line.type}
                    onChange={(event) => updateLine(line.id, { type: event.target.value })}
                  >
                    {mixAdderTypeOptions.map((type) => (
                      <option key={type} value={type}>{type}</option>
                    ))}
                  </select>
                </label>
                <NumberInput label="Concrete CY" value={concreteCy} readOnly onChange={() => undefined} />
                <NumberInput label="Adder $/CY" value={line.unitCostPerCy} formatOnBlur onChange={(value) => updateLine(line.id, { unitCostPerCy: numberValue(value) })} />
                <MiniTotal label={needsPricing ? "Needs pricing" : "Total"} value={total} />
              </div>
              <div className="mt-2.5 grid items-end gap-2.5 [grid-template-columns:repeat(auto-fit,minmax(240px,1fr))]">
                <Checkbox label="Included" checked={line.included} onChange={(checked) => updateLine(line.id, { included: checked })} />
                <label className="space-y-1 text-sm font-medium text-concrete-900 md:col-span-2">
                  <span>Notes</span>
                  <input
                    className="h-10 w-full rounded-md border border-concrete-100 bg-white px-3 text-sm outline-none focus:border-durata-green"
                    value={line.notes}
                    onChange={(event) => updateLine(line.id, { notes: event.target.value })}
                  />
                </label>
                <button
                  className="rounded-md border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50"
                  type="button"
                  onClick={() => commit(lines.filter((item) => item.id !== line.id))}
                >
                  Remove
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function AssemblyEquipmentPanel({
  assembly,
  rates,
  pumpCostSourceTag,
  updateAssembly,
}: {
  assembly: Assembly;
  rates: DefaultRateTable;
  pumpCostSourceTag: PricingSourceTag;
  updateAssembly: (assemblyId: string, updater: (assembly: Assembly) => Assembly) => void;
}) {
  const turnkey = assembly.pricingMode === "subcontractedTurnkey";
  const equipmentItems = equipmentLineItemsForAssembly(assembly, rates);
  const pumpLineCount = equipmentItems.filter((item) =>
    isPumpEquipmentType(item.type),
  ).length;
  const rentedItems = equipmentItems.filter((item) => item.category === "rented");
  const ownedItems = equipmentItems.filter((item) => item.category === "owned");
  const equipmentSubtotal = equipmentItems.reduce(
    (total, item) => total + equipmentLineTotal(item),
    0,
  );
  const concreteCy = Math.max(0, assembly.quantityInputs.concreteCy);
  const pumpMobilizations = assembly.pumpTruckInputs.tiedToPourCount
    ? assembly.pourCount
    : assembly.pumpTruckInputs.mobilizations;

  function commitEquipmentItems(items: EquipmentLineItem[]) {
    const merged = mergeDuplicatePumpEquipmentItems(items);
    const pumpItem = merged.items.find((item) => isPumpEquipmentType(item.type));
    const equipmentOnlyTotal = nonPumpEquipmentTotal(merged.items);

    updateAssembly(assembly.id, (current) => ({
      ...current,
      equipmentLineItems: merged.items,
      unitCosts: {
        ...current.unitCosts,
        equipment: equipmentOnlyTotal,
      },
      pumpTruckInputs: pumpItem
        ? {
            ...current.pumpTruckInputs,
            mobilizations: Math.max(0, Math.round(pumpItem.quantity)),
            costPerMobilization: pumpItem.rentalRate,
            tiedToPourCount: false,
          }
        : current.pumpTruckInputs,
    } as Assembly));
  }

  function updateItem(itemId: string, patch: Partial<EquipmentLineItem>) {
    commitEquipmentItems(
      equipmentItems.map((item) => {
        if (item.id !== itemId) {
          return item;
        }

        const nextType = patch.type ?? item.type;
        return {
          ...item,
          ...patch,
          type: nextType,
          category: patch.category ?? item.category,
          unit:
            patch.unit && equipmentUnits.includes(patch.unit)
              ? patch.unit
              : item.unit,
          quantity:
            patch.quantity !== undefined
              ? Math.max(0, patch.quantity)
              : item.quantity,
          rentalRate:
            patch.rentalRate !== undefined
              ? Math.max(0, patch.rentalRate)
              : item.rentalRate,
          rentalDuration:
            patch.rentalDuration !== undefined
              ? Math.max(0, patch.rentalDuration)
              : item.rentalDuration,
          deliveryPickupCost:
            patch.deliveryPickupCost !== undefined
              ? Math.max(0, patch.deliveryPickupCost)
              : item.deliveryPickupCost,
          fuelAllowance:
            patch.fuelAllowance !== undefined
              ? Math.max(0, patch.fuelAllowance)
              : item.fuelAllowance,
          internalRate:
            patch.internalRate !== undefined
              ? Math.max(0, patch.internalRate)
              : item.internalRate,
          internalDuration:
            patch.internalDuration !== undefined
              ? Math.max(0, patch.internalDuration)
              : item.internalDuration,
          maintenanceAllowance:
            patch.maintenanceAllowance !== undefined
              ? Math.max(0, patch.maintenanceAllowance)
              : item.maintenanceAllowance,
        };
      }),
    );
  }

  function addEquipmentItem(category: EquipmentCategory) {
    commitEquipmentItems([
      ...equipmentItems,
      createEquipmentLineItem(
        category === "rented" ? "Formwork rental" : "Small tools allowance",
        category,
        assembly,
        rates,
      ),
    ]);
  }

  function removeEquipmentItem(itemId: string) {
    commitEquipmentItems(equipmentItems.filter((item) => item.id !== itemId));
  }

  function resetDefaults() {
    commitEquipmentItems(defaultEquipmentLineItemsForAssembly(assembly, rates));
  }

  return (
    <section className="min-w-0 w-full max-w-full rounded-lg border border-concrete-100 bg-white p-3 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div>
          <h3 className="text-base font-semibold text-concrete-900">
            Equipment
          </h3>
          <p className="mt-1 text-sm text-concrete-500">
            Separate outside rental costs from owned-equipment recovery. Pump truck mobilization is carried as a rented equipment line item.
          </p>
        </div>
      </div>

      {equipmentSubtotal <= 0 ? (
        <p className="mt-4 rounded-md border border-amber-200 bg-amber-50 p-2.5 text-sm font-semibold text-amber-800">
          No equipment cost carried for this assembly
        </p>
      ) : null}
      {pumpMobilizations <= 0 && concreteCy > 0 ? (
        <p className="mt-3 rounded-md border border-amber-200 bg-amber-50 p-2.5 text-sm font-semibold text-amber-800">
          No pump cost carried for concrete placement
        </p>
      ) : null}
      <div className="mt-3 grid gap-3 rounded-md border border-concrete-100 bg-concrete-50 p-2.5 sm:grid-cols-3">
        <MiniTotal label="Rented equipment" value={equipmentSubtotalByCategory(equipmentItems, "rented")} />
        <MiniTotal label="Owned equipment" value={equipmentSubtotalByCategory(equipmentItems, "owned")} />
        <MiniTotal label="Equipment total" value={equipmentSubtotal} />
      </div>
      <details className="mt-3 rounded-md border border-concrete-100 bg-white">
        <summary className="cursor-pointer bg-concrete-50 px-3 py-1.5 text-sm font-bold uppercase tracking-wide text-concrete-700">
          Advanced equipment detail
        </summary>
      <div className="mt-3 grid min-w-0 grid-cols-1 gap-3 xl:grid-cols-2">
        <EquipmentLineItemTable
          title="Rented Equipment"
          category="rented"
          items={rentedItems}
          assembly={assembly}
          rates={rates}
          turnkey={turnkey}
          pumpCostSourceTag={pumpCostSourceTag}
          hasPumpLine={pumpLineCount > 0}
          onAdd={() => addEquipmentItem("rented")}
          onRemove={removeEquipmentItem}
          onUpdate={updateItem}
        />
        <EquipmentLineItemTable
          title="Owned Equipment"
          category="owned"
          items={ownedItems}
          assembly={assembly}
          rates={rates}
          turnkey={turnkey}
          hasPumpLine={pumpLineCount > 0}
          onAdd={() => addEquipmentItem("owned")}
          onRemove={removeEquipmentItem}
          onUpdate={updateItem}
        />
      </div>
      </details>

      <div className="mt-3 flex flex-wrap gap-2.5">
        <button
          type="button"
          disabled={turnkey}
          onClick={resetDefaults}
          className="rounded-md border border-concrete-200 px-4 py-2 text-sm font-semibold text-concrete-700 hover:bg-concrete-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Reset assembly defaults
        </button>
      </div>
    </section>
  );
}

function EquipmentLineItemTable({
  title,
  category,
  items,
  assembly,
  rates,
  turnkey,
  pumpCostSourceTag,
  hasPumpLine,
  onAdd,
  onRemove,
  onUpdate,
}: {
  title: string;
  category: EquipmentCategory;
  items: EquipmentLineItem[];
  assembly: Assembly;
  rates: DefaultRateTable;
  turnkey: boolean;
  pumpCostSourceTag?: PricingSourceTag;
  hasPumpLine: boolean;
  onAdd: () => void;
  onRemove: (itemId: string) => void;
  onUpdate: (itemId: string, patch: Partial<EquipmentLineItem>) => void;
}) {
  const options =
    category === "rented" ? rentedEquipmentTypeOptions : ownedEquipmentTypeOptions;

  return (
    <div className="rounded-lg border border-concrete-100 bg-concrete-50 p-3">
      <div>
        <h4 className="text-sm font-semibold text-concrete-900">{title}</h4>
        <p className="mt-1 text-xs text-concrete-500">
          {category === "rented"
            ? "Outside rental invoices, delivery, pickup, and usage allowances."
            : "Internal recovery for Durata-owned tools and equipment."}
        </p>
      </div>

      <div className="mt-3 space-y-2">
        {items.length === 0 ? (
          <p className="rounded-md border border-amber-200 bg-amber-50 p-2.5 text-sm font-semibold text-amber-800">
            No {category === "rented" ? "rented" : "owned"} equipment carried.
          </p>
        ) : null}

        {items.map((item) => {
          const isPump = isPumpEquipmentType(item.type);

          if (isPump) {
            return (
              <div
                key={item.id}
                className="min-w-0 w-full rounded-md border border-durata-green/20 bg-white p-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2.5">
                  <div>
                    <p className="text-sm font-semibold text-concrete-900">
                      Pump mobilizations: {Math.max(0, Math.round(item.quantity))}
                    </p>
                    <p className="mt-1 text-xs font-medium text-concrete-500">
                      Grouped into one pump line for estimate readability.
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs font-semibold uppercase tracking-wide text-concrete-500">
                      Pump total
                    </p>
                    <p className="text-2xl font-bold text-concrete-900">
                      {money(equipmentLineTotal(item))}
                    </p>
                  </div>
                </div>
                <div className="mt-2.5 grid items-end gap-2.5 [grid-template-columns:repeat(auto-fit,minmax(240px,1fr))]">
                  <NumberInput
                    label="Pump mobilizations"
                    value={item.quantity}
                    disabled={turnkey}
                    onChange={(value) =>
                      onUpdate(item.id, { quantity: numberValue(value) })
                    }
                  />
                  <NumberInput
                    label="Cost per mobilization"
                    value={item.rentalRate}
                    sourceTag={pumpCostSourceTag}
                    disabled={turnkey}
                    formatOnBlur
                    onChange={(value) =>
                      onUpdate(item.id, { rentalRate: numberValue(value) })
                    }
                  />
                  <NumberInput
                    label="Delivery / pickup"
                    value={item.deliveryPickupCost}
                    disabled={turnkey}
                    formatOnBlur
                    onChange={(value) =>
                      onUpdate(item.id, {
                        deliveryPickupCost: numberValue(value),
                      })
                    }
                  />
                  <NumberInput
                    label="Fuel / usage allowance"
                    value={item.fuelAllowance}
                    disabled={turnkey}
                    formatOnBlur
                    onChange={(value) =>
                      onUpdate(item.id, { fuelAllowance: numberValue(value) })
                    }
                  />
                </div>
                <div className="mt-2.5 grid items-end gap-2.5 [grid-template-columns:repeat(auto-fit,minmax(240px,1fr))]">
                <label className="space-y-1 text-sm font-medium text-concrete-900 md:col-span-2">
                    <span>Notes</span>
                    <input
                      value={item.notes}
                      disabled={turnkey}
                      onChange={(event) =>
                        onUpdate(item.id, { notes: event.target.value })
                      }
                      className="w-full rounded-md border border-concrete-200 bg-white px-3 py-2 text-sm text-concrete-900 focus:border-durata-green focus:outline-none focus:ring-2 focus:ring-durata-green/20 disabled:bg-concrete-100"
                      placeholder="Notes"
                    />
                  </label>
                  <button
                    type="button"
                    disabled={turnkey}
                    onClick={() => onRemove(item.id)}
                    className="justify-self-end rounded-md border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Remove
                  </button>
                </div>
              </div>
            );
          }

          return (
            <div
              key={item.id}
              className="min-w-0 w-full rounded-md border border-concrete-100 bg-white p-3"
            >
              <div className="grid items-end gap-2.5 [grid-template-columns:repeat(auto-fit,minmax(240px,1fr))]">
                <label className="space-y-1 text-sm font-medium text-concrete-900 md:col-span-2">
                  <span>Equipment type</span>
                  <select
                    value={item.type}
                    disabled={turnkey}
                    onChange={(event) => {
                      const type = event.target.value;
                      const pump = isPumpEquipmentType(type);
                      onUpdate(item.id, {
                        type,
                        category,
                        quantity: pump
                          ? Math.max(1, assembly.pourCount || 1)
                          : item.quantity,
                        unit: pump ? "EA" : item.unit,
                        rentalRate: pump
                          ? assembly.pumpTruckInputs.costPerMobilization ||
                            rates.pumpMobilizationEach
                          : item.rentalRate,
                      });
                    }}
                    className="w-full rounded-md border border-concrete-200 bg-white px-3 py-2 text-sm text-concrete-900 focus:border-durata-green focus:outline-none focus:ring-2 focus:ring-durata-green/20 disabled:bg-concrete-100"
                  >
                    {options.map((type) => (
                      <option
                        key={type}
                        value={type}
                        disabled={
                          isPumpEquipmentType(type) &&
                          hasPumpLine &&
                          !isPumpEquipmentType(item.type)
                        }
                      >
                        {type}
                      </option>
                    ))}
                  </select>
                  {isPump ? (
                    <span className="inline-flex rounded-full bg-concrete-100 px-2 py-0.5 text-xs font-semibold text-concrete-600">
                      pump cost line
                    </span>
                  ) : null}
                </label>
                <NumberInput
                  label="Quantity"
                  value={item.quantity}
                  disabled={turnkey}
                  onChange={(value) =>
                    onUpdate(item.id, { quantity: numberValue(value) })
                  }
                />
                <label className="space-y-1 text-sm font-medium text-concrete-900">
                  <span>Unit</span>
                  <select
                    value={item.unit}
                    disabled={turnkey}
                    onChange={(event) =>
                      onUpdate(item.id, {
                        unit: event.target.value as EquipmentUnit,
                      })
                    }
                    className="w-full rounded-md border border-concrete-200 bg-white px-3 py-2 text-sm text-concrete-900 focus:border-durata-green focus:outline-none focus:ring-2 focus:ring-durata-green/20 disabled:bg-concrete-100"
                  >
                    {equipmentUnits.map((unit) => (
                      <option key={unit} value={unit}>
                        {unit}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {category === "rented" ? (
                <div className="mt-2.5 grid items-end gap-2.5 [grid-template-columns:repeat(auto-fit,minmax(240px,1fr))]">
                  <NumberInput
                    label="Rental rate"
                    value={item.rentalRate}
                    sourceTag={isPump ? pumpCostSourceTag : undefined}
                    disabled={turnkey}
                    formatOnBlur
                    onChange={(value) =>
                      onUpdate(item.id, { rentalRate: numberValue(value) })
                    }
                  />
                  <NumberInput
                    label="Rental duration"
                    value={item.rentalDuration}
                    disabled={turnkey}
                    onChange={(value) =>
                      onUpdate(item.id, { rentalDuration: numberValue(value) })
                    }
                  />
                  <NumberInput
                    label="Delivery / pickup"
                    value={item.deliveryPickupCost}
                    disabled={turnkey}
                    formatOnBlur
                    onChange={(value) =>
                      onUpdate(item.id, {
                        deliveryPickupCost: numberValue(value),
                      })
                    }
                  />
                  <NumberInput
                    label="Fuel / usage allowance"
                    value={item.fuelAllowance}
                    disabled={turnkey}
                    formatOnBlur
                    onChange={(value) =>
                      onUpdate(item.id, { fuelAllowance: numberValue(value) })
                    }
                  />
                </div>
              ) : (
                <div className="mt-2.5 grid items-end gap-2.5 [grid-template-columns:repeat(auto-fit,minmax(240px,1fr))]">
                  <NumberInput
                    label="Internal rate"
                    value={item.internalRate}
                    disabled={turnkey}
                    formatOnBlur
                    onChange={(value) =>
                      onUpdate(item.id, { internalRate: numberValue(value) })
                    }
                  />
                  <NumberInput
                    label="Estimated hours / days"
                    value={item.internalDuration}
                    disabled={turnkey}
                    onChange={(value) =>
                      onUpdate(item.id, { internalDuration: numberValue(value) })
                    }
                  />
                  <NumberInput
                    label="Fuel allowance"
                    value={item.fuelAllowance}
                    disabled={turnkey}
                    formatOnBlur
                    onChange={(value) =>
                      onUpdate(item.id, { fuelAllowance: numberValue(value) })
                    }
                  />
                  <NumberInput
                    label="Maintenance / wear"
                    value={item.maintenanceAllowance}
                    disabled={turnkey}
                    formatOnBlur
                    onChange={(value) =>
                      onUpdate(item.id, {
                        maintenanceAllowance: numberValue(value),
                      })
                    }
                  />
                </div>
              )}

              <div className="mt-2.5 grid items-end gap-2.5 [grid-template-columns:repeat(auto-fit,minmax(240px,1fr))]">
                <label className="space-y-1 text-sm font-medium text-concrete-900 md:col-span-2">
                  <span>Notes</span>
                  <input
                    value={item.notes}
                    disabled={turnkey}
                    onChange={(event) =>
                      onUpdate(item.id, { notes: event.target.value })
                    }
                    className="w-full rounded-md border border-concrete-200 bg-white px-3 py-2 text-sm text-concrete-900 focus:border-durata-green focus:outline-none focus:ring-2 focus:ring-durata-green/20 disabled:bg-concrete-100"
                    placeholder="Notes"
                  />
                </label>
                <div className="justify-self-end rounded-md border border-concrete-100 bg-concrete-50 px-3 py-2 text-right">
                  <p className="text-xs font-semibold uppercase tracking-wide text-concrete-500">
                    Total
                  </p>
                  <p className="text-lg font-bold text-concrete-900">
                    {money(equipmentLineTotal(item))}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={turnkey}
                  onClick={() => onRemove(item.id)}
                  className="justify-self-end rounded-md border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Remove
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <button
        type="button"
        disabled={turnkey}
        onClick={onAdd}
        className="mt-4 rounded-md bg-durata-green px-4 py-2 text-sm font-semibold text-white hover:bg-durata-green/90 disabled:cursor-not-allowed disabled:opacity-50"
      >
        Add {category === "rented" ? "rented" : "owned"} equipment
      </button>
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
    <div className="rounded-lg border border-concrete-100 bg-concrete-50 p-3">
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
              formatOnBlur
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
            formatOnBlur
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
            formatOnBlur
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
    <section className="rounded-lg border border-concrete-100 bg-white p-3 shadow-sm">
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
        <div className="mt-3 space-y-3">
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

          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-md border border-concrete-100 bg-concrete-50 p-2.5 text-sm">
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
            <table className="w-full border-collapse text-left text-sm [&_td]:break-words [&_th]:break-words">
              <thead className="bg-concrete-50">
                <tr>
                  <th className="border-b border-concrete-100 px-2.5 py-2">Item</th>
                  <th className="border-b border-concrete-100 px-2.5 py-2">Assembly</th>
                  <th className="border-b border-concrete-100 px-2.5 py-2">Qty</th>
                  <th className="border-b border-concrete-100 px-2.5 py-2">Unit</th>
                  <th className="border-b border-concrete-100 px-2.5 py-2">Mapped Qty</th>
                  <th className="border-b border-concrete-100 px-2.5 py-2">Warnings</th>
                </tr>
              </thead>
              <tbody>
                {previewRows.map((row) => (
                  <tr key={row.id}>
                    <td className="border-b border-concrete-100 px-2.5 py-2 font-medium text-concrete-900">
                      {row.itemName || "Unnamed item"}
                    </td>
                    <td className="border-b border-concrete-100 px-2.5 py-2 text-concrete-600">
                      {row.assemblyType || "Not mapped"}
                    </td>
                    <td className="border-b border-concrete-100 px-2.5 py-2 text-concrete-600">
                      {row.quantity || "-"}
                    </td>
                    <td className="border-b border-concrete-100 px-2.5 py-2 text-concrete-600">
                      {row.unit || "-"}
                    </td>
                    <td className="border-b border-concrete-100 px-2.5 py-2 text-concrete-600">
                      {[
                        row.volumeCy ? `${row.volumeCy} CY` : "",
                        row.areaSf ? `${row.areaSf} SF` : "",
                        row.lengthLf ? `${row.lengthLf} LF` : "",
                        row.countEa ? `${row.countEa} EA` : "",
                      ]
                        .filter(Boolean)
                        .join(", ") || "-"}
                    </td>
                    <td className="border-b border-concrete-100 px-2.5 py-2">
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
        <div className="mt-4 rounded-lg border border-dashed border-concrete-100 bg-concrete-50 p-3 text-sm text-concrete-500">
          No CSV loaded yet.
        </div>
      )}
    </section>
  );
}

function EstimatingLogicReviewPanel({
  report,
}: {
  report: EstimatingLogicReviewReport;
}) {
  const statusClass =
    report.status === "Passed"
      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
      : report.status === "Critical Issue"
        ? "border-red-200 bg-red-50 text-red-800"
        : "border-amber-200 bg-amber-50 text-amber-800";
  const reviewGroups = [
    {
      title: "Critical issues",
      items: report.criticalIssues,
      emptyText: "No critical logic issues found.",
      className: "border-red-200 bg-red-50 text-red-800",
    },
    {
      title: "Warnings",
      items: report.warnings,
      emptyText: "No warnings found.",
      className: "border-amber-200 bg-amber-50 text-amber-800",
    },
    {
      title: "Suggestions",
      items: report.suggestions,
      emptyText: "No suggestions at this time.",
      className: "border-concrete-100 bg-white text-concrete-700",
    },
    {
      title: "Passed checks",
      items: report.passedChecks.slice(0, 12),
      emptyText: "No passed checks yet.",
      className: "border-emerald-200 bg-emerald-50 text-emerald-800",
    },
  ];

  return (
    <details className="mt-4 rounded-lg border border-concrete-100 bg-white">
      <summary className="cursor-pointer px-3 py-2">
        <div className="inline-flex w-full flex-wrap items-center justify-between gap-2.5">
          <div>
            <p className="text-sm font-semibold uppercase tracking-wide text-durata-green">
              Estimating Logic Review
            </p>
            <p className="mt-0.5 text-sm text-concrete-500">
              Rule-based reviewer only. It reports issues and cannot change estimate values.
            </p>
          </div>
          <span className={`rounded-full border px-3 py-1 text-xs font-bold ${statusClass}`}>
            {report.status}
          </span>
        </div>
      </summary>
      <div className="border-t border-concrete-100 p-3">
        <div className="grid gap-2.5 sm:grid-cols-4">
          <MiniTotal label="Critical" value={report.criticalIssues.length} plain />
          <MiniTotal label="Warnings" value={report.warnings.length} plain />
          <MiniTotal label="Suggestions" value={report.suggestions.length} plain />
          <MiniTotal label="Passed" value={report.passedChecks.length} plain />
        </div>
        <p className="mt-3 rounded-md border border-concrete-100 bg-concrete-50 p-2.5 text-xs font-semibold text-concrete-600">
          Future AI context is structured in read-only mode with assemblies,
          formulas, quantities, pricing, warnings, manual overrides, and audit
          trail references. No automatic fixes are applied.
        </p>
        <div className="mt-3 grid gap-3 xl:grid-cols-2">
          {reviewGroups.map((group) => (
            <div
              key={group.title}
              className={`rounded-md border p-2.5 ${group.className}`}
            >
              <p className="text-sm font-bold uppercase tracking-wide">
                {group.title}
              </p>
              {group.items.length > 0 ? (
                <ul className="mt-2 space-y-1.5 text-sm font-medium">
                  {group.items.map((item) => (
                    <li key={item.id} className="rounded bg-white/60 p-2">
                      <span className="font-semibold">{item.category}:</span>{" "}
                      {item.assemblyName ? `${item.assemblyName} - ` : ""}
                      {item.message}
                      {item.evidence ? (
                        <span className="mt-1 block text-xs opacity-80">
                          {item.evidence}
                        </span>
                      ) : null}
                      {item.suggestedAction ? (
                        <span className="mt-1 block text-xs font-semibold opacity-90">
                          {item.suggestedAction}
                        </span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-sm font-medium">{group.emptyText}</p>
              )}
            </div>
          ))}
        </div>
      </div>
    </details>
  );
}

function AssemblyQaTesterPanel({
  results,
  activeFilter,
  onFilterChange,
  onRun,
}: {
  results: AssemblyQaTestResult[];
  activeFilter: AssemblyQaFilter;
  onFilterChange: (filter: AssemblyQaFilter) => void;
  onRun: () => void;
}) {
  const summary = {
    total: results.length,
    passed: results.filter((result) => result.status === "Passed").length,
    failed: results.filter((result) => result.status === "Failed").length,
    needsReview: results.filter((result) => result.status === "Needs Review").length,
    criticalIssues: results.reduce(
      (total, result) =>
        total +
        result.warnings.filter((warning) => warning.severity === "critical").length +
        result.failChecks.length,
      0,
    ),
  };
  const filters: AssemblyQaFilter[] = ["All", "Passed", "Failed", "Needs Review"];
  const visibleResults =
    activeFilter === "All"
      ? results
      : results.filter((result) => result.status === activeFilter);

  return (
    <details className="mt-4 rounded-lg border border-concrete-100 bg-white">
      <summary className="cursor-pointer px-3 py-2">
        <div className="inline-flex w-full flex-wrap items-center justify-between gap-2.5">
          <div>
            <p className="text-sm font-semibold uppercase tracking-wide text-durata-green">
              Assembly QA Tester
            </p>
            <p className="mt-0.5 text-sm text-concrete-500">
              Internal review-only test harness. It uses realistic samples and cannot change estimate values.
            </p>
          </div>
          <button
            className="rounded-md bg-durata-green px-3 py-2 text-xs font-bold uppercase tracking-wide text-white hover:bg-concrete-900"
            type="button"
            onClick={(event) => {
              event.preventDefault();
              onRun();
            }}
          >
            Run Assembly QA Tests
          </button>
        </div>
      </summary>
      <div className="border-t border-concrete-100 p-3">
        {results.length === 0 ? (
          <div className="rounded-md border border-dashed border-concrete-200 bg-concrete-50 p-3 text-sm font-medium text-concrete-600">
            Run the tester to backcheck every assembly type against sample
            quantities, default assumptions, warnings, and pricing totals.
          </div>
        ) : (
          <>
            <div className="grid gap-2.5 sm:grid-cols-5">
              <MiniTotal label="Tested" value={summary.total} plain />
              <MiniTotal label="Passed" value={summary.passed} plain />
              <MiniTotal label="Failed" value={summary.failed} plain />
              <MiniTotal label="Needs Review" value={summary.needsReview} plain />
              <MiniTotal label="Critical Issues" value={summary.criticalIssues} plain />
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              {filters.map((filter) => (
                <button
                  key={filter}
                  className={`rounded-md border px-3 py-2 text-xs font-bold uppercase tracking-wide ${
                    activeFilter === filter
                      ? "border-durata-green bg-durata-green text-white"
                      : "border-concrete-100 bg-white text-concrete-600 hover:border-durata-green hover:text-durata-green"
                  }`}
                  type="button"
                  onClick={() => onFilterChange(filter)}
                >
                  {filter}
                </button>
              ))}
            </div>

            <div className="mt-3 space-y-3">
              {visibleResults.map((result) => (
                <AssemblyQaResultCard key={result.id} result={result} />
              ))}
            </div>
          </>
        )}
      </div>
    </details>
  );
}

function AssemblyQaResultCard({ result }: { result: AssemblyQaTestResult }) {
  const statusClass =
    result.status === "Passed"
      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
      : result.status === "Failed"
        ? "border-red-200 bg-red-50 text-red-800"
        : "border-amber-200 bg-amber-50 text-amber-800";

  return (
    <details className="rounded-lg border border-concrete-100 bg-concrete-50">
      <summary className="cursor-pointer px-3 py-2">
        <div className="inline-flex w-full flex-wrap items-center justify-between gap-2.5">
          <div>
            <p className="text-sm font-bold text-concrete-900">
              {result.assemblyType}
            </p>
            <p className="mt-0.5 text-xs font-semibold text-concrete-500">
              {result.explanation}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
            <span className={`rounded-full border px-3 py-1 ${statusClass}`}>
              {result.status}
            </span>
            <span className="rounded-full border border-concrete-100 bg-white px-3 py-1 text-concrete-700">
              {result.warnings.length} warnings
            </span>
          </div>
        </div>
      </summary>
      <div className="border-t border-concrete-100 p-3">
        <div className="grid gap-2.5 md:grid-cols-4">
          <QaMetric label="Concrete CY" value={result.concreteCy.toFixed(2)} />
          <QaMetric label="Rebar tons" value={result.rebarTons.toFixed(2)} />
          <QaMetric label="Total cost" value={money(result.totalCost)} />
          <QaMetric
            label="Sell / Margin"
            value={`${money(result.sellPrice)} / ${result.marginPercent.toFixed(1)}%`}
          />
        </div>

        <div className="mt-3 grid gap-3 xl:grid-cols-2">
          <QaMiniList title="Sample inputs used" items={result.sampleInputs} />
          <QaMiniList title="Rebar mode" items={[result.rebarMode]} />
          <QaMiniList title="Accessory quantities calculated" items={result.accessorySummary} />
          <QaMiniList title="Formwork assumptions" items={result.formworkAssumptions} />
          <QaMiniList title="Labor assumptions" items={result.laborAssumptions} />
          <QaMiniList title="Pump/equipment assumptions" items={result.pumpEquipmentAssumptions} />
          <QaMiniList
            title="Pass/fail checks"
            items={[
              ...result.failChecks.map((item) => `Failed: ${item}`),
              ...result.reviewChecks.map((item) => `Review: ${item}`),
              ...result.passChecks.slice(0, 6).map((item) => `Passed: ${item}`),
            ]}
          />
        </div>

        {result.warnings.length > 0 ? (
          <div className="mt-3 rounded-md border border-amber-200 bg-white p-2.5">
            <p className="text-sm font-bold uppercase tracking-wide text-concrete-700">
              Warnings Triggered
            </p>
            <ul className="mt-2 space-y-1.5">
              {result.warnings.map((warning) => (
                <li
                  key={warning.id}
                  className={`rounded-md border p-2 text-sm ${warningSeverityClass(warning.severity)}`}
                >
                  <WarningMessage warning={warning} />
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="mt-3 rounded-md border border-emerald-200 bg-emerald-50 p-2.5 text-sm font-semibold text-emerald-800">
            No warnings triggered for this sample.
          </p>
        )}
      </div>
    </details>
  );
}

function QaMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-concrete-100 bg-white p-2.5">
      <p className="text-xs font-bold uppercase tracking-wide text-concrete-500">
        {label}
      </p>
      <p className="mt-1 break-words text-lg font-bold text-concrete-900">
        {value}
      </p>
    </div>
  );
}

function SeniorEstimatorReviewPanel({
  benchmarks,
  mode,
  reviewItems,
  workflow,
}: {
  benchmarks: AssemblyBenchmarkRange[];
  mode: "beginner" | "advanced";
  reviewItems: SeniorEstimatorReviewItem[];
  workflow: ReturnType<typeof getAssemblyWorkflowIntelligence>;
}) {
  const visibleItems = reviewItems
    .filter((item) => item.severity !== "passed")
    .slice(0, mode === "beginner" ? 4 : 8);
  const normalBenchmarkCount = benchmarks.filter(
    (benchmark) => benchmark.status === "normal",
  ).length;
  const benchmarkIssueCount = benchmarks.filter(
    (benchmark) =>
      benchmark.status === "low" || benchmark.status === "high",
  ).length;
  const recommendedMissing = workflow.recommendedAccessories.filter(
    (item) => !item.selected,
  );

  return (
    <details className="mt-2.5 rounded-md border border-concrete-200 bg-white p-2.5">
      <summary className="cursor-pointer text-sm font-bold text-concrete-900">
        Senior Estimator Review
        {visibleItems.length > 0 ? (
          <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">
            {visibleItems.length} items
          </span>
        ) : (
          <span className="ml-2 rounded-full bg-durata-green/10 px-2 py-0.5 text-xs font-semibold text-durata-green">
            clean
          </span>
        )}
      </summary>
      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <div className="rounded-md border border-concrete-100 bg-concrete-50 p-3">
          <p className="text-xs font-bold uppercase tracking-wide text-concrete-500">
            What I would review first
          </p>
          {visibleItems.length > 0 ? (
            <ul className="mt-2 space-y-1.5 text-sm font-semibold text-concrete-800">
              {visibleItems.map((item) => (
                <li
                  key={item.id}
                  className={`rounded-md border px-2 py-1.5 ${warningSeverityClass(
                    item.severity === "passed" ? "info" : item.severity,
                  )}`}
                >
                  <span className="block">{item.message}</span>
                  {mode === "advanced" ? (
                    <span className="mt-1 block text-xs font-medium opacity-80">
                      Why: {item.why}
                      {item.typicalRange ? ` Typical: ${item.typicalRange}` : ""}
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm font-semibold text-durata-green">
              No major estimating gaps surfaced for this assembly.
            </p>
          )}
        </div>

        <div className="rounded-md border border-concrete-100 bg-concrete-50 p-3">
          <p className="text-xs font-bold uppercase tracking-wide text-concrete-500">
            Benchmarks
          </p>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            <MiniTotal label="Within range" value={normalBenchmarkCount} plain />
            <MiniTotal label="Needs review" value={benchmarkIssueCount} plain />
          </div>
          {mode === "advanced" && benchmarks.length > 0 ? (
            <ul className="mt-2 space-y-1 text-xs font-semibold text-concrete-700">
              {benchmarks.map((benchmark) => (
                <li key={benchmark.id} className="flex flex-wrap justify-between gap-2 rounded border border-concrete-100 bg-white px-2 py-1">
                  <span>{benchmark.label}</span>
                  <span>
                    {benchmark.value === null
                      ? "N/A"
                      : `${benchmark.value.toFixed(2)} ${benchmark.unit}`}{" "}
                    ({benchmark.status})
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        <div className="rounded-md border border-concrete-100 bg-white p-3 lg:col-span-2">
          <p className="text-xs font-bold uppercase tracking-wide text-concrete-500">
            Guided workflow
          </p>
          <div className="mt-2 grid gap-2 md:grid-cols-3">
            <p className="rounded-md bg-concrete-50 p-2 text-sm font-semibold text-concrete-700">
              {workflow.formworkRecommendation}
            </p>
            <p className="rounded-md bg-concrete-50 p-2 text-sm font-semibold text-concrete-700">
              {workflow.placementRecommendation}
            </p>
            <p className="rounded-md bg-concrete-50 p-2 text-sm font-semibold text-concrete-700">
              {recommendedMissing.length > 0
                ? `Likely missing: ${recommendedMissing
                    .slice(0, 3)
                    .map((item) => item.label)
                    .join(", ")}`
                : "Recommended accessories are represented or not required."}
            </p>
          </div>
          {mode === "advanced" && workflow.hiddenBeginnerDetails.length > 0 ? (
            <p className="mt-2 text-xs font-semibold text-concrete-500">
              Beginner mode hides: {workflow.hiddenBeginnerDetails.join(" ")}
            </p>
          ) : null}
        </div>
      </div>
    </details>
  );
}

function AssemblyRecommendationsPanel({
  assembly,
  rates,
  updateAssembly,
}: {
  assembly: Assembly;
  rates: DefaultRateTable;
  updateAssembly: (
    assemblyId: string,
    updater: (assembly: Assembly) => Assembly,
  ) => void;
}) {
  const accessoryRecommendations = accessoryRecommendationsForAssembly(assembly, rates);
  const pumpRecommendations = pumpRecommendationsForAssembly(assembly, rates);
  const equipmentRecommendations = equipmentRecommendationsForAssembly(assembly, rates);
  const hasRecommendations =
    accessoryRecommendations.length > 0 ||
    pumpRecommendations.length > 0 ||
    equipmentRecommendations.length > 0;

  if (!hasRecommendations) {
    return null;
  }

  function applyAccessories() {
    const lines = accessoryRecommendations.map((recommendation) => recommendation.line);
    updateAssembly(assembly.id, (current) => {
      const nextAssembly = {
        ...current,
        accessoryLineItems: mergeMissingAccessoryLines(
          current.accessoryLineItems ?? [],
          lines,
        ),
      };

      return {
        ...nextAssembly,
        calculatedTotals: calculateAssemblyTotals(nextAssembly),
      };
    });
  }

  function applyPumpPlacement() {
    const lines = pumpRecommendations.map((recommendation) => recommendation.line);
    updateAssembly(assembly.id, (current) => {
      const currentLines = current.pumpPlacementLineItems ?? [];
      const nextAssembly = {
        ...current,
        pumpPlacementLineItems: [
          ...currentLines,
          ...lines.filter(
            (line) =>
              !currentLines.some((currentLine) => currentLine.type === line.type),
          ),
        ],
      };

      return {
        ...nextAssembly,
        calculatedTotals: calculateAssemblyTotals(nextAssembly),
      };
    });
  }

  function applyEquipment() {
    const lines = equipmentRecommendations.map((recommendation) => recommendation.line);
    updateAssembly(assembly.id, (current) => {
      const currentLines =
        ((current as AssemblyWithEquipmentLineItems).equipmentLineItems ?? []);
      const nextAssembly = {
        ...current,
        equipmentLineItems: [
          ...currentLines,
          ...lines.filter(
            (line) =>
              !currentLines.some(
                (currentLine) =>
                  currentLine.type === line.type &&
                  currentLine.category === line.category,
              ),
          ),
        ],
      } as Assembly;

      return {
        ...nextAssembly,
        calculatedTotals: calculateAssemblyTotals(nextAssembly),
      };
    });
  }

  const renderRecommendationList = <T,>(
    title: string,
    recommendations: Array<AssemblyRecommendationLine<T>>,
    actionLabel: string,
    onApply: () => void,
  ) =>
    recommendations.length > 0 ? (
      <div className="rounded-md border border-concrete-100 bg-white p-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-concrete-900">{title}</p>
            <p className="text-xs text-concrete-500">
              Recommended, optional, and not included in cost until applied.
            </p>
          </div>
          <button
            className="rounded-md border border-durata-green bg-white px-3 py-2 text-xs font-semibold text-durata-green hover:bg-durata-green hover:text-white"
            type="button"
            onClick={onApply}
          >
            {actionLabel}
          </button>
        </div>
        <div className="mt-3 grid gap-2 md:grid-cols-2">
          {recommendations.map((recommendation) => (
            <div
              key={recommendation.id}
              className="rounded border border-concrete-100 bg-concrete-50 p-2"
            >
              <p className="text-sm font-semibold text-concrete-900">
                {recommendation.label}
              </p>
              <p className="mt-1 text-xs text-concrete-600">
                {recommendation.reason}
              </p>
            </div>
          ))}
        </div>
      </div>
    ) : null;

  return (
    <section className="rounded-lg border border-yellow-200 bg-yellow-50 p-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-concrete-900">
            Suggested scope to review
          </h3>
          <p className="text-xs text-concrete-600">
            The engine is recommending scope only. Nothing below is priced until
            you apply it.
          </p>
        </div>
        <span className="rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-yellow-800">
          Review before pricing
        </span>
      </div>
      <div className="mt-3 grid gap-3">
        {renderRecommendationList(
          "Accessories",
          accessoryRecommendations,
          "Apply accessory suggestions",
          applyAccessories,
        )}
        {renderRecommendationList(
          "Concrete placement",
          pumpRecommendations,
          "Apply placement suggestion",
          applyPumpPlacement,
        )}
        {renderRecommendationList(
          "Equipment",
          equipmentRecommendations,
          "Apply equipment suggestions",
          applyEquipment,
        )}
      </div>
    </section>
  );
}

function QaMiniList({ title, items }: { title: string; items: string[] }) {
  return (
    <div className="rounded-md border border-concrete-100 bg-white p-2.5">
      <p className="text-xs font-bold uppercase tracking-wide text-concrete-500">
        {title}
      </p>
      <ul className="mt-2 space-y-1 text-sm font-medium text-concrete-700">
        {items.length > 0 ? (
          items.map((item) => <li key={item}>{item}</li>)
        ) : (
          <li className="text-concrete-400">No items reported</li>
        )}
      </ul>
    </div>
  );
}

function warningSeverityClass(severity: GuardrailWarning["severity"]) {
  if (severity === "critical") {
    return "border-red-200 bg-red-50 text-red-800";
  }

  if (severity === "info") {
    return "border-blue-200 bg-blue-50 text-blue-800";
  }

  return "border-amber-200 bg-amber-50 text-amber-800";
}

function WarningMessage({
  warning,
  compact = false,
}: {
  warning: GuardrailWarning;
  compact?: boolean;
}) {
  return (
    <span className="block">
      <span className="font-semibold">{warning.message}</span>
      <span className="ml-2 rounded-full bg-white/70 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide">
        {warning.severity ?? "warning"}
      </span>
      {typeof warning.confidence === "number" ? (
        <span className="ml-1 rounded-full bg-white/70 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide">
          {warning.confidence}% confidence
        </span>
      ) : null}
      {!compact && (warning.why || warning.typicalRange) ? (
        <span className="mt-1 block text-xs font-medium opacity-85">
          {warning.why ? `Why: ${warning.why}` : ""}
          {warning.why && warning.typicalRange ? " " : ""}
          {warning.typicalRange ? `Typical range: ${warning.typicalRange}` : ""}
        </span>
      ) : null}
    </span>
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
    <div className="rounded-lg border border-concrete-100 bg-white p-3 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xl font-semibold text-concrete-900">Risk Checklist</h2>
        <span className="rounded-full bg-concrete-50 px-3 py-1 text-xs font-semibold text-concrete-500">
          {activeCount} flagged
        </span>
      </div>
      <div className="mt-3 space-y-2.5">
        {flags.map((flag) => (
          <div key={flag.id} className="space-y-2 rounded-md border border-concrete-100 p-2.5">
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
  pumpCostSourceTag,
  onModeChange,
  onPumpChange,
}: {
  mode: PumpPricingMode;
  projectPourCount: number;
  pumpInputs: PumpTruckInputs;
  pumpCostSourceTag: PricingSourceTag;
  onModeChange: (mode: PumpPricingMode) => void;
  onPumpChange: (field: keyof PumpTruckInputs, value: string | boolean) => void;
}) {
  const mobilizations = pumpInputs.tiedToPourCount
    ? projectPourCount
    : pumpInputs.mobilizations;

  return (
    <section className="rounded-lg border border-concrete-100 bg-white p-3 shadow-sm">
      <div className="grid gap-4 lg:grid-cols-4">
        <label className="space-y-2 text-sm font-medium text-concrete-900">
          <span>Pump truck pricing</span>
          <select
            className="h-11 w-full rounded-md border border-concrete-100 px-3 text-sm font-semibold text-concrete-900 outline-none focus:border-durata-green"
            value={mode}
            onChange={(event) => onModeChange(event.target.value as PumpPricingMode)}
          >
            <option value="assembly">Per assembly (recommended)</option>
            <option value="project">Project-level override</option>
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
          sourceTag={pumpCostSourceTag}
          disabled={mode !== "project"}
          formatOnBlur
          onChange={(value) => onPumpChange("costPerMobilization", value)}
        />
        <div className="rounded-md border border-concrete-100 bg-concrete-50 p-2.5">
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
          Project-level pump mobilizations are an override. Use carefully.
        </p>
      ) : (
        <p className="mt-3 text-sm text-concrete-500">
          Total pump cost is based on the sum of assembly pump mobilizations.
        </p>
      )}
    </section>
  );
}

function RateTableEditor({
  rates,
  defaultPricingSourceTag,
  onChange,
  onConcreteMixChange,
  onAccessoryMaterialChange,
  onConcreteAdditiveChange,
  onFiberReinforcementChange,
  onAdditionalAccessoryChange,
}: {
  rates: DefaultRateTable;
  defaultPricingSourceTag: PricingSourceTag;
  onChange: (field: keyof DefaultRateTable, value: string) => void;
  onConcreteMixChange: (mix: ConcreteMixKey, value: string) => void;
  onAccessoryMaterialChange: (material: AccessoryMaterialKey, value: string) => void;
  onConcreteAdditiveChange: (additive: ConcreteAdditiveKey, value: string) => void;
  onFiberReinforcementChange: (fiber: FiberReinforcementKey, value: string) => void;
  onAdditionalAccessoryChange: (
    accessory: AdditionalAccessoryKey,
    value: string,
  ) => void;
}) {
  const [openPricingCategories, setOpenPricingCategories] = useState({
    concrete: true,
    reinforcement: false,
    slabAccessories: false,
    formwork: false,
    equipment: false,
  });
  const baselineRateInputs = (keys: (typeof defaultRateLabels)[number]["key"][]) =>
    defaultRateLabels
      .filter((rate) => keys.includes(rate.key))
      .map((rate) => (
        <NumberInput
          key={rate.key}
          label={`${rate.label} ${rate.unit}`}
          value={rates[rate.key]}
          sourceTag={defaultPricingSourceTag}
          formatOnBlur
          onChange={(value) => onChange(rate.key, value)}
        />
      ));
  const accessoryMaterialInputs = (materials: AccessoryMaterialKey[]) =>
    materials.map((material) => (
      <NumberInput
        key={material}
        label={`${accessoryMaterialLabels[material]} $/${accessoryMaterialUnits[material]}`}
        value={rates.accessoryMaterialPrices[material]}
        sourceTag={defaultPricingSourceTag}
        formatOnBlur
        onChange={(value) => onAccessoryMaterialChange(material, value)}
      />
    ));
  const additionalAccessoryInputs = (accessories: AdditionalAccessoryKey[]) =>
    accessories.map((accessory) => (
      <NumberInput
        key={accessory}
        label={`${additionalAccessoryLabels[accessory]} $/${additionalAccessoryUnits[accessory]}`}
        value={rates.additionalAccessoryPrices[accessory]}
        sourceTag={defaultPricingSourceTag}
        formatOnBlur
        onChange={(value) => onAdditionalAccessoryChange(accessory, value)}
      />
    ));
  const pricingCategory = (
    key: keyof typeof openPricingCategories,
    title: string,
    description: string,
    children: React.ReactNode,
  ) => (
    <div className="rounded-lg border border-concrete-100 bg-concrete-50">
      <button
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
        type="button"
        onClick={() =>
          setOpenPricingCategories((current) => ({
            ...current,
            [key]: !current[key],
          }))
        }
      >
        <span>
          <span className="block text-sm font-semibold uppercase tracking-wide text-durata-green">
            {title}
          </span>
          <span className="mt-1 block text-sm font-medium text-concrete-500">
            {description}
          </span>
        </span>
        <span className="rounded-md border border-concrete-100 bg-white px-3 py-1 text-xs font-semibold text-concrete-700">
          {openPricingCategories[key] ? "Collapse" : "Expand"}
        </span>
      </button>
      {openPricingCategories[key] ? (
        <div className="border-t border-concrete-100 p-3">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {children}
          </div>
        </div>
      ) : null}
    </div>
  );

  return (
    <section className="rounded-lg border border-concrete-100 bg-white p-3 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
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
      <div className="mt-3 space-y-2.5">
        {pricingCategory(
          "concrete",
          "Concrete Pricing",
          "Mix designs, concrete baseline, labor rate, and CY mix adders.",
          <>
            {baselineRateInputs(["concretePerCy", "laborRatePerHour"])}
          {concreteMixOptions.map((mix) => (
            <NumberInput
              key={mix}
              label={`${concreteMixLabels[mix]} $/CY`}
              value={rates.concreteMixPrices[mix]}
              sourceTag={defaultPricingSourceTag}
              formatOnBlur
              onChange={(value) => onConcreteMixChange(mix, value)}
            />
          ))}
          {concreteAdditiveOptions.map((additive) => (
            <NumberInput
              key={additive}
              label={`${concreteAdditiveLabels[additive]} $/CY`}
              value={rates.concreteAdditivePrices[additive]}
              sourceTag={defaultPricingSourceTag}
              formatOnBlur
              onChange={(value) => onConcreteAdditiveChange(additive, value)}
            />
          ))}
          </>,
        )}
        {pricingCategory(
          "reinforcement",
          "Reinforcement Pricing",
          "Rebar, wire mesh, dowels, bolsters, caps, and fiber defaults.",
          <>
            {baselineRateInputs(["rebarPerTon", "weldedWireFabricPerSf", "dowelEach"])}
            {accessoryMaterialInputs([
              "rebar3x20",
              "rebar4x20",
              "rebar5x20",
              "rebar6x20",
              "mesh6x6W14",
              "mesh6x6W21",
              "mesh6x6W29",
              "mesh4x4W4",
              "rebarCaps",
              "slabBolster1",
              "slabBolster15",
              "slabBolster2",
              "slabBolster3",
            ])}
            {additionalAccessoryInputs(["dowelBaskets", "smoothDowels"])}
          {fiberReinforcementOptions.map((fiber) => (
            <NumberInput
              key={fiber}
              label={`${fiberReinforcementLabels[fiber]} $/CY`}
              value={rates.fiberReinforcementPrices[fiber]}
              sourceTag={defaultPricingSourceTag}
              formatOnBlur
              onChange={(value) => onFiberReinforcementChange(fiber, value)}
            />
          ))}
          </>,
        )}
        {pricingCategory(
          "slabAccessories",
          "Slab Accessories",
          "Vapor barrier, insulation, sawcutting, cure, sealer, joints, anchors, and blockouts.",
          <>
            {baselineRateInputs([
              "vaporBarrierPerSf",
              "rigidInsulationPerSf",
              "anchorBoltEach",
              "waterstopPerLf",
              "keywayPerLf",
              "sawcutPerLf",
              "curingCompoundPerSf",
            ])}
            {accessoryMaterialInputs([
              "poly6Mil20x100",
              "poly10Mil20x100",
              "yellowGuard10Mil14x210",
              "yellowGuard15Mil14x140",
              "stego10Mil14x210",
              "stego15Mil14x140",
              "stegoTape4x180",
              "fiberExpansionBoard12",
            ])}
            {additionalAccessoryInputs([
              "keyway",
              "sawcut",
              "expansionJoint",
              "controlJointFiller",
              "cureCompound",
              "sealer",
              "anchorBolts",
              "sleevesBlockoutsAllowance",
              "waterstop",
              "concreteWashoutAllowance",
              "smallToolsConsumablesAllowance",
            ])}
          </>,
        )}
        {pricingCategory(
          "formwork",
          "Formwork Materials",
          "Lumber, plywood, chamfer, form release, nails, line, paint, and chalk.",
          <>
            {accessoryMaterialInputs([
              "spf2x4x16",
              "spf2x6x16",
              "spf2x8x16",
              "syp2x12x16",
              "cdxPlywood34",
              "bboesPlyform34",
              "phenolicPlywood34",
              "duplexNails50Lb",
              "markingPaint",
              "markingChalk5Lb",
              "masonLine500Ft",
            ])}
            {additionalAccessoryInputs(["chamferStrip", "formRelease"])}
          </>,
        )}
        {pricingCategory(
          "equipment",
          "Equipment Pricing",
          "Pump mobilization, equipment allowance, and small-tool baseline.",
          <>
            {baselineRateInputs(["pumpMobilizationEach", "equipmentAllowance"])}
            {additionalAccessoryInputs(["smallToolsConsumablesAllowance"])}
          </>,
        )}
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

function ChallengeList({
  title,
  items,
  emptyText,
}: {
  title: string;
  items: string[];
  emptyText: string;
}) {
  return (
    <div className="rounded-md bg-white p-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-concrete-500">
        {title}
      </p>
      {items.length > 0 ? (
        <ul className="mt-2 space-y-1 text-sm font-medium text-amber-800">
          {items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm font-medium text-emerald-700">{emptyText}</p>
      )}
    </div>
  );
}

function AssemblyDetailsSection({
  title,
  children,
  defaultOpen = false,
}: {
  title: string;
  children: React.ReactNode;
  defaultOpen?: boolean;
}) {
  return (
    <details
      className="mt-4 min-w-0 w-full max-w-full overflow-hidden rounded-lg border border-concrete-200 bg-concrete-50 shadow-sm"
      open={defaultOpen}
    >
      <summary className="cursor-pointer border-b border-concrete-200 bg-concrete-900 px-4 py-2 text-sm font-bold uppercase tracking-wide text-white">
        {title}
      </summary>
      <div className="min-w-0 space-y-2.5 p-2.5">
        {children}
      </div>
    </details>
  );
}

function InputPanel({
  title,
  children,
  columns = "two",
}: {
  title: string;
  children: React.ReactNode;
  columns?: "two" | "wide";
}) {
  const gridClass = "lg:grid-cols-2";

  return (
    <div className="min-w-0 w-full max-w-full rounded-lg border border-concrete-100 bg-white p-3">
      <h3 className="break-words text-sm font-semibold uppercase tracking-wide text-durata-green">
        {title}
      </h3>
      <div className={`mt-3 grid min-w-0 gap-3 ${gridClass}`}>
        {children}
      </div>
    </div>
  );
}

function CollapsibleSection({
  title,
  open,
  onToggle,
  children,
  className = "",
}: {
  title: string;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
  className?: string;
}) {
  if (className.split(" ").includes("hidden")) {
    return null;
  }

  return (
    <section
      className={`min-w-0 w-full max-w-full rounded-lg border border-concrete-100 bg-white shadow-sm ${className}`}
    >
      <button
        aria-expanded={open}
        className="flex w-full min-w-0 flex-wrap items-center justify-between gap-3 px-4 py-3 text-left"
        type="button"
        onClick={onToggle}
      >
        <h2 className="min-w-0 break-words text-xl font-semibold text-concrete-900">{title}</h2>
        <span className="rounded-md border border-concrete-100 px-3 py-1 text-xs font-semibold text-concrete-700">
          {open ? "Collapse" : "Expand"}
        </span>
      </button>
      {open ? <div className="border-t border-concrete-100 p-3">{children}</div> : null}
    </section>
  );
}

function TextInput({
  label,
  value,
  onChange,
  type = "text",
  required = false,
  missing = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  required?: boolean;
  missing?: boolean;
}) {
  return (
    <label className="min-w-0 max-w-full space-y-2 text-sm font-medium text-concrete-900">
      <span className="flex min-w-0 flex-wrap items-center gap-2 break-words">
        {label}
        {required ? (
          <span className="text-xs font-semibold text-amber-700">Required</span>
        ) : null}
      </span>
      <input
        className={`h-11 w-full min-w-0 max-w-full rounded-md border bg-white px-3 text-sm outline-none transition focus:border-durata-green focus:ring-1 focus:ring-durata-green/15 ${
          missing ? "border-amber-300" : "border-concrete-100"
        }`}
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

function SelectInput({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
}) {
  return (
    <label className="min-w-0 max-w-full space-y-2 text-sm font-medium text-concrete-900">
      <span className="block min-w-0 break-words">{label}</span>
      <select
        className="h-11 w-full min-w-0 max-w-full rounded-md border border-concrete-100 bg-white px-3 text-sm font-semibold text-concrete-900 outline-none focus:border-durata-green"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {options.map((option) => (
          <option key={option} value={option}>
            {option || "Select"}
          </option>
        ))}
      </select>
    </label>
  );
}

function NumberInput({
  label,
  value,
  onChange,
  inputId,
  sourceTag,
  disabled = false,
  readOnly = false,
  imported = false,
  suggested = false,
  formatOnBlur = false,
  required = false,
  missing = false,
  allowNegative = false,
  onEnterKey,
}: {
  label: string;
  value: number;
  onChange: (value: string) => void;
  inputId?: string;
  sourceTag?: PricingSourceTag;
  disabled?: boolean;
  readOnly?: boolean;
  imported?: boolean;
  suggested?: boolean;
  formatOnBlur?: boolean;
  required?: boolean;
  missing?: boolean;
  allowNegative?: boolean;
  onEnterKey?: () => void;
}) {
  const [displayValue, setDisplayValue] = useState(
    formatOnBlur ? value.toFixed(2) : String(value),
  );
  const [isFocused, setIsFocused] = useState(false);

  useEffect(() => {
    if (!isFocused) {
      setDisplayValue(formatOnBlur ? value.toFixed(2) : String(value));
    }
  }, [formatOnBlur, isFocused, value]);

  function normalizeInput(rawValue: string) {
    if (rawValue === "") {
      return "";
    }

    const unsignedValue = allowNegative
      ? rawValue.replace(/(?!^)-/g, "")
      : rawValue.replace(/-/g, "");
    const normalized = unsignedValue.replace(/^0+(?=\d)/, "");

    return normalized === "" ? "0" : normalized;
  }

  function handleChange(rawValue: string) {
    const normalizedValue = normalizeInput(rawValue);

    setDisplayValue(normalizedValue);

    if (normalizedValue === "") {
      return;
    }

    const numericValue = allowNegative
      ? Number(normalizedValue)
      : Math.max(0, Number(normalizedValue));

    onChange(
      !Number.isFinite(numericValue)
        ? "0"
        : String(numericValue),
    );
  }

  function handleFocus(event: FocusEvent<HTMLInputElement>) {
    const input = event.currentTarget;

    setIsFocused(true);

    if (value === 0) {
      setDisplayValue("");
      return;
    }

    requestAnimationFrame(() => input.select());
  }

  function handleBlur() {
    setIsFocused(false);

    if (displayValue.trim() === "") {
      setDisplayValue(formatOnBlur ? "0.00" : "0");
      onChange("0");
      return;
    }

    const numericValue = Number(displayValue);
    const safeValue = Number.isFinite(numericValue)
      ? allowNegative
        ? numericValue
        : Math.max(0, numericValue)
      : 0;
    const nextValue = formatOnBlur ? safeValue.toFixed(2) : String(safeValue);

    setDisplayValue(nextValue);
    onChange(String(safeValue));
  }

  return (
    <label className="min-w-0 max-w-full space-y-2 text-sm font-medium text-concrete-900">
      <span className="flex min-w-0 flex-wrap items-center gap-2 break-words">
        {label}
        {required ? (
          <span className="text-xs font-semibold text-amber-700">Required</span>
        ) : null}
        {imported ? (
          <span className="rounded-full bg-durata-green/10 px-2 py-0.5 text-xs font-semibold text-durata-green">
            Imported
          </span>
        ) : null}
        {suggested ? (
          <span className="rounded-full bg-durata-green/10 px-2 py-0.5 text-xs font-semibold text-durata-green">
            Suggested
          </span>
        ) : null}
        {sourceTag ? <PricingSourceBadge source={sourceTag} /> : null}
      </span>
      <input
        id={inputId}
        className={`h-11 w-full min-w-0 max-w-full rounded-md border bg-white px-3 text-sm outline-none transition focus:border-durata-green focus:ring-1 focus:ring-durata-green/15 read-only:text-concrete-600 disabled:bg-white disabled:text-concrete-500 ${
          missing
            ? "border-amber-300"
            : suggested
              ? "border-durata-green/40"
              : "border-concrete-100"
        }`}
        disabled={disabled}
        min={allowNegative ? undefined : "0"}
        readOnly={readOnly}
        step="0.01"
        type="number"
        value={displayValue}
        onBlur={handleBlur}
        onChange={(event) => handleChange(event.target.value)}
        onFocus={handleFocus}
        onKeyDown={(event) => {
          if (event.key === "Enter" && onEnterKey) {
            event.preventDefault();
            onEnterKey();
          }
        }}
      />
    </label>
  );
}

function PricingSourceBadge({ source }: { source: PricingSourceTag }) {
  if (source === "default baseline") {
    return null;
  }

  const className =
    source === "manual override"
      ? "bg-amber-50 text-amber-800"
      : source === "regional price book"
        ? "bg-durata-green/10 text-durata-green"
        : source === "imported supplier sheet"
          ? "bg-durata-green/10 text-durata-green"
          : "bg-concrete-100 text-concrete-600";

  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${className}`}>
      {source}
    </span>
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
    <label className="flex min-w-0 max-w-full flex-wrap items-center gap-2 text-sm font-medium text-concrete-900">
      <input
        className="h-4 w-4 accent-durata-green"
        checked={checked}
        disabled={disabled}
        type="checkbox"
        onChange={(event) => onChange(event.target.checked)}
      />
      <span className="min-w-0 break-words">{label}</span>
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
    <div className="rounded-lg border border-concrete-100 bg-white p-3 shadow-sm">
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

function MiniTotal({
  label,
  value,
  plain = false,
}: {
  label: string;
  value: number;
  plain?: boolean;
}) {
  const highlighted = label.toLowerCase().includes("total") || label.toLowerCase().includes("assembly cost");

  return (
    <div
      className={
        highlighted
          ? "min-w-0 max-w-full rounded-md border border-concrete-300 bg-concrete-200 px-2.5 py-1.5"
          : "min-w-0 max-w-full px-1 py-0.5"
      }
    >
      <p className="break-words text-xs font-semibold uppercase tracking-wide text-concrete-500">
        {label}
      </p>
      <p
        className={`mt-1 font-semibold text-concrete-900 ${
          highlighted ? "text-2xl" : "text-base"
        }`}
      >
        {plain ? value.toLocaleString("en-US") : money(value)}
      </p>
    </div>
  );
}

function StickyTotal({
  label,
  value,
  valueClassName = "text-concrete-900",
}: {
  label: string;
  value: string;
  valueClassName?: string;
}) {
  const prominent = ["Total Cost", "Sell Price", "Margin %"].includes(label);

  return (
    <div
      className={`min-w-0 max-w-full rounded-md border px-3 py-1.5 ${
        prominent
          ? "border-concrete-300 bg-concrete-200"
          : "border-concrete-100 bg-white"
      }`}
    >
      <p className="break-words text-xs font-semibold uppercase tracking-wide text-concrete-500">
        {label}
      </p>
      <p
        className={`mt-1 break-words font-semibold ${
          prominent ? "text-2xl lg:text-3xl" : "text-base"
        } ${valueClassName}`}
      >
        {value}
      </p>
    </div>
  );
}



