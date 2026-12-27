import type { Metadata } from "next";
import { RequestsView } from "@/components/loan-views";

export const metadata: Metadata = { title: "Borrow Requests" };

export default function Page() {
  return <RequestsView />;
}
