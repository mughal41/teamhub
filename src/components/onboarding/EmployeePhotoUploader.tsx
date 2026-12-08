import * as React from "react";
import {
  Camera,
  Check,
  Crop,
  Move,
  RotateCcw,
  Trash2,
  Upload,
  X,
  ZoomIn,
  AlertCircle,
} from "lucide-react";
import { cn } from "@/src/lib/utils";
import { generateInitialsAvatarDataUri, getInitials } from "../../lib/db";

export const ALLOWED_PHOTO_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export const DEFAULT_MAX_PHOTO_BYTES = 2 * 1024 * 1024; // 2 MB

export interface PhotoValidationResult {
  ok: boolean;
  error?: string;
}

export function validatePhotoFile(
  file: Pick<File, "name" | "type" | "size">,
  maxSizeBytes = DEFAULT_MAX_PHOTO_BYTES
): PhotoValidationResult {
  const mime = String(file.type || "").toLowerCase();
  const extOk = /\.(jpe?g|png|webp)$/i.test(file.name || "");
  const mimeOk = ALLOWED_PHOTO_MIME_TYPES.includes(
    mime as (typeof ALLOWED_PHOTO_MIME_TYPES)[number]
  );

  if (!mimeOk && !extOk) {
    return {
      ok: false,
      error: "Please choose a JPG, PNG, or WebP image file.",
    };
  }
  if (file.size <= 0) {
    return {
      ok: false,
      error: "Selected image file appears to be empty.",
    };
  }
  if (file.size > maxSizeBytes) {
    const maxMb = (maxSizeBytes / (1024 * 1024)).toFixed(1).replace(/\.0$/, "");
    return {
      ok: false,
      error: `Image exceeds the ${maxMb} MB file size limit. Choose a smaller photo.`,
    };
  }
  return { ok: true };
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Could not read image file."));
    };
    reader.onerror = () => reject(new Error("Could not read image file."));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not decode image."));
    img.src = src;
  });
}

/**
 * Renders a square 256x256 cropped avatar Data URI from the source image and crop transform.
 * Keeps output lightweight (< ~80 KB) for safe browser storage.
 */
export async function renderCroppedAvatarDataUrl(params: {
  sourceDataUrl: string;
  zoom: number;
  offsetX: number; // -100 to 100 (% of slack)
  offsetY: number; // -100 to 100 (% of slack)
  outputSize?: number;
}): Promise<string> {
  const img = await loadImage(params.sourceDataUrl);
  const outSize = params.outputSize ?? 256;
  const canvas = document.createElement("canvas");
  canvas.width = outSize;
  canvas.height = outSize;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return params.sourceDataUrl;
  }

  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, outSize, outSize);

  const iw = img.naturalWidth || img.width || outSize;
  const ih = img.naturalHeight || img.height || outSize;

  // Base scale fills the square completely ("cover")
  const baseScale = Math.max(outSize / iw, outSize / ih);
  const effectiveScale = baseScale * Math.max(1, params.zoom);
  const drawW = iw * effectiveScale;
  const drawH = ih * effectiveScale;

  const maxShiftX = Math.max(0, (drawW - outSize) / 2);
  const maxShiftY = Math.max(0, (drawH - outSize) / 2);

  const dx = (outSize - drawW) / 2 + (params.offsetX / 100) * maxShiftX;
  const dy = (outSize - drawH) / 2 + (params.offsetY / 100) * maxShiftY;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, dx, dy, drawW, drawH);

  // Prefer JPEG compact output to keep local demo storage light
  const jpegUrl = canvas.toDataURL("image/jpeg", 0.84);
  if (jpegUrl.length > 140_000) {
    return canvas.toDataURL("image/jpeg", 0.72);
  }
  return jpegUrl;
}

export interface EmployeePhotoUploaderProps {
  value?: string;
  employeeName: string;
  onChange: (nextAvatarDataUrl: string) => void;
  variant?: "compact" | "card" | "inline-button" | "portrait-dropzone";
  shape?: "circle" | "rounded";
  maxSizeBytes?: number;
  disabled?: boolean;
  label?: string;
  helperText?: string;
  className?: string;
}

