"use client";

import { useEffect, useMemo, useState } from "react";
import * as XLSX from "xlsx";

type Region =
  | "Lynchburg Area"
  | "Charlottesville Area"
  | "Roanoke Area"
  | "Danville Area"
  | "Shenandoah Valley Area"
  | "Richmond Area"
  | "Farmville Area";

type SupplierType =
  | "Concrete supplier"
  | "Rebar supplier"
  | "White Cap / accessories"
  | "Pump supplier"
  | "Other";

type PricingCategory =
  | "Concrete mix designs"
  | "Concrete adders/admixtures"
  | "Fiber reinforcement"
  | "Rebar"
  | "Wire mesh"
  | "Vapor barrier"
  | "Form lumber / plywood"
  | "Accessories"
  | "Pump trucks"
  | "Small tools / consumables"
  | "Other";

type PriceRecord = {
  id: string;
  region: Region;
  supplier: SupplierType;
  category: PricingCategory;
  itemName: string;
  unit: string;
  price: number;
  sourceFileName: string;
  effectiveDate: string;
  dateImported: string;
  notes: string;
};

type ExtractedPriceRow = {
  id: string;
  itemName: string;
  unit: string;
  price: number;
  category: PricingCategory;
  supplier: SupplierType;
  sourceFileName: string;
  effectiveDate: string;
  notes: string;
  selected: boolean;
};

const STORAGE_KEY = "durata_regional_price_books";
const regions: Region[] = [
  "Lynchburg Area",
  "Charlottesville Area",
  "Roanoke Area",
  "Danville Area",
  "Shenandoah Valley Area",
  "Richmond Area",
  "Farmville Area",
];
const supplierTypes: SupplierType[] = [
  "Concrete supplier",
  "Rebar supplier",
  "White Cap / accessories",
  "Pump supplier",
  "Other",
];
const pricingCategories: PricingCategory[] = [
  "Concrete mix designs",
  "Concrete adders/admixtures",
  "Fiber reinforcement",
  "Rebar",
  "Wire mesh",
  "Vapor barrier",
  "Form lumber / plywood",
  "Accessories",
  "Pump trucks",
  "Small tools / consumables",
  "Other",
];

const currency = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});

function createId(prefix: string) {
  return globalThis.crypto?.randomUUID?.() ?? `${prefix}-${Date.now()}`;
}

function money(value: number) {
  return currency.format(value);
}

function numberValue(value: unknown) {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : 0;
  }

  const parsed = Number(String(value ?? "").replace(/[$,\s]/g, ""));
  return Number.isFinite(parsed) ? parsed : 0;
}

function normalizeText(value: unknown) {
  return String(value ?? "").trim();
}

function parseCsv(text: string) {
  const rows: string[][] = [];
  let current = "";
  let row: string[] = [];
  let inQuotes = false;

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    const nextCharacter = text[index + 1];

    if (character === '"' && nextCharacter === '"') {
      current += '"';
      index += 1;
    } else if (character === '"') {
      inQuotes = !inQuotes;
    } else if (character === "," && !inQuotes) {
      row.push(current.trim());
      current = "";
    } else if ((character === "\n" || character === "\r") && !inQuotes) {
      if (character === "\r" && nextCharacter === "\n") {
        index += 1;
      }
      row.push(current.trim());
      if (row.some(Boolean)) {
        rows.push(row);
      }
      row = [];
      current = "";
    } else {
      current += character;
    }
  }

  row.push(current.trim());
  if (row.some(Boolean)) {
    rows.push(row);
  }

  return rows;
}

function headerIndex(headers: string[], patterns: RegExp[]) {
  return headers.findIndex((header) =>
    patterns.some((pattern) => pattern.test(header.toLowerCase())),
  );
}

