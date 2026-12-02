import createClient from "openapi-fetch";
import type { paths } from "./schema";

export const api = createClient<paths>({
  baseUrl: import.meta.env.VITE_API_URL,
});

api.use({
  onRequest({ request }) {
    const token = localStorage.getItem("access_token");

    if (token) {
      request.headers.set("Authorization", `Bearer ${token}`);
    }
    return request;
  },
  onResponse({ request, response }) {
    if (response.status === 401 && !request.url.endsWith("/auth/login")) {
      localStorage.removeItem("access_token");
      window.dispatchEvent(new Event("auth:expired"));
    }
    return response;
  },
});
