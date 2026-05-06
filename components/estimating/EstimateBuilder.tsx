"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { FocusEvent } from "react";
import {
  calculateAccessoryLineBaseQuantity,
  calculateAccessoryLineCost,
  calculateAccessoryLineFinalQuantity,
  calculateAssemblyTotals,
  calculateEstimateTotals,
  calculateMixAdderLineCost,
  calculatePumpPlacementLineCost,
  calculateRebarLineCost,
  calculateRebarLinePounds,
  calculateRebarLineTons,
} from "@/lib/calculations/estimate";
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

type FormworkMethod = "formedBothSides" | "earthFormed" | "partialForming";

type AssemblyWithFormworkDecision = Assembly & {
  formworkMethod?: FormworkMethod;
};

const formworkMethodLabels: Record<FormworkMethod, string> = {
  formedBothSides: "Formed both sides",
  earthFormed: "Earth formed",
  partialForming: "Partial forming",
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
  "Telebelt",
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
  const defaultTypes = defaultEquipmentTypesForAssembly(assembly);

  return [
    ...defaultTypes.rented.map((type) =>
      createEquipmentLineItem(type, "rented", assembly, rates),
    ),
    ...defaultTypes.owned.map((type) =>
      createEquipmentLineItem(type, "owned", assembly, rates),
    ),
  ];
}

