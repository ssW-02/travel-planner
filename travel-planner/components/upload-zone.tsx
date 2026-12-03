"use client";

import { useRef, useState } from "react";
import { Images, UploadCloud } from "lucide-react";
import { Button, Progress } from "@/components/ui";
import { cn } from "@/lib/utils";
import { MAX_BATCH_COUNT } from "@/lib/upload-limits";

export type UploadProgress = { done: number; total: number };

/**
 * 图片上传区：支持一次多选、多文件拖拽，并展示逐张进度。
 * 只负责收集文件，具体上传交给上层，方便做串行与失败汇总。
 */
export function UploadZone({
  busy,
  progress,
  onFiles,
  disabled,
}: {
  busy?: boolean;
  progress?: UploadProgress | null;
  onFiles: (files: File[]) => void;
  disabled?: boolean;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  function take(list: FileList | null) {
    if (!list || list.length === 0) return;
    onFiles(Array.from(list));
    if (fileRef.current) fileRef.current.value = "";
  }

  const pct =
    progress && progress.total > 0 ? (progress.done / progress.total) * 100 : 0;

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        if (!disabled) take(e.dataTransfer.files);
      }}
      className={cn(
        "rounded-2xl border border-dashed px-6 py-9 text-center transition",
        dragging
          ? "border-accent bg-accentSoft/60"
          : "border-[#d8dcd6] bg-[#fcfcfa]"
      )}
    >
      <UploadCloud className="mx-auto mb-2 text-faint" size={24} />
      <p className="text-[14px] font-medium text-ink">拖拽图片到这里，或一次选择多张</p>
      <p className="mt-1 text-[12px] leading-5 text-muted">
        支持 JPG / PNG / WebP，单张不超过 10MB，一次最多 {MAX_BATCH_COUNT} 张。
        <br />
        攻略截图、社交媒体截图都可以。
      </p>

      <input
        ref={fileRef}
        type="file"
        multiple
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        disabled={disabled}
        onChange={(e) => take(e.target.files)}
        data-testid="image-input"
      />

      <Button
        className="mt-3"
        variant="primary"
        loading={busy}
        disabled={disabled}
        onClick={() => fileRef.current?.click()}
      >
        <Images size={14} />
        选择图片（可多选）
      </Button>

      {progress && progress.total > 0 ? (
        <div className="mx-auto mt-4 max-w-xs">
          <div className="mb-1.5 flex items-center justify-between text-[12px] text-muted">
            <span>
              正在上传 {progress.done} / {progress.total}
            </span>
            <span className="tabular-nums">{Math.round(pct)}%</span>
          </div>
          <Progress value={pct} />
        </div>
      ) : null}
    </div>
  );
}
