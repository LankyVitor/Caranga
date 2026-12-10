import { BRAND } from "@/lib/brand";

export default function Logo({ size = 40, className = "" }: { size?: number; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/logo.png" alt={BRAND.name} width={size} height={size} className={`rounded-full ${className}`} />;
}
