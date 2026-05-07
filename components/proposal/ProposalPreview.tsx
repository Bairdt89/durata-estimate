"use client";

import { useState } from "react";
import { calculateAssemblyTotals } from "@/lib/calculations/estimate";
import { buildDurataTerms } from "@/lib/proposal/terms";
import type { Assembly, Estimate, EstimateTotals } from "@/types/estimate";

const currency = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});

type ProposalPreviewProps = {
  estimate: Estimate;
  totals: EstimateTotals;
  onBack: () => void;
};

type ExportMode = "gc" | "internal";

const scopeGroups = [
  "General concrete scope",
  "Foundations",
  "Slab-on-grade",
  "Elevated Slab-on-Forms",
  "Slab-on-Deck",
  "CIP walls",
  "Columns",
  "Stairs",
  "Sidewalks / site concrete",
  "Equipment pads / housekeeping pads",
] as const;

type ScopeGroup = (typeof scopeGroups)[number];

function money(value: number) {
  return currency.format(value);
}

function hasQty(value: number) {
  return value > 0;
}

function assemblyGroup(assembly: Assembly): ScopeGroup {
  switch (assembly.templateId) {
    case "spread-footings":
    case "continuous-footings":
      return "Foundations";
    case "slab-on-grade":
      return "Slab-on-grade";
    case "elevated-slab":
      return "Elevated Slab-on-Forms";
    case "slab-on-deck":
      return "Slab-on-Deck";
    case "cip-walls":
      return "CIP walls";
    case "columns":
      return "Columns";
    case "stairs":
      return "Stairs";
    case "sidewalks":
      return "Sidewalks / site concrete";
    case "equipment-pads":
    case "housekeeping-pads":
      return "Equipment pads / housekeeping pads";
    default:
      return "General concrete scope";
  }
}

function quantityDescription(assembly: Assembly) {
  const parts = [];

  if (hasQty(assembly.quantityInputs.concreteCy)) {
    parts.push(`${assembly.quantityInputs.concreteCy} CY of concrete`);
  }

  if (hasQty(assembly.quantityInputs.rebarTons)) {
    parts.push(`${assembly.quantityInputs.rebarTons} tons of reinforcing steel`);
  }

  if (hasQty(assembly.quantityInputs.squareFeet)) {
    parts.push(`${assembly.quantityInputs.squareFeet} SF`);
  }

  if (hasQty(assembly.quantityInputs.linearFeet)) {
    parts.push(`${assembly.quantityInputs.linearFeet} LF`);
  }

  return parts.join(", ");
}

