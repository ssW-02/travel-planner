export class AppError extends Error {
  code: string;
  status: number;

  constructor(code: string, message: string, status = 400) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.status = status;
  }
}

export const Errors = {
  notFound: (what = "数据") => new AppError("NOT_FOUND", `${what}不存在或已被删除`, 404),
  invalid: (msg: string) => new AppError("INVALID_INPUT", msg, 400),
  conflict: (msg: string) => new AppError("CONFLICT", msg, 409),
  unauthorized: (msg = "请先登录后再操作") => new AppError("UNAUTHORIZED", msg, 401),
  forbidden: (msg = "没有权限操作这份数据") => new AppError("FORBIDDEN", msg, 403),
  ai: (msg: string) => new AppError("AI_FAILED", msg, 502),
  unavailable: (msg: string) => new AppError("UNAVAILABLE", msg, 503),
};

export function errorResponse(e: unknown): { status: number; body: unknown } {
  if (e instanceof AppError) {
    return { status: e.status, body: { ok: false, error: { code: e.code, message: e.message } } };
  }
  const message = e instanceof Error ? e.message : "未知错误";
  return { status: 500, body: { ok: false, error: { code: "INTERNAL", message } } };
}
