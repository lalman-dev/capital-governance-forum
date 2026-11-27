import type { MetadataRoute } from "next";
import { getServerEnv } from "@/lib/env";

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = getServerEnv().NEXT_PUBLIC_SITE_URL.replace(/\/$/, "");
  const routes = ["", "/privacy", "/terms"];

  return routes.map((route) => ({
    url: `${baseUrl}${route}`,
    changeFrequency: "weekly",
    priority: route === "" ? 1 : 0.5,
  }));
}
