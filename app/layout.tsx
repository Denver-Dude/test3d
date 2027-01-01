import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Mini Print Lab | Online 3D Print Quote",
  description: "Experiment with 3D model uploads, print settings and estimated quotes.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