function scopeLanguage(assembly: Assembly) {
  const quantities = quantityDescription(assembly);
  const scopeBasis =
    quantities.length > 0
      ? `for ${quantities}`
      : "as specifically included in this Proposal";
  const subMode =
    assembly.pricingMode === "subcontractedTurnkey"
      ? "This item is carried as a turnkey subcontract value."
      : assembly.pricingMode === "subcontractedLaborOnly"
        ? "Concrete, reinforcing, accessories, and pump costs are carried separately from subcontracted labor, formwork, and equipment."
        : "This item is priced as self-performed work.";

  switch (assembly.templateId) {
    case "spread-footings":
      return `Furnish and place spread footings ${scopeBasis}, including normal forming, reinforcing placement, concrete placement, stripping, and related cleanup. ${subMode}`;
    case "continuous-footings":
      return `Furnish and place continuous footings and grade beams ${scopeBasis}, including layout coordination, normal forming, reinforcing placement, concrete placement, stripping, and cleanup. ${subMode}`;
    case "slab-on-grade":
      return `Furnish and place slab-on-grade concrete ${scopeBasis}, including placement, finishing, slab accessories carried in the estimate, sawcutting and curing where quantified, and cleanup. ${subMode}`;
    case "elevated-slab":
      return `Provide cast-in-place elevated slab-on-forms concrete scope ${scopeBasis}, including formwork/shoring items carried in the estimate, reinforcing placement, concrete placement, finishing, stripping, and cleanup. ${subMode}`;
    case "slab-on-deck":
      return `Provide slab-on-deck concrete placement ${scopeBasis}, including concrete placement over metal deck, reinforcement or WWF/fiber items carried in the estimate, curing and control joint items where quantified, pump/placement equipment where carried, and cleanup. ${subMode}`;
    case "cip-walls":
      return `Provide cast-in-place wall scope ${scopeBasis}, including the forming approach selected in the estimate, reinforcing placement, concrete placement, waterstop/keyway items where quantified, stripping, and cleanup. ${subMode}`;
    case "columns":
      return `Provide cast-in-place column concrete scope ${scopeBasis}, including the forming approach selected in the estimate, reinforcing placement, concrete placement, anchor or embedded items where quantified, and cleanup. ${subMode}`;
    case "stairs":
      return `Provide cast-in-place concrete stair scope ${scopeBasis}, including the forming approach selected in the estimate, reinforcing placement, concrete placement, finishing, stripping, and cleanup. ${subMode}`;
    case "sidewalks":
      return `Provide sidewalk and site concrete scope ${scopeBasis}, including forming, placement, finishing, sawcutting and curing where quantified, and cleanup. ${subMode}`;
    case "equipment-pads":
      return `Furnish and place equipment pads ${scopeBasis}, including forming, reinforcing where quantified, concrete placement, finishing, and anchor or embedded items where carried. ${subMode}`;
    case "housekeeping-pads":
      return `Furnish and place housekeeping pads ${scopeBasis}, including forming, concrete placement, finishing, and cleanup. ${subMode}`;
    default:
      return `Provide concrete scope for ${assembly.name.toLowerCase()} ${scopeBasis}. ${subMode}`;
  }
}

function buildScope(assemblies: Assembly[]) {
  const grouped = Object.fromEntries(
    scopeGroups.map((group) => [group, [] as string[]]),
  ) as Record<ScopeGroup, string[]>;

  grouped["General concrete scope"].push(
    "Durata Concrete Solutions proposes to furnish the labor, material, equipment, and subcontracted work expressly listed in this Proposal for the concrete scope described below.",
  );

  assemblies.forEach((assembly) => {
    grouped[assemblyGroup(assembly)].push(scopeLanguage(assembly));
  });

  return grouped;
}

function buildInclusions(estimate: Estimate, totals: EstimateTotals) {
  const inclusions = new Set<string>();

  if (totals.concreteMaterial > 0 || totals.labor > 0) {
    inclusions.add("Concrete placement for assemblies specifically included in this Proposal.");
  }

  if (totals.rebarMaterial > 0) {
    inclusions.add("Reinforcing steel material and placement where quantified in the estimate.");
  }

  if (estimate.assemblies.some((a) => a.accessoryInputs.vaporBarrierSf > 0)) {
    inclusions.add("Vapor barrier where quantified.");
  }

  if (estimate.assemblies.some((a) => a.accessoryInputs.rigidInsulationSf > 0)) {
    inclusions.add("Rigid insulation where quantified.");
  }

  if (estimate.assemblies.some((a) => a.accessoryInputs.weldedWireFabricSf > 0)) {
    inclusions.add("Welded wire fabric where quantified.");
  }

  if (estimate.assemblies.some((a) => a.accessoryInputs.dowelsCount > 0)) {
    inclusions.add("Dowels where quantified.");
  }

  if (estimate.assemblies.some((a) => a.accessoryInputs.anchorBoltsCount > 0)) {
    inclusions.add("Anchor bolts where quantified.");
  }

  if (estimate.assemblies.some((a) => a.accessoryInputs.embedsAllowance > 0)) {
    inclusions.add("Embeds allowance where carried in the estimate.");
  }

  if (estimate.assemblies.some((a) => a.accessoryInputs.waterstopLf > 0)) {
    inclusions.add("Waterstop where quantified.");
  }

  if (estimate.assemblies.some((a) => a.accessoryInputs.keywayLf > 0)) {
    inclusions.add("Keyway where quantified.");
  }

  if (estimate.assemblies.some((a) => a.accessoryInputs.sawcutLf > 0)) {
    inclusions.add("Sawcutting where quantified.");
  }

  if (estimate.assemblies.some((a) => a.accessoryInputs.curingCompoundSf > 0)) {
    inclusions.add("Curing compound where quantified.");
  }

  if (totals.pumpTrucks > 0) {
    inclusions.add("Concrete pump truck mobilizations carried in the proposal amount.");
  }

  if (totals.labor > 0 || totals.subcontractor > 0) {
    inclusions.add("Formwork, stripping, and normal cleanup for the included concrete scope.");
  }

  return Array.from(inclusions);
}