export function EmployeePhotoUploader({
  value,
  employeeName,
  onChange,
  variant = "card",
  shape = "rounded",
  maxSizeBytes = DEFAULT_MAX_PHOTO_BYTES,
  disabled = false,
  label = "Employee Photo",
  helperText = "Optional · JPG, PNG, or WebP up to 2 MB (stored locally in preview)",
  className,
}: EmployeePhotoUploaderProps) {
  const inputId = React.useId();
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const lastTriggerRef = React.useRef<HTMLElement | null>(null);

  const [dragOver, setDragOver] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  // Cropper state
  const [cropSourceUrl, setCropSourceUrl] = React.useState<string | null>(null);
  const [zoom, setZoom] = React.useState(1.05);
  const [offsetX, setOffsetX] = React.useState(0);
  const [offsetY, setOffsetY] = React.useState(0);
  const [applyingCrop, setApplyingCrop] = React.useState(false);
  const dragPointerRef = React.useRef<{
    startX: number;
    startY: number;
    origOffsetX: number;
    origOffsetY: number;
  } | null>(null);

  const closeCropModal = React.useCallback(() => {
    setCropSourceUrl(null);
    requestAnimationFrame(() => {
      lastTriggerRef.current?.focus();
    });
  }, []);

  React.useEffect(() => {
    if (!cropSourceUrl) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeCropModal();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [cropSourceUrl, closeCropModal]);

  const hasCustomPhoto = Boolean(
    value && !value.startsWith("data:image/svg+xml")
  );
  const displayAvatar = value || generateInitialsAvatarDataUri(employeeName);
  const initials = getInitials(employeeName);

  const handleSelectedFile = async (file: File | undefined | null) => {
    if (!file || disabled) return;
    setErrorMsg(null);
    const check = validatePhotoFile(file, maxSizeBytes);
    if (!check.ok) {
      setErrorMsg(check.error || "Unsupported image file.");
      return;
    }
    try {
      const rawUrl = await readFileAsDataUrl(file);
      setCropSourceUrl(rawUrl);
      setZoom(1.05);
      setOffsetX(0);
      setOffsetY(0);
    } catch {
      setErrorMsg("Unable to read that image file. Please try another photo.");
    }
  };

  const handleConfirmCrop = async () => {
    if (!cropSourceUrl) return;
    setApplyingCrop(true);
    try {
      const cropped = await renderCroppedAvatarDataUrl({
        sourceDataUrl: cropSourceUrl,
        zoom,
        offsetX,
        offsetY,
        outputSize: 256,
      });
      onChange(cropped);
      closeCropModal();
      setErrorMsg(null);
    } catch {
      setErrorMsg("Failed to crop image. Try a different JPG, PNG, or WebP file.");
    } finally {
      setApplyingCrop(false);
    }
  };

  const handleRemove = () => {
    setErrorMsg(null);
    onChange("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const openPicker = (e?: React.MouseEvent<HTMLElement>) => {
    if (disabled) return;
    if (e?.currentTarget) {
      lastTriggerRef.current = e.currentTarget;
    } else if (document.activeElement instanceof HTMLElement) {
      lastTriggerRef.current = document.activeElement;
    }
    setErrorMsg(null);
    fileInputRef.current?.click();
  };

  const hiddenInput = (
    <input
      ref={fileInputRef}
      id={inputId}
      type="file"
      accept="image/jpeg,image/png,image/webp"
      disabled={disabled}
      onChange={(e) => {
        handleSelectedFile(e.target.files?.[0]);
        e.target.value = "";
      }}
      className="sr-only"
      aria-label={label}
    />
  );

  const cropModal =
    cropSourceUrl && (
      <div
        className="animate-backdrop-in fixed inset-0 z-[1550] bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${inputId}-crop-title`}
      >
        <div className="fixed inset-0" onClick={closeCropModal} />
        <div className="animate-modal-in relative z-10 w-full max-w-md bg-white rounded-2xl border border-[#EBECEB] shadow-2xl overflow-hidden text-left">
          <div className="px-4 py-3 sm:px-5 sm:py-4 border-b border-[#EBECEB] flex items-center justify-between bg-[#FAFBFB]">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="h-8 w-8 rounded-lg bg-[#E4F2D3] text-[#0E4D41] flex items-center justify-center shrink-0">
                <Crop className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <h3 id={`${inputId}-crop-title`} className="text-sm font-bold text-[#203430] truncate">
                  Adjust Employee Photo
                </h3>
                <p className="text-[11px] text-[#63716E] truncate">
                  Drag image or use sliders to frame portrait cleanly
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={closeCropModal}
              aria-label="Cancel photo crop"
              className="p-1.5 rounded-lg text-[#63716E] hover:bg-[#F2F4F3] cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#0E4D41]/25 shrink-0"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="p-4 sm:p-5 space-y-3.5 sm:space-y-4">
            {/* Interactive Square / Circle Crop Preview */}
            <div className="flex flex-col items-center gap-2.5">
              <div
                onPointerDown={(e) => {
                  (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
                  dragPointerRef.current = {
                    startX: e.clientX,
                    startY: e.clientY,
                    origOffsetX: offsetX,
                    origOffsetY: offsetY,
                  };
                }}
                onPointerMove={(e) => {
                  if (!dragPointerRef.current) return;
                  const dx = e.clientX - dragPointerRef.current.startX;
                  const dy = e.clientY - dragPointerRef.current.startY;
                  setOffsetX(
                    Math.max(-100, Math.min(100, dragPointerRef.current.origOffsetX + dx * 0.9))
                  );
                  setOffsetY(
                    Math.max(-100, Math.min(100, dragPointerRef.current.origOffsetY + dy * 0.9))
                  );
                }}
                onPointerUp={() => {
                  dragPointerRef.current = null;
                }}
                className={cn(
                  "relative h-40 w-40 sm:h-48 sm:w-48 overflow-hidden border-2 border-[#0E4D41]/25 bg-[#F2F4F3] shadow-inner select-none touch-none cursor-grab active:cursor-grabbing",
                  shape === "circle" ? "rounded-full" : "rounded-2xl"
                )}
              >
                <img
                  src={cropSourceUrl}
                  alt="Crop preview"
                  draggable={false}
                  style={{
                    transform: `translate(${offsetX * 0.28}%, ${offsetY * 0.28}%) scale(${zoom})`,
                  }}
                  className="h-full w-full object-cover pointer-events-none transition-transform duration-75"
                />
                <div className="pointer-events-none absolute inset-0 ring-1 ring-inset ring-black/10" />
              </div>
              <span className="inline-flex items-center gap-1 text-[11px] text-[#63716E]">
                <Move className="h-3 w-3" />
                Drag to reposition
              </span>
            </div>

            {/* Sliders */}
            <div className="space-y-3 rounded-xl bg-[#FAFBFB] border border-[#EBECEB] p-3.5">
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#203430] flex items-center gap-1.5">
                    <ZoomIn className="h-3.5 w-3.5 text-[#0E4D41]" />
                    Zoom
                  </span>
                  <span className="text-[#63716E] tabular-nums">{Math.round(zoom * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={2.4}
                  step={0.05}
                  value={zoom}
                  onChange={(e) => setZoom(Number(e.target.value))}
                  aria-label="Zoom level"
                  className="w-full accent-[#0E4D41]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium text-[#63716E]">Horizontal</span>
                    <span className="text-[#63716E] tabular-nums">{Math.round(offsetX)}</span>
                  </div>
                  <input
                    type="range"
                    min={-100}
                    max={100}
                    step={2}
                    value={offsetX}
                    onChange={(e) => setOffsetX(Number(e.target.value))}
                    aria-label="Horizontal crop position"
                    className="w-full accent-[#0E4D41]"
                  />
                </div>
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium text-[#63716E]">Vertical</span>
                    <span className="text-[#63716E] tabular-nums">{Math.round(offsetY)}</span>
                  </div>
                  <input
                    type="range"
                    min={-100}
                    max={100}
                    step={2}
                    value={offsetY}
                    onChange={(e) => setOffsetY(Number(e.target.value))}
                    aria-label="Vertical crop position"
                    className="w-full accent-[#0E4D41]"
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="px-5 py-3.5 border-t border-[#EBECEB] bg-[#FAFBFB] flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setZoom(1.05);
                setOffsetX(0);
                setOffsetY(0);
              }}
              className="h-9 px-3 rounded-lg border border-[#DCE2E0] bg-white text-xs font-semibold text-[#63716E] hover:text-[#203430] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={closeCropModal}
                className="h-9 px-3.5 rounded-lg border border-[#DCE2E0] bg-white text-xs font-semibold text-[#203430] hover:bg-[#F7F9F8] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={applyingCrop}
                onClick={handleConfirmCrop}
                className="h-9 px-4 rounded-lg bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="h-3.5 w-3.5" />
                {applyingCrop ? "Applying..." : "Apply Photo"}
              </button>
            </div>
          </div>
        </div>
      </div>
    );

  if (variant === "portrait-dropzone") {
    return (
      <div className={cn("space-y-2", className)}>
        {hiddenInput}
        {hasCustomPhoto ? (
          <div className="flex md:flex-col items-center md:items-stretch gap-3 md:gap-2">
            <button
              type="button"
              disabled={disabled}
              onClick={openPicker}
              onDragOver={(e) => {
                e.preventDefault();
                if (!disabled) setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                handleSelectedFile(e.dataTransfer.files?.[0]);
              }}
              aria-label="Change uploaded portrait photo"
              className={cn(
                "group relative block h-16 w-16 md:h-[138px] md:w-full shrink-0 overflow-hidden rounded-xl md:rounded-2xl border bg-[#FAFBFB] transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#0E4D41]/30",
                dragOver ? "border-[#0E4D41] ring-2 ring-[#0E4D41]/20" : "border-[#DCE2E0]"
              )}
            >
              <img
                src={displayAvatar}
                alt={employeeName || "Employee portrait"}
                className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
              />
              <span className="pointer-events-none absolute inset-0 bg-[#0E4D41]/55 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity flex flex-col items-center justify-center gap-1 text-white">
                <Camera className="h-4.5 w-4.5" />
                <span className="text-[11px] font-semibold hidden md:inline">Change photo</span>
              </span>
            </button>
            <div className="flex flex-1 items-center gap-1.5 min-w-0">
              <button
                type="button"
                disabled={disabled}
                onClick={openPicker}
                className="flex-1 h-9 md:h-8 px-2.5 rounded-lg bg-white border border-[#DCE2E0] hover:border-[#0E4D41]/50 hover:bg-[#F7F9F8] text-xs md:text-[11.5px] font-semibold text-[#203430] inline-flex items-center justify-center gap-1 cursor-pointer transition-colors"
              >
                <Camera className="h-3 w-3 text-[#0E4D41]" />
                Replace
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={handleRemove}
                aria-label="Remove portrait"
                className="h-9 md:h-8 px-2.5 rounded-lg bg-white border border-[#DCE2E0] hover:bg-[#F1F5F9] hover:border-[#94A3B8] text-xs md:text-[11.5px] font-medium text-[#63716E] hover:text-[#203430] inline-flex items-center justify-center cursor-pointer transition-colors"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            disabled={disabled}
            onClick={openPicker}
            onDragOver={(e) => {
              e.preventDefault();
              if (!disabled) setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              handleSelectedFile(e.dataTransfer.files?.[0]);
            }}
            className={cn(
              "w-full min-h-[70px] md:min-h-[156px] rounded-xl md:rounded-2xl border-[1.5px] border-dashed px-3.5 py-2.5 md:px-3 md:py-4 flex flex-row md:flex-col items-center justify-start md:justify-center text-left md:text-center gap-3 md:gap-0 transition-colors duration-150 cursor-pointer",
              dragOver
                ? "border-[#0E4D41] bg-[#E4F2D3]/35"
                : "border-[#CBD4D1] bg-[#FAFBFB] hover:border-[#0E4D41] hover:bg-[#F3F8F1]/70"
            )}
          >
            <div className="h-10 w-10 rounded-full bg-white border border-[#EBECEB] flex items-center justify-center shrink-0 md:mb-2.5 text-[#4B5855]">
              <Camera className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1 md:flex-initial">
              <span className="text-[13px] font-semibold text-[#203430] leading-tight block">
                Add portrait
              </span>
              <span className="text-[11px] text-[#63716E] mt-0.5 md:mt-1 leading-tight block">
                JPG, PNG, WebP up to 2 MB{" "}
                <span className="md:hidden text-[#525E5B]">· Optional</span>
              </span>
              <span className="hidden md:block text-[11px] text-[#525E5B] mt-0.5">Optional</span>
            </div>
          </button>
        )}

        {errorMsg && (
          <p role="alert" className="text-[11px] font-medium text-[#475569] flex items-start gap-1">
            <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </p>
        )}
        {cropModal}
      </div>
    );
  }

  if (variant === "inline-button") {
    return (
      <div className={cn("inline-flex flex-col items-center gap-1.5", className)}>
        {hiddenInput}
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={disabled}
            onClick={openPicker}
            className="h-8 px-3 rounded-lg bg-white border border-[#DCE2E0] hover:bg-[#F7F9F8] text-[#203430] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Camera className="h-3.5 w-3.5 text-[#0E4D41]" />
            {hasCustomPhoto ? "Change Photo" : "Upload Photo"}
          </button>
          {hasCustomPhoto && (
            <button
              type="button"
              disabled={disabled}
              onClick={handleRemove}
              aria-label="Remove uploaded photo"
              className="h-8 px-2.5 rounded-lg bg-white border border-[#DCE2E0] hover:bg-[#F1F5F9] text-[#63716E] hover:text-[#203430] text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Remove
            </button>
          )}
        </div>
        {errorMsg && (
          <p role="alert" className="text-[11px] font-medium text-[#334155]">
            {errorMsg}
          </p>
        )}
        {cropModal}
      </div>
    );
  }

  if (variant === "compact") {
    return (
      <div className={cn("space-y-1.5", className)}>
        {hiddenInput}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            if (!disabled) setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            handleSelectedFile(e.dataTransfer.files?.[0]);
          }}
          className={cn(
            "flex items-center justify-between gap-3 rounded-xl border p-2.5 transition-colors",
            dragOver
              ? "border-[#0E4D41] bg-[#E4F2D3]/30"
              : "border-[#EBECEB] bg-[#FAFBFB]"
          )}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={cn(
                "h-11 w-11 shrink-0 overflow-hidden border border-[#DCE2E0] bg-[#E4F2D3] flex items-center justify-center",
                shape === "circle" ? "rounded-full" : "rounded-xl"
              )}
            >
              {hasCustomPhoto ? (
                <img
                  src={displayAvatar}
                  alt={employeeName || "Employee photo preview"}
                  className="h-full w-full object-cover"
                />
              ) : (
                <span className="text-sm font-bold text-[#0E4D41]">{initials}</span>
              )}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#203430] truncate">{label}</p>
              <p className="text-[11px] text-[#63716E] truncate">
                {hasCustomPhoto ? "Cropped photo ready" : "Optional · Drop or upload JPG, PNG, WebP"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={disabled}
              onClick={openPicker}
              className="h-8 px-3 rounded-lg bg-white border border-[#DCE2E0] hover:border-[#0E4D41]/50 hover:bg-[#F7F9F8] text-xs font-semibold text-[#0E4D41] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" />
              {hasCustomPhoto ? "Replace" : "Upload"}
            </button>
            {hasCustomPhoto && (
              <button
                type="button"
                disabled={disabled}
                onClick={handleRemove}
                aria-label="Remove photo"
                className="h-8 w-8 rounded-lg border border-[#DCE2E0] bg-white hover:bg-[#F1F5F9] text-[#63716E] hover:text-[#203430] inline-flex items-center justify-center cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {errorMsg && (
          <p role="alert" className="text-[11px] font-medium text-[#334155] flex items-center gap-1">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            {errorMsg}
          </p>
        )}
        {cropModal}
      </div>
    );
  }

  return (
    <div className={cn("space-y-2", className)}>
      {hiddenInput}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          handleSelectedFile(e.dataTransfer.files?.[0]);
        }}
        className={cn(
          "flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border border-dashed p-3.5 transition-colors",
          dragOver
            ? "border-[#0E4D41] bg-[#E4F2D3]/35"
            : "border-[#DCE2E0] bg-[#FAFBFB] hover:border-[#0E4D41]/45"
        )}
      >
        <div className="flex items-center gap-3.5 min-w-0">
          <button
            type="button"
            disabled={disabled}
            onClick={openPicker}
            aria-label={hasCustomPhoto ? "Change uploaded photo" : "Upload photo"}
            className={cn(
              "group relative h-14 w-14 shrink-0 overflow-hidden border border-[#DCE2E0] bg-[#E4F2D3] flex items-center justify-center shadow-2xs cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#0E4D41]/30",
              shape === "circle" ? "rounded-full" : "rounded-2xl"
            )}
          >
            {hasCustomPhoto ? (
              <img
                src={displayAvatar}
                alt={employeeName || "Employee portrait"}
                className="h-full w-full object-cover"
              />
            ) : (
              <span className="text-base font-bold text-[#0E4D41]">{initials}</span>
            )}
            <span className="pointer-events-none absolute inset-0 bg-[#0E4D41]/55 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity flex items-center justify-center text-white">
              <Camera className="h-4 w-4" />
            </span>
          </button>

          <div className="min-w-0">
            <p className="text-[13px] font-semibold text-[#203430]">{label}</p>
            <p className="text-[11.5px] text-[#63716E] leading-snug mt-0.5">{helperText}</p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={disabled}
            onClick={openPicker}
            className="h-9 px-3.5 rounded-[10px] bg-white border border-[#DCE2E0] hover:bg-[#F7F9F8] hover:border-[#0E4D41]/45 text-xs font-semibold text-[#203430] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Camera className="h-3.5 w-3.5 text-[#0E4D41]" />
            {hasCustomPhoto ? "Replace Photo" : "Upload Photo"}
          </button>
          {hasCustomPhoto && (
            <button
              type="button"
              disabled={disabled}
              onClick={handleRemove}
              className="h-9 px-3 rounded-[10px] bg-white border border-[#DCE2E0] hover:bg-[#F1F5F9] text-xs font-medium text-[#63716E] hover:text-[#203430] inline-flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Remove
            </button>
          )}
        </div>
      </div>

      {errorMsg && (
        <p role="alert" className="text-[11.5px] font-medium text-[#334155] flex items-center gap-1.5">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          {errorMsg}
        </p>
      )}
      {cropModal}
    </div>
  );
}
