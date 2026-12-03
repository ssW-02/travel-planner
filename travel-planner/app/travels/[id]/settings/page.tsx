"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/client";
import { Card, Modal, Button, PageHeader, Spinner } from "@/components/ui";
import { TravelForm, type TravelFormValues } from "@/components/travel-form";
import type { TravelItem } from "@/lib/types";

type UpdateResponse = {
  travel: TravelItem;
  impact: {
    changedFields: string[];
    hasActiveItinerary: boolean;
    shouldWarn: boolean;
    message: string | null;
  };
  dateRangeChanged: boolean;
};

const FIELD_LABEL: Record<string, string> = {
  startDate: "开始日期",
  endDate: "结束日期",
  destination: "目的地",
  travelerCount: "出行人数",
  preferences: "旅行偏好",
  travelPace: "行程节奏",
};

export default function SettingsPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [travel, setTravel] = useState<TravelItem | null>(null);
  const [impact, setImpact] = useState<UpdateResponse["impact"] | null>(null);

  useEffect(() => {
    api
      .get<TravelItem>(`/api/travels/${params.id}`)
      .then(setTravel)
      .catch((e) => toast.error(e instanceof Error ? e.message : "加载失败"));
  }, [params.id]);

  async function handleSubmit(values: TravelFormValues) {
    const res = await api.patch<UpdateResponse>(`/api/travels/${params.id}`, values);
    setTravel(res.travel);
    if (res.impact.shouldWarn) {
      setImpact(res.impact);
    } else {
      toast.success("基础信息已保存");
    }
  }

  if (!travel) return <Spinner label="正在读取基础信息…" />;

  return (
    <div>
      <PageHeader
        eyebrow="设置"
        title="基础信息"
        description="随时可以修改。修改日期、目的地、人数或偏好时，系统不会自动改动已有行程。"
      />

      <Card className="p-6">
        <TravelForm
          initial={{
            name: travel.name,
            destination: travel.destination,
            startDate: travel.startDate,
            endDate: travel.endDate,
            travelerCount: travel.travelerCount,
            budget: travel.budget,
            budgetType: (travel.budgetType as "total" | "per_person" | null) ?? "total",
            preferences: travel.preferences,
            travelPace: (travel.travelPace as TravelFormValues["travelPace"]) ?? null,
            specialRequirements: travel.specialRequirements,
          }}
          submitLabel="保存修改"
          onSubmit={handleSubmit}
        />
      </Card>

      <Modal
        open={!!impact}
        onClose={() => setImpact(null)}
        title="本次修改可能影响当前行程"
        width={460}
        footer={
          <>
            <Button
              onClick={() => {
                setImpact(null);
                toast.success("基础信息已保存，行程保持不变");
              }}
            >
              只保存，不动行程
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                setImpact(null);
                router.push(`/travels/${params.id}/plan?from=settings`);
              }}
            >
              去生成调整建议
            </Button>
          </>
        }
      >
        <div className="flex gap-2 rounded-sm border border-warn/30 bg-warnSoft px-3 py-2 text-small text-warn">
          <AlertTriangle size={14} className="mt-1 shrink-0" />
          <div>
            本次修改了
            {impact?.changedFields.map((f) => FIELD_LABEL[f] ?? f).join("、")}。
            已有行程不会被自动覆盖，你可以选择重新生成调整建议，再逐条确认要应用的变化。
          </div>
        </div>
      </Modal>
    </div>
  );
}
