"use client";

import * as React from "react"
import { Area, AreaChart, CartesianGrid, XAxis, YAxis, ResponsiveContainer } from "recharts"

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Badge } from "@/components/ui/badge"

const chartConfig = {
  revenue: {
    label: "Revenue",
    color: "#10b981", // matches green-500 from the project theme
  },
} satisfies ChartConfig

export function RevenueChart({ 
  data, 
  loading, 
  totalMonthlyRevenue 
}: { 
  data: { date: string, revenue: number }[], 
  loading: boolean,
  totalMonthlyRevenue: number
}) {
  const [timeRange, setTimeRange] = React.useState("30d")

  const filteredData = React.useMemo(() => {
    if (!data) return [];
    
    // Sort data chronologically first
    const sortedData = [...data].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
    
    if (sortedData.length === 0) return [];
    
    const referenceDate = new Date(); // Use today as reference
    let daysToSubtract = 30;
    if (timeRange === "90d") {
      daysToSubtract = 90;
    } else if (timeRange === "7d") {
      daysToSubtract = 7;
    }
    
    const startDate = new Date(referenceDate);
    startDate.setDate(startDate.getDate() - daysToSubtract);
    
    return sortedData.filter((item) => {
      const date = new Date(item.date);
      return date >= startDate;
    });
  }, [data, timeRange]);

  const displayedTotal = React.useMemo(() => {
    return filteredData.reduce((sum, item) => sum + (Number(item.revenue) || 0), 0);
  }, [filteredData]);

  return (
    <Card className="p-0 border shadow-sm">
      <CardHeader className="flex flex-col items-stretch space-y-0 border-b p-0 sm:flex-row">
        <div className="flex flex-1 flex-col justify-center gap-1 px-6 py-5 sm:py-6">
          <div className="flex items-center justify-between">
            <CardTitle className="text-lg text-gray-900 font-semibold">Monthly Revenue Trend</CardTitle>
            {loading ? (
              <Skeleton className="h-6 w-28 rounded-full" />
            ) : (
              <Badge className="bg-green-50 text-green-700 border-green-200">
                Total: PKR {displayedTotal.toLocaleString()}
              </Badge>
            )}
          </div>
          <CardDescription className="text-sm text-gray-500">
            Showing interactive revenue history
          </CardDescription>
        </div>
        <div className="flex items-center px-6 py-4 sm:border-l sm:py-6 bg-gray-50/50">
          <Select value={timeRange} onValueChange={setTimeRange}>
            <SelectTrigger
              className="w-[160px] rounded-lg bg-white"
              aria-label="Select a value"
            >
              <SelectValue placeholder="Last 30 days" />
            </SelectTrigger>
            <SelectContent className="rounded-xl">
              <SelectItem value="90d" className="rounded-lg">
                Last 3 months
              </SelectItem>
              <SelectItem value="30d" className="rounded-lg">
                Last 30 days
              </SelectItem>
              <SelectItem value="7d" className="rounded-lg">
                Last 7 days
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
      </CardHeader>
      
      <CardContent className="px-2 sm:p-6">
        {loading ? (
          <Skeleton className="h-[350px] w-full rounded-xl" />
        ) : filteredData.length === 0 ? (
          <div className="flex items-center justify-center h-[350px] border-2 border-dashed border-gray-100 rounded-xl">
             <p className="text-gray-500">No revenue data for selected time range.</p>
          </div>
        ) : (
          <ChartContainer
            config={chartConfig}
            className="aspect-auto h-[400px] w-full"
          >
            <AreaChart data={filteredData} margin={{ top: 24, left: 12, right: 12, bottom: 0 }}>
              <defs>
                <linearGradient id="fillRevenue" x1="0" y1="0" x2="0" y2="1">
                  <stop
                    offset="5%"
                    stopColor="var(--color-revenue)"
                    stopOpacity={0.8}
                  />
                  <stop
                    offset="95%"
                    stopColor="var(--color-revenue)"
                    stopOpacity={0.1}
                  />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} />
              <XAxis
                dataKey="date"
                tickLine={false}
                axisLine={false}
                tickMargin={8}
                minTickGap={32}
                tick={{ fontSize: 12, fill: '#64748b' }}
                tickFormatter={(value) => {
                  const date = new Date(value)
                  return date.toLocaleDateString("en-US", {
                    month: "short",
                    day: "numeric",
                  })
                }}
              />
              <ChartTooltip
                cursor={false}
                content={
                  <ChartTooltipContent
                    labelFormatter={(value: any) => {
                      return new Date(value).toLocaleDateString("en-US", {
                        month: "short",
                        day: "numeric",
                        year: "numeric"
                      })
                    }}
                    indicator="dot"
                    formatter={(value: any) => [`PKR ${Number(value).toLocaleString()}`, 'Revenue']}
                  />
                }
              />
              <Area
                dataKey="revenue"
                type="natural"
                fill="url(#fillRevenue)"
                stroke="var(--color-revenue)"
                strokeWidth={3}
                stackId="a"
              />
              <ChartLegend content={<ChartLegendContent />} />
            </AreaChart>
          </ChartContainer>
        )}
      </CardContent>
    </Card>
  )
}
