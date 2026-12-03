"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  Image as ImageIcon,
  Type,
  Link2,
  UploadCloud,
  Trash2,
  RefreshCw,
  ScanText,
  ChevronRight,
  AlertCircle,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/client";
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  Empty,
  Field,
  Input,
  SectionTitle,
  Spinner,
  Textarea,
} from "@/components/ui";
import { sourceStatusLabel } from "@/lib/constants";
import { cn } from "@/lib/utils";
import type { SourceItem } from "@/lib/types";

const TABS = [
  { key: "image", label: "图片上传", icon: ImageIcon },
  { key: "text", label: "文字粘贴", icon: Type },
  { key: "url", label: "链接导入", icon: Link2 },
] as const;

const statusTone: Record<string, "accent" | "ok" | "warn" | "danger" | "muted"> = {
  pending: "muted",
  extracting: "accent",
  reviewing: "warn",
  done: "ok",
  failed: "danger",
};

export default function SourcesPage() {
  const params = useParams<{ id: string }>();
  const [sources, setSources] = useState<SourceItem[] | null>(null);
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("image");
  const [text, setText] = useState("");
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [extractingId, setExtractingId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<SourceItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  async function load() {
    try {
      setSources(await api.get<SourceItem[]>(`/api/travels/${params.id}/sources`));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "加载失败");
      setSources([]);
    }
  }

  useEffect(() => {
    void load();
  }, [params.id]);

  async function uploadImage(file: File) {
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      await api.post(`/api/travels/${params.id}/sources`, fd);
      toast.success("图片已导入，可以开始识别");
      if (fileRef.current) fileRef.current.value = "";
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "上传失败");
    } finally {
      setBusy(false);
    }
  }

  async function importText() {
    if (!text.trim()) return toast.error("请先粘贴攻略文字");
    setBusy(true);
    try {
      await api.post(`/api/travels/${params.id}/sources`, { type: "text", text });
      setText("");
      toast.success("文字已导入，可以开始识别");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "导入失败");
    } finally {
      setBusy(false);
    }
  }

  async function importUrl() {
    if (!url.trim()) return toast.error("请填写网页链接");
    setBusy(true);
    try {
      const res = await api.post<{ readable: boolean; warning: string | null }>(
        `/api/travels/${params.id}/sources`,
        { type: "url", url }
      );
      setUrl("");
      if (res.readable) {
        toast.success("网页正文已读取，可以开始识别");
      } else {
        toast.error(res.warning ?? "该链接无法自动读取");
      }
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "导入失败");
    } finally {
      setBusy(false);
    }
  }

  async function extract(source: SourceItem) {
    setExtractingId(source.id);
    try {
      await api.post(`/api/sources/${source.id}/extract`);
      toast.success("识别完成，请确认识别结果");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "识别失败");
      await load();
    } finally {
      setExtractingId(null);
    }
  }

  async function remove() {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await api.del(`/api/sources/${pendingDelete.id}`);
      setPendingDelete(null);
      toast.success("资料已删除");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "删除失败");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div>
      <SectionTitle
        title="资料收集"
        desc="导入攻略后，由 AI 提取景点、美食、酒店、交通等信息。识别结果需要你确认后才会进入资源库。"
        right={<Badge tone="muted">{sources?.length ?? 0} 份资料</Badge>}
      />

      <Card className="mb-6 p-5">
        <div className="mb-4 flex gap-1 rounded-lg bg-[#f3f3ef] p-1">
          {TABS.map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.key}
                onClick={() => setTab(t.key)}
                className={cn(
                  "flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-[12px] transition",
                  tab === t.key ? "bg-white font-medium text-ink shadow-sm" : "text-muted"
                )}
              >
                <Icon size={13} />
                {t.label}
              </button>
            );
          })}
        </div>

        {tab === "image" ? (
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files?.[0];
              if (f) void uploadImage(f);
            }}
            className="rounded-xl border border-dashed border-[#d8dcd6] bg-[#fcfcfa] px-6 py-9 text-center"
          >
            <UploadCloud className="mx-auto mb-2 text-[#9aa199]" size={22} />
            <p className="text-[13px]">拖拽图片到这里，或点击选择</p>
            <p className="mt-1 text-[11px] text-muted">
              支持 JPG / PNG / WebP，单张不超过 10MB。攻略截图、社交媒体截图都可以。
            </p>
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void uploadImage(f);
              }}
            />
            <Button
              className="mt-3"
              variant="primary"
              loading={busy}
              onClick={() => fileRef.current?.click()}
            >
              选择图片
            </Button>
          </div>
        ) : null}

        {tab === "text" ? (
          <div className="space-y-3">
            <Field label="粘贴攻略文字" hint="AI 会提取其中的地点，并尽量保留原始描述">
              <Textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="例如：第一天可以去清水寺，附近有很多抹茶店，晚上可以去鸭川附近吃饭。"
                className="min-h-[140px]"
              />
            </Field>
            <div className="flex justify-end">
              <Button variant="primary" loading={busy} onClick={importText}>
                导入这段文字
              </Button>
            </div>
          </div>
        ) : null}

        {tab === "url" ? (
          <div className="space-y-3">
            <Field
              label="攻略网页链接"
              hint="系统会尝试读取网页正文。若无法读取，链接会保留并标记为失败，你可以改用截图或粘贴。"
            >
              <div className="flex gap-2">
                <Input
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://..."
                />
                <Button variant="primary" loading={busy} onClick={importUrl}>
                  读取网页
                </Button>
              </div>
            </Field>
          </div>
        ) : null}
      </Card>

      {sources === null ? (
        <Spinner label="正在读取资料…" />
      ) : sources.length === 0 ? (
        <Empty
          title="还没有导入任何攻略"
          description="从任意一种方式开始：上传一张攻略截图、粘贴一段文字，或者填入一个攻略链接。"
        />
      ) : (
        <div className="space-y-2">
          {sources.map((s) => (
            <Card key={s.id} className="flex items-start gap-3 p-4">
              <div className="mt-0.5 rounded-lg bg-[#f3f3ef] p-2 text-muted">
                {s.sourceType === "image" ? (
                  <ImageIcon size={14} />
                ) : s.sourceType === "url" ? (
                  <Link2 size={14} />
                ) : (
                  <Type size={14} />
                )}
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate text-[13px] font-medium">{s.title}</span>
                  <Badge tone={statusTone[s.status]}>{sourceStatusLabel(s.status)}</Badge>
                  {s.status === "done" ? (
                    <span className="text-[11px] text-muted">{s.resourceCount} 个资源</span>
                  ) : null}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted">
                  <span>
                    {s.sourceType === "image" ? "图片" : s.sourceType === "url" ? "网页" : "文字"}
                  </span>
                  <span>{new Date(s.createdAt).toLocaleString("zh-CN")}</span>
                  {s.originalUrl ? (
                    <span className="max-w-[320px] truncate">{s.originalUrl}</span>
                  ) : null}
                </div>
                {s.errorMessage ? (
                  <div className="mt-2 flex items-start gap-1.5 rounded-md bg-dangerSoft px-2 py-1.5 text-[11px] text-danger">
                    <AlertCircle size={12} className="mt-0.5 shrink-0" />
                    <span>{s.errorMessage}</span>
                  </div>
                ) : null}
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                {s.status === "reviewing" ? (
                  <Link href={`/travels/${params.id}/sources/${s.id}`}>
                    <Button size="sm" variant="subtle">
                      确认识别结果
                      <ChevronRight size={12} />
                    </Button>
                  </Link>
                ) : s.status === "done" ? (
                  <Link href={`/travels/${params.id}/resources`}>
                    <Button size="sm">查看资源</Button>
                  </Link>
                ) : s.status === "failed" && !s.rawText && !s.filePath ? (
                  <span className="text-[11px] text-muted">无正文，请重新导入</span>
                ) : (
                  <Button
                    size="sm"
                    variant={s.status === "failed" ? "outline" : "primary"}
                    loading={extractingId === s.id}
                    disabled={s.status === "extracting"}
                    onClick={() => extract(s)}
                  >
                    {s.status === "failed" ? (
                      <>
                        <RefreshCw size={12} />
                        重试识别
                      </>
                    ) : (
                      <>
                        <ScanText size={12} />
                        开始识别
                      </>
                    )}
                  </Button>
                )}
                <Button size="sm" variant="ghost" onClick={() => setPendingDelete(s)}>
                  <Trash2 size={12} />
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={!!pendingDelete}
        onClose={() => setPendingDelete(null)}
        onConfirm={remove}
        loading={deleting}
        danger
        confirmText="删除资料"
        title="删除这份资料？"
        description="删除后该资料的原文与识别结果会一并移除。已经确认进入资源库的内容会保留，但不再显示这份来源。"
      />
    </div>
  );
}