function checkedRisk(estimate: Estimate, text: string) {
  return estimate.riskFlags.some(
    (flag) => flag.checked && flag.label.toLowerCase().includes(text),
  );
}

function checkedRiskLabels(estimate: Estimate) {
  return estimate.riskFlags
    .filter((flag) => flag.checked)
    .map((flag) => flag.label);
}

function buildInternalReviewWarnings(estimate: Estimate, totals: EstimateTotals) {
  const warnings = new Set<string>();

  if (totals.labor <= 0) {
    warnings.add("No labor cost is carried.");
  }

  if (totals.concreteMaterial <= 0) {
    warnings.add("No concrete material cost is carried.");
  }

  if (totals.rebarMaterial <= 0) {
    warnings.add("No rebar material cost is carried.");
  }

  if (totals.accessories <= 0) {
    warnings.add("No accessories cost is carried.");
  }

  if (
    estimate.assemblies.some((assembly) => assembly.quantityInputs.concreteCy > 50) &&
    totals.pumpTrucks <= 0
  ) {
    warnings.add("Pump cost may be missing for significant concrete volume.");
  }

  checkedRiskLabels(estimate).forEach((risk) => {
    warnings.add(`Risk flag checked: ${risk}.`);
  });

  return Array.from(warnings);
}

function buildProjectSpecificQualifications(estimate: Estimate, totals: EstimateTotals) {
  const qualifications = new Set<string>();

  if (checkedRisk(estimate, "unsuitable soils")) {
    qualifications.add("Durata is not responsible for unsuitable soils or remediation of unsuitable subgrade unless expressly included by written change order.");
  }

  if (checkedRisk(estimate, "undercut")) {
    qualifications.add("Undercut, replacement fill, and related excavation are excluded unless specifically included in this Proposal.");
  }

  if (checkedRisk(estimate, "rock excavation")) {
    qualifications.add("Rock excavation, hoe ramming, blasting, and rock disposal are excluded unless expressly included.");
  }

  if (checkedRisk(estimate, "dewatering")) {
    qualifications.add("Dewatering, temporary drainage, and groundwater control are excluded unless expressly included.");
  }

  if (checkedRisk(estimate, "winter")) {
    qualifications.add("Winter conditions, cold weather protection, heating, blankets, accelerators, and snow/ice removal are excluded unless expressly included.");
  }

  if (checkedRisk(estimate, "multiple mobilizations")) {
    qualifications.add("Pricing assumes the mobilizations and work sequence carried in the estimate; additional mobilizations will be treated as extra work.");
  }

  if (checkedRisk(estimate, "pump trucks")) {
    qualifications.add(
      totals.pumpTrucks > 0
        ? "Pump truck costs are included only to the extent carried in the proposal amount."
        : "Pump trucks, pump standby, and pump mobilizations are excluded unless added by written change order.",
    );
  }

  if (checkedRisk(estimate, "testing")) {
    qualifications.add("Testing, inspections, special inspections, reports, and third-party inspection fees are excluded unless expressly included.");
  }

  return Array.from(qualifications);
}

