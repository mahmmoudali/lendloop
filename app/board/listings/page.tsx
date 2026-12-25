import type { Metadata } from "next";
import { ListingsView } from "@/components/listings-view";

export const metadata: Metadata = { title: "My listings" };

export default function Page() {
  return <ListingsView />;
}
