"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Plus, Trash2, Pencil, TrainFront, BedDouble, ArrowRight } from "lucide-react";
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
import { cn } from "@/lib/utils";
import type { BookingItem } from "@/lib/types";

const TRANSPORT_TYPES = ["航班", "高铁", "新干线", "地铁", "巴士", "自驾", "轮渡", "其他"];

const emptyForm = {
  recordType: "transport" as "transport" | "hotel",
  name: "",
  transportType: "航班",
  departureLocation: "",
  arrivalLocation: "",
  departureTime: "",
  arrivalTime: "",
  checkInDate: "",
  checkOutDate: "",
  address: "",
  notes: "",
};

export default function BookingsPage() {
  const params = useParams<{ id: string }>();
  const [tab, setTab] = useState<"transport" | "hotel">("transport");
  const [data, setData] = useState<{ transport: BookingItem[]; hotel: BookingItem[] } | null>(
    null
  );
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<BookingItem | null>(null);
  const [form, setForm] = useState({ ...emptyForm });
  const [saving, setSaving] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<BookingItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  async function load() {
    try {
      const res = await api.get<{ transport: BookingItem[]; hotel: BookingItem[] }>(
        `/api/travels/${params.id}/bookings`
      );
      setData(res);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "加载失败");
      setData({ transport: [], hotel: [] });
    }
  }

  useEffect(() => {
    void load();
  }, [params.id]);

  function openCreate() {
    setEditing(null);
    setForm({ ...emptyForm, recordType: tab });
    setOpen(true);
  }

  function openEdit(b: BookingItem) {
    setEditing(b);
    setForm({
      recordType: b.recordType,
      name: b.name,
      transportType: b.transportType ?? "航班",
      departureLocation: b.departureLocation ?? "",
      arrivalLocation: b.arrivalLocation ?? "",
      departureTime: b.departureTime ?? "",
      arrivalTime: b.arrivalTime ?? "",
      checkInDate: b.checkInDate ?? "",
      checkOutDate: b.checkOutDate ?? "",
      address: b.address ?? "",
      notes: b.notes ?? "",
    });
    setOpen(true);
  }

  async function save() {
    if (!form.name.trim()) return toast.error("请填写名称");
    setSaving(true);
    try {
      const isTransport = form.recordType === "transport";
      const body = {
        recordType: form.recordType,
        name: form.name.trim(),
        transportType: isTransport ? form.transportType : null,
        departureLocation: isTransport ? form.departureLocation || null : null,
        arrivalLocation: isTransport ? form.arrivalLocation || null : null,
        departureTime: isTransport ? form.departureTime || null : null,
        arrivalTime: isTransport ? form.arrivalTime || null : null,
        checkInDate: isTransport ? null : form.checkInDate || null,
        checkOutDate: isTransport ? null : form.checkOutDate || null,
        address: form.address.trim() || null,
        notes: form.notes.trim() || null,
      };
      if (editing) {
        await api.patch(`/api/bookings/${editing.id}`, body);
        toast.success("已更新");
      } else {
        await api.post(`/api/travels/${params.id}/bookings`, body);
        toast.success("已添加");
      }
      setOpen(false);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "保存失败");
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await api.del(`/api/bookings/${pendingDelete.id}`);
      setPendingDelete(null);
      toast.success("已删除");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "删除失败");
    } finally {
      setDeleting(false);
    }
  }

  if (!data) return <Spinner label="正在读取交通住宿…" />;

  const list = tab === "transport" ? data.transport : data.hotel;

  return (
    <div>
      <PageHeader
        eyebrow="预订记录"
        title="交通与住宿"
        description="只做记录和管理，不提供预订服务。已确认的交通住宿会被 AI 规划参考，但不会被覆盖。"
        actions={
          <Button variant="primary" onClick={openCreate}>
            <Plus size={14} />
            新增{tab === "transport" ? "交通" : "住宿"}
          </Button>
        }
      />

      <div className="mb-6 flex gap-1 rounded-full border border-line glass p-1 sm:w-[320px]">
        <button
          onClick={() => setTab("transport")}
          className={cn(
            "flex flex-1 items-center justify-center gap-2 rounded-full px-3 py-2 text-small",
            tab === "transport" ? "bg-surface font-semibold text-ink shadow-soft" : "text-muted"
          )}
        >
          <TrainFront size={13} />
          交通 {data.transport.length}
        </button>
        <button
          onClick={() => setTab("hotel")}
          className={cn(
            "flex flex-1 items-center justify-center gap-2 rounded-full px-3 py-2 text-small",
            tab === "hotel" ? "bg-surface font-semibold text-ink shadow-soft" : "text-muted"
          )}
        >
          <BedDouble size={13} />
          住宿 {data.hotel.length}
        </button>
      </div>

      {list.length === 0 ? (
        <Empty
          title={tab === "transport" ? "还没有记录交通" : "还没有记录住宿"}
          description={
            tab === "transport"
              ? "记录航班、车次后，每日行程会展示当天的交通安排，AI 规划时也会避开冲突。"
              : "记录酒店入住退房日期后，行程完整度会把这些天算作已安排住宿。"
          }
          action={
            <Button onClick={openCreate}>
              <Plus size={14} />
              新增记录
            </Button>
          }
        />
      ) : (
        <div className="space-y-2">
          {list.map((b) =>
            b.recordType === "transport" ? (
              <Card key={b.id} className="flex items-center gap-3 p-4">
                <div className="rounded-sm bg-okSoft p-2 text-ok">
                  <TrainFront size={15} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-body font-medium">{b.name}</span>
                    {b.transportType ? <Badge tone="muted">{b.transportType}</Badge> : null}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-small text-muted">
                    <span>{b.departureLocation ?? "—"}</span>
                    <ArrowRight size={10} />
                    <span>{b.arrivalLocation ?? "—"}</span>
                    {b.departureTime ? (
                      <span className="text-faint">
                        · {b.departureTime}
                        {b.arrivalTime ? ` → ${b.arrivalTime}` : ""}
                      </span>
                    ) : null}
                  </div>
                  {b.notes ? <div className="mt-1 text-small text-faint">{b.notes}</div> : null}
                </div>
                <div className="flex gap-1">
                  <Button size="sm" variant="ghost" onClick={() => openEdit(b)}>
                    <Pencil size={12} />
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setPendingDelete(b)}>
                    <Trash2 size={12} />
                  </Button>
                </div>
              </Card>
            ) : (
              <Card key={b.id} className="flex items-center gap-3 p-4">
                <div className="rounded-sm bg-surfaceAlt p-2 text-muted">
                  <BedDouble size={15} />
                </div>
                <div className="min-w-0 flex-1">
                  <span className="text-body font-medium">{b.name}</span>
                  <div className="mt-1 text-small text-muted">
                    {b.checkInDate ?? "—"} 入住 · {b.checkOutDate ?? "—"} 退房
                    {b.address ? ` · ${b.address}` : ""}
                  </div>
                  {b.notes ? <div className="mt-1 text-small text-faint">{b.notes}</div> : null}
                </div>
                <div className="flex gap-1">
                  <Button size="sm" variant="ghost" onClick={() => openEdit(b)}>
                    <Pencil size={12} />
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setPendingDelete(b)}>
                    <Trash2 size={12} />
                  </Button>
                </div>
              </Card>
            )
          )}
        </div>
      )}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? "编辑记录" : "新增记录"}
        width={520}
        footer={
          <>
            <Button onClick={() => setOpen(false)}>取消</Button>
            <Button variant="primary" onClick={save} loading={saving}>
              保存
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label="记录类型">
            <Select
              value={form.recordType}
              onChange={(e) =>
                setForm({ ...form, recordType: e.target.value as "transport" | "hotel" })
              }
            >
              <option value="transport">交通</option>
              <option value="hotel">住宿</option>
            </Select>
          </Field>

          <Field label={form.recordType === "transport" ? "航班号 / 车次" : "酒店名称"} required>
            <Input
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder={form.recordType === "transport" ? "例如：MU515" : "例如：京都格兰酒店"}
            />
          </Field>

          {form.recordType === "transport" ? (
            <>
              <Field label="交通方式">
                <Select
                  value={form.transportType}
                  onChange={(e) => setForm({ ...form, transportType: e.target.value })}
                >
                  {TRANSPORT_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </Select>
              </Field>
              <div className="grid grid-cols-2 gap-2">
                <Field label="出发地">
                  <Input
                    value={form.departureLocation}
                    onChange={(e) => setForm({ ...form, departureLocation: e.target.value })}
                  />
                </Field>
                <Field label="到达地">
                  <Input
                    value={form.arrivalLocation}
                    onChange={(e) => setForm({ ...form, arrivalLocation: e.target.value })}
                  />
                </Field>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Field label="出发时间" hint="格式：2026-04-01 08:30">
                  <Input
                    value={form.departureTime}
                    onChange={(e) => setForm({ ...form, departureTime: e.target.value })}
                    placeholder="2026-04-01 08:30"
                  />
                </Field>
                <Field label="到达时间">
                  <Input
                    value={form.arrivalTime}
                    onChange={(e) => setForm({ ...form, arrivalTime: e.target.value })}
                    placeholder="2026-04-01 12:10"
                  />
                </Field>
              </div>
            </>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2">
                <Field label="入住日期">
                  <Input
                    type="date"
                    value={form.checkInDate}
                    onChange={(e) => setForm({ ...form, checkInDate: e.target.value })}
                  />
                </Field>
                <Field label="退房日期">
                  <Input
                    type="date"
                    value={form.checkOutDate}
                    onChange={(e) => setForm({ ...form, checkOutDate: e.target.value })}
                  />
                </Field>
              </div>
              <Field label="酒店地址">
                <Input
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                />
              </Field>
            </>
          )}

          <Field label="备注">
            <Textarea
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="min-h-[64px]"
              placeholder="订单号、楼层偏好、接送信息等"
            />
          </Field>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!pendingDelete}
        onClose={() => setPendingDelete(null)}
        onConfirm={remove}
        loading={deleting}
        danger
        confirmText="删除记录"
        title="删除这条记录？"
        description="删除后行程时间轴将不再显示这条交通/住宿信息。"
      />
    </div>
  );
}