function normalizeEquipmentLineItems(
  value: unknown,
  assembly: Assembly,
  rates: DefaultRateTable,
) {
  if (!Array.isArray(value) || value.length === 0) {
    return defaultEquipmentLineItemsForAssembly(assembly, rates);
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

function requiresFootingFormworkDecision(assembly: Assembly) {
  if (assemblyCalculatorKind(assembly) !== "footing") {
    return false;
  }

  const calculator = cloneQuantityCalculator(assembly.quantityCalculator);

  return (
    calculator.inputs.footingWidthInches > 12 &&
    calculator.inputs.footingDepthInches > 8
  );
}

function isFormworkMethodMissing(assembly: Assembly) {
  return (
    requiresFootingFormworkDecision(assembly) &&
    !formworkMethodForAssembly(assembly)
  );
}

function minimumAccessoriesAllowance(concreteCost: number) {
  return Math.round(Math.max(0, concreteCost) * 0.03);
}

function assemblyWithMinimumAccessoriesAllowance(assembly: Assembly): Assembly {
  const totals = calculateAssemblyTotals(assembly);

  if (totals.concreteCost <= 0 || totals.accessoriesCost > 0) {
    return {
      ...assembly,
      calculatedTotals: totals,
    };
  }

  const miscAllowance = minimumAccessoriesAllowance(totals.concreteCost);

  if (miscAllowance <= 0) {
    return {
      ...assembly,
      calculatedTotals: totals,
    };
  }

  const assemblyWithAllowance = {
    ...assembly,
    accessoryInputs: {
      ...assembly.accessoryInputs,
      embedsAllowance: miscAllowance,
    },
  };

  return {
    ...assemblyWithAllowance,
    calculatedTotals: calculateAssemblyTotals(assemblyWithAllowance),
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
    equipmentLineItems: defaultEquipmentLineItemsForAssembly(assembly, rates),
  } as Assembly;

  return assemblyWithMinimumAccessoriesAllowance(assemblyWithEquipment);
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

  return {
    ...updatedAssembly,
    equipmentLineItems: defaultEquipmentLineItemsForAssembly(updatedAssembly, rates),
  } as Assembly;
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

function getAssemblyGuardrails(
  assembly: Assembly,
  projectPumpCovered: boolean,
): GuardrailWarning[] {
  const warnings: GuardrailWarning[] = [];
  const noAccessories = assembly.calculatedTotals.accessoriesCost <= 0;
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

  if (concreteCy > 0 && rebarTonsCarried <= 0) {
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

  if (assembly.quantityInputs.concreteCy > 50 && noPump) {
    warnings.push({
      id: "pump-likely-required",
      message: "Pump likely required",
    });
  }

  if (
    assembly.templateId === "slab-on-grade" &&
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
    assembly.calculatedTotals.equipmentCost <= 0 &&
    assembly.calculatedTotals.subcontractorCost <= 0
  ) {
    warnings.push({
      id: "formwork-missing",
      message: "Formwork may not be fully carried",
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
          .join(", ")}. Select formed both sides, earth formed, or partial forming before pricing.`,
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
    <main className="flex flex-col gap-6">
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

      {activeBuilderTab === "estimate" ? (
      <section className="sticky top-0 z-20 space-y-3 rounded-lg border border-concrete-100 bg-white/95 p-4 shadow-sm backdrop-blur">
        <div
          className={`grid gap-4 rounded-md border px-4 py-3 lg:grid-cols-[1fr_1.4fr_1.2fr_auto] lg:items-center ${estimateReadinessClass}`}
        >
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide">
              Estimate Status
            </p>
            <p className="mt-1 break-words text-2xl font-bold">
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
            <p className="mt-1 break-words text-xs font-medium">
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
                className="h-9 min-w-44 rounded-md border border-current bg-white px-2 text-xs font-semibold text-concrete-900 outline-none focus:border-durata-green"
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
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <StickyTotal label="Total Cost" value={money(estimateTotals.totalCost)} />
          <StickyTotal label="Sell Price" value={money(estimateTotals.sellPrice)} />
          <StickyTotal
            label="Margin %"
            value={`${estimateTotals.grossMarginPercent.toFixed(1)}%`}
            valueClassName={marginStatusClass}
          />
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
      ) : null}

      {activeBuilderTab === "estimate" ? (
        <section className="rounded-lg border border-concrete-100 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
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
      <section className="rounded-lg border border-concrete-100 bg-white p-5 shadow-sm">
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

      <section className="rounded-lg border border-amber-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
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

      <section className="rounded-lg border border-concrete-100 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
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
          <section className="w-full max-w-lg rounded-lg border border-concrete-100 bg-white p-5 shadow-xl">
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
            <p className="mt-3 rounded-md border border-concrete-100 bg-concrete-50 p-3 text-sm font-semibold text-concrete-700">
              Pricing source:{" "}
              {regionalPriceDefaults.sources.length > 0
                ? `${selectedPricingRegion} price book`
                : "Baseline default pricing"}
            </p>
            <div className="mt-5 grid gap-3">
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

        <p className="mt-5 text-sm font-medium text-concrete-600">
          Saved bids: {savedEstimateSummary.total}. Submitted:{" "}
          {savedEstimateSummary.submitted}. Awarded:{" "}
          {savedEstimateSummary.awarded}. Lost: {savedEstimateSummary.lost}.
        </p>

        {savedEstimates.length > 0 ? (
          <div className="mt-5 overflow-hidden rounded-lg border border-concrete-100">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="bg-concrete-50">
                <tr>
                  <th className="border-b border-concrete-100 p-3">Project</th>
                  <th className="border-b border-concrete-100 p-3">Status</th>
                  <th className="border-b border-concrete-100 p-3">GC / Customer</th>
                  <th className="border-b border-concrete-100 p-3">Bid amount</th>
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
                      {savedEstimate.gcCustomerName ||
                        savedEstimate.estimate.preparedFor ||
                        "N/A"}
                    </td>
                    <td className="border-b border-concrete-100 p-3 text-concrete-500">
                      {savedEstimate.submittedBidAmount > 0
                        ? money(savedEstimate.submittedBidAmount)
                        : "N/A"}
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
      <div className="mt-4 rounded-md border border-concrete-100 bg-concrete-50 p-3 text-sm text-concrete-700">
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
      </div>
      </CollapsibleSection>

      <CollapsibleSection
        title="Regional Pricing Defaults"
        open={openEstimateSections.regionalPricing}
        className={activeBuilderTab === "pricing" ? "order-3" : "hidden"}
        onToggle={() => toggleEstimateSection("regionalPricing")}
      >
      <div className="mb-4 rounded-lg border border-concrete-100 bg-concrete-50 p-4 text-sm text-concrete-700">
        <div className="flex flex-wrap items-start justify-between gap-3">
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
          <div className="flex flex-wrap items-start justify-between gap-3">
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
        <div className="mt-4 rounded-md border border-concrete-100 bg-concrete-50 p-3">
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
          <div className="mt-4 rounded-md border border-amber-200 bg-amber-50 p-3">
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
        <div className="rounded-lg border border-concrete-100 bg-white p-5 shadow-sm lg:col-span-2">
          <h2 className="text-xl font-semibold text-concrete-900">
            QA Review
          </h2>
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
        </div>

        <RiskChecklist
          flags={estimate.riskFlags}
          onChange={updateRiskFlag}
        />
      </section>
      </CollapsibleSection>

      {activeBuilderTab === "estimate" ? (
        <section className="order-7 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-concrete-100 bg-white p-4 shadow-sm">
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
          activeBuilderTab === "estimate" &&
          ["takeoff", "suggestions", "pricing"].includes(activeEstimateStep)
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
            <label className="flex h-11 items-center gap-2 rounded-md border border-durata-green/20 bg-durata-green/5 px-3 text-sm font-semibold text-concrete-900">
              <input
                checked={quickEntryMode}
                className="h-4 w-4 accent-durata-green"
                type="checkbox"
                onChange={(event) => setQuickEntryMode(event.target.checked)}
              />
              Quick Takeoff Mode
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

        {assembliesWithTotals.length === 0 ? (
          <div className="rounded-lg border border-dashed border-concrete-200 bg-white p-6 text-sm font-semibold text-concrete-600">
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

          return (
          <article
            id={`assembly-${assembly.id}`}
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
                  {assemblyGuardrails[assembly.id]?.length ? (
                    <span className="ml-2 rounded-full bg-amber-100 px-2 py-1 text-xs font-semibold normal-case tracking-normal text-amber-800">
                      {assemblyGuardrails[assembly.id].length} warnings
                    </span>
                  ) : null}
                  {isImportedTakeoffAssembly(assembly) ? (
                    <span className="ml-2 rounded-full bg-durata-green/10 px-2 py-1 text-xs font-semibold normal-case tracking-normal text-durata-green">
                      Imported
                    </span>
                  ) : null}
                </p>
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
                <div
                  className={`mt-3 grid gap-3 ${
                    quickEntryMode && !expandedQuickAssemblies[assembly.id]
                      ? "lg:grid-cols-1"
                      : "lg:grid-cols-3"
                  }`}
                >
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

                  {!quickEntryMode || expandedQuickAssemblies[assembly.id] ? (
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
                  ) : null}

                  {!quickEntryMode || expandedQuickAssemblies[assembly.id] ? (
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
                  ) : null}
                </div>
                {(!quickEntryMode || expandedQuickAssemblies[assembly.id]) &&
                assembly.pricingMode === "subcontractedLaborOnly" ? (
                  <div className="mt-3 rounded-md border border-red-200 bg-red-50 p-3 text-sm font-semibold text-red-700">
                    Material costs (concrete, rebar, accessories) are NOT
                    included in this estimate
                  </div>
                ) : null}
                {(!quickEntryMode || expandedQuickAssemblies[assembly.id]) &&
                assemblyGuardrails[assembly.id]?.length ? (
                  <details className="mt-3 rounded-md border border-amber-200 bg-white/70 p-3">
                    <summary className="cursor-pointer text-sm font-semibold text-amber-900">
                      Review Warnings ({assemblyGuardrails[assembly.id].length})
                    </summary>
                    <ul className="mt-2 space-y-1 text-sm font-medium text-amber-800">
                      {assemblyGuardrails[assembly.id].map((warning) => (
                        <li key={warning.id}>{warning.message}</li>
                      ))}
                    </ul>
                  </details>
                ) : null}
              </div>

              <div className="text-right">
                <p className="text-base font-bold uppercase tracking-wide text-concrete-700">
                  Assembly Total:
                </p>
                <p className="mt-1 text-4xl font-bold text-concrete-900">
                  {money(assembly.calculatedTotals.totalCost)}
                </p>
                <div className="mt-2 flex flex-wrap justify-end gap-3">
                  {quickEntryMode ? (
                    <button
                      aria-expanded={Boolean(expandedQuickAssemblies[assembly.id])}
                      className="text-sm font-semibold text-durata-green hover:text-concrete-900"
                      type="button"
                      onClick={() => toggleQuickAssemblyDetails(assembly.id)}
                    >
                      {expandedQuickAssemblies[assembly.id]
                        ? "Hide Details"
                        : "Expand Assembly"}
                    </button>
                  ) : null}
                  {!quickEntryMode || expandedQuickAssemblies[assembly.id] ? (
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
                  ) : null}
                  {!quickEntryMode || expandedQuickAssemblies[assembly.id] ? (
                  <button
                    aria-expanded={!collapsedAssemblies[assembly.id]}
                    className="text-sm font-semibold text-concrete-700 hover:text-durata-green"
                    type="button"
                    onClick={() => toggleAssemblyCollapsed(assembly.id)}
                  >
                    {collapsedAssemblies[assembly.id] ? "Expand" : "Collapse"}
                  </button>
                  ) : null}
                  {!quickEntryMode || expandedQuickAssemblies[assembly.id] ? (
                  <button
                    className="text-sm font-semibold text-concrete-700 hover:text-durata-green"
                    type="button"
                    onClick={() => duplicateAssembly(assembly.id)}
                  >
                    Duplicate
                  </button>
                  ) : null}
                  {!quickEntryMode || expandedQuickAssemblies[assembly.id] ? (
                  <button
                    className="text-sm font-semibold text-concrete-700 hover:text-durata-green"
                    type="button"
                    onClick={() => resetAssembly(assembly.id)}
                  >
                    Reset
                  </button>
                  ) : null}
                  {estimate.assemblies.length > 1 &&
                  (!quickEntryMode || expandedQuickAssemblies[assembly.id]) ? (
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
              <div className="mt-5 grid gap-3 border-t border-concrete-100 pt-4 sm:grid-cols-2 lg:grid-cols-4">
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

            {activeEstimateStep === "takeoff" ||
            activeEstimateStep === "suggestions" ? (
            <div className="mt-5">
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
                showSuggestions={activeEstimateStep === "suggestions"}
                suggestionsOnly={activeEstimateStep === "suggestions"}
                quickTakeoffMode={
                  activeEstimateStep === "takeoff" ||
                  (quickEntryMode && !expandedQuickAssemblies[assembly.id])
                }
              />
            </div>
            ) : null}

            {activeEstimateStep === "pricing" ? (
              <>
              <AssemblyDetailsSection title="Pricing Inputs">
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
              </AssemblyDetailsSection>
              <div className="mt-5 grid gap-5 xl:grid-cols-2">
                <RebarAssemblyPanel
                  assembly={assembly}
                  rates={rates}
                  updateAssembly={updateAssembly}
                />
                <AssemblyAccessoryLineItemsPanel
                  assembly={assembly}
                  rates={rates}
                  updateAssembly={updateAssembly}
                  allowedTypes={coreAccessoryTypes}
                />
              </div>
              <div className="mt-5">
                <PumpPlacementPanel
                  assembly={assembly}
                  rates={rates}
                  updateAssembly={updateAssembly}
                />
              </div>
              <div className="mt-5">
                <MixAdderLineItemsPanel
                  assembly={assembly}
                  rates={rates}
                  updateAssembly={updateAssembly}
                />
              </div>
              <div className="mt-5">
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
              <div className="mt-5 grid gap-5 xl:grid-cols-2">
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
                showSuggestions
                suggestionsOnly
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
              <div className="mt-5">
                <SlabOptionsPanel
                  assembly={assembly}
                  updateAssembly={updateAssembly}
                />
              </div>
            ) : null}

            {activeBuilderTab !== "estimate" &&
            (!quickEntryMode || expandedQuickAssemblies[assembly.id]) &&
            (activeAssemblyTabs[assembly.id] ?? "Takeoff") === "Calculations" ? (
            <div className="mt-5 grid gap-3 border-t border-concrete-100 pt-4 lg:grid-cols-2">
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
            <div className="mt-5">
              <h3 className="text-sm font-semibold uppercase tracking-wide text-durata-green">
                Summary
              </h3>
            <div className="mt-3 grid gap-3 border-t border-concrete-100 pt-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-10">
              <MiniTotal label="Concrete" value={assembly.calculatedTotals.concreteCost} />
              <MiniTotal label="Rebar" value={assembly.calculatedTotals.rebarCost} />
              <MiniTotal label="Labor" value={assembly.calculatedTotals.laborCost} />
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

    if (kind === "metalDeck") {
      return 5;
    }

    return 5;
  }

  if (key === "rebarTons") {
    return kind === "wall" || kind === "column" ? 8 : 5;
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
    return kind === "wall" || kind === "column" ? 10 : 8;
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

  if (text.includes("column") || text.includes("pier")) {
    return "column";
  }

  if (text.includes("deck") || text.includes("elevated")) {
    return "metalDeck";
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
      key: "formworkLf",
      label: "Approx. formwork",
      unit: "LF",
      value: linearFeet * 2,
      formula: "Two sides x footing LF",
      appliesToEstimate: false,
    });
    add({
      key: "rebarTons",
      label: "Approx. reinforcing",
      unit: "tons",
      value: rebarTons,
      formula: "Continuous bars + optional ties/dowels x bar weight",
      appliesToEstimate: true,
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
      appliesToEstimate: true,
    });
    add({
      key: "waterstopLf",
      label: "Waterstop",
      unit: "LF",
      value: inputs.waterstopLf || assembly.accessoryInputs.waterstopLf,
      formula: "Manual waterstop LF",
      appliesToEstimate: true,
    });
  } else if (kind === "column") {
    const count = inputs.pierColumnCount;
    const height = inputs.pierColumnHeightFeet;
    const isRound = inputs.columnFormOption === "round";
    const concreteCy = isRound
      ? Math.PI * (inputs.diameterInches / 24) ** 2 * height * count / 27
      : (inputs.pierColumnWidthInches / 12) *
        (inputs.pierColumnDepthInches / 12) *
        height *
        count /
        27;
    const formworkSf = isRound
      ? Math.PI * (inputs.diameterInches / 12) * height * count
      : ((inputs.pierColumnWidthInches + inputs.pierColumnDepthInches) * 2 / 12) *
        height *
        count;
    const tieCount =
      inputs.tieSpacingInches > 0
        ? Math.ceil((height * 12) / inputs.tieSpacingInches) * count
        : 0;
    const tieLf = isRound
      ? tieCount * Math.PI * (inputs.diameterInches / 12)
      : tieCount * ((inputs.pierColumnWidthInches + inputs.pierColumnDepthInches) * 2 / 12);
    const rebarLf = inputs.verticalBarCount * height * count + tieLf;
    const rebarTons = rebarLf * rebarWeightPerFoot[inputs.columnBarSize] / 2000;

    add({
      key: "concreteCy",
      label: "Concrete volume",
      unit: "CY",
      value: concreteCy,
      formula: "Count x shape area x height / 27",
      appliesToEstimate: true,
    });
    add({
      key: "formworkSf",
      label: "Column formwork",
      unit: "SF",
      value: formworkSf,
      formula: "Perimeter/circumference x height x count",
      appliesToEstimate: false,
    });
    add({
      key: "rebarTons",
      label: "Approx. reinforcing",
      unit: "tons",
      value: rebarTons,
      formula: "Vertical bars + ties x bar weight",
      appliesToEstimate: true,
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
      label: kind === "metalDeck" ? "Deck slab area" : "Slab area",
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
    (kind === "slab" || kind === "metalDeck") &&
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
      return `Count ${inputs.pierColumnCount}; dimensions ${inputs.diameterInches} in diameter or ${inputs.pierColumnWidthInches} in x ${inputs.pierColumnDepthInches} in; height ${inputs.pierColumnHeightFeet} FT`;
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
}: {
  assembly: Assembly;
  nextAssemblyId?: string;
  isImportedQuantityLocked: (field: QuantityField) => boolean;
  quickTakeoffMode?: boolean;
  showSuggestions?: boolean;
  suggestionsOnly?: boolean;
  updateAssembly: (assemblyId: string, updater: (assembly: Assembly) => Assembly) => void;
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
  const suggestionSet = buildAssemblySuggestions(assembly);
  const [selectedSuggestionActions, setSelectedSuggestionActions] = useState<
    Record<string, boolean>
  >({});
  const formworkMethod = formworkMethodForAssembly(assembly);
  const formworkDecisionRequired = requiresFootingFormworkDecision(assembly);
  const concreteGeometryMissing =
    concreteMode === "auto" &&
    kind === "footing" &&
    (inputs.footingWidthInches <= 0 || inputs.footingDepthInches <= 0);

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

    if (field === "squareFeet" && (kind === "slab" || kind === "metalDeck")) {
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

    if (updatedCalculator.modes.concreteCy !== "auto") {
      return updatedAssembly;
    }

    const updatedConcreteResult = calculateQuantityCalculatorResults(
      updatedAssembly,
    ).find((result) => result.key === "concreteCy");

    if (!updatedConcreteResult) {
      return updatedAssembly;
    }

    return {
      ...updatedAssembly,
      quantityInputs: {
        ...updatedAssembly.quantityInputs,
        concreteCy: resultValue(updatedCalculator, updatedConcreteResult),
      },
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
      field === "footingWidthInches" ||
      field === "footingDepthInches"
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

  function quantityInput(field: QuantityField, label = quantityFieldLabels[field]) {
    const isPrimaryRequired =
      (field === "linearFeet" && (kind === "footing" || kind === "wall")) ||
      (field === "squareFeet" && (kind === "slab" || kind === "metalDeck"));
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
            Enter width and depth to calculate volume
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
      <div className="flex flex-wrap items-start justify-between gap-3">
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
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-concrete-900">
              Formwork Method
            </p>
            <p className="mt-1 text-xs font-medium text-concrete-600">
              Required for spread footings wider than 12 inches and deeper than
              8 inches.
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
                    updateAssembly(assembly.id, (current) => ({
                      ...current,
                      formworkMethod: method,
                    } as Assembly))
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
      </div>
    ) : null;

  return (
    <InputPanel title="Primary Takeoff Inputs">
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

      {kind === "slab" || kind === "metalDeck" ? (
        <>
          {quantityInput("squareFeet", kind === "metalDeck" ? "Deck slab SF" : "Slab SF")}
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
          {!quickTakeoffMode ? (
          <NumberInput
            label="Count"
            value={inputs.pierColumnCount}
            onChange={(value) =>
              updateCalculatorInput("pierColumnCount", numberValue(value))
            }
          />
          ) : null}
          {!quickTakeoffMode ? (
          <NumberInput
            label="Diameter inches"
            value={inputs.diameterInches}
            onChange={(value) =>
              updateCalculatorInput("diameterInches", numberValue(value))
            }
          />
          ) : null}
          {!quickTakeoffMode ? (
          <NumberInput
            label="Width inches"
            value={inputs.pierColumnWidthInches}
            onChange={(value) =>
              updateCalculatorInput("pierColumnWidthInches", numberValue(value))
            }
          />
          ) : null}
          {!quickTakeoffMode ? (
          <NumberInput
            label="Depth inches"
            value={inputs.pierColumnDepthInches}
            onChange={(value) =>
              updateCalculatorInput("pierColumnDepthInches", numberValue(value))
            }
          />
          ) : null}
          {!quickTakeoffMode ? (
          <NumberInput
            label="Height/depth FT"
            value={inputs.pierColumnHeightFeet}
            onChange={(value) =>
              updateCalculatorInput("pierColumnHeightFeet", numberValue(value))
            }
          />
          ) : null}
          {concreteCyInput()}
          {quantityInput("rebarTons", "Manual rebar tons override")}
        </>
      ) : null}

      {kind !== "footing" && kind !== "slab" && kind !== "metalDeck" && kind !== "wall" && kind !== "column"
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
  const formulaExamples = buildFormulaAuditExamples();
  const warningCount = rows.reduce(
    (total, row) => total + row.warnings.length,
    0,
  );
  const formulaCheckFailed = formulaExamples.some((example) => !example.passed);

  return (
    <section className="rounded-lg border border-concrete-100 bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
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
      <div className="mt-4 overflow-x-auto rounded-lg border border-concrete-100">
        <table className="min-w-[760px] w-full border-collapse text-left text-xs">
          <thead className="bg-concrete-50 text-concrete-600">
            <tr>
              <th className="border-b border-concrete-100 p-3">Item</th>
              <th className="border-b border-concrete-100 p-3">Formula</th>
              <th className="border-b border-concrete-100 p-3">Base Qty</th>
              <th className="border-b border-concrete-100 p-3">Waste %</th>
              <th className="border-b border-concrete-100 p-3">Final Qty</th>
              <th className="border-b border-concrete-100 p-3">Unit Price</th>
              <th className="border-b border-concrete-100 p-3">Cost</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={row.label}
                className={row.warnings.length > 0 ? "bg-amber-50/60" : "bg-white"}
              >
                <td className="border-b border-concrete-100 p-3 font-semibold text-concrete-900">
                  {row.label}
                </td>
                <td className="border-b border-concrete-100 p-3 text-concrete-600">
                  {row.formula}
                </td>
                <td className="border-b border-concrete-100 p-3 font-medium text-concrete-900">
                  {row.baseQuantity}
                </td>
                <td className="border-b border-concrete-100 p-3 text-concrete-600">
                  {row.wasteFactor}
                </td>
                <td className="border-b border-concrete-100 p-3 font-semibold text-durata-green">
                  {row.finalQuantity}
                </td>
                <td className="border-b border-concrete-100 p-3 text-concrete-600">
                  {row.unitPrice}
                </td>
                <td className="border-b border-concrete-100 p-3 font-semibold text-concrete-900">
                  {row.extendedCost}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <details className="mt-4 rounded-lg border border-concrete-100 bg-concrete-50 p-4">
        <summary className="cursor-pointer text-sm font-semibold uppercase tracking-wide text-durata-green">
          Formula Audit
        </summary>
        <div className="mt-4 overflow-x-auto rounded-lg border border-concrete-100 bg-white">
          <table className="min-w-[860px] w-full border-collapse text-left text-xs">
            <thead className="bg-concrete-50 text-concrete-600">
              <tr>
                <th className="border-b border-concrete-100 p-3">Check</th>
                <th className="border-b border-concrete-100 p-3">Formula</th>
                <th className="border-b border-concrete-100 p-3">Inputs</th>
                <th className="border-b border-concrete-100 p-3">Base quantity</th>
                <th className="border-b border-concrete-100 p-3">Waste %</th>
                <th className="border-b border-concrete-100 p-3">Final quantity used for pricing</th>
                <th className="border-b border-concrete-100 p-3">Status</th>
              </tr>
            </thead>
            <tbody>
              {formulaExamples.map((example) => (
                <tr
                  key={example.label}
                  className={example.passed ? "bg-white" : "bg-red-50"}
                >
                  <td className="border-b border-concrete-100 p-3 font-semibold text-concrete-900">
                    {example.label}
                  </td>
                  <td className="border-b border-concrete-100 p-3 text-concrete-600">
                    {example.formula}
                  </td>
                  <td className="border-b border-concrete-100 p-3 text-concrete-600">
                    {example.inputs}
                  </td>
                  <td className="border-b border-concrete-100 p-3 font-medium text-concrete-900">
                    {example.baseQuantity.toFixed(2)} {example.unit}
                    <span className="ml-1 text-concrete-500">
                      expected {example.expectedBaseQuantity.toFixed(2)}
                    </span>
                  </td>
                  <td className="border-b border-concrete-100 p-3 text-concrete-600">
                    {example.wastePercent}%
                  </td>
                  <td className="border-b border-concrete-100 p-3 font-semibold text-durata-green">
                    {example.finalQuantity.toFixed(2)} {example.unit}
                    <span className="ml-1 text-concrete-500">
                      expected {example.expectedFinalQuantity.toFixed(2)}
                    </span>
                  </td>
                  <td className="border-b border-concrete-100 p-3">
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
      <div className="flex flex-wrap items-start justify-between gap-3">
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
      <div className="mt-4 overflow-x-auto rounded-lg border border-concrete-100 bg-white">
        <table className="min-w-[760px] w-full border-collapse text-left text-sm">
          <thead className="bg-concrete-50 text-concrete-600">
            <tr>
              <th className="border-b border-concrete-100 p-3">Case</th>
              <th className="border-b border-concrete-100 p-3">Inputs</th>
              <th className="border-b border-concrete-100 p-3">Base CY actual / expected</th>
              <th className="border-b border-concrete-100 p-3">Final CY actual / expected</th>
              <th className="border-b border-concrete-100 p-3">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.label} className={row.mismatch ? "bg-red-50" : "bg-white"}>
                <td className="border-b border-concrete-100 p-3 font-semibold text-concrete-900">
                  {row.label}
                </td>
                <td className="border-b border-concrete-100 p-3 text-concrete-600">
                  {row.inputs}
                </td>
                <td className="border-b border-concrete-100 p-3 text-concrete-900">
                  {row.baseQuantity.toFixed(2)} /{" "}
                  {row.expectedBaseQuantity.toFixed(2)}
                </td>
                <td className="border-b border-concrete-100 p-3 text-concrete-900">
                  {row.finalQuantity.toFixed(2)} /{" "}
                  {row.expectedFinalQuantity.toFixed(2)}
                </td>
                <td className="border-b border-concrete-100 p-3">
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
      <div className="flex flex-wrap items-start justify-between gap-3">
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

          {kind === "slab" || kind === "metalDeck" ? (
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
                label="Pier/column count"
                value={inputs.pierColumnCount}
                onChange={(value) =>
                  updateCalculatorInput("pierColumnCount", numberValue(value))
                }
              />
              <CalculatorSelect
                label="Column form"
                value={inputs.columnFormOption}
                options={["rectangular", "round"]}
                onChange={(value) =>
                  updateCalculatorInput("columnFormOption", value as ColumnFormOption)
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
                label="Width inches"
                value={inputs.pierColumnWidthInches}
                onChange={(value) =>
                  updateCalculatorInput("pierColumnWidthInches", numberValue(value))
                }
              />
              <NumberInput
                label="Depth inches"
                value={inputs.pierColumnDepthInches}
                onChange={(value) =>
                  updateCalculatorInput("pierColumnDepthInches", numberValue(value))
                }
              />
              <NumberInput
                label="Height/depth FT"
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
    <label className="space-y-2 text-sm font-medium text-concrete-900">
      <span>{label}</span>
      <select
        className="h-11 w-full rounded-md border border-concrete-100 px-3 text-sm font-semibold text-concrete-900 outline-none focus:border-durata-green"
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
    <div className="rounded-lg border border-concrete-100 bg-concrete-50 p-4">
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
        <div className="space-y-3 rounded-md border border-amber-200 bg-amber-50 p-3 sm:col-span-2">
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
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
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
        <div className="flex flex-wrap items-start justify-between gap-3">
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
  const typeOptions = allowedTypes ?? assemblyAccessoryTypeOptions;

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

  return (
    <section className="space-y-4 rounded-lg border border-concrete-100 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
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
      {lines.length === 0 ? (
        <p className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm font-semibold text-amber-800">
          No accessories carried
        </p>
      ) : null}
      <div className="space-y-3">
        {lines.map((line) => {
          const baseQuantity = calculateAccessoryLineBaseQuantity(assembly, line);
          const finalQuantity = calculateAccessoryLineFinalQuantity(assembly, line);
          const totalCost = calculateAccessoryLineCost(assembly, line);
          const subtypeOptions = accessorySubtypeOptions(line.type);
          const subtypeName = accessorySubtypeLabel(line.type, line.subtype);
          const needsPricing = line.included && line.unitCost <= 0;

          return (
            <div key={line.id} className="rounded-md border border-concrete-100 bg-concrete-50 p-3">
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
              <div className="grid gap-3 lg:grid-cols-5">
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
                <NumberInput
                  label="Manual / allowance qty"
                  value={line.manualQuantity}
                  disabled={line.quantityMode !== "manual"}
                  onChange={(value) =>
                    updateLine(line.id, { manualQuantity: numberValue(value) })
                  }
                />
                <NumberInput
                  label="Waste %"
                  value={line.wastePercent}
                  disabled={line.quantityMode === "allowance"}
                  onChange={(value) =>
                    updateLine(line.id, { wastePercent: numberValue(value) })
                  }
                />
              </div>
              <div className="mt-3 grid gap-3 lg:grid-cols-5">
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
              <div className="mt-3 grid gap-3 lg:grid-cols-[auto_1fr_auto] lg:items-end">
                <Checkbox
                  label="Included"
                  checked={line.included}
                  onChange={(checked) => updateLine(line.id, { included: checked })}
                />
                <label className="space-y-1 text-sm font-medium text-concrete-900">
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

  return (
    <section className="space-y-4 rounded-lg border border-concrete-100 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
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
      <div className="grid gap-3 md:grid-cols-3">
        <MiniTotal label="Total rebar pounds" value={totalPounds} plain />
        <MiniTotal label="Total rebar tons" value={totalTons} plain />
        <MiniTotal label="Rebar cost" value={totalCost} />
      </div>
      <p className="rounded-md border border-concrete-100 bg-concrete-50 p-3 text-sm font-semibold text-concrete-700">
        Rebar source:{" "}
        {lines.some((line) => line.included)
          ? "calculated from rebar assembly"
          : "manual override"}
      </p>
      {lines.length === 0 ? (
        <p className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm font-semibold text-amber-800">
          No rebar assembly lines. Manual rebar tons override remains available.
        </p>
      ) : null}
      <div className="space-y-3">
        {lines.map((line) => {
          const pounds = calculateRebarLinePounds(assembly, line);
          const tons = calculateRebarLineTons(assembly, line);
          const cost = calculateRebarLineCost(assembly, line);
          const unitWeight = rebarWeightPerFoot[line.barSize] ?? 0;

          return (
            <div key={line.id} className="rounded-md border border-concrete-100 bg-concrete-50 p-3">
              <div className="grid gap-3 lg:grid-cols-4">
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
              <div className="mt-3 grid gap-3 lg:grid-cols-5">
                <NumberInput label="Length LF basis" value={line.lengthLf} onChange={(value) => updateLine(line.id, { lengthLf: numberValue(value) })} />
                <NumberInput label="Area SF basis" value={line.areaSf} onChange={(value) => updateLine(line.id, { areaSf: numberValue(value) })} />
                <NumberInput label="Number of bars" value={line.numberOfBars} onChange={(value) => updateLine(line.id, { numberOfBars: numberValue(value) })} />
                <NumberInput label="Lap / waste %" value={line.lapWastePercent} onChange={(value) => updateLine(line.id, { lapWastePercent: numberValue(value) })} />
                <NumberInput label="Manual tons override" value={line.manualTons} onChange={(value) => updateLine(line.id, { manualTons: numberValue(value) })} />
              </div>
              <div className="mt-3 grid gap-3 lg:grid-cols-6">
                <MiniTotal label="Unit weight lb/ft" value={unitWeight} plain />
                <NumberInput label="$/ton rebar" value={line.unitCostPerTon} formatOnBlur onChange={(value) => updateLine(line.id, { unitCostPerTon: numberValue(value) })} />
                <MiniTotal label="Calculated pounds" value={pounds} plain />
                <MiniTotal label="Calculated tons" value={tons} plain />
                <MiniTotal label="Total rebar cost" value={cost} />
                <Checkbox label="Included" checked={line.included} onChange={(checked) => updateLine(line.id, { included: checked })} />
              </div>
              <div className="mt-3 grid gap-3 lg:grid-cols-[1fr_auto] lg:items-end">
                <label className="space-y-1 text-sm font-medium text-concrete-900">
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
    </section>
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
    <div className="space-y-5">
      <InputPanel title="Pump Trucks">
        <p className="text-sm font-semibold text-concrete-700 sm:col-span-2">
          Pump mobilizations should be set per assembly (recommended).
        </p>
        <NumberInput label="Pump mobilizations" value={assembly.pumpTruckInputs.mobilizations} disabled={turnkey} onChange={(value) => updatePump("mobilizations", value)} />
        <NumberInput label="Cost per pump mob" value={assembly.pumpTruckInputs.costPerMobilization} sourceTag={pumpCostSourceTag} disabled={turnkey} formatOnBlur onChange={(value) => updatePump("costPerMobilization", value)} />
        <Checkbox label="Tie pump mobilizations to pour count" checked={assembly.pumpTruckInputs.tiedToPourCount} disabled={turnkey} onChange={(checked) => updatePump("tiedToPourCount", checked)} />
        <div className="rounded-md border border-concrete-100 bg-concrete-50 p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-concrete-500">
            Total pump cost
          </p>
          <p className="mt-1 text-lg font-semibold text-concrete-900">
            {money(assembly.calculatedTotals.pumpTruckCost)}
          </p>
        </div>
      </InputPanel>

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
    <section className="space-y-4 rounded-lg border border-concrete-100 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-concrete-900">
            Pump / Placement Equipment
          </h3>
          <p className="mt-1 text-sm text-concrete-500">
            Carry pump and placement costs separately from rented equipment.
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
        <p className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm font-semibold text-amber-800">
          No dedicated pump / placement equipment carried.
        </p>
      ) : null}
      <div className="space-y-3">
        {lines.map((line) => {
          const lineCost = calculatePumpPlacementLineCost(line);
          const needsPricing = line.unitCost <= 0;

          return (
            <div key={line.id} className="rounded-md border border-concrete-100 bg-concrete-50 p-3">
              <div className="grid gap-3 lg:grid-cols-5">
                <label className="space-y-1 text-sm font-medium text-concrete-900 lg:col-span-2">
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
              </div>
              <div className="mt-3 grid gap-3 lg:grid-cols-[1fr_auto_auto] lg:items-end">
                <label className="space-y-1 text-sm font-medium text-concrete-900">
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
      <MiniTotal label="Pump / placement subtotal" value={totalCost} />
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
    <section className="space-y-4 rounded-lg border border-concrete-100 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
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
        <p className="rounded-md border border-concrete-100 bg-concrete-50 p-3 text-sm font-semibold text-concrete-700">
          No mix adders carried.
        </p>
      ) : null}
      <div className="space-y-3">
        {lines.map((line) => {
          const total = calculateMixAdderLineCost(assembly, line);
          const needsPricing = line.included && line.unitCostPerCy <= 0;

          return (
            <div key={line.id} className="rounded-md border border-concrete-100 bg-concrete-50 p-3">
              <div className="grid gap-3 lg:grid-cols-5">
                <label className="space-y-1 text-sm font-medium text-concrete-900 lg:col-span-2">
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
              <div className="mt-3 grid gap-3 lg:grid-cols-[auto_1fr_auto] lg:items-end">
                <Checkbox label="Included" checked={line.included} onChange={(checked) => updateLine(line.id, { included: checked })} />
                <label className="space-y-1 text-sm font-medium text-concrete-900">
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
    <section className="rounded-lg border border-concrete-100 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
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
        <p className="mt-4 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm font-semibold text-amber-800">
          No equipment cost carried for this assembly
        </p>
      ) : null}
      {pumpMobilizations <= 0 && concreteCy > 0 ? (
        <p className="mt-3 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm font-semibold text-amber-800">
          No pump cost carried for concrete placement
        </p>
      ) : null}
      <div className="mt-5 grid gap-4 xl:grid-cols-2">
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

      <div className="mt-4 flex flex-wrap gap-3">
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
    <div className="rounded-lg border border-concrete-100 bg-concrete-50 p-4">
      <div>
        <h4 className="text-sm font-semibold text-concrete-900">{title}</h4>
        <p className="mt-1 text-xs text-concrete-500">
          {category === "rented"
            ? "Outside rental invoices, delivery, pickup, and usage allowances."
            : "Internal recovery for Durata-owned tools and equipment."}
        </p>
      </div>

      <div className="mt-4 space-y-3">
        {items.length === 0 ? (
          <p className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm font-semibold text-amber-800">
            No {category === "rented" ? "rented" : "owned"} equipment carried.
          </p>
        ) : null}

        {items.map((item) => {
          const isPump = isPumpEquipmentType(item.type);

          if (isPump) {
            return (
              <div
                key={item.id}
                className="rounded-md border border-durata-green/20 bg-white p-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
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
                <div className="mt-3 grid gap-3 lg:grid-cols-4">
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
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                  <label className="min-w-64 flex-1 space-y-1 text-sm font-medium text-concrete-900">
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
                    className="rounded-md border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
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
              className="rounded-md border border-concrete-100 bg-white p-3"
            >
              <div className="grid gap-3 lg:grid-cols-4">
                <label className="space-y-1 text-sm font-medium text-concrete-900 lg:col-span-2">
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
                <div className="mt-3 grid gap-3 lg:grid-cols-4">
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
                <div className="mt-3 grid gap-3 lg:grid-cols-4">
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

              <div className="mt-3 grid gap-3 lg:grid-cols-[1fr_auto_auto] lg:items-end">
                <label className="space-y-1 text-sm font-medium text-concrete-900">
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
                <div className="rounded-md border border-concrete-100 bg-concrete-50 px-3 py-2">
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
                  className="rounded-md border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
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
    <section className="rounded-lg border border-concrete-100 bg-white p-5 shadow-sm">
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
          <NumberInput
            key={rate.key}
            label={`${rate.label} ${rate.unit}`}
            value={rates[rate.key]}
            sourceTag={defaultPricingSourceTag}
            formatOnBlur
            onChange={(value) => onChange(rate.key, value)}
          />
        ))}
      </div>
      <div className="mt-5 rounded-lg border border-concrete-100 bg-concrete-50 p-4">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-durata-green">
          Concrete Mix Pricing
        </h3>
        <p className="mt-1 text-sm text-concrete-500">
          Project defaults used when an assembly mix is selected. Assemblies can
          still override concrete $/CY manually.
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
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
        </div>
      </div>
      <div className="mt-5 rounded-lg border border-concrete-100 bg-concrete-50 p-4">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-durata-green">
          Accessory / Material Pricing Defaults
        </h3>
        <p className="mt-1 text-sm text-concrete-500">
          White Cap defaults are quote-based and should be verified before bid.
          All prices are editable and can be overridden at the assembly level.
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {accessoryMaterialOptions.map((material) => (
            <NumberInput
              key={material}
              label={`${accessoryMaterialLabels[material]} $/${accessoryMaterialUnits[material]}`}
              value={rates.accessoryMaterialPrices[material]}
              sourceTag={defaultPricingSourceTag}
              formatOnBlur
              onChange={(value) => onAccessoryMaterialChange(material, value)}
            />
          ))}
        </div>
      </div>
      <div className="mt-5 rounded-lg border border-concrete-100 bg-concrete-50 p-4">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-durata-green">
          Concrete Additives / Mix Adders
        </h3>
        <p className="mt-1 text-sm text-concrete-500">
          Template pricing is a starting reference only. Verify against supplier
          quotes and project specifications.
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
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
        </div>
      </div>
      <div className="mt-5 rounded-lg border border-concrete-100 bg-concrete-50 p-4">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-durata-green">
          Fiber Reinforcement
        </h3>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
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
        </div>
      </div>
      <div className="mt-5 rounded-lg border border-concrete-100 bg-concrete-50 p-4">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-durata-green">
          Additional Accessories
        </h3>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {additionalAccessoryOptions.map((accessory) => (
            <NumberInput
              key={accessory}
              label={`${additionalAccessoryLabels[accessory]} $/${additionalAccessoryUnits[accessory]}`}
              value={rates.additionalAccessoryPrices[accessory]}
              sourceTag={defaultPricingSourceTag}
              formatOnBlur
              onChange={(value) => onAdditionalAccessoryChange(accessory, value)}
            />
          ))}
        </div>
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
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mt-7 rounded-lg border border-concrete-100 bg-white p-5">
      <h3 className="text-sm font-semibold uppercase tracking-wide text-durata-green">
        {title}
      </h3>
      <div className="mt-5 grid gap-6 xl:grid-cols-2">{children}</div>
    </section>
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
    <div className="rounded-lg border border-concrete-100 bg-white p-5">
      <h3 className="text-sm font-semibold uppercase tracking-wide text-durata-green">
        {title}
      </h3>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">{children}</div>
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
      className={`rounded-lg border border-concrete-100 bg-white shadow-sm ${className}`}
    >
      <button
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left"
        type="button"
        onClick={onToggle}
      >
        <h2 className="text-xl font-semibold text-concrete-900">{title}</h2>
        <span className="rounded-md border border-concrete-100 px-3 py-1 text-xs font-semibold text-concrete-700">
          {open ? "Collapse" : "Expand"}
        </span>
      </button>
      {open ? <div className="border-t border-concrete-100 p-5">{children}</div> : null}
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
    <label className="space-y-2 text-sm font-medium text-concrete-900">
      <span className="flex items-center gap-2">
        {label}
        {required ? (
          <span className="text-xs font-semibold text-amber-700">Required</span>
        ) : null}
      </span>
      <input
        className={`h-11 w-full rounded-md border bg-white px-3 text-sm outline-none transition focus:border-durata-green focus:ring-1 focus:ring-durata-green/15 ${
          missing ? "border-amber-300" : "border-concrete-100"
        }`}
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
    <label className="space-y-2 text-sm font-medium text-concrete-900">
      <span className="flex items-center gap-2">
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
        className={`h-11 w-full rounded-md border bg-white px-3 text-sm outline-none transition focus:border-durata-green focus:ring-1 focus:ring-durata-green/15 read-only:text-concrete-600 disabled:bg-white disabled:text-concrete-500 ${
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
          ? "rounded-md border border-concrete-300 bg-concrete-200 px-3 py-2"
          : "px-1 py-1"
      }
    >
      <p className="text-xs font-semibold uppercase tracking-wide text-concrete-500">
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
      className={`rounded-md border px-3 py-2 ${
        prominent
          ? "border-concrete-300 bg-concrete-200"
          : "border-concrete-100 bg-white"
      }`}
    >
      <p className="text-xs font-semibold uppercase tracking-wide text-concrete-500">
        {label}
      </p>
      <p
        className={`mt-1 font-semibold ${
          prominent ? "text-3xl lg:text-4xl" : "text-lg"
        } ${valueClassName}`}
      >
        {value}
      </p>
    </div>
  );
}
