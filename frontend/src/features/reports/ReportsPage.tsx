import { Boxes, History, TrendingUp } from "lucide-react";
import { PageHeader } from "@/components/common/PageHeader";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { InventoryReportTab } from "@/features/reports/InventoryReportTab";
import { MovementsReportTab } from "@/features/reports/MovementsReportTab";
import { StockFlowReportTab } from "@/features/reports/StockFlowReportTab";

export function ReportsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports"
        description="Analyze inventory value, stock flow, and the complete movement audit trail. Every report can be exported as CSV."
      />

      <Tabs defaultValue="inventory">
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
