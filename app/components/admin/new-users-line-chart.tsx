import { Link, useSearchParams } from "react-router";
import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";
import { ArrowRightIcon } from "lucide-react";
import {
  USER_GROWTH_RANGES,
  type DailyNewUsersSummary,
  type UserGrowthRange,
} from "~/lib/admin-users-shared";
import { Button } from "~/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "~/components/ui/chart";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";

const chartConfig = {
  count: {
    label: "Pengguna Baru",
    color: "var(--chart-1)",
  },
} satisfies ChartConfig;

const integerFormatter = new Intl.NumberFormat("id-ID");
const avgFormatter = new Intl.NumberFormat("id-ID", {
  maximumFractionDigits: 1,
});

function isUserGrowthRange(value: string): value is UserGrowthRange {
  return USER_GROWTH_RANGES.some((item) => item.value === value);
}

interface NewUsersLineChartProps {
  data: DailyNewUsersSummary;
}

export function NewUsersLineChart({ data }: NewUsersLineChartProps) {
  const [searchParams, setSearchParams] = useSearchParams();

  const handleRangeChange = (values: string[]) => {
    const next = values[0];
    if (!next || !isUserGrowthRange(next) || next === data.range) return;

    const params = new URLSearchParams(searchParams);
    params.set("range", next);
    setSearchParams(params, { preventScrollReset: true });
  };

  return (
    <Card>
      <CardHeader className="flex flex-col items-stretch gap-4 border-b">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex flex-col gap-1">
            <CardTitle className="text-base">
              Pertumbuhan Pengguna Baru Harian
            </CardTitle>
            <CardDescription>
              Akun baru yang terdaftar per hari (tidak termasuk login ulang akun
              lama) · WIB
            </CardDescription>
          </div>
          <ToggleGroup
            value={[data.range]}
            onValueChange={handleRangeChange}
            variant="outline"
            size="sm"
            spacing={1}
            aria-label="Rentang waktu pertumbuhan pengguna baru"
          >
            {USER_GROWTH_RANGES.map((item) => (
              <ToggleGroupItem
                key={item.value}
                value={item.value}
                className="aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground hover:aria-pressed:bg-primary/90"
              >
                {item.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="flex flex-col gap-0.5 rounded-lg border bg-muted/40 px-3 py-2">
            <span className="text-xs text-muted-foreground">
              Total {data.days} Hari
            </span>
            <span className="text-lg font-semibold tabular-nums">
              {integerFormatter.format(data.totalInRange)}
            </span>
          </div>
          <div className="flex flex-col gap-0.5 rounded-lg border bg-muted/40 px-3 py-2">
            <span className="text-xs text-muted-foreground">Hari Ini</span>
            <span className="text-lg font-semibold tabular-nums">
              {integerFormatter.format(data.todayCount)}
            </span>
          </div>
          <div className="flex flex-col gap-0.5 rounded-lg border bg-muted/40 px-3 py-2">
            <span className="text-xs text-muted-foreground">Rata-rata/Hari</span>
            <span className="text-lg font-semibold tabular-nums">
              {avgFormatter.format(data.avgPerDay)}
            </span>
          </div>
          <div className="flex flex-col gap-0.5 rounded-lg border bg-muted/40 px-3 py-2">
            <span className="text-xs text-muted-foreground">Puncak</span>
            {data.peakDay ? (
              <div className="flex flex-col">
                <span className="text-lg font-semibold leading-tight tabular-nums">
                  {integerFormatter.format(data.peakDay.count)}
                </span>
                <span className="truncate text-xs text-muted-foreground">
                  {data.peakDay.fullDate}
                </span>
              </div>
            ) : (
              <span className="text-lg font-semibold tabular-nums">-</span>
            )}
          </div>
        </div>
      </CardHeader>

      <CardContent className="flex flex-col gap-2">
        <ChartContainer config={chartConfig} className="aspect-auto h-64 w-full">
          <LineChart
            data={data.points}
            accessibilityLayer
            margin={{ top: 12, right: 12, left: 0, bottom: 0 }}
          >
            <CartesianGrid vertical={false} />
            <XAxis
              dataKey="label"
              tickLine={false}
              axisLine={false}
              tickMargin={8}
              minTickGap={24}
            />
            <YAxis
              allowDecimals={false}
              tickLine={false}
              axisLine={false}
              width={32}
              domain={[0, (dataMax: number) => Math.max(dataMax, 1)]}
            />
            <ChartTooltip
              content={
                <ChartTooltipContent
                  indicator="line"
                  labelFormatter={(_, payload) =>
                    String(payload?.[0]?.payload?.fullDate ?? "")
                  }
                />
              }
            />
            <Line
              dataKey="count"
              type="monotone"
              stroke="var(--color-count)"
              strokeWidth={2}
              dot={
                data.days <= 30
                  ? { r: 3, fill: "var(--color-count)" }
                  : false
              }
              activeDot={{ r: 5 }}
            />
          </LineChart>
        </ChartContainer>

        {data.totalInRange === 0 && (
          <p className="text-center text-xs text-muted-foreground">
            Belum ada pendaftar baru pada rentang {data.days} hari terakhir.
          </p>
        )}
      </CardContent>

      <CardFooter className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-xs text-muted-foreground">
          Data dihitung berdasarkan waktu pembuatan akun (UTC+7 / WIB).
        </span>
        <Button
          variant="outline"
          size="sm"
          render={<Link to="/admin/users" />}
          nativeButton={false}
        >
          Kelola Daftar Pengguna
          <ArrowRightIcon data-icon="inline-end" />
        </Button>
      </CardFooter>
    </Card>
  );
}
