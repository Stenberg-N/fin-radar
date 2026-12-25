<script lang="ts">
  import { onMount } from "svelte";
  import type { Chart } from "chart.js";

  import { i18n } from "#lib/i18n/i18n.svelte.ts";
  import type { Transaction } from "#lib/types.ts";
  import { handleDate } from "#lib/utils/helpers.svelte.ts";
  import { transactionCategoryTags } from "#lib/services/transactions.svelte.ts";
  import { userPrefs } from "#lib/stores/prefsStore.ts";

  interface Props {
    /** An array of transactions to render the chart with. */
    transactionsData: Transaction[];
    /** The date that was entered before drawing the chart. */
    searchedDate: string;
  }

  let {
    transactionsData,
    searchedDate,
  }: Props = $props();

  let chartCanvas = $state<HTMLCanvasElement | null>(null);
  let chart: Chart;
  let displayTransactions = $state<Record<string, number>>({});
  const displayDate = $derived(handleDate(searchedDate));

  const updateLegendLabels = () => {
    return (chart: Chart) => {
      return [
        {
          text: i18n.t["transaction-table.type.income"] as string,
          fillStyle: "rgba(170, 255, 170, 0.2)",
          strokeStyle: "#aaffaa",
          lineWidth: 2,
          hidden: false,
          index: 0,
        },
        {
          text: i18n.t["transaction-table.type.expense"] as string,
          fillStyle: "rgba(195, 70, 70, 0.2)",
          strokeStyle: "#c34646",
          lineWidth: 2,
          hidden: false,
          index: 1,
        }
      ];
    };
  };

  onMount(async () => {
    const { Chart, registerables } = await import('chart.js');
    Chart.register(...registerables);

    if (chartCanvas) {
      chart = new Chart(chartCanvas, {
        type: 'bar',
        options: {
          scales: {
            x: {
              ticks: {
                color: 'black'
              }
            },
            y: {
              ticks: {
                color: 'black',
                callback: function(value) {
                  return value.toLocaleString() + $userPrefs.mainPrefs.currency;
                }
              }
            },
          },
          plugins: {
            legend: {
              labels: {
                generateLabels: updateLegendLabels(),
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
              backgroundColor: '',
              borderColor: '',
              borderWidth: 1,
            }
          ]
        }
      });

      drawChart();
    }
  });

  $effect(() => {
    if (i18n.lang !== null && chart) {
      chart.data.labels = Object.entries(displayTransactions).map(([key, _]) => {
        const [category, _type] = key.split("-");
        const item = transactionCategoryTags.find(k => k === category);
        return item ? (i18n.t["add-transaction.categories"] as Record<string, string>)[item] : 'Unknown';
      });
      chart.data.datasets[0].label = i18n.t["charts.amount.total"] as string;

      if (!chart.options.plugins?.legend?.labels?.generateLabels) return;
      chart.options.plugins.legend.labels.generateLabels = updateLegendLabels();

      if (!chart.options.plugins.title) return;
      chart.options.plugins.title.text = handleDate(searchedDate);

      chart.update();
    }
  });

  const drawChart = async () => {
    if (chart) {
      transactionsData.forEach((t) => {
        const key = `${t.category}-${t._type}`;
        displayTransactions[key] = (displayTransactions[key] || 0) + t.amount;
      });

      chart.data.labels = Object.entries(displayTransactions).map(([key, _]) => {
        const [category, _type] = key.split("-");
        const item = transactionCategoryTags.find(k => k === category);
        return item ? (i18n.t["add-transaction.categories"] as Record<string, string>)[item] : 'Unknown';
      });

      chart.data.datasets[0].backgroundColor = Object.entries(displayTransactions).map(([key, _]) => {
        const [category, _type] = key.split("-");
        return _type === "expense" ? "rgba(195, 70, 70, 0.2)" : "rgba(170, 255, 170, 0.2)";
      });

      chart.data.datasets[0].borderColor = Object.entries(displayTransactions).map(([key, _]) => {
        const [category, _type] = key.split("-");
        return _type === "expense" ? "#c34646" : "#aaffaa";
      });

      chart.data.datasets[0].data = Object.values(displayTransactions);
      chart.update();
    }
  };
</script>

<canvas id="chart-canvas" bind:this={chartCanvas}></canvas>

<style>
  canvas {
    filter: drop-shadow(0 4px 8px rgba(0, 0, 0, 0.2));
  }
</style>
