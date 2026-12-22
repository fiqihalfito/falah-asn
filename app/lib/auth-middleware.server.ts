import { data, redirect, type MiddlewareFunction } from "react-router";
import { userContext } from "~/context.server";
import { getUserFromRequest } from "./session.server";

export const optionalAuthMiddleware: MiddlewareFunction<Response> = async (
  { request, context },
  next,
) => {
  const user = await getUserFromRequest(request);
  context.set(userContext, user);
  return next();
};

export const requireAuthMiddleware: MiddlewareFunction<Response> = async (
  { request, context },
  next,
) => {
  const user = await getUserFromRequest(request);
  if (!user) {
    const url = new URL(request.url);
    const nextPath = `${url.pathname}${url.search}`;
    throw redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  }
  context.set(userContext, user);
  return next();
};

export const requireAdminMiddleware: MiddlewareFunction<Response> = async (
  { request, context },
  next,
) => {
  const user = await getUserFromRequest(request);
  if (!user) {
    const url = new URL(request.url);
    const nextPath = `${url.pathname}${url.search}`;
    throw redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  }
  if (user.role !== "admin") {
    throw data("Akses ditolak. Halaman ini khusus untuk administrator.", {
      status: 403,
    });
  }
  context.set(userContext, user);
  return next();
};
