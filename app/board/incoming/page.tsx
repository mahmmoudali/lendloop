import type { Metadata } from "next";
import { IncomingView } from "@/components/loan-views";

export const metadata: Metadata = { title: "Incoming requests" };

export default function Page() {
  return <IncomingView />;
}
