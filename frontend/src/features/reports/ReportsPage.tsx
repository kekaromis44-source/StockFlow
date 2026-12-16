import { Boxes, History, TrendingUp } from "lucide-react";
import { PageHeader } from "@/components/common/PageHeader";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { InventoryReportTab } from "@/features/reports/InventoryReportTab";
import { MovementsReportTab } from "@/features/reports/MovementsReportTab";
import { StockFlowReportTab } from "@/features/reports/StockFlowReportTab";
import { pickOption, useUrlParams } from "@/hooks/use-url-params";

const REPORT_TABS = ["inventory", "stock-flow", "movements"] as const;
const TAB_DEFAULTS = { tab: "inventory" };

export function ReportsPage() {
  const [params, setParams] = useUrlParams(TAB_DEFAULTS);
  const tab = pickOption(params.tab, REPORT_TABS, "inventory");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports"
        description="Analyze inventory value, stock flow, and the complete movement audit trail. Every report can be exported as CSV."
      />

      <Tabs value={tab} onValueChange={(value) => setParams({ tab: value })}>
        <TabsList className="w-full justify-start overflow-x-auto sm:w-fit">
          <TabsTrigger value="inventory">
            <Boxes />
            Inventory Value
          </TabsTrigger>
          <TabsTrigger value="stock-flow">
            <TrendingUp />
            Stock Flow
          </TabsTrigger>
          <TabsTrigger value="movements">
            <History />
            Movement History
          </TabsTrigger>
        </TabsList>

        <TabsContent value="inventory">
          <InventoryReportTab />
        </TabsContent>
        <TabsContent value="stock-flow">
          <StockFlowReportTab />
        </TabsContent>
        <TabsContent value="movements">
          <MovementsReportTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