function buildExclusions(estimate: Estimate, totals: EstimateTotals) {
  const exclusions = new Set<string>();
  const hasTemplate = (id: string) =>
    estimate.assemblies.some((assembly) => assembly.templateId === id);

  exclusions.add("Excavation, backfill, spoils removal, and import fill unless expressly included above.");
  exclusions.add("Survey and layout by others unless expressly included in Durata's scope.");
  exclusions.add("Engineering, delegated design, and sealed calculations.");
  exclusions.add("Concrete mix design and mix submittals by others unless specifically assigned to Durata by executed subcontract.");
  exclusions.add("Waterproofing, dampproofing, traffic coatings, and membrane systems.");
  exclusions.add("Overtime, shift work, premium time, or accelerated schedule costs unless expressly included.");

  if (checkedRisk(estimate, "unsuitable soils")) {
    exclusions.add("Unsuitable soils and remediation of unsuitable subgrade.");
  }

  if (checkedRisk(estimate, "undercut")) {
    exclusions.add("Undercut, replacement fill, and related excavation beyond plan requirements.");
  }

  if (checkedRisk(estimate, "rock excavation")) {
    exclusions.add("Rock excavation, hoe ramming, blasting, and rock disposal.");
  }

  if (checkedRisk(estimate, "dewatering")) {
    exclusions.add("Dewatering, temporary drainage, and groundwater control.");
  }

  if (checkedRisk(estimate, "testing")) {
    exclusions.add("Testing, inspections, special inspections, reports, and related third-party fees.");
  }

  if (checkedRisk(estimate, "winter")) {
    exclusions.add("Cold weather protection, winter conditions, heating, blankets, accelerators, and snow/ice removal unless expressly included.");
  }

  if (checkedRisk(estimate, "davis-bacon")) {
    exclusions.add("Davis-Bacon, certified payroll, and prevailing wage requirements unless expressly included.");
  }

  const hasAnchorBolts = estimate.assemblies.some(
    (assembly) => assembly.accessoryInputs.anchorBoltsCount > 0,
  );
  const hasEmbeds = estimate.assemblies.some(
    (assembly) => assembly.accessoryInputs.embedsAllowance > 0,
  );
  const hasVaporBarrier = estimate.assemblies.some(
    (assembly) => assembly.accessoryInputs.vaporBarrierSf > 0,
  );
  const hasInsulation = estimate.assemblies.some(
    (assembly) => assembly.accessoryInputs.rigidInsulationSf > 0,
  );

  if (!hasAnchorBolts || !hasEmbeds) {
    exclusions.add("Anchor bolts, embeds, sleeves, blockouts, and setting templates unless specifically quantified above.");
  }

  if (!hasVaporBarrier) {
    exclusions.add("Vapor barrier unless specifically quantified above.");
  }

  if (!hasInsulation) {
    exclusions.add("Rigid insulation unless specifically quantified above.");
  }

  if (!hasTemplate("sidewalks")) {
    exclusions.add("Site concrete, sidewalks, curbs, exterior pads, and paving unless expressly included above.");
  }

  if (totals.pumpTrucks === 0) {
    exclusions.add("Concrete pump trucks, pump standby, and additional pump mobilizations unless carried in the proposal amount.");
  }

  if (checkedRisk(estimate, "pump trucks")) {
    exclusions.add("Pump truck costs beyond the amount specifically carried in this Proposal.");
  }

  if (!checkedRisk(estimate, "multiple mobilizations")) {
    exclusions.add("Multiple mobilizations beyond the sequence and pour count carried in this Proposal.");
  } else {
    exclusions.add("Additional mobilizations beyond those specifically carried in this Proposal.");
  }

  return Array.from(exclusions);
}

