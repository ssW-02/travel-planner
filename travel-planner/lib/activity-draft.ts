/**
 * 每日行程「新增/编辑项目」的表单状态与资源联动。
 *
 * 从资源库选一个景点后，最合理的默认是把名称、类型、地址一起带出来；
 * 但用户如果已经手写了名称，就不能粗暴覆盖。这里把规则收敛成纯函数，
 * 页面只负责调用，测试也能直接覆盖各种组合。
 */

export type ActivityDraft = {
  title: string;
  category: string;
  travelDate: string;
  startTime: string;
  endTime: string;
  address: string;
  notes: string;
  status: string;
  resourceId: string;
};

export type ResourceLite = {
  id: string;
  name: string;
  category: string;
  address?: string | null;
};

export const emptyActivityDraft: ActivityDraft = {
  title: "",
  category: "attraction",
  travelDate: "",
  startTime: "",
  endTime: "",
  address: "",
  notes: "",
  status: "pending",
  resourceId: "",
};

/**
 * 关联资源：带出名称/类型/地址。
 * - 名称为空 → 用资源名
 * - 名称仍是「上一个关联资源」的名字 → 换成新资源名（说明用户没自己改过）
 * - 用户手动改过名称 → 保留用户输入
 * - 类型与地址始终跟随资源（类型是分类，不是用户表达）
 */
export function linkResource(
  draft: ActivityDraft,
  resource: ResourceLite | null,
  previous?: ResourceLite | null
): ActivityDraft {
  if (!resource) {
    return { ...draft, resourceId: "" };
  }

  const title = draft.title.trim();
  const wasAutoFilled = title === "" || (previous ? title === previous.name.trim() : false);

  return {
    ...draft,
    resourceId: resource.id,
    title: wasAutoFilled ? resource.name : draft.title,
    category: resource.category,
    address: draft.address.trim() ? draft.address : resource.address ?? "",
  };
}
