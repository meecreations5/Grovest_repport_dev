import PageHeader from "@/components/ui/PageHeader";
import SalesWorkspace from "@/components/leads/SalesWorkspace";
import BusinessNavigation from "@/components/crm/BusinessNavigation";

export default function SalesPage() {
  return <div className="grid gap-5"><BusinessNavigation /><PageHeader eyebrow="GrowVest · Business" title="Business Overview" description="Measure performance and spot business trends. To update leads, proposals or follow-ups, use My Workspace." /><SalesWorkspace /></div>;
}
