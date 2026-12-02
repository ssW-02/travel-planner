import type { AiClient, ChatRequest } from "@/lib/ai/client";

export class FakeClient implements AiClient {
  calls: ChatRequest[] = [];
  constructor(private responses: Array<string | Error>) {}

  async chat(req: ChatRequest): Promise<string> {
    this.calls.push(req);
    const next = this.responses.shift();
    if (next === undefined) throw new Error("no more fake responses");
    if (next instanceof Error) throw next;
    return next;
  }
}

type ActOver = {
  existing_activity_id?: string | null;
  resource_id?: string | null;
  title: string;
  category?: string;
  start_time?: string | null;
  end_time?: string | null;
  duration_min?: number | null;
  address?: string | null;
  notes?: string | null;
  transport_suggestion?: string | null;
  reason?: string | null;
  status?: string;
};

export function act(over: ActOver) {
  return {
    existing_activity_id: null,
    resource_id: null,
    category: "attraction",
    start_time: "09:00",
    end_time: "10:30",
    duration_min: 90,
    address: null,
    transport_suggestion: null,
    reason: "顺路",
    status: "pending",
    ...over,
  };
}

export function day(date: string, activities: ReturnType<typeof act>[]) {
  return { date, theme: null, activities };
}

export function planPayload(
  days: ReturnType<typeof day>[],
  opts: { name?: string; questions?: string[]; extraProposal?: boolean } = {}
) {
  const proposal = {
    name: opts.name ?? "方案A",
    description: "按片区安排",
    days,
    pending_questions: opts.questions ?? [],
    not_scheduled: [],
  };
  const proposals = opts.extraProposal ? [proposal, { ...proposal, name: "方案B" }] : [proposal];
  return JSON.stringify({ proposals });
}
