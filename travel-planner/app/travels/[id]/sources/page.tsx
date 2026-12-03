"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  Image as ImageIcon,
  Type,
  Link2,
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
  PageHeader,
  Spinner,
  Textarea,
} from "@/components/ui";
import { UploadZone, type UploadProgress } from "@/components/upload-zone";
import { planUploadBatch, summarizeUpload } from "@/lib/upload-limits";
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
  const [uploadProgress, setUploadProgress] = useState<UploadProgress | null>(null);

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

  /**
   * 批量上传：先在本地过滤掉格式不对/超大/重复的文件，
   * 再串行逐张上传（串行是为了进度可读、避免同时打爆本地服务）。
   * 单张失败不影响后面的图片。
   */
  async function uploadImages(files: File[]) {
    const { accepted, rejected } = planUploadBatch(files);

    if (rejected.length > 0) {
      toast.warning(`已跳过 ${rejected.length} 个文件：${rejected[0].reason}`, {
        duration: 4000,
      });
    }
    if (accepted.length === 0) return;

    setBusy(true);
    setUploadProgress({ done: 0, total: accepted.length });
    const failures: Array<{ name: string; reason: string }> = [];

    for (let i = 0; i < accepted.length; i++) {
      const file = accepted[i];
      try {
        const fd = new FormData();
        fd.append("file", file);
        await api.post(`/api/travels/${params.id}/sources`, fd);
      } catch (e) {
        failures.push({
          name: file.name,
          reason: e instanceof Error ? e.message : "上传失败",
        });
      }
      setUploadProgress({ done: i + 1, total: accepted.length });
    }

    setBusy(false);
    setUploadProgress(null);

    const result = summarizeUpload(accepted.length, failures);
    if (result.tone === "success") toast.success(result.message);
    else if (result.tone === "warn") toast.warning(result.message, { duration: 4000 });
    else toast.error(result.message);

    await load();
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
      <PageHeader
        eyebrow="收集"
        title="资料收集"
        description="导入攻略后，AI 提取景点、美食、酒店、交通等信息，确认后才写入资源库。"
        actions={<Badge tone="muted">{sources?.length ?? 0} 份资料</Badge>}
      />

      <Card className="mb-6 p-4">
        <div className="mb-6 flex gap-1 rounded-sm border border-line bg-surfaceAlt p-1">
          {TABS.map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.key}
                onClick={() => setTab(t.key)}
                className={cn(
                  "flex flex-1 items-center justify-center gap-2 rounded-sm px-3 py-2 text-small transition",
                  tab === t.key ? "bg-surface font-medium text-ink shadow-soft" : "text-muted"
                )}
              >
                <Icon size={13} />
                {t.label}
              </button>
            );
          })}
        </div>

        {tab === "image" ? (
          <div>
            <UploadZone
              busy={busy}
              progress={uploadProgress}
              onFiles={(files) => void uploadImages(files)}
            />
            {(sources?.length ?? 0) > 0 ? (
              <p className="mt-2 text-small text-muted">
                已导入 {sources?.length} 份资料。图片多时建议分批导入，识别更快。
              </p>
            ) : null}
          </div>
        ) : null}

        {tab === "text" ? (
          <div className="space-y-3">
            <Field label="粘贴攻略文字" hint="AI 会提取其中的地点，并尽量保留原始描述">
              <Textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="例如：第一天可以去清水寺，附近有很多抹茶店，晚上可以去鸭川附近吃饭。"
                className="min-h-[144px]"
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
              <div className="mt-1 rounded-sm bg-surfaceAlt p-2 text-muted">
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
                  <span className="truncate text-body font-medium">{s.title}</span>
                  <Badge tone={statusTone[s.status]}>{sourceStatusLabel(s.status)}</Badge>
                  {s.status === "done" ? (
                    <span className="text-small text-muted">{s.resourceCount} 个资源</span>
                  ) : null}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-small text-muted">
                  <span>
                    {s.sourceType === "image" ? "图片" : s.sourceType === "url" ? "网页" : "文字"}
                  </span>
                  <span>{new Date(s.createdAt).toLocaleString("zh-CN")}</span>
                  {s.originalUrl ? (
                    <span className="max-w-[320px] truncate">{s.originalUrl}</span>
                  ) : null}
                </div>
                {s.errorMessage ? (
                  <div className="mt-2 flex items-start gap-2 rounded-sm bg-dangerSoft px-2 py-2 text-small text-danger">
                    <AlertCircle size={12} className="mt-1 shrink-0" />
                    <span>{s.errorMessage}</span>
                  </div>
                ) : null}
              </div>

              <div className="flex shrink-0 items-center gap-2">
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
                  <span className="text-small text-muted">无正文，请重新导入</span>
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
