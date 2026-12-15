import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { errorMessage, triggerBlobDownload } from "@/lib/api-client";
import { productsApi } from "@/services/products";
import type { CsvImportResult } from "@/types/api";

interface CsvImportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImported: () => void;
}

export function CsvImportDialog({ open, onOpenChange, onImported }: CsvImportDialogProps) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<CsvImportResult | null>(null);
  const [result, setResult] = useState<CsvImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    if (!open) return;
    setFile(null);
    setPreview(null);
    setResult(null);
    setError(null);
  }, [open]);

  const validateMutation = useMutation({
    mutationFn: (selectedFile: File) => productsApi.importFile(selectedFile, true),
    onSuccess: (data) => {
      setPreview(data);
      setError(null);
    },
    onError: (err) => {
      setError(errorMessage(err));
      setPreview(null);
    },
  });

  const commitMutation = useMutation({
    mutationFn: (selectedFile: File) => productsApi.importFile(selectedFile, false),
    onSuccess: (data) => {
      setResult(data);
      setPreview(null);
      setError(null);
      toast.success(`${data.created} product${data.created === 1 ? "" : "s"} imported`);
      onImported();
    },
    onError: (err) => {
      setError(errorMessage(err));
    },
  });

  const handleDownloadTemplate = async () => {
    setDownloading(true);
    try {
      const blob = await productsApi.templateBlob();
      triggerBlobDownload(blob, "products-import-template.csv");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setDownloading(false);
    }
  };

  const handleFileChange = (selected: File | null) => {
    setFile(selected);
    setPreview(null);
    setResult(null);
    setError(null);
  };

  const resetToUpload = () => {
    setPreview(null);
    setResult(null);
    setError(null);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Import products from CSV</DialogTitle>
          <DialogDescription>
            Validate the file first to see a preview and row-level errors. Nothing is written until
            you confirm the import.
          </DialogDescription>
        </DialogHeader>

        {result ? (
          <div className="space-y-5">
            <div className="flex flex-col items-center gap-3 rounded-xl border border-success/25 bg-success/5 px-6 py-8 text-center">
              <div className="flex size-12 items-center justify-center rounded-xl bg-success/10 text-success">
                <CheckCircle2 className="size-6" />
              </div>
              <div className="space-y-1">
                <p className="text-base font-semibold">
                  Imported {result.created} product{result.created === 1 ? "" : "s"}
                </p>
                <p className="text-sm text-muted-foreground">
                  Non-zero quantities were recorded as initial stock-in movements with reason “CSV import”.
                </p>
              </div>
            </div>
            <DialogFooter>
              <Button type="button" onClick={() => onOpenChange(false)}>
                Done
              </Button>
            </DialogFooter>
          </div>
        ) : preview ? (
          <div className="space-y-5">
            <div className="grid grid-cols-3 gap-3">
              <SummaryTile label="Rows" value={preview.total_rows} />
              <SummaryTile label="Valid" value={preview.valid_rows} tone="success" />
              <SummaryTile
                label="Invalid"
                value={preview.invalid_rows}
                tone={preview.invalid_rows > 0 ? "danger" : "default"}
              />
            </div>

            {error ? <ErrorBox message={error} /> : null}

            {preview.errors.length > 0 ? (
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-sm font-medium text-destructive-text">
                  <AlertTriangle className="size-4" />
                  Fix these issues in your CSV and validate again
                </div>
                <div className="max-h-52 overflow-y-auto rounded-lg border border-destructive/25 bg-destructive/5">
                  <ul className="divide-y divide-destructive/10 text-sm">
                    {preview.errors.map((rowError, index) => (
                      <li key={`${rowError.row}-${rowError.field}-${index}`} className="flex gap-3 px-3 py-2">
                        <span className="w-14 shrink-0 text-xs font-medium text-muted-foreground">
                          Row {rowError.row}
                        </span>
                        <span className="w-28 shrink-0 text-xs font-medium text-destructive-text">
                          {rowError.field}
                        </span>
                        <span className="min-w-0 text-muted-foreground">{rowError.message}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            ) : null}

            {preview.preview.length > 0 ? (
              <div className="space-y-2">
                <p className="text-sm font-medium">
                  Preview{" "}
                  <span className="font-normal text-muted-foreground">
                    (showing {preview.preview.length} of {preview.valid_rows} valid rows)
                  </span>
                </p>
                <div className="max-h-64 overflow-y-auto rounded-lg border border-border">
                  <Table>
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead>Row</TableHead>
                        <TableHead>SKU</TableHead>
                        <TableHead>Name</TableHead>
                        <TableHead>Category</TableHead>
                        <TableHead>Supplier</TableHead>
                        <TableHead className="text-right">Qty</TableHead>
                        <TableHead className="text-right">Cost</TableHead>
                        <TableHead className="text-right">Price</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {preview.preview.map((row) => (
                        <TableRow key={`${row.row}-${row.sku}`}>
                          <TableCell className="text-muted-foreground tabular-nums">{row.row}</TableCell>
                          <TableCell className="font-mono text-xs">{row.sku}</TableCell>
                          <TableCell className="max-w-44 truncate font-medium">{row.name}</TableCell>
                          <TableCell>{row.category}</TableCell>
                          <TableCell className="text-muted-foreground">{row.supplier ?? "—"}</TableCell>
                          <TableCell className="text-right tabular-nums">{row.quantity}</TableCell>
                          <TableCell className="text-right tabular-nums">{row.cost_price}</TableCell>
                          <TableCell className="text-right tabular-nums">{row.selling_price}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>
            ) : null}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={resetToUpload}
                disabled={commitMutation.isPending}
              >
                Choose another file
              </Button>
              {preview.invalid_rows === 0 && preview.valid_rows > 0 ? (
                <Button
                  type="button"
                  onClick={() => {
                    if (!file) return;
                    setError(null);
                    commitMutation.mutate(file);
                  }}
                  disabled={commitMutation.isPending}
                >
                  {commitMutation.isPending ? (
                    <Loader2 className="animate-spin" />
                  ) : (
                    <Upload />
                  )}
                  Import {preview.valid_rows} product{preview.valid_rows === 1 ? "" : "s"}
                </Button>
              ) : null}
            </DialogFooter>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="rounded-xl border border-border bg-muted/30 p-4">
              <div className="flex items-start gap-3">
                <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/12 text-primary-text">
                  <FileSpreadsheet className="size-4" />
                </div>
                <div className="space-y-1 text-sm">
                  <p className="font-medium">CSV format</p>
                  <p className="text-muted-foreground">
                    Required columns: <code className="text-xs">name</code>,{" "}
                    <code className="text-xs">sku</code>, <code className="text-xs">category</code>.
                    Optional: barcode, supplier, quantity, min_stock, cost_price, selling_price,
                    description.
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Categories and suppliers must already exist. The <code>quantity</code> column is
                    imported as initial stock via stock-in movements. Maximum 5 MB and 1,000 rows.
                  </p>
                </div>
              </div>
            </div>

            <Button
              type="button"
              variant="outline"
              onClick={() => void handleDownloadTemplate()}
              disabled={downloading}
            >
              {downloading ? <Loader2 className="animate-spin" /> : <Download />}
              Download CSV template
            </Button>

            <div className="space-y-2">
              <label htmlFor="csv-file" className="text-sm font-medium">
                CSV file
              </label>
              <Input
                id="csv-file"
                type="file"
                accept=".csv,text/csv"
                onChange={(event) => handleFileChange(event.target.files?.[0] ?? null)}
              />
              {file ? (
                <p className="text-xs text-muted-foreground">
                  Selected: <span className="font-medium text-foreground">{file.name}</span> (
                  {(file.size / 1024).toFixed(1)} KB)
                </p>
              ) : null}
            </div>

            {error ? <ErrorBox message={error} /> : null}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={validateMutation.isPending}
              >
                Cancel
              </Button>
              <Button
                type="button"
                onClick={() => {
                  if (!file) return;
                  setError(null);
                  validateMutation.mutate(file);
                }}
                disabled={!file || validateMutation.isPending}
              >
                {validateMutation.isPending ? <Loader2 className="animate-spin" /> : null}
                Validate file
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function SummaryTile({
  label,
  value,
  tone = "default",
}: {
  label: string;
  value: number;
  tone?: "default" | "success" | "danger";
}) {
  return (
    <div className="rounded-lg border border-border bg-card px-4 py-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p
        className={
          tone === "success"
            ? "text-2xl font-semibold text-success tabular-nums"
            : tone === "danger"
              ? "text-2xl font-semibold text-destructive-text tabular-nums"
              : "text-2xl font-semibold tabular-nums"
        }
      >
        {value}
      </p>
    </div>
  );
}

function ErrorBox({ message }: { message: string }) {
  return (
    <div className="flex items-start gap-2 rounded-lg border border-destructive/25 bg-destructive/5 px-3 py-2.5 text-sm text-destructive-text">
      <AlertTriangle className="mt-0.5 size-4 shrink-0" />
      <span>{message}</span>
    </div>
  );
}
