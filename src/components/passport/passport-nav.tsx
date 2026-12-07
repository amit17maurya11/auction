import { TabNav } from "@/components/ui/tab-nav";

export function PassportNav() {
  return (
    <TabNav
      tabs={[
        { href: "/passport", label: "Overview", exact: true },
        { href: "/passport/stats", label: "Statistics" },
        { href: "/passport/achievements", label: "Achievements" },
        { href: "/passport/highlights", label: "Highlights" },
        { href: "/passport/certificates", label: "Certificates" },
        { href: "/passport/edit", label: "Edit passport" },
      ]}
    />
  );
}
