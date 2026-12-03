"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Check, Trash2, Quote, Info } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/client";
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  Empty,
  Input,
  SectionTitle,
  Select,
  Spinner,
} from "@/components/ui";
import { RESOURCE_CATEGORIES, sourceStatusLabel } from "@/lib/constants";
import type { ExtractedItem, SourceItem } from "@/lib/types";

type ExtractionResponse = {
  source: SourceItem;
  payload: { resources: ExtractedItem[]; warnings: string[] };
};

export default function ReviewPage() {
  const params = useParams<{ id: string; sourceId: string }>();
  const router = useRouter();
  const [data, setData] = useState<ExtractionResponse | null>(null);
  const [items, setItems] = useState<ExtractedItem[]>([]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<number | null>(null);
  const [deleting, setDeleting] = useState(false);

  async function load() {
    try {
      const res = await api.get<ExtractionResponse>(`/api/sources/${params.sourceId}/extracted`);
      setData(res);
      setItems(res.payload.resources);
      setSelected(new Set(res.payload.resources.map((_, i) => i)));
      setDirty(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "加载失败");
    }
  }

  useEffect(() => {
    void load();
  }, [params.sourceId]);

  function patchItem(index: number, patch: Partial<ExtractedItem>) {
    setItems((list) => list.map((it, i) => (i === index ? { ...it, ...patch } : it)));
    setDirty(true);
  }

  function toggle(index: number) {
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  }

  async function saveDraft() {
    setSaving(true);
    try {
      for (let i = 0; i < items.length; i++) {
        await api.patch(`/api/sources/${params.sourceId}/extracted`, { index: i, patch: items[i] });
      }
      setDirty(false);
      toast.success("修改已保存");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "保存失败");
    } finally {
      setSaving(false);
    }
  }

  async function confirmSelected() {
    const chosen = items.filter((_, i) => selected.has(i));
    if (chosen.length === 0) return toast.error("请至少选择一条要确认的内容");
    setConfirming(true);
    try {
      const res = await api.post<{ created: number; linked: number; remaining: number }>(
        `/api/sources/${params.sourceId}/extracted`,
        { items: chosen }
      );
      if (res.remaining > 0) {
        toast.success(`已确认 ${chosen.length} 条，还有 ${res.remaining} 条待确认`);
        await load();
      } else {
        toast.success(
          res.created > 0 ? `已加入资源库（新增 ${res.created} 条）` : "已关联到已有资源"
        );
        router.push(`/travels/${params.id}/resources`);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "确认失败");
    } finally {
      setConfirming(false);
    }
  }

  async function removeItem() {
    if (pendingDelete === null) return;
    setDeleting(true);
    try {
      await api.del(`/api/sources/${params.sourceId}/extracted?index=${pendingDelete}`);
      setPendingDelete(null);
      await load();
      toast.success("已删除该条");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "删除失败");
    } finally {
      setDeleting(false);
    }
  }

  if (!data) return <Spinner label="正在读取识别结果…" />;

  return (
    <div>
      <Link
        href={`/travels/${params.id}/sources`}
        className="mb-4 inline-flex items-center gap-1 text-[14px] text-muted hover:text-ink"
      >
        <ArrowLeft size={13} />
        返回资料收集
      </Link>

      <SectionTitle
        title="确认识别结果"
        desc="AI 提取的内容不会直接进入资源库。请先检查、修改，再确认。"
        right={<Badge tone="warn">{sourceStatusLabel(data.source.status)}</Badge>}
      />

      <Card className="mb-4 p-4">
        <div className="text-[14px] font-medium">{data.source.title}</div>
        <div className="mt-1 text-[13px] text-muted">
          {data.source.sourceType === "image" ? "图片" : data.source.sourceType === "url" ? "网页" : "文字"}
          {" · 识别出 "}
          {items.length} 条内容
          {data.source.originalUrl ? ` · ${data.source.originalUrl}` : ""}
        </div>
        {data.payload.warnings.length > 0 ? (
          <div className="mt-2 space-y-1">
            {data.payload.warnings.map((w, i) => (
              <div key={i} className="flex items-start gap-1.5 text-[13px] text-warn">
                <Info size={12} className="mt-0.5 shrink-0" />
                {w}
              </div>
            ))}
          </div>
        ) : null}
      </Card>

      {items.length === 0 ? (
        <Empty
          title="没有待确认的内容"
          description="这份资料的识别结果已经全部确认，或者已被删除。"
          action={
            <Link href={`/travels/${params.id}/resources`}>
              <Button variant="primary">去资源库</Button>
            </Link>
          }
        />
      ) : (
        <>
          <div className="mb-3 flex items-center justify-between">
            <button
              onClick={() =>
                setSelected(
                  selected.size === items.length ? new Set() : new Set(items.map((_, i) => i))
                )
              }
              className="text-[14px] text-muted hover:text-ink"
            >
              {selected.size === items.length ? "取消全选" : "全选"}
            </button>
            <span className="text-[13px] text-muted">已选 {selected.size} / {items.length}</span>
          </div>

          <div className="space-y-3">
            {items.map((item, index) => (
              <Card
                key={index}
                className={
                  selected.has(index)
                    ? "border-[#cfdcd3] p-4"
                    : "border-line bg-[#fcfcfa] p-4 opacity-80"
                }
              >
                <div className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    checked={selected.has(index)}
                    onChange={() => toggle(index)}
                    className="mt-2.5 h-4 w-4 accent-[#14664b]"
                  />
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex gap-2">
                      <Input
                        value={item.name}
                        onChange={(e) => patchItem(index, { name: e.target.value })}
                        className="flex-1 font-medium"
                        placeholder="名称"
                      />
                      <Select
                        value={item.category}
                        onChange={(e) => patchItem(index, { category: e.target.value })}
                        className="w-[104px] shrink-0"
                      >
                        {RESOURCE_CATEGORIES.map((c) => (
                          <option key={c.value} value={c.value}>
                            {c.label}
                          </option>
                        ))}
                      </Select>
                    </div>

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_120px]">
                      <Input
                        value={item.address ?? ""}
                        onChange={(e) => patchItem(index, { address: e.target.value || null })}
                        placeholder="地址（原文未提供则留空）"
                      />
                      <Input
                        type="number"
                        min={0}
                        value={item.estimatedDuration ?? ""}
                        onChange={(e) =>
                          patchItem(index, {
                            estimatedDuration: e.target.value ? Number(e.target.value) : null,
                          })
                        }
                        placeholder="停留分钟"
                      />
                    </div>

                    <textarea
                      value={item.description ?? ""}
                      onChange={(e) => patchItem(index, { description: e.target.value || null })}
                      placeholder="描述"
                      className="min-h-[56px] w-full rounded-lg border border-line bg-white px-2.5 py-1.5 text-[14px] leading-5 outline-none focus:border-[#8fc4ab]"
                    />

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <Input
                        value={item.recommendationReason ?? ""}
                        onChange={(e) =>
                          patchItem(index, { recommendationReason: e.target.value || null })
                        }
                        placeholder="推荐理由（可留空）"
                      />
                      {item.quote ? (
                        <div className="flex items-start gap-1.5 rounded-lg bg-[#f7f7f3] px-2 py-1.5 text-[13px] leading-5 text-muted">
                          <Quote size={11} className="mt-1 shrink-0" />
                          <span className="line-clamp-2">{item.quote}</span>
                        </div>
                      ) : (
                        <div className="rounded-lg border border-dashed border-line px-2 py-1.5 text-[13px] text-[#9aa199]">
                          无原文出处
                        </div>
                      )}
                    </div>
                  </div>

                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setPendingDelete(index)}
                    className="shrink-0"
                  >
                    <Trash2 size={13} />
                  </Button>
                </div>
              </Card>
            ))}
          </div>

          <div className="sticky bottom-0 mt-5 flex items-center justify-between gap-3 rounded-xl border border-line bg-white/95 px-4 py-3 backdrop-blur">
            <div className="text-[13px] text-muted">
              确认后才进入资源库。同名资源不会重复创建，只会补充来源。
            </div>
            <div className="flex gap-2">
              <Button onClick={saveDraft} loading={saving} disabled={!dirty}>
                保存草稿
              </Button>
              <Button variant="primary" onClick={confirmSelected} loading={confirming}>
                <Check size={14} />
                确认选中（{selected.size}）
              </Button>
            </div>
          </div>
        </>
      )}

      <ConfirmDialog
        open={pendingDelete !== null}
        onClose={() => setPendingDelete(null)}
        onConfirm={removeItem}
        loading={deleting}
        danger
        confirmText="删除这条"
        title="删除这条识别结果？"
        description="这条内容不会进入资源库。如果只是暂时不需要，也可以取消勾选后确认其他条目。"
      />
    </div>
  );
}
