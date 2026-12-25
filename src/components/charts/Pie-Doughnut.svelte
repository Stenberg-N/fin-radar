<script lang="ts">
  import type { Chart } from 'chart.js';
  import { onMount } from 'svelte';

  import { i18n } from '#lib/i18n/i18n.svelte.ts';
  import type { Transaction } from '#lib/types.ts';
  import { handleDate } from '#lib/utils/helpers.svelte.ts';
  import { transactionCategoryTags } from '#lib/services/transactions.svelte.ts';

  interface Props {
    /** An array of transactions to render the chart with. */
    transactionsData: Transaction[];
    /** The date that was entered before drawing the chart. */
    searchedDate: string;
    type?: "pie" | "doughnut";
  }

  let {
    transactionsData,
    type = "pie",
    searchedDate,
  }: Props = $props();

  let chartCanvas: HTMLCanvasElement | null = null;
  let chart: Chart;
  let displayTransactions = $state<Record<string, number>>({});
  const displayDate = $derived(handleDate(searchedDate));

  onMount(async () => {
    const { Chart, registerables } = await import('chart.js');
    Chart.register(...registerables);
    if (chartCanvas) {
      chart = new Chart(chartCanvas, {
        type: type,
        options: {
          plugins: {
            legend: {
              labels: {
                color: 'black',
                font: {
                  weight: 'bold'
                }
              }
            },
            title: {
              display: true,
              text: displayDate,
              color: 'black',
              font: {
                weight: 'bold',
                size: 18
              }
            }
          }
        },
        data: {
          labels: [],
          datasets: [
            {
              data: [],
              label: i18n.t["charts.amount.total"] as string,
              backgroundColor: ["#4F46E5", "#F59E0B", "#10B981", "#EF4444", "#8B5CF6", "#06B6D4", "#84CC16", "#F97316", "#A855F7", "#0EA5E9", "#22C55E", "#EAB308", "#EC4899", "#3B82F6", "#14B8A6"],
              borderWidth: 3,
              borderColor: "rgba(180, 180, 180)",
              hoverBorderColor: "rgba(255, 70, 70, 1)"
            }
          ]
        }
      });
    }

    drawChart();
  });

  $effect(() => {
    if (i18n.lang !== null && chart) {
      chart.data.labels = Object.entries(displayTransactions).map(([key, amount]) => {
        const item = transactionCategoryTags.find(k => k === key);
        return item ? (i18n.t["add-transaction.categories"] as Record<string, string>)[item] : 'Unknown';
      });

      chart.data.datasets[0].label = i18n.t["charts.amount.total"] as string;

      if (!chart.options.plugins?.title) return;
      chart.options.plugins.title.text = handleDate(searchedDate);

      chart.update();
    }
  });

  const drawChart = () => {
    transactionsData.forEach((t) => {
      const key = t.category;
      displayTransactions[key] = (displayTransactions[key] || 0) + t.amount;
    });

    chart.data.labels = Object.entries(displayTransactions).map(([key, amount]) => {
      const item = transactionCategoryTags.find(k => k === key);
      return item ? (i18n.t["add-transaction.categories"] as Record<string, string>)[item] : 'Unknown';
    });

    chart.data.datasets[0].data = Object.values(displayTransactions);

    chart.update();
  };
</script>

<canvas bind:this={chartCanvas}></canvas>

<style>
  canvas {
    filter: drop-shadow(0 4px 8px rgba(0, 0, 0, 0.2));
  }
</style>
