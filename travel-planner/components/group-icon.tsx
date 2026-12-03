"use client";

import {
  Folder,
  Plane,
  Mountain,
  Building2,
  Heart,
  Users,
  Briefcase,
  Palmtree,
  type LucideIcon,
} from "lucide-react";
import { GROUP_ICONS } from "@/lib/constants";
import { cn } from "@/lib/utils";

const MAP: Record<string, LucideIcon> = {
  folder: Folder,
  plane: Plane,
  mountain: Mountain,
  building: Building2,
  heart: Heart,
  users: Users,
  briefcase: Briefcase,
  palmtree: Palmtree,
};

export function groupIcon(key: string | null | undefined): LucideIcon {
  return MAP[key ?? "folder"] ?? Folder;
}

export function GroupIcon({
  name,
  size = 14,
  className,
}: {
  name: string | null | undefined;
  size?: number;
  className?: string;
}) {
  const Icon = groupIcon(name);
  return <Icon size={size} className={className} />;
}

/** 图标选择器：横向可选，选中态用强调色边框 */
export function GroupIconPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {GROUP_ICONS.map((opt) => {
        const Icon = groupIcon(opt.value);
        const active = value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            title={opt.label}
            aria-label={opt.label}
            aria-pressed={active}
            onClick={() => onChange(opt.value)}
            className={cn(
              "flex h-9 w-9 items-center justify-center rounded-xl border transition",
              active
                ? "border-accent bg-accentSoft text-accent"
                : "border-lineStrong bg-white text-muted hover:border-[#c6d2c9] hover:text-ink"
            )}
          >
            <Icon size={16} />
          </button>
        );
      })}
    </div>
  );
}
