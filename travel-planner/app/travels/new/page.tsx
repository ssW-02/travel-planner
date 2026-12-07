"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/client";
import { TravelForm, type TravelFormValues } from "@/components/travel-form";
import { Card, PageHeader } from "@/components/ui";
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
        href="/trips"
        className="mb-6 inline-flex items-center gap-1 text-small text-muted transition-colors hover:text-ink"
      >
        <ArrowLeft size={13} />
        返回我的旅行
      </Link>
      <PageHeader
        eyebrow="新建"
        title="创建旅行"
        description="必填项只有名称、目的地、日期和人数。偏好可以稍后再补。"
        className="mt-2"
      />
      <Card className="p-6">
        <TravelForm submitLabel="创建并进入工作空间" onSubmit={handleSubmit} />
      </Card>
    </main>
  );
}
