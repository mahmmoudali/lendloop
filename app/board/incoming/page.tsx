import type { Metadata } from "next";
import { IncomingView } from "@/components/loan-views";

export const metadata: Metadata = { title: "Lend Requests" };

export default function Page() {
  return <IncomingView />;
}
