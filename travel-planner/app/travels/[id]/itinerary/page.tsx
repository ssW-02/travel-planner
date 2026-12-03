"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  closestCenter,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  GripVertical,
  Plus,
  Lock,
  Unlock,
  Trash2,
  TrainFront,
  BedDouble,
  AlertCircle,
  CheckCircle2,
  Circle,
  Sparkles,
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
  Select,
  Spinner,
  Textarea,
} from "@/components/ui";
import {
  ACTIVITY_CATEGORIES,
  ACTIVITY_STATUSES,
  categoryIcon,
  categoryLabel,
} from "@/lib/constants";
import { cn, formatDateCN, formatDuration, weekdayCN } from "@/lib/utils";
import {
  emptyActivityDraft,
  linkResource,
  type ActivityDraft,
  type ResourceLite,
} from "@/lib/activity-draft";
import type { ActivityItem, BookingItem, ItineraryView, ResourceItem } from "@/lib/types";

const emptyDraft: ActivityDraft = { ...emptyActivityDraft };

/** /api/activities/[id]/move 的返回：拖动后是否顺延了当天时间 */
type MoveResult = {
  activity: ActivityItem | null;
  retime: { applied: boolean; reason?: "no_time" | "overflow" };
};

export default function ItineraryPage() {
  const params = useParams<{ id: string }>();
  const [view, setView] = useState<ItineraryView | null>(null);
  const [bookings, setBookings] = useState<BookingItem[]>([]);
  const [resources, setResources] = useState<ResourceItem[]>([]);
  const [selectedDate, setSelectedDate] = useState<string>("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState({ ...emptyDraft });
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<ActivityItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [adding, setAdding] = useState(false);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));

  async function load(keepSelection = true) {
    try {
      const [list, it] = await Promise.all([
        api.get<Array<{ id: string; status: string }>>(`/api/travels/${params.id}/itineraries`),
        api.get<BookingItem[] | { all: BookingItem[] }>(`/api/travels/${params.id}/bookings`),
      ]);
      const active = list.find((x) => x.status === "active") ?? list[0];
      if (!active) {
        setView(null);
        return;
      }
      const data = await api.get<ItineraryView>(`/api/itineraries/${active.id}`);
      setView(data);
      setBookings(Array.isArray(it) ? it : it.all);
      setSelectedDate((d) => (d && data.dates.includes(d) ? d : data.dates[0] ?? ""));
      if (!keepSelection) setSelectedId(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "加载失败");
    }
  }

  useEffect(() => {
    void load();
  }, [params.id]);

  useEffect(() => {
    api
      .get<ResourceItem[]>(`/api/travels/${params.id}/resources`)
      .then(setResources)
      .catch(() => setResources([]));
  }, [params.id]);

  const currentDay = useMemo(
    () => view?.days.find((d) => d.date === selectedDate) ?? null,
    [view, selectedDate]
  );

  const selected = useMemo(
    () => view?.days.flatMap((d) => d.activities).find((a) => a.id === selectedId) ?? null,
    [view, selectedId]
  );

  useEffect(() => {
    if (!selected) {
      setDraft({ ...emptyDraft, travelDate: selectedDate });
      setDirty(false);
      return;
    }
    setDraft({
      title: selected.title,
      category: selected.category,
      travelDate: selected.travelDate,
      startTime: selected.startTime ?? "",
      endTime: selected.endTime ?? "",
      address: selected.address ?? "",
      notes: selected.notes ?? "",
      status: selected.status,
      resourceId: selected.resourceId ?? "",
    });
    setDirty(false);
  }, [selectedId, selected, selectedDate]);

  const dayBookings = useMemo(() => {
    if (!selectedDate) return { transport: [] as BookingItem[], hotel: [] as BookingItem[] };
    return {
      transport: bookings.filter(
        (b) =>
          b.recordType === "transport" &&
          (b.departureTime?.slice(0, 10) === selectedDate ||
            b.arrivalTime?.slice(0, 10) === selectedDate)
      ),
      hotel: bookings.filter(
        (b) =>
          b.recordType === "hotel" &&
          b.checkInDate &&
          selectedDate >= b.checkInDate &&
          (!b.checkOutDate || selectedDate < b.checkOutDate)
      ),
    };
  }, [bookings, selectedDate]);

  const dayWarnings = useMemo(
    () => (view?.warnings ?? []).filter((w) => !w.date || w.date === selectedDate),
    [view, selectedDate]
  );

  function set<K extends keyof typeof draft>(key: K, value: (typeof draft)[K]) {
    setDraft((d) => ({ ...d, [key]: value }));
    setDirty(true);
  }

  function resourceLite(id: string): ResourceLite | null {
    const r = resources.find((x) => x.id === id);
    if (!r) return null;
    return { id: r.id, name: r.name, category: r.category, address: r.address };
  }

  /** 选中关联资源时自动带出名称、类型、地址；用户手写的名称不会被覆盖 */
  function chooseResource(id: string) {
    const next = resourceLite(id);
    const prev = draft.resourceId ? resourceLite(draft.resourceId) : null;
    setDraft((d) => linkResource(d, next, prev));
    setDirty(true);
  }

  async function saveActivity() {
    if (!selected) return;
    if (!draft.title.trim()) return toast.error("请填写项目名称");
    setSaving(true);
    try {
      await api.patch(`/api/activities/${selected.id}`, {
        title: draft.title.trim(),
        category: draft.category,
        travelDate: draft.travelDate,
        startTime: draft.startTime || null,
        endTime: draft.endTime || null,
        address: draft.address.trim() || null,
        notes: draft.notes.trim() || null,
        status: draft.status,
        resourceId: draft.resourceId || null,
      });
      toast.success("已保存");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "保存失败");
    } finally {
      setSaving(false);
    }
  }

  async function toggleLock() {
    if (!selected) return;
    try {
      await api.patch(`/api/activities/${selected.id}`, { isLocked: !selected.isLocked });
      toast.success(selected.isLocked ? "已解锁" : "已锁定，AI 规划时不会修改该项目");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "操作失败");
    }
  }

  async function setStatus(status: string) {
    if (!selected) return;
    try {
      await api.patch(`/api/activities/${selected.id}`, { status });
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "操作失败");
    }
  }

  async function removeActivity() {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await api.del(`/api/activities/${pendingDelete.id}`);
      setPendingDelete(null);
      setSelectedId(null);
      toast.success("已删除");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "删除失败");
    } finally {
      setDeleting(false);
    }
  }

  async function addActivity() {
    if (!view || !draft.title.trim()) return toast.error("请填写项目名称");
    setAdding(true);
    try {
      await api.post(`/api/itineraries/${view.itinerary.id}/activities`, {
        title: draft.title.trim(),
        category: draft.category,
        travelDate: selectedDate,
        startTime: draft.startTime || null,
        endTime: draft.endTime || null,
        address: draft.address.trim() || null,
        notes: draft.notes.trim() || null,
        resourceId: draft.resourceId || null,
      });
      setDraft({ ...emptyDraft, travelDate: selectedDate });
      toast.success("已添加");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "添加失败");
    } finally {
      setAdding(false);
    }
  }

  async function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    setDragId(null);
    if (!over || !view) return;
    const id = String(active.id);
    const overId = String(over.id);

    try {
      let retime: MoveResult["retime"] | null = null;
      if (overId.startsWith("day:")) {
        const targetDate = overId.slice(4);
        const count = view.days.find((d) => d.date === targetDate)?.activities.length ?? 0;
        const res = await api.post<MoveResult>(`/api/activities/${id}/move`, {
          travelDate: targetDate,
          toIndex: count,
        });
        retime = res?.retime ?? null;
        setSelectedDate(targetDate);
      } else if (overId !== id && currentDay) {
        const ids = currentDay.activities.map((a) => a.id);
        const from = ids.indexOf(id);
        const to = ids.indexOf(overId);
        if (from >= 0 && to >= 0) {
          const ordered = arrayMove(ids, from, to);
          const res = await api.post<MoveResult>(`/api/activities/${id}/move`, {
            travelDate: selectedDate,
            toIndex: ordered.indexOf(id),
          });
          retime = res?.retime ?? null;
        }
      } else {
        return;
      }

      if (retime?.applied) {
        toast.success("已按新顺序重排当天时间");
      } else if (retime?.reason === "overflow") {
        toast.message("当天时间已排满，没法自动顺延，先改一下时间再拖");
      }
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "移动失败");
      await load();
    }
  }

  if (!view) {
    return (
      <div>
        <SectionTitle title="每日行程" desc="生成或创建行程后，可以在这里逐日编辑。" />
        <Empty
          title="还没有正式行程"
          description="先到「AI 行程规划」生成一套方案并采用，或者手动创建一份空行程。"
          action={
            <Link href={`/travels/${params.id}/plan`}>
              <Button variant="primary">
                <Sparkles size={14} />
                去生成行程
              </Button>
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div>
      <SectionTitle
        title="每日行程"
        desc={`${view.itinerary.name} · 共 ${view.dates.length} 天。拖动圆点可调整顺序，有时间的项目会按新顺序自动顺延时间（保留各自时长）；拖动左侧圆点还可跨天移动。`}
        right={
          <div className="flex items-center gap-2">
            <Badge tone={view.itinerary.status === "active" ? "ok" : "muted"}>
              {view.itinerary.status === "active" ? "正式行程" : "草稿"}
            </Badge>
            <Link href={`/travels/${params.id}/versions`}>
              <Button size="sm">历史版本</Button>
            </Link>
          </div>
        }
      />

      {view.itinerary.planNotes.length > 0 ? (
        <Card className="mb-4 border-[#ecd8b4] bg-warnSoft p-3">
          <div className="mb-1 flex items-center gap-1.5 text-[14px] font-medium text-warn">
            <AlertCircle size={12} />
            待确认事项
          </div>
          <ul className="space-y-0.5 text-[13px] leading-5 text-warn">
            {view.itinerary.planNotes.map((n, i) => (
              <li key={i}>· {n}</li>
            ))}
          </ul>
        </Card>
      ) : null}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[176px_1fr_300px]">
        <div>
          <div className="space-y-0.5">
            {view.days.map((d) => {
              const active = d.date === selectedDate;
              const done = d.activities.length > 0 && d.activities.every((a) => a.status === "done");
              return (
                <DayNavItem
                  key={d.date}
                  date={d.date}
                  count={d.activities.length}
                  active={active}
                  done={done}
                  onClick={() => {
                    setSelectedDate(d.date);
                    setSelectedId(null);
                  }}
                />
              );
            })}
          </div>
        </div>

        <div>
          <Card className="p-4">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <div className="text-[16px] font-medium">
                  {formatDateCN(selectedDate)} <span className="text-[13px] font-normal text-muted">{weekdayCN(selectedDate)}</span>
                </div>
                <div className="text-[13px] text-muted">{currentDay?.activities.length ?? 0} 个项目</div>
              </div>
              <Button
                size="sm"
                variant="subtle"
                onClick={() => {
                  setSelectedId(null);
                  setDraft({ ...emptyDraft, travelDate: selectedDate });
                  setDirty(true);
                }}
              >
                <Plus size={12} />
                新增
              </Button>
            </div>

            {dayWarnings.length > 0 ? (
              <div className="mb-3 space-y-1">
                {dayWarnings.map((w, i) => (
                  <div
                    key={i}
                    className={cn(
                      "flex items-start gap-1.5 rounded-md px-2 py-1.5 text-[13px]",
                      w.severity === "warn" ? "bg-warnSoft text-warn" : "bg-[#f7f7f3] text-muted"
                    )}
                  >
                    <AlertCircle size={11} className="mt-0.5 shrink-0" />
                    {w.message}
                  </div>
                ))}
              </div>
            ) : null}

            {dayBookings.transport.length > 0 || dayBookings.hotel.length > 0 ? (
              <div className="mb-3 grid gap-1.5">
                {dayBookings.transport.map((b) => (
                  <div
                    key={b.id}
                    className="flex items-center gap-2 rounded-lg bg-okSoft px-2.5 py-1.5 text-[13px] text-ok"
                  >
                    <TrainFront size={12} />
                    <span className="font-medium">{b.name}</span>
                    <span className="text-[#3f7f66]">
                      {b.departureLocation ?? ""} → {b.arrivalLocation ?? ""}
                      {b.departureTime ? ` · ${b.departureTime.slice(11, 16)}` : ""}
                    </span>
                  </div>
                ))}
                {dayBookings.hotel.map((b) => (
                  <div
                    key={b.id}
                    className="flex items-center gap-2 rounded-lg bg-[#f3f3ef] px-2.5 py-1.5 text-[13px] text-muted"
                  >
                    <BedDouble size={12} />
                    <span className="font-medium text-ink">{b.name}</span>
                    <span>
                      {b.checkInDate} 入住{b.checkOutDate ? ` · ${b.checkOutDate} 退房` : ""}
                    </span>
                  </div>
                ))}
              </div>
            ) : null}

            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragStart={(e: DragStartEvent) => setDragId(String(e.active.id))}
              onDragEnd={handleDragEnd}
              onDragCancel={() => setDragId(null)}
            >
              {currentDay && currentDay.activities.length > 0 ? (
                <SortableContext
                  items={currentDay.activities.map((a) => a.id)}
                  strategy={verticalListSortingStrategy}
                >
                  <div className="space-y-1.5">
                    {currentDay.activities.map((a) => (
                      <SortableActivity
                        key={a.id}
                        activity={a}
                        active={a.id === selectedId}
                        onSelect={() => setSelectedId(a.id)}
                      />
                    ))}
                  </div>
                </SortableContext>
              ) : (
                <div className="rounded-lg border border-dashed border-line px-4 py-8 text-center text-[14px] text-muted">
                  这一天还没有安排。可以在右侧新增，或把其他天的项目拖到左侧日期上。
                </div>
              )}
              <DragOverlay>
                {dragId ? (
                  <div className="rounded-lg border border-[#8fc4ab] bg-white px-3 py-2 text-[15px] shadow-md">
                    {view.days
                      .flatMap((d) => d.activities)
                      .find((a) => a.id === dragId)?.title ?? ""}
                  </div>
                ) : null}
              </DragOverlay>
            </DndContext>
          </Card>
        </div>

        <div>
          <Card className="p-4">
            {selected ? (
              <>
                <div className="mb-3 flex items-center justify-between">
                  <div className="text-[14px] font-medium">项目详情</div>
                  <div className="flex gap-1">
                    <Button size="sm" variant="ghost" onClick={toggleLock}>
                      {selected.isLocked ? <Lock size={12} /> : <Unlock size={12} />}
                      {selected.isLocked ? "已锁定" : "锁定"}
                    </Button>
                  </div>
                </div>

                <div className="space-y-2.5">
                  <Field label="名称">
                    <Input value={draft.title} onChange={(e) => set("title", e.target.value)} />
                  </Field>
                  <div className="grid grid-cols-2 gap-2">
                    <Field label="类型">
                      <Select
                        value={draft.category}
                        onChange={(e) => set("category", e.target.value)}
                      >
                        {ACTIVITY_CATEGORIES.map((c) => (
                          <option key={c.value} value={c.value}>
                            {c.label}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <Field label="日期">
                      <Input
                        type="date"
                        value={draft.travelDate}
                        onChange={(e) => set("travelDate", e.target.value)}
                      />
                    </Field>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <Field label="开始">
                      <Input
                        type="time"
                        value={draft.startTime}
                        onChange={(e) => set("startTime", e.target.value)}
                      />
                    </Field>
                    <Field label="结束">
                      <Input
                        type="time"
                        value={draft.endTime}
                        onChange={(e) => set("endTime", e.target.value)}
                      />
                    </Field>
                  </div>
                  {selected.duration ? (
                    <div className="text-[13px] text-muted">
                      停留 {formatDuration(selected.duration)}
                    </div>
                  ) : null}
                  <Field label="地址">
                    <Input
                      value={draft.address}
                      onChange={(e) => set("address", e.target.value)}
                    />
                  </Field>
                  <Field label="关联资源">
                    <Select
                      value={draft.resourceId}
                      onChange={(e) => chooseResource(e.target.value)}
                    >
                      <option value="">不关联</option>
                      {resources.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </Select>
                    <span className="mt-1 block text-[14px] text-faint">
                      选择后自动带出名称、类型与地址，仍可手动修改。
                    </span>
                  </Field>
                  <Field label="备注">
                    <Textarea
                      value={draft.notes}
                      onChange={(e) => set("notes", e.target.value)}
                      className="min-h-[64px]"
                    />
                  </Field>

                  <div>
                    <div className="mb-1 text-[13px] font-medium text-muted">状态</div>
                    <div className="flex gap-1">
                      {ACTIVITY_STATUSES.map((s) => (
                        <button
                          key={s.value}
                          onClick={() => setStatus(s.value)}
                          className={cn(
                            "flex-1 rounded-md border px-1.5 py-1 text-[13px] transition",
                            selected.status === s.value
                              ? "border-[#8fc4ab] bg-accentSoft text-accent"
                              : "border-line text-muted"
                          )}
                        >
                          {s.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {selected.reason ? (
                    <div className="rounded-md bg-[#f8f8f5] px-2 py-1.5 text-[13px] leading-5 text-muted">
                      AI 说明：{selected.reason}
                    </div>
                  ) : null}
                  {selected.transportSuggestion ? (
                    <div className="rounded-md bg-[#f8f8f5] px-2 py-1.5 text-[13px] leading-5 text-muted">
                      交通建议：{selected.transportSuggestion}
                    </div>
                  ) : null}
                </div>

                <div className="mt-3 flex items-center justify-between border-t border-line pt-3">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setPendingDelete(selected)}
                    className="text-danger hover:bg-dangerSoft"
                  >
                    <Trash2 size={12} />
                    删除
                  </Button>
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={saveActivity}
                    loading={saving}
                    disabled={!dirty}
                  >
                    保存修改
                  </Button>
                </div>
              </>
            ) : (
              <>
                <div className="mb-3 flex items-center justify-between">
                  <div className="text-[14px] font-medium">
                    新增项目 · {formatDateCN(selectedDate)}
                  </div>
                </div>
                <div className="space-y-2.5">
                  <Field label="名称" required>
                    <Input
                      value={draft.title}
                      onChange={(e) => set("title", e.target.value)}
                      placeholder="例如：清水寺"
                    />
                  </Field>
                  <div className="grid grid-cols-2 gap-2">
                    <Field label="类型">
                      <Select
                        value={draft.category}
                        onChange={(e) => set("category", e.target.value)}
                      >
                        {ACTIVITY_CATEGORIES.map((c) => (
                          <option key={c.value} value={c.value}>
                            {c.label}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <Field label="开始时间">
                      <Input
                        type="time"
                        value={draft.startTime}
                        onChange={(e) => set("startTime", e.target.value)}
                      />
                    </Field>
                  </div>
                  <Field label="结束时间">
                    <Input
                      type="time"
                      value={draft.endTime}
                      onChange={(e) => set("endTime", e.target.value)}
                    />
                  </Field>
                  <Field label="关联资源（可选）">
                    <Select
                      value={draft.resourceId}
                      onChange={(e) => chooseResource(e.target.value)}
                    >
                      <option value="">不关联</option>
                      {resources.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </Select>
                    <span className="mt-1 block text-[14px] text-faint">
                      选中后名称、类型会自动填好，你不用再敲一遍。
                    </span>
                  </Field>
                  <Field label="备注">
                    <Textarea
                      value={draft.notes}
                      onChange={(e) => set("notes", e.target.value)}
                      className="min-h-[56px]"
                    />
                  </Field>
                </div>
                <div className="mt-3 flex justify-end border-t border-line pt-3">
                  <Button variant="primary" onClick={addActivity} loading={adding}>
                    <Plus size={13} />
                    添加到这一天
                  </Button>
                </div>
              </>
            )}
          </Card>
        </div>
      </div>

      <ConfirmDialog
        open={!!pendingDelete}
        onClose={() => setPendingDelete(null)}
        onConfirm={removeActivity}
        loading={deleting}
        danger
        confirmText="删除项目"
        title={`删除「${pendingDelete?.title ?? ""}」？`}
        description="删除后该项目从行程中移除。如果它关联了资源，资源本身不会被删除。"
      />
    </div>
  );
}

function DayNavItem({
  date,
  count,
  active,
  done,
  onClick,
}: {
  date: string;
  count: number;
  active: boolean;
  done: boolean;
  onClick: () => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `day:${date}` });
  return (
    <button
      ref={setNodeRef}
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[14px] transition",
        active ? "bg-white font-medium shadow-sm" : "text-muted hover:bg-white/60",
        isOver ? "ring-2 ring-[#8fc4ab]" : ""
      )}
    >
      <span className="w-[52px] shrink-0">{formatDateCN(date)}</span>
      <span className="text-[13px] text-[#9aa199]">{weekdayCN(date)}</span>
      <span className="ml-auto flex items-center gap-1">
        {done ? (
          <CheckCircle2 size={11} className="text-ok" />
        ) : count > 0 ? (
          <span className="text-[13px] text-[#9aa199]">{count}</span>
        ) : (
          <Circle size={7} className="text-[#dde1da]" />
        )}
      </span>
    </button>
  );
}

function SortableActivity({
  activity,
  active,
  onSelect,
}: {
  activity: ActivityItem;
  active: boolean;
  onSelect: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: activity.id,
  });

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        "flex items-start gap-2.5 rounded-lg border px-2.5 py-2 transition",
        active ? "border-[#8fc4ab] bg-accentSoft/40" : "border-line bg-white hover:border-[#d3d8d1]",
        isDragging ? "opacity-50" : ""
      )}
    >
      <button
        {...attributes}
        {...listeners}
        className="mt-0.5 cursor-grab touch-none rounded p-0.5 text-[#b6bcb3] hover:text-muted active:cursor-grabbing"
        aria-label="拖动排序"
      >
        <GripVertical size={13} />
      </button>

      <div className="w-[46px] shrink-0 pt-0.5 text-[13px] tabular-nums text-muted">
        {activity.startTime ?? "—"}
        {activity.endTime ? (
          <div className="text-[13px] text-[#9aa199]">{activity.endTime}</div>
        ) : null}
      </div>

      <button onClick={onSelect} className="min-w-0 flex-1 text-left">
        <div className="flex items-center gap-1.5">
          <span className="text-[14px]">{categoryIcon(activity.category)}</span>
          <span className="truncate text-[15px]">{activity.title}</span>
          {activity.isLocked ? <Lock size={10} className="shrink-0 text-warn" /> : null}
        </div>
        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[13px] text-muted">
          <span>{categoryLabel(activity.category)}</span>
          {activity.duration ? <span>{formatDuration(activity.duration)}</span> : null}
          {activity.status === "confirmed" ? (
            <span className="text-accent">已确认</span>
          ) : activity.status === "done" ? (
            <span className="text-ok">已完成</span>
          ) : (
            <span className="text-[#b6bcb3]">待确认</span>
          )}
          {activity.notes ? (
            <span className="max-w-[180px] truncate">· {activity.notes}</span>
          ) : null}
        </div>
      </button>
    </div>
  );
}