export function ProposalPreview({
  estimate,
  totals,
  onBack,
}: ProposalPreviewProps) {
  const [exportMode, setExportMode] = useState<ExportMode>("gc");
  const [reviewChecks, setReviewChecks] = useState({
    contractPriceConfirmed: false,
    scopeReviewed: false,
    exclusionsReviewed: false,
    qualificationsReviewed: false,
    termsIncluded: false,
  });
  const scope = buildScope(estimate.assemblies);
  const inclusions = buildInclusions(estimate, totals);
  const projectSpecificQualifications = buildProjectSpecificQualifications(
    estimate,
    totals,
  );
  const exclusions = buildExclusions(estimate, totals);
  const terms = buildDurataTerms(estimate);
  const checkedRisks = checkedRiskLabels(estimate);
  const internalReviewWarnings = buildInternalReviewWarnings(estimate, totals);
  const showInternalReview = exportMode === "internal";
  const checklistItems = [
    {
      key: "contractPriceConfirmed" as const,
      label: "Contract price confirmed",
    },
    { key: "scopeReviewed" as const, label: "Scope reviewed" },
    { key: "exclusionsReviewed" as const, label: "Exclusions reviewed" },
    {
      key: "qualificationsReviewed" as const,
      label: "Project-specific qualifications reviewed",
    },
    {
      key: "termsIncluded" as const,
      label: "Terms and conditions included",
    },
  ];
  const basisRows = [
    estimate.drawingDate
      ? { label: "Drawing date", value: estimate.drawingDate }
      : null,
    estimate.specificationDate
      ? { label: "Specification date", value: estimate.specificationDate }
      : null,
    estimate.addendaReviewed
      ? { label: "Addenda reviewed", value: estimate.addendaReviewed }
      : null,
    estimate.structuralDrawingsOnly
      ? { label: "Document basis", value: "Structural drawings only" }
      : null,
  ].filter((row): row is { label: string; value: string } => Boolean(row));
  const assemblyTotals = estimate.assemblies.map((assembly) => ({
    assembly,
    totals: calculateAssemblyTotals(assembly),
  }));

  return (
    <main className="proposal-print mx-auto max-w-5xl bg-white px-12 py-10 text-concrete-900 shadow-sm print:shadow-none">
      <div className="no-print mb-8 space-y-4 border-b border-concrete-100 pb-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            className="rounded-md border border-concrete-100 px-4 py-2 text-sm font-semibold text-concrete-900 hover:bg-concrete-50"
            type="button"
            onClick={onBack}
          >
            Back to estimate
          </button>
          <div className="flex flex-wrap gap-2">
            <button
              className={`rounded-md px-4 py-2 text-sm font-semibold ${
                exportMode === "gc"
                  ? "bg-durata-green text-white"
                  : "border border-concrete-100 text-concrete-900 hover:bg-concrete-50"
              }`}
              type="button"
              onClick={() => setExportMode("gc")}
            >
              GC Proposal PDF
            </button>
            <button
              className={`rounded-md px-4 py-2 text-sm font-semibold ${
                exportMode === "internal"
                  ? "bg-concrete-900 text-white"
                  : "border border-concrete-100 text-concrete-900 hover:bg-concrete-50"
              }`}
              type="button"
              onClick={() => setExportMode("internal")}
            >
              Internal Review PDF
            </button>
            <button
              className="rounded-md bg-durata-green px-4 py-2 text-sm font-semibold text-white hover:bg-concrete-900"
              type="button"
              onClick={() => window.print()}
            >
              Print / Export to PDF
            </button>
          </div>
        </div>
        <div className="rounded-lg border border-concrete-100 bg-concrete-50 p-4">
          <p className="text-sm font-semibold text-concrete-900">
            Proposal Review Checklist Before Export
          </p>
          <div className="mt-3 grid gap-2 md:grid-cols-2">
            {checklistItems.map((item) => (
              <label
                key={item.key}
                className="flex items-center gap-2 text-sm font-medium text-concrete-700"
              >
                <input
                  checked={reviewChecks[item.key]}
                  type="checkbox"
                  onChange={(event) =>
                    setReviewChecks((current) => ({
                      ...current,
                      [item.key]: event.target.checked,
                    }))
                  }
                />
                {item.label}
              </label>
            ))}
            <label className="flex items-center gap-2 text-sm font-medium text-concrete-700">
              <input checked={exportMode === "gc"} readOnly type="checkbox" />
              No internal cost breakdown shown
            </label>
          </div>
          <p className="mt-3 text-xs text-concrete-500">
            GC Proposal PDF hides labor, material, equipment, markup, margin,
            and internal estimate notes. Internal Review PDF may show internal
            review detail.
          </p>
        </div>
      </div>

      <header className="proposal-block border-b-2 border-concrete-900 pb-8">
        <div className="grid gap-6 md:grid-cols-[1.2fr_0.8fr]">
          <div>
            <p className="text-sm font-semibold text-durata-green">
              Commercial Concrete Subcontract Proposal
            </p>
            <h1 className="mt-3 text-4xl font-semibold">
              Durata Concrete Solutions
            </h1>
            <p className="mt-6 text-xl font-semibold">
              {estimate.projectName || "Untitled Project"}
            </p>
            {estimate.location ? (
              <p className="mt-1 text-sm text-concrete-500">{estimate.location}</p>
            ) : null}
          </div>
          <div className="rounded-lg border border-concrete-100 bg-concrete-50 p-5 text-sm leading-7">
            {estimate.preparedFor ? (
              <InfoRow label="Prepared for" value={estimate.preparedFor} />
            ) : null}
            {estimate.proposalNumber ? (
              <InfoRow label="Proposal no." value={estimate.proposalNumber} />
            ) : null}
            {estimate.date ? (
              <InfoRow label="Proposal date" value={estimate.date} />
            ) : null}
            {estimate.bidDueDate ? (
              <InfoRow label="Bid due date" value={estimate.bidDueDate} />
            ) : null}
          </div>
        </div>
      </header>

      <ProposalSection number="1" title="Basis of Proposal">
        <div className="space-y-4 text-sm leading-7">
          <p>
            This proposal is based only on the drawings, specifications, and
            addenda listed below. Durata has included the concrete scope
            specifically described in this proposal; work not specifically
            included is excluded.
          </p>
          {basisRows.length > 0 ? (
            <div className="grid gap-3 rounded-lg border border-concrete-100 bg-concrete-50 p-5 md:grid-cols-2">
              {basisRows.map((row) => (
                <InfoRow key={row.label} label={row.label} value={row.value} />
              ))}
            </div>
          ) : null}
          <p>
            No inferred scope is included. Durata has not included design
            responsibility or work outside the listed documents unless expressly
            stated in the scope of work.
          </p>
        </div>
      </ProposalSection>

      <ProposalSection number="2" title="Contract Price">
        <div className="rounded-lg border border-concrete-100 bg-concrete-50 p-6">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-concrete-500">
            Lump Sum Proposal Amount
          </p>
          <p className="mt-3 text-5xl font-semibold text-durata-green">
            {money(totals.sellPrice)}
          </p>
          <p className="mt-3 max-w-3xl text-sm leading-6 text-concrete-500">
            This amount is offered as a lump sum for the scope, inclusions,
            exclusions, qualifications, schedule assumptions, and terms included
            in this Proposal. Alternates, adders, and deducts are not included
            unless issued by written revision or attached exhibit.
          </p>
        </div>
        {showInternalReview ? (
          <div className="mt-5 grid gap-4 rounded-lg border border-concrete-100 p-5 sm:grid-cols-2 lg:grid-cols-4">
            <ProposalAmount label="Concrete material" value={totals.concreteMaterial} />
            <ProposalAmount label="Rebar material" value={totals.rebarMaterial} />
            <ProposalAmount label="Accessories" value={totals.accessories} />
            <ProposalAmount label="Subgrade/base" value={totals.subgradeBase} />
            <ProposalAmount label="Labor" value={totals.labor} />
            <ProposalAmount label="Equipment" value={totals.equipment} />
            <ProposalAmount label="Pump trucks" value={totals.pumpTrucks} />
            <ProposalAmount label="Subcontractor" value={totals.subcontractor} />
            <ProposalAmount label="Sales tax" value={totals.tax} />
            <ProposalAmount label="Overhead" value={totals.overhead} />
            <ProposalAmount label="Profit" value={totals.profit} />
            <ProposalAmount label="Gross margin" value={totals.grossMarginPercent} suffix="%" />
          </div>
        ) : null}
      </ProposalSection>

      <ProposalSection number="3" title="Detailed Scope of Work">
        <div className="space-y-5 text-sm leading-7">
          {scopeGroups.map((group) =>
            scope[group].length > 0 ? (
              <div key={group} className="break-inside-avoid">
                <h3 className="border-b border-concrete-100 pb-1 font-semibold text-concrete-900">
                  {group}
                </h3>
                <ul className="mt-3 list-disc space-y-2 pl-5">
                  {scope[group].map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </div>
            ) : null,
          )}
        </div>
      </ProposalSection>

      {inclusions.length > 0 ? (
        <ProposalSection number="4" title="Specific Inclusions">
          <ul className="grid gap-x-8 gap-y-2 pl-5 text-sm leading-7 md:grid-cols-2 md:list-disc">
            {inclusions.map((inclusion) => (
              <li key={inclusion}>{inclusion}</li>
            ))}
          </ul>
        </ProposalSection>
      ) : null}

      <ProposalSection number="5" title="Project-Specific Qualifications">
        {projectSpecificQualifications.length > 0 ? (
          <ul className="list-disc space-y-2 pl-5 text-sm leading-7">
            {projectSpecificQualifications.map((qualification) => (
              <li key={qualification}>{qualification}</li>
            ))}
          </ul>
        ) : (
          <p className="text-sm leading-7 text-concrete-500">
            No project-specific risk qualifications were generated from the
            estimator checklist. Review the estimate QA panel before issuing.
          </p>
        )}
      </ProposalSection>

      <ProposalSection number="6" title="Exclusions and Qualifications">
        <p className="mb-3 text-sm leading-7 text-concrete-500">
          The following items are excluded unless expressly included in the scope
          above. Exclusions and qualifications are part of this Proposal.
        </p>
        <ul className="list-disc space-y-2 pl-5 text-sm leading-7">
          {exclusions.map((exclusion) => (
            <li key={exclusion}>{exclusion}</li>
          ))}
          {estimate.customQualifications
            .split("\n")
            .map((line) => line.trim())
            .filter(Boolean)
            .map((line) => (
              <li key={line}>{line}</li>
            ))}
        </ul>
      </ProposalSection>

      <ProposalSection number="7" title="Schedule Assumptions">
        <ul className="list-disc space-y-2 pl-5 text-sm leading-7">
          <li>Continuous work sequence is assumed once Durata mobilizes.</li>
          <li>Reasonable site access, laydown, staging, and concrete truck access are required.</li>
          <li>Work areas are assumed to be ready, accessible, and released before mobilization.</li>
          <li>Delays, resequencing, stacking of trades, or impacts caused by others may affect schedule and cost.</li>
        </ul>
      </ProposalSection>

      <ProposalSection number="8" title="Terms and Conditions">
        <div className="space-y-5 text-sm leading-7">
          {terms.map((section, index) => (
            <div key={section.title} className="break-inside-avoid">
              <h3 className="font-semibold text-concrete-900">
                8.{index + 1} {section.title}
              </h3>
              <div className="mt-2 space-y-2 text-concrete-500">
                {section.paragraphs.map((paragraph) => (
                  <p key={paragraph}>{paragraph}</p>
                ))}
              </div>
            </div>
          ))}
        </div>
      </ProposalSection>

      {showInternalReview ? (
        <ProposalSection number="9" title="Assembly Cost Detail">
          <div className="overflow-hidden rounded-lg border border-concrete-100">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="bg-concrete-50">
                <tr>
                  <th className="border-b border-concrete-100 p-3">Assembly</th>
                  <th className="border-b border-concrete-100 p-3">Pricing mode</th>
                  <th className="border-b border-concrete-100 p-3 text-right">Total</th>
                </tr>
              </thead>
              <tbody>
                {assemblyTotals.map(({ assembly, totals: assemblyTotal }) => (
                  <tr key={assembly.id}>
                    <td className="border-b border-concrete-100 p-3">{assembly.name}</td>
                    <td className="border-b border-concrete-100 p-3">
                      {assembly.pricingMode === "selfPerform"
                        ? "Self-perform"
                        : assembly.pricingMode === "subcontractedLaborOnly"
                          ? "Sub labor/form/equipment only"
                          : "Subcontracted turnkey"}
                    </td>
                    <td className="border-b border-concrete-100 p-3 text-right font-semibold">
                      {money(assemblyTotal.totalCost)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </ProposalSection>
      ) : null}

      {showInternalReview ? (
        <ProposalSection number="10" title="Internal Review Notes">
          <div className="grid gap-4 text-sm leading-7 md:grid-cols-2">
            <div className="rounded-lg border border-concrete-100 bg-concrete-50 p-4">
              <h3 className="font-semibold text-concrete-900">
                Risk Flags
              </h3>
              {checkedRisks.length > 0 ? (
                <ul className="mt-2 list-disc space-y-1 pl-5">
                  {checkedRisks.map((risk) => (
                    <li key={risk}>{risk}</li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-concrete-500">No risk flags checked.</p>
              )}
            </div>
            <div className="rounded-lg border border-concrete-100 bg-concrete-50 p-4">
              <h3 className="font-semibold text-concrete-900">
                QA Warnings
              </h3>
              {internalReviewWarnings.length > 0 ? (
                <ul className="mt-2 list-disc space-y-1 pl-5">
                  {internalReviewWarnings.map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-concrete-500">
                  No internal QA warnings generated.
                </p>
              )}
            </div>
            {estimate.customQualifications.trim() ? (
              <div className="rounded-lg border border-concrete-100 bg-concrete-50 p-4 md:col-span-2">
                <h3 className="font-semibold text-concrete-900">
                  Internal Estimate Notes / Custom Qualifications
                </h3>
                <p className="mt-2 whitespace-pre-line text-concrete-500">
                  {estimate.customQualifications}
                </p>
              </div>
            ) : null}
          </div>
        </ProposalSection>
      ) : null}

      <section className="proposal-block mt-12 break-inside-avoid border-t-2 border-concrete-900 pt-8">
        <h2 className="text-xs font-semibold uppercase tracking-[0.18em] text-durata-green">
          Signature / Acceptance
        </h2>
        <p className="mt-3 text-sm leading-6 text-concrete-500">
          Acceptance of this Proposal confirms the scope, exclusions,
          qualifications, schedule assumptions, and terms stated herein.
        </p>
        <div className="mt-8 grid gap-x-8 gap-y-7 md:grid-cols-2">
          <SignatureLine label="Accepted by" />
          <SignatureLine label="Company" />
          <SignatureLine label="Signature" />
          <SignatureLine label="Date" />
        </div>
      </section>
    </main>
  );
}

function ProposalSection({
  number,
  title,
  children,
}: {
  number: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="proposal-section mt-9 break-inside-avoid border-t border-concrete-100 pt-6">
      <div className="proposal-heading flex items-center gap-3">
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-durata-green text-sm font-semibold text-white">
          {number}
        </span>
        <h2 className="text-lg font-semibold text-concrete-900">{title}</h2>
      </div>
      <div className="proposal-section-content mt-4">{children}</div>
    </section>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <p>
      <span className="font-semibold">{label}:</span>{" "}
      <span className="text-concrete-500">{value}</span>
    </p>
  );
}

function ProposalAmount({
  label,
  value,
  suffix,
}: {
  label: string;
  value: number;
  suffix?: string;
}) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-wide text-concrete-500">
        {label}
      </p>
      <p className="mt-1 font-semibold">
        {suffix ? `${value.toFixed(2)}${suffix}` : money(value)}
      </p>
    </div>
  );
}

function SignatureLine({ label }: { label: string }) {
  return (
    <div>
      <div className="h-12 border-b border-concrete-500" />
      <p className="mt-2 text-sm font-semibold text-concrete-500">{label}</p>
    </div>
  );
}
