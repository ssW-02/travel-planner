export type TravelItem = {
  id: string;
  name: string;
  destination: string;
  startDate: string;
  endDate: string;
  travelerCount: number;
  budget: number | null;
  budgetType: string | null;
  preferences: string[];
  travelPace: string | null;
  specialRequirements: string | null;
  groupId?: string | null;
  /** 用户自选的封面；为空时按目的地自动匹配 */
  coverUrl?: string | null;
  createdAt: string;
  updatedAt: string;
  days: number;
  sourceCount?: number;
  resourceCount?: number;
  hasActiveItinerary?: boolean;
};

export type TravelGroupItem = {
  id: string;
  name: string;
  icon: string;
  sortOrder: number;
  travelCount: number;
  createdAt: string;
  updatedAt: string;
};

export type HomeTravelItem = {
  id: string;
  name: string;
  destination: string;
  startDate: string;
  endDate: string;
  travelerCount: number;
  groupId: string | null;
  coverUrl?: string | null;
  sourceCount: number;
  resourceCount: number;
  hasActiveItinerary: boolean;
  updatedAt: string;
};

export type HomeData = {
  groups: TravelGroupItem[];
  travels: HomeTravelItem[];
};

/** 落地页搜索结果里的一行：够渲染卡片，不带整份旅行数据 */
export type TravelSearchHit = {
  id: string;
  name: string;
  destination: string;
  startDate: string;
  endDate: string;
  travelerCount: number;
  coverUrl: string | null;
  hasActiveItinerary: boolean;
};

export type TravelSearchResult = {
  travels: TravelSearchHit[];
  total: number;
  query: { destination: string; date: string | null; travelers: number | null };
};

export type SourceItem = {
  id: string;
  travelId: string;
  sourceType: "image" | "text" | "url";
  title: string;
  originalUrl: string | null;
  filePath: string | null;
  rawText: string | null;
  status: "pending" | "extracting" | "reviewing" | "done" | "failed";
  errorMessage: string | null;
  createdAt: string;
  resourceCount: number;
};

export type ExtractedItem = {
  name: string;
  category: string;
  address: string | null;
  description: string | null;
  recommendationReason: string | null;
  estimatedDuration: number | null;
  quote: string | null;
  confidence: number | null;
};

export type ResourceItem = {
  id: string;
  name: string;
  category: string;
  address: string | null;
  description: string | null;
  recommendationReason: string | null;
  estimatedDuration: number | null;
  userStatus: "want" | "scheduled" | "skipped";
  createdAt: string;
  sourceLinks: Array<{ sourceId: string; quote: string | null; title: string; sourceType: string }>;
  activityCount: number;
};

export type ActivityItem = {
  id: string;
  resourceId: string | null;
  title: string;
  category: string;
  travelDate: string;
  startTime: string | null;
  endTime: string | null;
  duration: number | null;
  address: string | null;
  notes: string | null;
  status: "pending" | "confirmed" | "done";
  isLocked: boolean;
  sortOrder: number;
  reason: string | null;
  transportSuggestion: string | null;
};

export type DayWarningItem = {
  kind: string;
  severity: "info" | "warn";
  date?: string;
  message: string;
};

export type ItineraryView = {
  itinerary: {
    id: string;
    travelId: string;
    name: string;
    description: string | null;
    status: string;
    planNotes: string[];
  };
  travel: {
    id: string;
    name: string;
    destination: string;
    startDate: string;
    endDate: string;
  };
  dates: string[];
  days: Array<{ date: string; activities: ActivityItem[] }>;
  warnings: DayWarningItem[];
};

export type BookingItem = {
  id: string;
  recordType: "transport" | "hotel";
  name: string;
  transportType: string | null;
  departureLocation: string | null;
  arrivalLocation: string | null;
  departureTime: string | null;
  arrivalTime: string | null;
  checkInDate: string | null;
  checkOutDate: string | null;
  address: string | null;
  notes: string | null;
};

export type DiffEntryItem = {
  changeId: string;
  type: "added" | "removed" | "time_changed" | "content_changed" | "unchanged";
  date: string;
  before: ActivityItem | null;
  after: {
    title: string;
    category: string;
    start_time: string | null;
    end_time: string | null;
    duration_min: number | null;
    address: string | null;
    reason: string | null;
    transport_suggestion: string | null;
  } | null;
  locked: boolean;
  blocked: boolean;
  blockedReason: string | null;
  changedFields: string[];
};

export type ProposalItem = {
  name: string;
  description: string | null;
  days: Array<{ date: string; theme: string | null; activities: unknown[] }>;
  pending_questions: string[];
  not_scheduled: Array<{ resource_id: string | null; title: string; reason: string }>;
};

export type DiffPreview = {
  taskId: string;
  proposalIndex: number;
  proposal: ProposalItem;
  diff: {
    entries: DiffEntryItem[];
    summary: Record<string, number>;
    blockedCount: number;
    hasChanges: boolean;
    byDate: Array<{ date: string; entries: DiffEntryItem[] }>;
  };
  defaultAccepted: string[];
  hasActiveItinerary: boolean;
  itineraryId: string | null;
};

export type VersionItem = {
  id: string;
  versionNumber: number;
  changeDescription: string;
  changeType: string;
  createdAt: string;
  itineraryId: string | null;
  activityCount: number;
  travelRange: string | null;
  readable: boolean;
};

export type OverviewData = {
  travel: TravelItem;
  stats: {
    sourceCount: number;
    resourceCount: number;
    wantCount: number;
    scheduledCount: number;
    completedDays: number;
    totalDays: number;
    unscheduledWants: number;
  };
  planning: {
    percent: number;
    stages: Array<{ key: string; label: string; done: boolean }>;
    currentLabel: string;
  };
  completeness: {
    overall: number;
    days: Array<{
      date: string;
      hasActivities: boolean;
      pendingCount: number;
      hasLodging: boolean;
      score: number;
    }>;
    totalDays: number;
    emptyDays: string[];
    pendingCount: number;
  };
  hasActiveItinerary: boolean;
  activeItineraryId: string | null;
};

/** 行程共享：成员列表里的一行 */
export type ShareMemberView = {
  id: string;
  userId: string;
  username: string;
  displayName: string | null;
  role: string;
  status: string;
  createdAt: string;
};

/** GET /api/travels/:id/shares 的返回 */
export type ShareInfo = {
  myRole: "owner" | "editor";
  owner: { id: string; username: string; displayName: string | null } | null;
  members: ShareMemberView[];
  /** 当前用户自己的成员记录（协作者退出时用），owner 为 null */
  myShareId: string | null;
};

/** 待接受的邀请（GET /api/shares/invitations 的一行） */
export type ShareInvitation = {
  id: string;
  travel: {
    id: string;
    name: string;
    destination: string;
    startDate: string;
    endDate: string;
  };
  role: string;
  inviter: { id: string; username: string; displayName: string | null } | null;
  createdAt: string;
};
