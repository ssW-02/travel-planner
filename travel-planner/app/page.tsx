"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarDays,
  FolderInput,
  MapPin,
  Plane,
  Plus,
  Trash2,
  Users,
  Compass,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/client";
import { formatDateCN, tripDays, weekdayCN } from "@/lib/utils";
import { HomeSidebar, UNGROUPED_ID } from "@/components/home-sidebar";
import { GroupIcon, GroupIconPicker } from "@/components/group-icon";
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
  Spinner,
  StatCard,
} from "@/components/ui";
import type { HomeData, HomeTravelItem, TravelGroupItem } from "@/lib/types";

const UNGROUPED = UNGROUPED_ID;

function greetingOf(hour: number) {
  if (hour < 5) return "夜深了";
  if (hour < 11) return "早上好";
  if (hour < 13) return "中午好";
  if (hour < 18) return "下午好";
  return "晚上好";
}

function todayISO(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")}`;
}

export default function HomePage() {
  const router = useRouter();
  const [data, setData] = useState<HomeData | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<HomeTravelItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [groupModal, setGroupModal] = useState<
    { mode: "create" } | { mode: "edit"; group: TravelGroupItem } | null
  >(null);
  const [groupName, setGroupName] = useState("");
  const [groupIcon, setGroupIcon] = useState("folder");
  const [groupSaving, setGroupSaving] = useState(false);
  const [confirmDeleteGroup, setConfirmDeleteGroup] = useState<TravelGroupItem | null>(null);

  const [movingTravel, setMovingTravel] = useState<HomeTravelItem | null>(null);
  const [moveTarget, setMoveTarget] = useState<string>("");
  const [moving, setMoving] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await api.get<HomeData>("/api/groups"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "加载失败");
      setData({ groups: [], travels: [] });
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const groups = data?.groups ?? [];
  const travels = data?.travels ?? [];
  const ungrouped = useMemo(() => travels.filter((t) => !t.groupId), [travels]);

  const visible = useMemo(() => {
    if (selected === null) return travels;
    if (selected === UNGROUPED) return ungrouped;
    return travels.filter((t) => t.groupId === selected);
  }, [travels, ungrouped, selected]);

  const now = new Date();
  const dateLabel = `${now.getMonth() + 1} 月 ${now.getDate()} 日 · ${weekdayCN(
    todayISO(now)
  )}`;

  const plannedCount = travels.filter((t) => t.hasActiveItinerary).length;

  function openCreateGroup() {
    setGroupName("");
    setGroupIcon("folder");
    setGroupModal({ mode: "create" });
  }

  function openEditGroup(group: TravelGroupItem) {
    setGroupName(group.name);
    setGroupIcon(group.icon);
    setGroupModal({ mode: "edit", group });
  }

  async function saveGroup() {
    if (!groupName.trim()) return toast.error("请填写分组名称");
    setGroupSaving(true);
    try {
      if (groupModal?.mode === "edit") {
        await api.patch(`/api/groups/${groupModal.group.id}`, {
          name: groupName.trim(),
          icon: groupIcon,
        });
        toast.success("分组已更新");
      } else {
        const created = await api.post<TravelGroupItem>("/api/groups", {
          name: groupName.trim(),
          icon: groupIcon,
        });
        toast.success("分组已创建");
        setSelected(created.id);
      }
      setGroupModal(null);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "保存失败");
    } finally {
      setGroupSaving(false);
    }
  }

  async function removeGroup() {
    if (!confirmDeleteGroup) return;
    try {
      const id = confirmDeleteGroup.id;
      const res = await api.del<{ ungroupedTravels: number }>(`/api/groups/${id}`);
      toast.success(
        res.ungroupedTravels > 0
          ? `分组已删除，${res.ungroupedTravels} 个旅行已移到「未分组」`
          : "分组已删除"
      );
      if (selected === id) setSelected(null);
      setConfirmDeleteGroup(null);
      setGroupModal(null);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "删除失败");
    }
  }

  async function handleDelete() {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await api.del(`/api/travels/${pendingDelete.id}`);
      toast.success("旅行已删除");
      setPendingDelete(null);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "删除失败");
    } finally {
      setDeleting(false);
    }
  }

  async function saveMove() {
    if (!movingTravel) return;
    setMoving(true);
    try {
      await api.patch(`/api/travels/${movingTravel.id}`, {
        groupId: moveTarget === "" ? null : moveTarget,
      });
      toast.success(moveTarget === "" ? "已移到未分组" : "已移动到分组");
      setMovingTravel(null);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "移动失败");
    } finally {
      setMoving(false);
    }
  }

  const selectedGroup = groups.find((g) => g.id === selected) ?? null;
  const heading =
    selected === null
      ? `${greetingOf(now.getHours())}，从哪里出发？`
      : selected === UNGROUPED
        ? "未分组"
        : selectedGroup?.name ?? "全部旅行";

  return (
    <div className="flex min-h-screen">
      <HomeSidebar
        groups={groups}
        travels={travels}
        totalCount={travels.length}
        ungroupedCount={ungrouped.length}
        selectedGroupId={selected}
        onSelect={setSelected}
        onCreateGroup={openCreateGroup}
        onEditGroup={openEditGroup}
        onCreateTravel={() => router.push("/travels/new")}
        onOpenSettings={() => toast.message("当前为本地单人使用，暂不需要账号设置")}
        greeting={greetingOf(now.getHours())}
        dateLabel={dateLabel}
      />

      <div className="min-w-0 flex-1">
        <div className="mx-auto max-w-[1160px] px-8 py-9">
          <PageHeader
            eyebrow={
              <>
                <Plane size={12} />
                本地旅行计划工作台
              </>
            }
            title={heading}
            description={
              selected === null
                ? "把零散的攻略整理成一份可以持续修改、维护和更新的计划。"
                : selected === UNGROUPED
                  ? "这些旅行还没有归入任何分组。"
                  : "这个分组下的旅行计划。"
            }
            actions={
              <Link href="/travels/new">
                <Button variant="primary">
                  <Plus size={15} />
                  新建旅行
                </Button>
              </Link>
            }
          />

          {data === null ? (
            <Spinner label="正在读取旅行…" />
          ) : (
            <>
              <div className="mb-7 grid grid-cols-2 gap-3 lg:grid-cols-4">
                <StatCard
                  label="旅行总数"
                  value={travels.length}
                  unit="个"
                  icon={<Compass size={16} />}
                />
                <StatCard
                  label="已有行程"
                  value={plannedCount}
                  unit="个"
                  tone="ok"
                  icon={<CalendarDays size={16} />}
                />
                <StatCard
                  label="分组"
                  value={groups.length}
                  unit="组"
                  tone="warn"
                  icon={<FolderInput size={16} />}
                />
                <StatCard
                  label="待规划"
                  value={travels.length - plannedCount}
                  unit="个"
                  tone="muted"
                  icon={<Sparkles size={16} />}
                />
              </div>

              {visible.length === 0 ? (
                <Empty
                  icon={<Plane size={20} />}
                  title={selected === null ? "还没有旅行计划" : "这个分组还是空的"}
                  description={
                    selected === null
                      ? "创建第一份旅行，从导入攻略开始。之后你可以随时回来调整日期、补充景点、重新生成行程。"
                      : "把已有旅行移动到该分组，或者直接新建一份。"
                  }
                  action={
                    <Link href="/travels/new">
                      <Button variant="primary">
                        <Plus size={15} />
                        新建旅行
                      </Button>
                    </Link>
                  }
                />
              ) : selected === null ? (
                <div className="space-y-9">
                  {groups.map((g) => {
                    const items = travels.filter((t) => t.groupId === g.id);
                    if (items.length === 0) return null;
                    return (
                      <GroupSection
                        key={g.id}
                        group={g}
                        items={items}
                        onDeleteTravel={setPendingDelete}
                        onMoveTravel={(t) => {
                          setMovingTravel(t);
                          setMoveTarget(t.groupId ?? "");
                        }}
                      />
                    );
                  })}
                  {ungrouped.length > 0 ? (
                    <GroupSection
                      group={{ id: UNGROUPED, name: "未分组", icon: "folder" }}
                      items={ungrouped}
                      onDeleteTravel={setPendingDelete}
                      onMoveTravel={(t) => {
                        setMovingTravel(t);
                        setMoveTarget("");
                      }}
                    />
                  ) : null}
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  {visible.map((t) => (
                    <TravelCard
                      key={t.id}
                      travel={t}
                      groupName={groups.find((g) => g.id === t.groupId)?.name}
                      onDelete={() => setPendingDelete(t)}
                      onMove={() => {
                        setMovingTravel(t);
                        setMoveTarget(t.groupId ?? "");
                      }}
                    />
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* 新建 / 编辑分组 */}
      <Modal
        open={!!groupModal}
        onClose={() => setGroupModal(null)}
        title={groupModal?.mode === "edit" ? "编辑分组" : "新建分组"}
        width={420}
        footer={
          <>
            {groupModal?.mode === "edit" ? (
              <Button
                variant="danger"
                className="mr-auto"
                onClick={() => setConfirmDeleteGroup(groupModal.group)}
              >
                <Trash2 size={13} />
                删除分组
              </Button>
            ) : null}
            <Button onClick={() => setGroupModal(null)}>取消</Button>
            <Button variant="primary" onClick={saveGroup} loading={groupSaving}>
              保存
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="分组名称" required hint="例如：日本、2026 年、家庭出游">
            <Input
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              placeholder="给这个分组起个名字"
              autoFocus
            />
          </Field>
          <Field label="图标">
            <GroupIconPicker value={groupIcon} onChange={setGroupIcon} />
          </Field>
        </div>
      </Modal>

      {/* 移动到分组 */}
      <Modal
        open={!!movingTravel}
        onClose={() => setMovingTravel(null)}
        title={`移动「${movingTravel?.name ?? ""}」`}
        width={420}
        footer={
          <>
            <Button onClick={() => setMovingTravel(null)}>取消</Button>
            <Button variant="primary" onClick={saveMove} loading={moving}>
              确认移动
            </Button>
          </>
        }
      >
        <div className="space-y-1.5">
          <MoveOption
            active={moveTarget === ""}
            label="未分组"
            icon={<GroupIcon name="folder" size={14} />}
            onClick={() => setMoveTarget("")}
          />
          {groups.map((g) => (
            <MoveOption
              key={g.id}
              active={moveTarget === g.id}
              label={g.name}
              icon={<GroupIcon name={g.icon} size={14} />}
              onClick={() => setMoveTarget(g.id)}
            />
          ))}
          {groups.length === 0 ? (
            <p className="px-1 py-2 text-[15px] text-muted">
              还没有分组，先在左侧新建一个。
            </p>
          ) : null}
        </div>
      </Modal>

      <ConfirmDialog
        open={!!confirmDeleteGroup}
        onClose={() => setConfirmDeleteGroup(null)}
        onConfirm={removeGroup}
        danger
        confirmText="删除分组"
        title={`删除分组「${confirmDeleteGroup?.name ?? ""}」？`}
        description="分组里的旅行不会被删除，会统一移动到「未分组」。"
      />

      <ConfirmDialog
        open={!!pendingDelete}
        onClose={() => setPendingDelete(null)}
        onConfirm={handleDelete}
        loading={deleting}
        danger
        confirmText="删除旅行"
        title={`删除「${pendingDelete?.name ?? ""}」？`}
        description="删除后将同时移除该旅行下的资料、资源、行程、交通住宿记录和全部历史版本，且无法恢复。"
      />
    </div>
  );
}

function GroupSection({
  group,
  items,
  onDeleteTravel,
  onMoveTravel,
}: {
  group: { id: string; name: string; icon: string };
  items: HomeTravelItem[];
  onDeleteTravel: (t: HomeTravelItem) => void;
  onMoveTravel: (t: HomeTravelItem) => void;
}) {
  return (
    <section>
      <div className="mb-3 flex items-center gap-2">
        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-accentSoft text-accent">
          <GroupIcon name={group.icon} size={14} />
        </span>
        <h2 className="text-[18px] font-semibold tracking-display text-ink">{group.name}</h2>
        <span className="text-[15px] text-faint">{items.length} 个旅行</span>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {items.map((t) => (
          <TravelCard
            key={t.id}
            travel={t}
            onDelete={() => onDeleteTravel(t)}
            onMove={() => onMoveTravel(t)}
          />
        ))}
      </div>
    </section>
  );
}

function TravelCard({
  travel,
  groupName,
  onDelete,
  onMove,
}: {
  travel: HomeTravelItem;
  groupName?: string;
  onDelete: () => void;
  onMove: () => void;
}) {
  const days = tripDays(travel.startDate, travel.endDate);
  return (
    <Card hoverable className="group relative">
      <Link href={`/travels/${travel.id}`} className="block p-5">
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-[18px] font-semibold leading-6 tracking-display text-ink">
            {travel.name}
          </h3>
          <span className="shrink-0 rounded-lg bg-[#f0f0ec] px-2 py-0.5 text-[14px] text-muted">
            {days} 天
          </span>
        </div>

        {groupName ? <div className="mt-1.5 text-[14px] text-faint">{groupName}</div> : null}

        <div className="mt-3 space-y-1.5 text-[15px] text-muted">
          <div className="flex items-center gap-1.5">
            <MapPin size={13} className="shrink-0 text-faint" />
            <span className="truncate">{travel.destination}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <CalendarDays size={13} className="shrink-0 text-faint" />
            {formatDateCN(travel.startDate)} — {formatDateCN(travel.endDate)}
            <span className="text-faint">· {weekdayCN(travel.startDate)}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <Users size={13} className="shrink-0 text-faint" />
            {travel.travelerCount} 人
          </div>
        </div>

        <div className="mt-4 flex items-center gap-3 border-t border-line pt-3 text-[14px] text-muted">
          <span>{travel.sourceCount} 份资料</span>
          <span className="text-[#dde1da]">|</span>
          <span>{travel.resourceCount} 个资源</span>
          {travel.hasActiveItinerary ? (
            <Badge tone="ok" className="ml-auto">
              已有行程
            </Badge>
          ) : (
            <Badge tone="muted" className="ml-auto">
              未生成行程
            </Badge>
          )}
        </div>
      </Link>

      <div className="absolute right-3 top-3 hidden gap-1 group-hover:flex">
        <button
          onClick={(e) => {
            e.stopPropagation();
            onMove();
          }}
          className="rounded-lg bg-white/90 p-1.5 text-muted shadow-soft transition hover:bg-white hover:text-accent"
          aria-label={`移动 ${travel.name}`}
        >
          <FolderInput size={13} />
        </button>
        <button
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
          className="rounded-lg bg-white/90 p-1.5 text-muted shadow-soft transition hover:bg-dangerSoft hover:text-danger"
          aria-label={`删除 ${travel.name}`}
        >
          <Trash2 size={13} />
        </button>
      </div>
    </Card>
  );
}

function MoveOption({
  active,
  label,
  icon,
  onClick,
}: {
  active: boolean;
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={
        active
          ? "flex w-full items-center gap-2.5 rounded-xl border border-accent bg-accentSoft px-3 py-2 text-left text-[15px] text-accent"
          : "flex w-full items-center gap-2.5 rounded-xl border border-line bg-white px-3 py-2 text-left text-[15px] text-ink transition hover:border-[#c6d2c9]"
      }
    >
      {icon}
      {label}
    </button>
  );
}
