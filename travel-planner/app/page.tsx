"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FolderInput, MapPin, Plane, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/client";
import { formatDateCN, tripDays, weekdayCN } from "@/lib/utils";
import { summarizeTravels, filterTravelsForGroup } from "@/lib/home-summary";
import { HERO_COVER, coverFor, heroCoverFor } from "@/lib/cover";
import { HomeSidebar, UNGROUPED_ID } from "@/components/home-sidebar";
import { HomeSummaryCards } from "@/components/home-summary-cards";
import { GroupIcon, GroupIconPicker } from "@/components/group-icon";
import {
  Badge,
  Button,
  ConfirmDialog,
  Empty,
  Field,
  Input,
  Modal,
  Spinner,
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

  const visible = useMemo(
    () => filterTravelsForGroup(travels, selected),
    [travels, selected]
  );

  const now = new Date();
  const dateLabel = `${now.getMonth() + 1} 月 ${now.getDate()} 日 · ${weekdayCN(
    todayISO(now)
  )}`;

  // 汇总跟着当前视角走：看全部就是全局，看分组就是这一组
  const summary = summarizeTravels(visible);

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
  // 全部旅行：问候语里混一个衬线斜体点缀词；分组视角：直接用分组名
  const heroTitle =
    selected === null ? (
      <>
        {greetingOf(now.getHours())}，<span className="accent-serif">去哪里出发</span>？
      </>
    ) : selected === UNGROUPED ? (
      "未分组"
    ) : (
      (selectedGroup?.name ?? "全部旅行")
    );
  const heroDescription =
    selected === null
      ? "把零散的攻略整理成一份可以持续修改、维护和更新的计划。"
      : selected === UNGROUPED
        ? "这些旅行还没有归入任何分组。"
        : "这个分组下的旅行计划。";
  // Hero 大图跟着视角走：看分组时用组里第一份旅行的目的地封面
  const heroCover =
    selected === null ? HERO_COVER : heroCoverFor(visible.map((t) => t.destination));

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
        <div className="mx-auto max-w-wide px-6 py-8 lg:px-10 lg:py-10">
          {/* Hero：全幅目的地摄影，文字压在左侧玻璃面板上，主按钮悬浮右上角 */}
          <section className="fade-up relative h-[320px] overflow-hidden rounded-2xl bg-paperDeep lg:h-[360px]">
            <img
              src={heroCover}
              alt=""
              className="absolute inset-0 h-full w-full object-cover"
            />
            <div className="glass absolute left-6 top-1/2 w-[600px] max-w-[calc(100%-48px)] -translate-y-1/2 rounded-lg border border-white/60 p-8 shadow-soft">
              <div className="flex items-center gap-2 text-meta font-semibold uppercase tracking-eyebrow text-accent">
                <Plane size={12} />
                本地旅行计划工作台
              </div>
              <h1 className="mt-3 text-hero text-ink">{heroTitle}</h1>
              <p className="mt-3 max-w-[400px] text-body leading-5 text-ink/70">
                {heroDescription}
              </p>
            </div>
            <Link href="/travels/new" className="absolute right-6 top-6">
              <Button variant="primary" size="lg">
                <Plus size={15} />
                新建旅行
              </Button>
            </Link>
          </section>

          {data === null ? (
            <Spinner label="正在读取旅行…" />
          ) : (
            <>
              <HomeSummaryCards
                summary={summary}
                groupCount={groups.length}
                showGroupCard={selected === null}
              />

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
                      <Button>
                        <Plus size={15} />
                        新建旅行
                      </Button>
                    </Link>
                  }
                />
              ) : selected === null ? (
                <div className="space-y-10">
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
                <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                  {visible.map((t) => (
                    <TravelCard
                      key={t.id}
                      travel={t}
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
        <div className="space-y-2">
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
            <p className="px-1 py-2 text-body text-ink/60">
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
  const summary = summarizeTravels(items);
  return (
    <section>
      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1">
        {/* 分组用鼠尾草绿圆形徽章起头，图标为白色线性 */}
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-sage text-white">
          <GroupIcon name={group.icon} size={14} />
        </span>
        <h2 className="text-title text-ink">{group.name}</h2>
        {/* 每组自己的汇总：只有这一组的数，且不含「分组」项 */}
        <span className="text-meta text-ink/60">
          {summary.total} 个旅行 <span className="px-1 text-lineStrong">/</span>
          <span className="text-accent">{summary.planned} 个已有行程</span>
          <span className="px-1 text-lineStrong">/</span>
          {summary.pending} 个待规划
        </span>
      </div>
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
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

/**
 * 旅行卡：三层结构。
 * 底层是目的地照片（圆角 24，铺满），中层是锚在下半部的磨砂玻璃信息面板（圆角 16），
 * 顶层是状态标签。信息固定三行：标题 / 地点·日期 / 人数·资料·资源 + 状态。
 */
function TravelCard({
  travel,
  onDelete,
  onMove,
}: {
  travel: HomeTravelItem;
  onDelete: () => void;
  onMove: () => void;
}) {
  const days = tripDays(travel.startDate, travel.endDate);
  return (
    <article className="trip-card group relative aspect-[4/3] overflow-hidden rounded-2xl bg-paperDeep shadow-soft">
      <img
        src={coverFor(travel.destination)}
        alt=""
        loading="lazy"
        className="trip-card__img absolute inset-0 h-full w-full object-cover"
      />

      {/* 右上角：天数胶囊；悬停或键盘聚焦时让位给移动、删除 */}
      <span className="glass absolute right-4 top-4 flex h-8 items-center rounded-full border border-white/60 px-3 text-meta font-medium text-ink transition-opacity duration-200 group-focus-within:opacity-0 group-hover:opacity-0">
        {days} 天
      </span>
      <div className="absolute right-4 top-4 hidden gap-1 group-focus-within:flex group-hover:flex">
        <button
          onClick={(e) => {
            e.stopPropagation();
            onMove();
          }}
          className="glass flex h-8 w-8 items-center justify-center rounded-full border border-white/60 text-ink/80 transition-colors hover:text-accent"
          aria-label={`移动 ${travel.name}`}
        >
          <FolderInput size={14} />
        </button>
        <button
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
          className="glass flex h-8 w-8 items-center justify-center rounded-full border border-white/60 text-ink/80 transition-colors hover:text-danger"
          aria-label={`删除 ${travel.name}`}
        >
          <Trash2 size={14} />
        </button>
      </div>

      <Link href={`/travels/${travel.id}`} className="absolute inset-x-4 bottom-4 block rounded-lg">
        <div className="trip-card__panel glass rounded-lg border border-white/60 p-4 shadow-soft">
          <h3 className="truncate text-heading text-ink">{travel.name}</h3>
          <div className="mt-1 flex items-center gap-1 text-small text-ink/70">
            <MapPin size={12} className="shrink-0" />
            <span className="truncate">{travel.destination}</span>
            <span className="shrink-0 text-lineStrong">·</span>
            <span className="shrink-0">{formatDateCN(travel.startDate)}起</span>
          </div>
          <div className="mt-3 flex items-center justify-between gap-2">
            <span className="truncate text-meta text-ink/60">
              {travel.travelerCount} 人
              <span className="px-1 text-lineStrong">/</span>
              {travel.sourceCount} 份资料
              <span className="px-1 text-lineStrong">/</span>
              {travel.resourceCount} 个资源
            </span>
            {travel.hasActiveItinerary ? (
              <Badge tone="ok">已有行程</Badge>
            ) : (
              <Badge tone="muted">待规划</Badge>
            )}
          </div>
        </div>
      </Link>
    </article>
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
          ? "flex w-full items-center gap-2 rounded-full border border-accent bg-accentSoft px-4 py-2 text-left text-body font-medium text-accent"
          : "flex w-full items-center gap-2 rounded-full border border-line bg-transparent px-4 py-2 text-left text-body text-ink transition hover:border-ink/40"
      }
    >
      {icon}
      {label}
    </button>
  );
}