function detectCategory(text: string, fallback: PricingCategory): PricingCategory {
  const value = text.toLowerCase();

  if (/psi|mix|concrete|flowable/.test(value)) return "Concrete mix designs";
  if (/accelerator|retarder|water reducer|super|air entrain|color|inhibitor|shrinkage|admixture|adder/.test(value)) return "Concrete adders/admixtures";
  if (/fiber|fibre/.test(value)) return "Fiber reinforcement";
  if (/rebar|bar|dowel/.test(value)) return "Rebar";
  if (/mesh|wwf|welded wire/.test(value)) return "Wire mesh";
  if (/vapor|poly|stego|yellow guard/.test(value)) return "Vapor barrier";
  if (/lumber|plywood|plyform|form|spf|syp/.test(value)) return "Form lumber / plywood";
  if (/pump|boom/.test(value)) return "Pump trucks";
  if (/tool|consumable|paint|chalk|nail|line/.test(value)) return "Small tools / consumables";

  return fallback;
}

function normalizeRows(
  rawRows: Array<Array<string | number>>,
  supplier: SupplierType,
  fallbackCategory: PricingCategory,
  sourceFileName: string,
  effectiveDate: string,
) {
  if (rawRows.length === 0) {
    return [];
  }

  const headers = rawRows[0].map((cell) => normalizeText(cell));
  const itemIndex = headerIndex(headers, [
    /item/,
    /description/,
    /product/,
    /material/,
    /scope/,
  ]);
  const unitIndex = headerIndex(headers, [/unit/, /uom/, /\bea\b/, /\blf\b/, /\bsf\b/]);
  const priceIndex = headerIndex(headers, [/price/, /unit cost/, /cost/, /rate/, /amount/]);
  const categoryIndex = headerIndex(headers, [/category/, /type/]);
  const hasUsefulHeader = itemIndex >= 0 || unitIndex >= 0 || priceIndex >= 0;
  const dataRows = hasUsefulHeader ? rawRows.slice(1) : rawRows;

  return dataRows
    .map<ExtractedPriceRow | null>((row, index) => {
      const cells = row.map((cell) => normalizeText(cell));
      const itemName =
        cells[itemIndex >= 0 ? itemIndex : 0] ||
        cells.find((cell) => /[a-z]/i.test(cell)) ||
        "";
      const unit =
        cells[unitIndex] ||
        cells.find((cell) => /^(cy|sf|lf|ea|sht|rl|box|gal|allow)$/i.test(cell)) ||
        "";
      const price =
        priceIndex >= 0
          ? numberValue(cells[priceIndex])
          : Math.max(...cells.map(numberValue));
      const categoryText = categoryIndex >= 0 ? cells[categoryIndex] : itemName;
      const category = pricingCategories.includes(categoryText as PricingCategory)
        ? (categoryText as PricingCategory)
        : detectCategory(categoryText || itemName, fallbackCategory);

      if (!itemName || !unit || price <= 0) {
        return null;
      }

      return {
        id: createId(`price-${index}`),
        itemName,
        unit: unit.toUpperCase(),
        price,
        category,
        supplier,
        sourceFileName,
        effectiveDate,
        notes: "",
        selected: true,
      };
    })
    .filter((row): row is ExtractedPriceRow => Boolean(row));
}

function parseSavedPriceBooks(value: string | null): PriceRecord[] {
  if (!value) return [];

  try {
    const parsed = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];

    return parsed.filter((record): record is PriceRecord => {
      return (
        record &&
        typeof record === "object" &&
        regions.includes(record.region) &&
        supplierTypes.includes(record.supplier) &&
        pricingCategories.includes(record.category) &&
        typeof record.itemName === "string" &&
        typeof record.unit === "string" &&
        typeof record.price === "number"
      );
    });
  } catch {
    return [];
  }
}

