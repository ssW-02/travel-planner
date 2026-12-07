"use client";

import { useRef, useState } from "react";
import { Check, ImagePlus, Upload } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/client";
import { cn } from "@/lib/utils";
import {
  COVER_GROUPS,
  COVER_LIBRARY,
  isAllowedCoverUrl,
  type CoverGroup,
  type LibraryCover,
} from "@/lib/cover";
import { ALLOWED_IMAGE_TYPES, MAX_IMAGE_BYTES, planUploadBatch } from "@/lib/upload-limits";
import { Button, Modal, Segmented } from "@/components/ui";

export type CoverPickerProps = {
  travelName: string;
  /** 旅行当前的 coverUrl；null 表示还没选过，按目的地自动匹配 */
  current: string | null;
  saving: boolean;
  onClose: () => void;
  /** 用户确定用某张图时触发；null 表示恢复成按目的地自动匹配 */
  onChoose: (url: string | null) => Promise<void> | void;
};

type Tab = "all" | CoverGroup;

/** 用户上传的图不在图库里，单独作为一张候选显示 */
type Tile = LibraryCover | { id: string; src: string; label: string; group: "uploaded" };

const TAB_OPTIONS: Array<{ value: Tab; label: string }> = [
  { value: "all", label: "全部" },
  ...COVER_GROUPS.map((g) => ({ value: g.key as Tab, label: g.label })),
];

/**
 * 更换封面：从本地图库里挑一张，或者上传自己的图片。
 * 这里只负责选出地址，真正保存由外层调用 onChoose 完成。
 */
export function CoverPicker({
  travelName,
  current,
  saving,
  onClose,
  onChoose,
}: CoverPickerProps) {
  const [draft, setDraft] = useState<string | null>(current);
  const [tab, setTab] = useState<Tab>("all");
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const uploaded: Tile[] =
    current && !COVER_LIBRARY.some((c) => c.src === current)
      ? [{ id: "uploaded", src: current, label: "已上传的图片", group: "uploaded" }]
      : [];
  const tiles: Tile[] = [...uploaded, ...COVER_LIBRARY].filter(
    (t) => tab === "all" || t.group === tab
  );
  const currentLabel =
    current == null
      ? "按目的地自动匹配"
      : tiles.find((t) => t.src === current)?.label ?? "已上传的图片";

  async function handleFile(file: File | undefined) {
    if (!file) return;
    const plan = planUploadBatch([file]);
    if (plan.accepted.length === 0) {
      toast.error(plan.rejected[0]?.reason ?? "这张图片不能用");
      return;
    }
    setUploading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await api.post<{ url: string }>("/api/covers", form);
      if (!isAllowedCoverUrl(res.url)) throw new Error("上传结果无效，请重试");
      await onChoose(res.url);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "上传失败");
    } finally {
      setUploading(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`更换「${travelName}」的封面`}
      width={768}
      footer={
        <>
          <Button onClick={onClose} disabled={saving || uploading}>
            取消
          </Button>
          <Button
            variant="primary"
            loading={saving || uploading}
            disabled={draft === current}
            onClick={() => void onChoose(draft)}
          >
            使用这张
          </Button>
        </>
      }
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Segmented value={tab} options={TAB_OPTIONS} onChange={setTab} />
          <Button size="sm" onClick={() => fileRef.current?.click()} loading={uploading}>
            <Upload size={14} />
            上传图片
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept={ALLOWED_IMAGE_TYPES.join(",")}
            className="hidden"
            data-testid="cover-file-input"
            onChange={(e) => {
              void handleFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </div>

        <p className="text-meta text-ink/60">
          当前：{currentLabel}。可从图库选择，或上传自己的图片（JPG、PNG、WebP，不超过{" "}
          {MAX_IMAGE_BYTES / 1024 / 1024}MB）。
        </p>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <button
            type="button"
            onClick={() => setDraft(null)}
            aria-pressed={draft === null}
            className={cn(
              "flex aspect-[4/3] flex-col items-center justify-center gap-2 rounded-sm border border-dashed text-small transition-colors",
              draft === null
                ? "border-accent bg-accentSoft text-accent"
                : "border-lineStrong text-muted hover:border-accent hover:text-accent"
            )}
          >
            <ImagePlus size={20} />
            自动匹配
            <span className="text-meta">跟随目的地</span>
          </button>
          {tiles.map((t) => {
            const active = draft === t.src;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setDraft(t.src)}
                aria-pressed={active}
                aria-label={`封面 ${t.label}`}
                className="group/tile overflow-hidden rounded-sm border text-left transition-colors"
              >
                <span
                  className={cn(
                    "relative block aspect-[4/3] w-full overflow-hidden rounded-sm bg-paperDeep",
                    active ? "ring-2 ring-accent" : "ring-1 ring-transparent"
                  )}
                >
                  <img
                    src={t.src}
                    alt={t.label}
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-200 group-hover/tile:scale-105"
                  />
                  {active ? (
                    <span className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-accent text-white">
                      <Check size={12} />
                    </span>
                  ) : null}
                </span>
                <span
                  className={cn(
                    "mt-1 block truncate px-1 text-meta",
                    active ? "font-semibold text-accent" : "text-ink/70"
                  )}
                >
                  {t.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </Modal>
  );
}
