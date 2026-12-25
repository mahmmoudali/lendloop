import type { Metadata } from "next";
import { BrowseView } from "@/components/browse-view";

export const metadata: Metadata = { title: "All tools" };

export default function Page() {
  return <BrowseView />;
}
