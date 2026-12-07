"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import {
  Plus,
  Search,
  Trash2,
  Pencil,
  Layers,
  MapPin,
  Clock,
  Link2,
  AlertTriangle,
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
  Modal,
  PageHeader,
  Select,
  Spinner,
  Textarea,
} from "@/components/ui";
import { RESOURCE_CATEGORIES, USER_STATUSES, categoryLabel } from "@/lib/constants";
import { cn, formatDuration } from "@/lib/utils";
import type { ResourceItem } from "@/lib/types";

type DuplicateGroup = { nameNormalized: string; resources: ResourceItem[] };

const emptyForm = {
  name: "",
  category: "attraction",
  address: "",
  description: "",
  recommendationReason: "",
  estimatedDuration: "",
  userStatus: "want",
};

export default function ResourcesPage() {
  const params = useParams<{ id: string }>();
  const [resources, setResources] = useState<ResourceItem[] | null>(null);
  const [duplicates, setDuplicates] = useState<DuplicateGroup[]>([]);
  const [category, setCategory] = useState("all");
  const [status, setStatus] = useState("all");
  const [q, setQ] = useState("");

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ResourceItem | null>(null);
  const [form, setForm] = useState({ ...emptyForm });
  const [saving, setSaving] = useState(false);

  const [pendingDelete, setPendingDelete] = useState<ResourceItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [mergeGroup, setMergeGroup] = useState<DuplicateGroup | null>(null);
  const [mergePrimary, setMergePrimary] = useState<string>("");
  const [merging, setMerging] = useState(false);

  async function load() {
    try {
      const [list, dups] = await Promise.all([
        api.get<ResourceItem[]>(`/api/travels/${params.id}/resources`),
        api.get<DuplicateGroup[]>(`/api/travels/${params.id}/duplicates`),
      ]);
      setResources(list);
      setDuplicates(dups);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "加载失败");
      setResources([]);
    }
  }

  useEffect(() => {
    void load();
  }, [params.id]);

  const filtered = useMemo(() => {
    if (!resources) return [];
    const key = q.trim().toLowerCase();
    return resources.filter((r) => {
      if (category !== "all" && r.category !== category) return false;
      if (status !== "all" && r.userStatus !== status) return false;
      if (!key) return true;
      return (
        r.name.toLowerCase().includes(key) ||
        (r.address ?? "").toLowerCase().includes(key) ||
        (r.description ?? "").toLowerCase().includes(key)
      );
    });
  }, [resources, category, status, q]);

  const counts = useMemo(() => {
    const map: Record<string, number> = { all: resources?.length ?? 0 };
    for (const c of RESOURCE_CATEGORIES) {
      map[c.value] = resources?.filter((r) => r.category === c.value).length ?? 0;
    }
    return map;
  }, [resources]);

  function openCreate() {
    setEditing(null);
    setForm({ ...emptyForm });
    setFormOpen(true);
  }

  function openEdit(r: ResourceItem) {
    setEditing(r);
    setForm({
      name: r.name,
      category: r.category,
      address: r.address ?? "",
      description: r.description ?? "",
      recommendationReason: r.recommendationReason ?? "",
      estimatedDuration: r.estimatedDuration != null ? String(r.estimatedDuration) : "",
      userStatus: r.userStatus,
    });
    setFormOpen(true);
  }

  async function save() {
    if (!form.name.trim()) return toast.error("请填写资源名称");
    setSaving(true);
    try {
      const body = {
        name: form.name.trim(),
        category: form.category,
        address: form.address.trim() || null,
        description: form.description.trim() || null,
        recommendationReason: form.recommendationReason.trim() || null,
        estimatedDuration: form.estimatedDuration ? Number(form.estimatedDuration) : null,
        userStatus: form.userStatus,
      };
      if (editing) {
        await api.patch(`/api/resources/${editing.id}`, body);
        toast.success("资源已更新");
      } else {
        await api.post(`/api/travels/${params.id}/resources`, body);
        toast.success("资源已添加");
      }
      setFormOpen(false);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "保存失败");
    } finally {
      setSaving(false);
    }
  }

  async function changeStatus(r: ResourceItem, next: string) {
    try {
      await api.patch(`/api/resources/${r.id}`, { userStatus: next });
      setResources((list) =>
        (list ?? []).map((x) => (x.id === r.id ? { ...x, userStatus: next as never } : x))
      );
      if (next === "skipped" && r.activityCount > 0) {
        toast.message("资源状态已修改", {
          description: "该资源仍保留在行程中。如需移除，请到每日行程手动删除。",
        });
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "修改失败");
    }
  }

  async function remove() {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await api.del(`/api/resources/${pendingDelete.id}`);
      setPendingDelete(null);
      toast.success("资源已删除");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "删除失败");
    } finally {
      setDeleting(false);
    }
  }

  async function merge() {
    if (!mergeGroup) return;
    const mergeIds = mergeGroup.resources.filter((r) => r.id !== mergePrimary).map((r) => r.id);
    if (mergeIds.length === 0) return toast.error("请选择至少一条要合并的记录");
    setMerging(true);
    try {
      const res = await api.post<{ mergedCount: number; movedActivities: number }>(
        "/api/resources/merge",
        { primaryId: mergePrimary, mergeIds }
      );
      toast.success(`已合并 ${res.mergedCount} 条重复资源`);
      setMergeGroup(null);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "合并失败");
    } finally {
      setMerging(false);
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="资源"
        title="旅行资源库"
        description="所有从攻略里整理出来的内容都在这里。标记「想去」的资源会成为 AI 规划的主要依据。"
        actions={
          <Button variant="primary" onClick={openCreate}>
            <Plus size={14} />
            新增资源
          </Button>
        }
      />

      {duplicates.length > 0 ? (
        <div className="mb-4 rounded-sm border border-warn/30 bg-warnSoft px-4 py-3">
          <div className="flex items-start gap-2 text-small text-warn">
            <AlertTriangle size={14} className="mt-1 shrink-0" />
            <div className="flex-1">
              发现 {duplicates.length} 组疑似重复的资源（名称相同）。可以合并，也可以保留为不同资源。
            </div>
          </div>
          <div className="mt-2 space-y-2">
            {duplicates.map((g) => (
              <div key={g.nameNormalized} className="flex items-center gap-2 text-small">
                <span className="text-ink">{g.resources.map((r) => r.name).join(" / ")}</span>
                <Button
                  size="sm"
                  onClick={() => {
                    setMergeGroup(g);
                    setMergePrimary(g.resources[0].id);
                  }}
                >
                  合并
                </Button>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex flex-1 flex-wrap items-center gap-1">
          <FilterChip active={category === "all"} onClick={() => setCategory("all")}>
            全部 {counts.all}
          </FilterChip>
          {RESOURCE_CATEGORIES.map((c) => (
            <FilterChip
              key={c.value}
              active={category === c.value}
              onClick={() => setCategory(c.value)}
            >
              {c.label} {counts[c.value] ?? 0}
            </FilterChip>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <Select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="w-[112px]"
          >
            <option value="all">全部状态</option>
            {USER_STATUSES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </Select>
          <div className="relative">
            <Search size={13} className="absolute left-2 top-2 text-faint" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="搜索名称、地址"
              className="w-[200px] pl-8"
            />
          </div>
        </div>
      </div>

      {resources === null ? (
        <Spinner label="正在读取资源…" />
      ) : filtered.length === 0 ? (
        <Empty
          title={resources.length === 0 ? "资源库还是空的" : "没有符合条件的资源"}
          description={
            resources.length === 0
              ? "导入一篇攻略并确认识别结果，资源会自动出现在这里。也可以直接手动新增。"
              : "试试换个分类或关键词。"
          }
          action={
            resources.length === 0 ? (
              <Button variant="primary" onClick={openCreate}>
                <Plus size={14} />
                手动新增资源
              </Button>
            ) : null
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filtered.map((r) => (
            <Card key={r.id} className="group flex flex-col p-6">
              {/* 第 1 行：名称 + 行程中标记 */}
              <div className="flex items-start justify-between gap-3">
                <h3 className="min-w-0 flex-1 truncate text-heading text-ink">
                  {r.name}
                </h3>
                {r.activityCount > 0 ? <Badge tone="ok">行程中</Badge> : null}
                <div className="flex shrink-0 gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                  <Button size="sm" variant="ghost" onClick={() => openEdit(r)} aria-label="编辑资源">
                    <Pencil size={12} />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setPendingDelete(r)}
                    aria-label="删除资源"
                  >
                    <Trash2 size={12} />
                  </Button>
                </div>
              </div>

              {/* 第 2 行：类别 / 停留 / 地址，合成一行 */}
              <div className="mt-2 flex items-center gap-2 text-small text-muted">
                <span className="shrink-0 text-faint">{categoryLabel(r.category)}</span>
                {r.estimatedDuration ? (
                  <>
                    <span className="text-lineStrong">/</span>
                    <span className="inline-flex shrink-0 items-center gap-1">
                      <Clock size={11} />
                      {formatDuration(r.estimatedDuration)}
                    </span>
                  </>
                ) : null}
                {r.address ? (
                  <>
                    <span className="text-lineStrong">/</span>
                    <span className="inline-flex min-w-0 items-center gap-1">
                      <MapPin size={11} className="shrink-0" />
                      <span className="truncate">{r.address}</span>
                    </span>
                  </>
                ) : null}
              </div>

              {/* 第 3 行：描述，或推荐理由兜底 */}
              <p className="mt-2 line-clamp-1 text-small text-inkSoft">
                {r.description || r.recommendationReason || "暂无描述"}
              </p>

              {/* 操作区：状态切换 + 来源数，不算信息行 */}
              <div className="mt-4 flex items-center gap-2 border-t border-line pt-3">
                <div className="flex rounded-full border border-line glass p-1">
                  {USER_STATUSES.map((s) => (
                    <button
                      key={s.value}
                      onClick={() => changeStatus(r, s.value)}
                      className={cn(
                        "h-6 rounded-full px-2 text-meta transition-colors",
                        r.userStatus === s.value
                          ? s.value === "want"
                            ? "bg-surface font-semibold text-accent shadow-soft"
                            : s.value === "scheduled"
                              ? "bg-surface font-semibold text-ok shadow-soft"
                              : "bg-surface font-semibold text-muted shadow-soft"
                          : "text-muted hover:text-ink"
                      )}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
                <span
                  className="ml-auto inline-flex items-center gap-1 text-meta text-faint"
                  title={r.sourceLinks.map((s) => s.title).join("\n")}
                >
                  <Link2 size={11} />
                  {r.sourceLinks.length > 0 ? `${r.sourceLinks.length} 个来源` : "手动添加"}
                </span>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? "编辑资源" : "新增资源"}
        width={520}
        footer={
          <>
            <Button onClick={() => setFormOpen(false)}>取消</Button>
            <Button variant="primary" onClick={save} loading={saving}>
              保存
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="grid grid-cols-[1fr_120px] gap-2">
            <Field label="名称" required>
              <Input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="例如：清水寺"
              />
            </Field>
            <Field label="类别">
              <Select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
              >
                {RESOURCE_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label="地址">
            <Input
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              placeholder="可留空"
            />
          </Field>
          <Field label="描述">
            <Textarea
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="min-h-[72px]"
            />
          </Field>
          <div className="grid grid-cols-[1fr_120px] gap-2">
            <Field label="推荐理由">
              <Input
                value={form.recommendationReason}
                onChange={(e) => setForm({ ...form, recommendationReason: e.target.value })}
              />
            </Field>
            <Field label="停留（分钟）">
              <Input
                type="number"
                min={0}
                value={form.estimatedDuration}
                onChange={(e) => setForm({ ...form, estimatedDuration: e.target.value })}
              />
            </Field>
          </div>
          <Field label="状态">
            <Select
              value={form.userStatus}
              onChange={(e) => setForm({ ...form, userStatus: e.target.value })}
            >
              {USER_STATUSES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </Modal>

      <Modal
        open={!!mergeGroup}
        onClose={() => setMergeGroup(null)}
        title="合并重复资源"
        width={540}
        footer={
          <>
            <Button onClick={() => setMergeGroup(null)}>取消</Button>
            <Button variant="primary" onClick={merge} loading={merging}>
              合并
            </Button>
          </>
        }
      >
        <p className="mb-3 text-body text-muted">
          选择要保留的那一条。其他记录的来源会并入，已经在行程中的项目会自动改指向保留的资源，不会被删除。
        </p>
        <div className="space-y-2">
          {mergeGroup?.resources.map((r) => (
            <label
              key={r.id}
              className={cn(
                "flex cursor-pointer items-start gap-2 rounded-sm border px-3 py-2",
                mergePrimary === r.id ? "border-accent bg-accentSoft" : "border-line"
              )}
            >
              <input
                type="radio"
                checked={mergePrimary === r.id}
                onChange={() => setMergePrimary(r.id)}
                className="mt-1 accent-accent"
              />
              <div className="min-w-0">
                <div className="text-body font-medium">{r.name}</div>
                <div className="text-small text-muted">
                  {r.address ?? "无地址"} · {r.sourceLinks.length} 个来源
                  {r.activityCount > 0 ? ` · 行程中 ${r.activityCount}` : ""}
                </div>
              </div>
            </label>
          ))}
        </div>
      </Modal>

      <ConfirmDialog
        open={!!pendingDelete}
        onClose={() => setPendingDelete(null)}
        onConfirm={remove}
        loading={deleting}
        danger
        confirmText="删除资源"
        title={`删除「${pendingDelete?.name ?? ""}」？`}
        description={
          pendingDelete && pendingDelete.activityCount > 0
            ? `该资源已被 ${pendingDelete.activityCount} 个行程项目引用。删除资源不会删除行程项目，但会解除关联。`
            : "删除后该资源及其来源关联都会移除。"
        }
      />
    </div>
  );
}

function FilterChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "rounded-sm px-2 py-2 text-small transition",
        active ? "bg-surface font-medium text-ink shadow-soft" : "text-muted hover:bg-surface/60"
      )}
    >
      {children}
    </button>
  );
}
