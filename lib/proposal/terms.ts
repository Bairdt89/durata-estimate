import type { Estimate } from "@/types/estimate";
import { standardTerms } from "./terms/standardTerms";

export type ProposalTermSection = {
  title: string;
  paragraphs: string[];
};

export type DurataTermsOptions = {
  proposalValidDays: number;
  warrantyYears: number;
  includePayIfPaid: boolean;
  includeLiquidatedDamagesClause: boolean;
  projectSpecificTermNotes: string;
};

export function buildDurataTerms(
  estimate: Pick<
    Estimate,
    | "proposalValidDays"
    | "warrantyYears"
    | "includePayIfPaid"
    | "includeLiquidatedDamagesClause"
    | "termsVersion"
    | "projectSpecificTermNotes"
  >,
): ProposalTermSection[] {
  if (estimate.termsVersion === "standard") {
    const sections: ProposalTermSection[] = [
      {
        title: "Standard Terms and Conditions",
        paragraphs: standardTerms.map((term) => `${term.number}. ${term.text}`),
      },
    ];

    const notes = estimate.projectSpecificTermNotes
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);

    if (notes.length > 0) {
      sections.push({
        title: "Project-Specific Notes",
        paragraphs: notes,
      });
    }

    return sections;
  }

  const options: DurataTermsOptions = {
    proposalValidDays: estimate.proposalValidDays || 30,
    warrantyYears: estimate.warrantyYears || 1,
    includePayIfPaid: estimate.includePayIfPaid,
    includeLiquidatedDamagesClause: estimate.includeLiquidatedDamagesClause,
    projectSpecificTermNotes: estimate.projectSpecificTermNotes,
  };

  const paymentParagraphs = [
    "Durata Concrete Solutions may submit progress billings for work performed and materials suitably stored, as applicable. Payment timing will follow the mutually agreed subcontract billing cycle.",
  ];

  if (options.includePayIfPaid) {
    paymentParagraphs.push(
      "Payment is anticipated in accordance with project payment flow from the Owner/GC, including receipt of corresponding payment by the GC/Owner where such terms are included in the executed subcontract.",
    );
  } else {
    paymentParagraphs.push(
      "Payment shall not be unreasonably withheld for completed and approved work included in Durata's scope.",
    );
  }

  const sections: ProposalTermSection[] = [
    {
      title: "Payment Terms",
      paragraphs: paymentParagraphs,
    },
    {
      title: "Right to Suspend",
      paragraphs: [
        "Durata reserves the right to suspend or stop work for non-payment after reasonable written notice. If work is suspended for non-payment, Durata shall be entitled to recover reasonable demobilization, remobilization, standby, escalation, and schedule impact costs resulting from the suspension.",
      ],
    },
    {
      title: "Change Orders",
      paragraphs: [
        "Changes in scope, drawings, specifications, quantities, sequence, access, schedule, or working conditions must be approved in writing before the changed work proceeds. Durata is not obligated to proceed with changed work without written direction and agreement on pricing or pricing method.",
      ],
    },
    {
      title: "Scope Control",
      paragraphs: [
        "This Proposal includes only the work expressly listed in the scope of work, inclusions, and pricing sections. No inferred scope, design responsibility, coordination scope, or work shown outside the listed proposal documents is included unless expressly stated.",
        "If no subcontract is executed, this Proposal shall govern Durata's scope, exclusions, qualifications, and commercial assumptions for the work performed.",
      ],
    },
    {
      title: "Delay and Schedule Impacts",
      paragraphs: [
        "Durata is not responsible for delays, resequencing, stacking of trades, lack of access, incomplete predecessor work, inspections, weather impacts, or other conditions caused by others. Impacts to Durata's work may result in additional cost and/or schedule relief.",
      ],
    },
  ];

  if (options.includeLiquidatedDamagesClause) {
    sections.push({
      title: "Liquidated Damages",
      paragraphs: [
        "Liquidated damages are not accepted unless disclosed in writing before subcontract execution, expressly agreed by Durata, and tied to documented critical path impacts caused solely by Durata's work.",
      ],
    });
  }

  sections.push(
    {
      title: "Warranty",
      paragraphs: [
        `Durata provides a workmanship warranty for ${options.warrantyYears} year${
          options.warrantyYears === 1 ? "" : "s"
        } unless the project documents require a longer period and such requirement is included in the executed subcontract.`,
        "Where materials are furnished by others, Durata's warranty is workmanship-only and excludes material performance, suitability, defects, delays, or availability.",
      ],
    },
    {
      title: "Exclusions and Qualifications",
      paragraphs: [
        "All exclusions, qualifications, assumptions, and clarifications listed in this Proposal are incorporated into the Proposal and are part of the contract basis for Durata's work.",
        `This Proposal is valid for ${options.proposalValidDays} days from the proposal date unless extended in writing by Durata.`,
      ],
    },
  );

  const notes = options.projectSpecificTermNotes
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  if (notes.length > 0) {
    sections.push({
      title: "Project-Specific Notes",
      paragraphs: notes,
    });
  }

  return sections;
}
