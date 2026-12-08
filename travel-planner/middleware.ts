import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/**
 * 入口守卫：只做「有没有会话 Cookie」的浅层判断。
 *
 * 这里跑在 Edge，连不上数据库，所以真正的校验（签名、过期、归属）
 * 一律在接口里由 `requireUser()` / `route(req, fn)` 完成。
 * 这一层的价值是：未登录的浏览器直接看到登录页，而不是先加载一堆 401。
 */
const PUBLIC_PATHS = ["/login", "/register", "/api/auth/"];

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(p))) {
    return NextResponse.next();
  }

  const hasSession = req.cookies.has("tp_session");
  if (hasSession) return NextResponse.next();

  if (pathname.startsWith("/api/")) {
    return NextResponse.json(
      { ok: false, error: { code: "UNAUTHORIZED", message: "请先登录后再操作" } },
      { status: 401 }
    );
  }

  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = "";
  if (pathname !== "/") url.searchParams.set("next", pathname + req.nextUrl.search);
  return NextResponse.redirect(url);
}

export const config = {
  // 静态资源、图标、封面图不经过守卫
  matcher: ["/((?!_next/static|_next/image|favicon.ico|covers/|.*\\.(?:svg|png|jpg|jpeg|webp|ico)$).*)"],
};