export function PricingImportPage() {
  const [priceBook, setPriceBook] = useState<PriceRecord[]>([]);
  const [supplier, setSupplier] = useState<SupplierType>("Concrete supplier");
  const [fallbackCategory, setFallbackCategory] =
    useState<PricingCategory>("Concrete mix designs");
  const [selectedRegions, setSelectedRegions] = useState<Region[]>([
    "Lynchburg Area",
  ]);
  const [effectiveDate, setEffectiveDate] = useState(
    new Date().toISOString().slice(0, 10),
  );
  const [notes, setNotes] = useState("");
  const [sourceFileName, setSourceFileName] = useState("");
  const [previewRows, setPreviewRows] = useState<ExtractedPriceRow[]>([]);
  const [message, setMessage] = useState("");
  const [filterRegion, setFilterRegion] = useState<Region | "All">("All");
  const [filterCategory, setFilterCategory] =
    useState<PricingCategory | "All">("All");
  const [filterSupplier, setFilterSupplier] = useState<SupplierType | "All">(
    "All",
  );

  useEffect(() => {
    setPriceBook(parseSavedPriceBooks(globalThis.localStorage?.getItem(STORAGE_KEY)));
  }, []);

  useEffect(() => {
    try {
      globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(priceBook));
    } catch {
      setMessage("Browser storage is unavailable. Price book was not saved.");
    }
  }, [priceBook]);

  const filteredRecords = useMemo(
    () =>
      priceBook.filter((record) => {
        return (
          (filterRegion === "All" || record.region === filterRegion) &&
          (filterCategory === "All" || record.category === filterCategory) &&
          (filterSupplier === "All" || record.supplier === filterSupplier)
        );
      }),
    [filterCategory, filterRegion, filterSupplier, priceBook],
  );

  function findExistingPrice(row: ExtractedPriceRow, region: Region) {
    return priceBook
      .filter(
        (record) =>
          record.region === region &&
          record.supplier === row.supplier &&
          record.category === row.category &&
          record.itemName.toLowerCase() === row.itemName.toLowerCase() &&
          record.unit.toLowerCase() === row.unit.toLowerCase(),
      )
      .sort((left, right) => right.dateImported.localeCompare(left.dateImported))[0];
  }

  function priceChangePercent(row: ExtractedPriceRow, region: Region) {
    const existing = findExistingPrice(row, region);
    if (!existing || existing.price <= 0) {
      return null;
    }

    return ((row.price - existing.price) / existing.price) * 100;
  }

  async function handleFileSelected(file: File | null) {
    setMessage("");
    setPreviewRows([]);
    setSourceFileName(file?.name ?? "");

    if (!file) return;

    const extension = file.name.split(".").pop()?.toLowerCase();

    try {
      if (extension === "pdf") {
        setMessage("PDF parsing coming soon. Please upload CSV or Excel for now.");
        return;
      }

      let rows: Array<Array<string | number>> = [];

      if (extension === "csv") {
        rows = parseCsv(await file.text());
      } else if (extension === "xlsx" || extension === "xls") {
        const workbook = XLSX.read(await file.arrayBuffer(), { type: "array" });
        const firstSheetName = workbook.SheetNames[0];
        const worksheet = firstSheetName ? workbook.Sheets[firstSheetName] : null;
        if (!worksheet) {
          setMessage("No readable worksheet found.");
          return;
        }
        rows = XLSX.utils.sheet_to_json<Array<string | number>>(worksheet, {
          header: 1,
          blankrows: false,
        });
      } else {
        setMessage("Unsupported file type. Upload .csv, .xlsx, .xls, or .pdf.");
        return;
      }

      const extracted = normalizeRows(
        rows,
        supplier,
        fallbackCategory,
        file.name,
        effectiveDate,
      );

      setPreviewRows(extracted);
      setMessage(
        extracted.length > 0
          ? `${extracted.length} likely pricing rows extracted.`
          : "No likely pricing rows found. Check the sheet layout and headers.",
      );
    } catch {
      setMessage("Could not parse this file. Please check the format.");
    }
  }

  function toggleRegion(region: Region, checked: boolean) {
    setSelectedRegions((current) =>
      checked
        ? Array.from(new Set([...current, region]))
        : current.filter((item) => item !== region),
    );
  }

  function updatePreviewRow(
    rowId: string,
    field: keyof Pick<
      ExtractedPriceRow,
      "itemName" | "unit" | "price" | "category" | "selected"
    >,
    value: string | number | boolean,
  ) {
    setPreviewRows((current) =>
      current.map((row) =>
        row.id === rowId
          ? {
              ...row,
              [field]: field === "price" ? numberValue(value) : value,
            }
          : row,
      ),
    );
  }

  function applySelectedUpdates() {
    const selectedRows = previewRows.filter((row) => row.selected);
    if (selectedRows.length === 0 || selectedRegions.length === 0) {
      setMessage("Select pricing rows and at least one region before applying.");
      return;
    }

    const importedAt = new Date().toISOString();
    const updates = selectedRows.flatMap((row) =>
      selectedRegions.map<PriceRecord>((region) => ({
        id: createId("price-record"),
        region,
        supplier: row.supplier,
        category: row.category,
        itemName: row.itemName,
        unit: row.unit,
        price: row.price,
        sourceFileName: row.sourceFileName,
        effectiveDate: row.effectiveDate,
        dateImported: importedAt,
        notes,
      })),
    );
    const updateKeys = new Set(
      updates.map(
        (record) =>
          `${record.region}|${record.supplier}|${record.category}|${record.itemName.toLowerCase()}|${record.unit.toLowerCase()}`,
      ),
    );
    const retainedRecords = priceBook.filter(
      (record) =>
        !updateKeys.has(
          `${record.region}|${record.supplier}|${record.category}|${record.itemName.toLowerCase()}|${record.unit.toLowerCase()}`,
        ),
    );

    setPriceBook([...updates, ...retainedRecords]);
    setMessage(`${updates.length} regional price book records updated.`);
  }

  return (
    <main className="space-y-6">
      <section className="rounded-lg border border-concrete-100 bg-white p-5 shadow-sm">
        <p className="text-sm font-semibold uppercase tracking-wide text-durata-green">
          Pricing Import
        </p>
        <h1 className="mt-2 text-3xl font-semibold text-concrete-900">
          Regional Price Book
        </h1>
        <p className="mt-2 max-w-3xl text-concrete-500">
          Upload supplier price sheets or quote sheets, review extracted unit
          pricing, and apply approved updates to local regional price books.
        </p>
        <p className="mt-3 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm font-semibold text-amber-800">
          Imported prices are review aids. Verify supplier quotes before bidding.
        </p>
      </section>

      <section className="rounded-lg border border-concrete-100 bg-white p-5 shadow-sm">
        <h2 className="text-xl font-semibold text-concrete-900">
          Import Price Sheet
        </h2>
        <div className="mt-4 grid gap-4 lg:grid-cols-4">
          <label className="space-y-2 text-sm font-medium text-concrete-900">
            <span>Supplier</span>
            <select
              className="h-11 w-full rounded-md border border-concrete-100 px-3 text-sm outline-none focus:border-durata-green"
              value={supplier}
              onChange={(event) => setSupplier(event.target.value as SupplierType)}
            >
              {supplierTypes.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-2 text-sm font-medium text-concrete-900">
            <span>Default category</span>
            <select
              className="h-11 w-full rounded-md border border-concrete-100 px-3 text-sm outline-none focus:border-durata-green"
              value={fallbackCategory}
              onChange={(event) =>
                setFallbackCategory(event.target.value as PricingCategory)
              }
            >
              {pricingCategories.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-2 text-sm font-medium text-concrete-900">
            <span>Effective date</span>
            <input
              className="h-11 w-full rounded-md border border-concrete-100 px-3 text-sm outline-none focus:border-durata-green"
              type="date"
              value={effectiveDate}
              onChange={(event) => setEffectiveDate(event.target.value)}
            />
          </label>
          <label className="space-y-2 text-sm font-medium text-concrete-900">
            <span>Upload file</span>
            <input
              accept=".csv,.xlsx,.xls,.pdf"
              className="block h-11 w-full rounded-md border border-concrete-100 px-3 py-2 text-sm"
              type="file"
              onChange={(event) => handleFileSelected(event.target.files?.[0] ?? null)}
            />
          </label>
        </div>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <div className="rounded-md border border-concrete-100 bg-concrete-50 p-3">
            <p className="text-sm font-semibold text-concrete-900">
              Regions to update
            </p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {regions.map((region) => (
                <label
                  key={region}
                  className="flex items-center gap-2 text-sm font-medium text-concrete-900"
                >
                  <input
                    checked={selectedRegions.includes(region)}
                    className="h-4 w-4 accent-durata-green"
                    type="checkbox"
                    onChange={(event) => toggleRegion(region, event.target.checked)}
                  />
                  {region}
                </label>
              ))}
            </div>
          </div>
          <label className="space-y-2 text-sm font-medium text-concrete-900">
            <span>Import notes</span>
            <textarea
              className="min-h-28 w-full rounded-md border border-concrete-100 px-3 py-2 text-sm outline-none focus:border-durata-green"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
          </label>
        </div>
        {message ? (
          <p className="mt-4 rounded-md border border-concrete-100 bg-concrete-50 p-3 text-sm font-semibold text-concrete-700">
            {message}
          </p>
        ) : null}
      </section>

      <section className="rounded-lg border border-concrete-100 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold text-concrete-900">
              Extraction Preview
            </h2>
            <p className="mt-1 text-sm text-concrete-500">
              Review old price vs new price. Changes over 15% are highlighted.
            </p>
          </div>
          <button
            className="rounded-md bg-durata-green px-4 py-2 text-sm font-semibold text-white hover:bg-concrete-900 disabled:cursor-not-allowed disabled:bg-concrete-300"
            disabled={previewRows.filter((row) => row.selected).length === 0}
            type="button"
            onClick={applySelectedUpdates}
          >
            Apply Selected Updates
          </button>
        </div>
        <div className="mt-4 overflow-hidden rounded-lg border border-concrete-100">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="bg-concrete-50">
              <tr>
                <th className="border-b border-concrete-100 p-3">Use</th>
                <th className="border-b border-concrete-100 p-3">Item</th>
                <th className="border-b border-concrete-100 p-3">Unit</th>
                <th className="border-b border-concrete-100 p-3">Category</th>
                <th className="border-b border-concrete-100 p-3">New price</th>
                <th className="border-b border-concrete-100 p-3">Old price</th>
                <th className="border-b border-concrete-100 p-3">Change</th>
              </tr>
            </thead>
            <tbody>
              {previewRows.length === 0 ? (
                <tr>
                  <td className="p-4 text-concrete-500" colSpan={7}>
                    Upload a CSV or Excel price sheet to preview extracted rows.
                  </td>
                </tr>
              ) : (
                previewRows.map((row) => {
                  const firstRegion = selectedRegions[0];
                  const oldPrice = firstRegion ? findExistingPrice(row, firstRegion) : null;
                  const change = firstRegion ? priceChangePercent(row, firstRegion) : null;
                  const largeChange = change !== null && Math.abs(change) > 15;

                  return (
                    <tr key={row.id} className={largeChange ? "bg-amber-50" : ""}>
                      <td className="border-b border-concrete-100 p-3">
                        <input
                          checked={row.selected}
                          className="h-4 w-4 accent-durata-green"
                          type="checkbox"
                          onChange={(event) =>
                            updatePreviewRow(row.id, "selected", event.target.checked)
                          }
                        />
                      </td>
                      <td className="border-b border-concrete-100 p-3">
                        <input
                          className="h-10 w-full rounded-md border border-concrete-100 px-2 text-sm"
                          value={row.itemName}
                          onChange={(event) =>
                            updatePreviewRow(row.id, "itemName", event.target.value)
                          }
                        />
                      </td>
                      <td className="border-b border-concrete-100 p-3">
                        <input
                          className="h-10 w-20 rounded-md border border-concrete-100 px-2 text-sm"
                          value={row.unit}
                          onChange={(event) =>
                            updatePreviewRow(row.id, "unit", event.target.value)
                          }
                        />
                      </td>
                      <td className="border-b border-concrete-100 p-3">
                        <select
                          className="h-10 rounded-md border border-concrete-100 px-2 text-sm"
                          value={row.category}
                          onChange={(event) =>
                            updatePreviewRow(
                              row.id,
                              "category",
                              event.target.value as PricingCategory,
                            )
                          }
                        >
                          {pricingCategories.map((category) => (
                            <option key={category} value={category}>
                              {category}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="border-b border-concrete-100 p-3">
                        <input
                          className="h-10 w-28 rounded-md border border-concrete-100 px-2 text-sm"
                          min="0"
                          step="0.01"
                          type="number"
                          value={row.price}
                          onChange={(event) =>
                            updatePreviewRow(row.id, "price", event.target.value)
                          }
                        />
                      </td>
                      <td className="border-b border-concrete-100 p-3 text-concrete-500">
                        {oldPrice ? money(oldPrice.price) : "No match"}
                      </td>
                      <td className="border-b border-concrete-100 p-3">
                        {change === null ? (
                          <span className="text-concrete-500">N/A</span>
                        ) : (
                          <span
                            className={
                              largeChange
                                ? "font-semibold text-amber-800"
                                : "text-concrete-600"
                            }
                          >
                            {change > 0 ? "+" : ""}
                            {change.toFixed(1)}%
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        {sourceFileName ? (
          <p className="mt-3 text-xs text-concrete-500">
            Source file: {sourceFileName}
          </p>
        ) : null}
      </section>

      <section className="rounded-lg border border-concrete-100 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold text-concrete-900">
              Regional Price Book
            </h2>
            <p className="mt-1 text-sm text-concrete-500">
              {filteredRecords.length} records shown from {priceBook.length} stored.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <FilterSelect
              label="Region"
              value={filterRegion}
              options={["All", ...regions]}
              onChange={(value) => setFilterRegion(value as Region | "All")}
            />
            <FilterSelect
              label="Category"
              value={filterCategory}
              options={["All", ...pricingCategories]}
              onChange={(value) =>
                setFilterCategory(value as PricingCategory | "All")
              }
            />
            <FilterSelect
              label="Supplier"
              value={filterSupplier}
              options={["All", ...supplierTypes]}
              onChange={(value) => setFilterSupplier(value as SupplierType | "All")}
            />
          </div>
        </div>
        <div className="mt-4 overflow-hidden rounded-lg border border-concrete-100">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="bg-concrete-50">
              <tr>
                <th className="border-b border-concrete-100 p-3">Region</th>
                <th className="border-b border-concrete-100 p-3">Supplier</th>
                <th className="border-b border-concrete-100 p-3">Category</th>
                <th className="border-b border-concrete-100 p-3">Item</th>
                <th className="border-b border-concrete-100 p-3">Unit</th>
                <th className="border-b border-concrete-100 p-3">Price</th>
                <th className="border-b border-concrete-100 p-3">Effective</th>
              </tr>
            </thead>
            <tbody>
              {filteredRecords.length === 0 ? (
                <tr>
                  <td className="p-4 text-concrete-500" colSpan={7}>
                    No regional price book records yet.
                  </td>
                </tr>
              ) : (
                filteredRecords.map((record) => (
                  <tr key={record.id}>
                    <td className="border-b border-concrete-100 p-3">
                      {record.region}
                    </td>
                    <td className="border-b border-concrete-100 p-3">
                      {record.supplier}
                    </td>
                    <td className="border-b border-concrete-100 p-3">
                      {record.category}
                    </td>
                    <td className="border-b border-concrete-100 p-3 font-medium text-concrete-900">
                      {record.itemName}
                    </td>
                    <td className="border-b border-concrete-100 p-3">
                      {record.unit}
                    </td>
                    <td className="border-b border-concrete-100 p-3">
                      {money(record.price)}
                    </td>
                    <td className="border-b border-concrete-100 p-3 text-concrete-500">
                      {record.effectiveDate || "N/A"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}

function FilterSelect({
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
        className="h-10 w-full rounded-md border border-concrete-100 px-2 text-sm outline-none focus:border-durata-green"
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
