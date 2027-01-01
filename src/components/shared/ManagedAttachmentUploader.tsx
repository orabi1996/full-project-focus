// ============================================================================
// MANAGED ATTACHMENT UPLOADER & IN-SYSTEM VIEWER
// Replaces raw external URL inputs with direct private Supabase Storage uploads
// plus full in-system control: inline preview (images/PDF), secure download,
// replace, and safe delete/rollback — ZERO external URL inputs.
// ============================================================================

import React, { useRef, useState } from "react";
import {
  Upload,
  FileText,
  Image as ImageIcon,
  FileSpreadsheet,
  Eye,
  Download,
  Trash2,
  Loader2,
  Paperclip,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog";
import type { ManagedAttachmentRef, StorageBucket } from "../../lib/storage/storage-types";
import {
  createSignedDownloadUrl,
  deleteSecureFile,
  rollbackUploadedFile,
  uploadSecureFile,
} from "../../lib/storage/storage-service";
import {
  BUCKET_VALIDATION_RULES,
  validateStorageFile,
} from "../../lib/storage/storage-validation";
import {
  buildCompanyDocumentPath,
  buildEmployeeDocumentPath,
  buildRequestAttachmentPath,
} from "../../lib/storage/storage-paths";

export function formatAttachmentSize(bytes?: number | null): string {
  const n = Number(bytes || 0);
  if (n <= 0) return "—";
  if (n < 1024) return `${n} بايت`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} كيلوبايت`;
  return `${(n / (1024 * 1024)).toFixed(2)} ميجابايت`;
}

function isImageContentType(contentType?: string, fileName?: string): boolean {
  if (contentType && contentType.startsWith("image/")) return true;
  return /\.(png|jpe?g|webp)$/i.test(fileName || "");
}

function isPdfContentType(contentType?: string, fileName?: string): boolean {
  if (contentType === "application/pdf") return true;
  return /\.pdf$/i.test(fileName || "");
}

function renderFileTypeIcon(contentType?: string, fileName?: string) {
  if (isImageContentType(contentType, fileName)) {
    return <ImageIcon className="h-4 w-4 text-sky-600 shrink-0" aria-hidden="true" />;
  }
  if (/\.(xlsx?|csv)$/i.test(fileName || "") || (contentType || "").includes("sheet")) {
    return <FileSpreadsheet className="h-4 w-4 text-emerald-600 shrink-0" aria-hidden="true" />;
  }
  return <FileText className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />;
}

/**
 * Extract structured ManagedAttachmentRef objects from a workflow request payload.
 * Also safely recognizes legacy `attachmentUrls` entries if any historical record exists.
 */
export function extractManagedAttachmentsFromPayload(
  payload?: Record<string, unknown> | null,
): {
  managed: ManagedAttachmentRef[];
  legacyPaths: string[];
} {
  const managed: ManagedAttachmentRef[] = [];
  const legacyPaths: string[] = [];

  if (!payload || typeof payload !== "object") {
    return { managed, legacyPaths };
  }

  const rawAttachments = (payload as Record<string, unknown>).attachments;
  if (Array.isArray(rawAttachments)) {
    for (const item of rawAttachments) {
      if (item && typeof item === "object") {
        const rec = item as Record<string, unknown>;
        if (typeof rec.storagePath === "string" && rec.storagePath.trim()) {
          managed.push({
            fileId: String(rec.fileId || ""),
            bucket: (rec.bucket as StorageBucket) || "request-attachments",
            storagePath: rec.storagePath.trim(),
            fileName: String(rec.fileName || rec.storagePath.split("/").pop() || "مرفق"),
            contentType: String(rec.contentType || "application/octet-stream"),
            sizeBytes: Number(rec.sizeBytes || 0),
            uploadedAt: String(rec.uploadedAt || ""),
          });
        }
      }
    }
  }

  const rawUrls = (payload as Record<string, unknown>).attachmentUrls;
  if (Array.isArray(rawUrls)) {
    const knownPaths = new Set(managed.map((m) => m.storagePath));
    for (const entry of rawUrls) {
      if (typeof entry === "string" && entry.trim() && !knownPaths.has(entry.trim())) {
        legacyPaths.push(entry.trim());
      }
    }
  }

  return { managed, legacyPaths };
}

interface PreviewState {
  fileName: string;
  contentType: string;
  signedUrl: string;
}

export interface ManagedAttachmentUploaderProps {
  bucket: StorageBucket;
  entityType: string;
  entityId?: string;
  employeeId?: string;
  companyId?: string;
  requestType?: string;
  attachments: ManagedAttachmentRef[];
  onChange: (next: ManagedAttachmentRef[]) => void;
  multiple?: boolean;
  maxFiles?: number;
  label?: string;
  helperText?: string;
  disabled?: boolean;
  testId?: string;
}

export const ManagedAttachmentUploader: React.FC<ManagedAttachmentUploaderProps> = ({
  bucket,
  entityType,
  entityId,
  employeeId,
  companyId,
  requestType = "general",
  attachments,
  onChange,
  multiple = true,
  maxFiles = 5,
  label = "المرفقات والمستندات الداعمة (اختياري)",
  helperText,
  disabled = false,
  testId = "managed-attachment-uploader",
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [busyPath, setBusyPath] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewState | null>(null);

  const rule = BUCKET_VALIDATION_RULES[bucket];
  const acceptAttr = rule ? rule.allowedExtensions.join(",") : ".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx";
  const maxMb = rule ? Math.round(rule.maxSizeBytes / (1024 * 1024)) : 15;

  const buildObjectPath = (filename: string): string => {
    if (bucket === "company-documents") {
      return buildCompanyDocumentPath({
        documentId: entityId || `doc-${Date.now()}`,
        filename,
      });
    }
    if (bucket === "employee-documents") {
      return buildEmployeeDocumentPath({
        employeeId: employeeId || "self",
        documentId: entityId || `doc-${Date.now()}`,
        filename,
      });
    }
    return buildRequestAttachmentPath({
      employeeId: employeeId || "self",
      requestType,
      filename,
    });
  };

  const handleFilesSelected = async (fileList: FileList | File[]) => {
    if (disabled || isUploading) return;
    const files = Array.from(fileList);
    if (files.length === 0) return;

    const remainingSlots = multiple ? Math.max(0, maxFiles - attachments.length) : 1;
    if (multiple && remainingSlots === 0) {
      toast.error(`الحد الأقصى للمرفقات هو ${maxFiles} ملفات لكل طلب`);
      return;
    }

    const batch = files.slice(0, multiple ? remainingSlots : 1);
    setIsUploading(true);

    try {
      const uploadedRefs: ManagedAttachmentRef[] = [];

      // If single-file mode and replacing an existing file, clean up previous one after successful upload
      const previousToCleanup = !multiple && attachments.length > 0 ? [...attachments] : [];

      for (const file of batch) {
        const validation = validateStorageFile(bucket, {
          name: file.name,
          size: file.size,
          type: file.type,
        });
        if (!validation.valid) {
          toast.error(`${file.name}: ${validation.error}`);
          continue;
        }

        const objectPath = buildObjectPath(file.name);
        const uploaded = await uploadSecureFile({
          bucket,
          objectPath,
          file,
          originalFilename: file.name,
          contentType: file.type || undefined,
          entityType,
          entityId,
          employeeId,
          companyId,
          metadata: {
            requestType,
            source: "managed_attachment_uploader",
          },
        });

        uploadedRefs.push({
          fileId: uploaded.id,
          bucket: uploaded.bucket_id,
          storagePath: uploaded.object_path,
          fileName: uploaded.original_filename,
          contentType: uploaded.content_type,
          sizeBytes: uploaded.size_bytes,
          uploadedAt: uploaded.uploaded_at,
        });
      }

      if (uploadedRefs.length > 0) {
        if (!multiple && previousToCleanup.length > 0) {
          for (const prev of previousToCleanup) {
            await rollbackUploadedFile({
              bucket: prev.bucket,
              objectPath: prev.storagePath,
              fileId: prev.fileId || undefined,
              reason: "replaced_before_submit",
            });
          }
          onChange(uploadedRefs);
        } else {
          onChange([...attachments, ...uploadedRefs]);
        }
        toast.success(
          uploadedRefs.length === 1
            ? `تم رفع المرفق «${uploadedRefs[0].fileName}» بنجاح وحفظه داخل النظام`
            : `تم رفع ${uploadedRefs.length} مرفقات بنجاح وحفظها داخل النظام`,
        );
      }
    } catch (err: any) {
      toast.error(err?.message || "تعذر رفع المرفق، يرجى المحاولة مرة أخرى");
    } finally {
      setIsUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const handlePreview = async (att: ManagedAttachmentRef) => {
    setBusyPath(att.storagePath);
    try {
      const signed = await createSignedDownloadUrl(att.bucket, att.storagePath, {
        expiresInSeconds: 60,
        download: false,
      });
      if (
        isImageContentType(att.contentType, att.fileName) ||
        isPdfContentType(att.contentType, att.fileName)
      ) {
        setPreview({
          fileName: att.fileName,
          contentType: att.contentType,
          signedUrl: signed.signedUrl,
        });
      } else {
        window.open(signed.signedUrl, "_blank", "noopener,noreferrer");
      }
    } catch (err: any) {
      toast.error(err?.message || "تعذر معاينة المرفق");
    } finally {
      setBusyPath(null);
    }
  };

  const handleDownload = async (att: ManagedAttachmentRef) => {
    setBusyPath(att.storagePath);
    try {
      const signed = await createSignedDownloadUrl(att.bucket, att.storagePath, {
        expiresInSeconds: 60,
        download: att.fileName,
      });
      const link = document.createElement("a");
      link.href = signed.signedUrl;
      link.download = att.fileName;
      link.rel = "noopener noreferrer";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (err: any) {
      toast.error(err?.message || "تعذر تحميل المرفق");
    } finally {
      setBusyPath(null);
    }
  };

  const handleRemove = async (att: ManagedAttachmentRef) => {
    if (disabled) return;
    setBusyPath(att.storagePath);
    try {
      await rollbackUploadedFile({
        bucket: att.bucket,
        objectPath: att.storagePath,
        fileId: att.fileId || undefined,
        reason: "removed_by_user_before_submit",
      });
      onChange(attachments.filter((item) => item.storagePath !== att.storagePath));
      toast.success(`تم حذف المرفق «${att.fileName}» من النظام`);
    } catch (err: any) {
      toast.error(err?.message || "تعذر حذف المرفق");
    } finally {
      setBusyPath(null);
    }
  };

  return (
    <div className="space-y-2.5" data-testid={testId}>
      <div className="flex items-center justify-between gap-2">
        <label className="block font-bold text-foreground flex items-center gap-1.5">
          <Paperclip className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
          {label}
        </label>
        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
          <ShieldCheck className="h-3 w-3" aria-hidden="true" />
          حفظ مشفّر داخل النظام
        </span>
      </div>

      {/* Dropzone */}
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        data-testid={`${testId}-dropzone`}
        onClick={() => !disabled && !isUploading && inputRef.current?.click()}
        onKeyDown={(e) => {
          if ((e.key === "Enter" || e.key === " ") && !disabled && !isUploading) {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          if (!disabled && e.dataTransfer.files?.length) {
            void handleFilesSelected(e.dataTransfer.files);
          }
        }}
        className={`rounded-2xl border-2 border-dashed p-4 text-center transition-colors cursor-pointer ${
          isDragging
            ? "border-primary bg-primary/10"
            : "border-border/80 bg-muted/25 hover:border-primary/50 hover:bg-muted/40"
        } ${disabled ? "opacity-60 cursor-not-allowed" : ""}`}
      >
        <input
          ref={inputRef}
          type="file"
          multiple={multiple}
          accept={acceptAttr}
          disabled={disabled || isUploading}
          data-testid={`${testId}-input`}
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) {
              void handleFilesSelected(e.target.files);
            }
          }}
        />
        <div className="flex flex-col items-center justify-center gap-1.5">
          {isUploading ? (
            <>
              <Loader2 className="h-6 w-6 text-primary animate-spin" aria-hidden="true" />
              <p className="text-xs font-bold text-primary">جارٍ رفع المرفق وتأمينه داخل النظام...</p>
            </>
          ) : (
            <>
              <div className="h-9 w-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                <Upload className="h-4 w-4" aria-hidden="true" />
              </div>
              <p className="text-xs font-bold text-foreground">
                {attachments.length > 0 && !multiple
                  ? "اضغط لاستبدال المرفق بملف آخر من جهازك"
                  : "اسحب الملف هنا أو اضغط لاختيار مرفق من جهازك"}
              </p>
              <p className="text-[10px] text-muted-foreground">
                {helperText ||
                  `يدعم ملفات PDF والصور (PNG/JPG/WEBP) ومستندات Office حتى ${maxMb} ميجابايت — يمكنك معاينة الملف أو حذفه من النظام لاحقاً`}
              </p>
            </>
          )}
        </div>
      </div>

      {/* Uploaded Attachments Control List */}
      {attachments.length > 0 && (
        <div className="space-y-1.5" data-testid={`${testId}-list`}>
          {attachments.map((att) => {
            const isRowBusy = busyPath === att.storagePath;
            return (
              <div
                key={att.storagePath}
                className="flex items-center justify-between gap-2 rounded-2xl border border-border/70 bg-card px-3 py-2 shadow-2xs"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {renderFileTypeIcon(att.contentType, att.fileName)}
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-foreground truncate">{att.fileName}</p>
                    <p className="text-[10px] text-muted-foreground font-mono">
                      {formatAttachmentSize(att.sizeBytes)}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={isRowBusy}
                    onClick={() => void handlePreview(att)}
                    title="معاينة داخل النظام"
                    className="h-7 px-2 rounded-xl text-[11px] font-bold gap-1 text-primary hover:bg-primary/10 cursor-pointer"
                  >
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    معاينة
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={isRowBusy}
                    onClick={() => void handleDownload(att)}
                    title="تحميل المرفق"
                    className="h-7 w-7 p-0 rounded-xl text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                  {!disabled && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={isRowBusy}
                      onClick={() => void handleRemove(att)}
                      title="حذف المرفق"
                      className="h-7 w-7 p-0 rounded-xl text-destructive hover:bg-destructive/10 cursor-pointer"
                    >
                      {isRowBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* In-System Secure Preview Dialog */}
      <Dialog open={!!preview} onOpenChange={(open) => !open && setPreview(null)}>
        <DialogContent className="max-w-3xl rounded-3xl p-5" dir="rtl">
          <DialogHeader className="text-start">
            <DialogTitle className="text-sm font-black flex items-center gap-2 truncate">
              <Paperclip className="h-4 w-4 text-primary shrink-0" />
              معاينة المرفق: {preview?.fileName}
            </DialogTitle>
            <DialogDescription className="text-[11px]">
              عرض آمن ومشفّر داخل النظام — لا يتم مشاركة روابط دائمة خارجية
            </DialogDescription>
          </DialogHeader>
          {preview && (
            <div className="rounded-2xl border border-border/70 bg-muted/20 overflow-hidden max-h-[70vh] flex items-center justify-center">
              {isImageContentType(preview.contentType, preview.fileName) ? (
                <img
                  src={preview.signedUrl}
                  alt={preview.fileName}
                  className="max-h-[68vh] w-auto object-contain"
                />
              ) : (
                <iframe
                  src={preview.signedUrl}
                  title={preview.fileName}
                  className="w-full h-[68vh] border-0 bg-white"
                />
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};

// ============================================================================
// READ / MANAGE VIEWER FOR ATTACHED FILES INSIDE REQUEST DETAILS & INBOX
// ============================================================================

export interface ManagedAttachmentViewerListProps {
  attachments: ManagedAttachmentRef[];
  legacyPaths?: string[];
  canDelete?: boolean;
  onDeleted?: (deleted: ManagedAttachmentRef) => void;
}

export const ManagedAttachmentViewerList: React.FC<ManagedAttachmentViewerListProps> = ({
  attachments,
  legacyPaths = [],
  canDelete = false,
  onDeleted,
}) => {
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewState | null>(null);

  if (attachments.length === 0 && legacyPaths.length === 0) return null;

  const openManaged = async (att: ManagedAttachmentRef, download: boolean) => {
    setBusyKey(att.storagePath);
    try {
      const signed = await createSignedDownloadUrl(att.bucket, att.storagePath, {
        expiresInSeconds: 60,
        download: download ? att.fileName : false,
      });
      if (download) {
        const a = document.createElement("a");
        a.href = signed.signedUrl;
        a.download = att.fileName;
        a.rel = "noopener noreferrer";
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      } else if (
        isImageContentType(att.contentType, att.fileName) ||
        isPdfContentType(att.contentType, att.fileName)
      ) {
        setPreview({
          fileName: att.fileName,
          contentType: att.contentType,
          signedUrl: signed.signedUrl,
        });
      } else {
        window.open(signed.signedUrl, "_blank", "noopener,noreferrer");
      }
    } catch (err: any) {
      toast.error(err?.message || "تعذر فتح المرفق من التخزين الآمن");
    } finally {
      setBusyKey(null);
    }
  };

  const handleSoftDelete = async (att: ManagedAttachmentRef) => {
    setBusyKey(att.storagePath);
    try {
      if (att.fileId) {
        await deleteSecureFile(att.fileId);
      } else {
        await rollbackUploadedFile({
          bucket: att.bucket,
          objectPath: att.storagePath,
          reason: "deleted_from_request_details",
        });
      }
      toast.success(`تم إزالة المرفق «${att.fileName}» من النظام`);
      onDeleted?.(att);
    } catch (err: any) {
      toast.error(err?.message || "تعذر حذف المرفق");
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div
      className="p-3.5 rounded-2xl bg-primary/5 border border-primary/20 space-y-2.5"
      data-testid="managed-attachments-viewer"
    >
      <div className="flex items-center justify-between">
        <span className="font-bold text-foreground flex items-center gap-1.5 text-xs">
          <Paperclip className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
          المرفقات والمستندات المرفوعة ({attachments.length + legacyPaths.length})
        </span>
        <span className="text-[10px] font-semibold text-muted-foreground">
          تحكم كامل من داخل النظام
        </span>
      </div>

      <div className="space-y-1.5">
        {attachments.map((att) => {
          const isBusy = busyKey === att.storagePath;
          return (
            <div
              key={att.storagePath}
              className="flex items-center justify-between gap-2 rounded-xl border border-border/70 bg-card px-3 py-2"
            >
              <div className="flex items-center gap-2 min-w-0">
                {renderFileTypeIcon(att.contentType, att.fileName)}
                <div className="min-w-0">
                  <p className="text-xs font-bold text-foreground truncate">{att.fileName}</p>
                  <p className="text-[10px] text-muted-foreground font-mono">
                    {formatAttachmentSize(att.sizeBytes)}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={isBusy}
                  onClick={() => void openManaged(att, false)}
                  className="h-7 px-2.5 rounded-full text-[11px] font-bold gap-1 cursor-pointer"
                >
                  <Eye className="h-3 w-3" aria-hidden="true" />
                  معاينة
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={isBusy}
                  onClick={() => void openManaged(att, true)}
                  title="تحميل آمن"
                  className="h-7 w-7 p-0 rounded-full cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
                {canDelete && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={isBusy}
                    onClick={() => void handleSoftDelete(att)}
                    title="حذف المرفق"
                    className="h-7 w-7 p-0 rounded-full text-destructive hover:bg-destructive/10 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                )}
              </div>
            </div>
          );
        })}

        {legacyPaths.map((p, idx) => (
          <div
            key={`${p}-${idx}`}
            className="flex items-center justify-between gap-2 rounded-xl border border-border/60 bg-card px-3 py-2"
          >
            <div className="flex items-center gap-2 min-w-0">
              <FileText className="h-4 w-4 text-muted-foreground shrink-0" />
              <span className="text-xs font-semibold text-foreground truncate">
                {p.split("/").pop() || `مرفق ${idx + 1}`}
              </span>
            </div>
            {!p.startsWith("http") && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={async () => {
                  try {
                    const signed = await createSignedDownloadUrl("request-attachments", p, {
                      expiresInSeconds: 60,
                    });
                    window.open(signed.signedUrl, "_blank", "noopener,noreferrer");
                  } catch {
                    toast.error("تعذر فتح المرفق");
                  }
                }}
                className="h-7 px-2.5 rounded-full text-[11px] font-bold gap-1 cursor-pointer"
              >
                <Eye className="h-3 w-3" />
                عرض
              </Button>
            )}
          </div>
        ))}
      </div>

      <Dialog open={!!preview} onOpenChange={(open) => !open && setPreview(null)}>
        <DialogContent className="max-w-3xl rounded-3xl p-5" dir="rtl">
          <DialogHeader className="text-start">
            <DialogTitle className="text-sm font-black flex items-center gap-2 truncate">
              <Paperclip className="h-4 w-4 text-primary shrink-0" />
              معاينة المرفق: {preview?.fileName}
            </DialogTitle>
            <DialogDescription className="text-[11px]">
              عرض آمن ومشفّر من مستودع النظام
            </DialogDescription>
          </DialogHeader>
          {preview && (
            <div className="rounded-2xl border border-border/70 bg-muted/20 overflow-hidden max-h-[70vh] flex items-center justify-center">
              {isImageContentType(preview.contentType, preview.fileName) ? (
                <img
                  src={preview.signedUrl}
                  alt={preview.fileName}
                  className="max-h-[68vh] w-auto object-contain"
                />
              ) : (
                <iframe
                  src={preview.signedUrl}
                  title={preview.fileName}
                  className="w-full h-[68vh] border-0 bg-white"
                />
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};
