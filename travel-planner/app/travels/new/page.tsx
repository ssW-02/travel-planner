"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/client";
import { TravelForm, type TravelFormValues } from "@/components/travel-form";
import { Card } from "@/components/ui";
import type { TravelItem } from "@/lib/types";

export default function NewTravelPage() {
  const router = useRouter();

  async function handleSubmit(values: TravelFormValues) {
    const created = await api.post<TravelItem>("/api/travels", values);
    toast.success("旅行已创建");
    router.push(`/travels/${created.id}`);
  }

  return (
    <main className="mx-auto max-w-[760px] px-6 py-10">
      <Link
        href="/"
        className="mb-6 inline-flex items-center gap-1 text-[12px] text-muted hover:text-ink"
      >
        <ArrowLeft size={13} />
        返回我的旅行
      </Link>
      <h1 className="text-[22px] font-medium tracking-tight">创建旅行</h1>
      <p className="mt-1.5 mb-6 text-[13px] text-muted">
        必填项只有名称、目的地、日期和人数。偏好可以稍后再补。
      </p>
      <Card className="p-6">
        <TravelForm submitLabel="创建并进入工作空间" onSubmit={handleSubmit} />
      </Card>
    </main>
  );
}
