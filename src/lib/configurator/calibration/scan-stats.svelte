<script lang="ts">
  import { keyboardContext } from "$lib/keyboard"

  const { active }: { active: boolean } = $props()
  const keyboard = keyboardContext.get()
  const { he36ScanStats, he36ProfileNames } = keyboard.metadata
  let scanStats = $state<Awaited<
    ReturnType<NonNullable<typeof keyboard.getScanStats>>
  > | null>(null)

  $effect(() => {
    if (!active || !he36ScanStats || !keyboard.getScanStats) return
    let stopped = false
    let pending = false
    async function refresh() {
      if (pending) return
      pending = true
      try {
        const stats = await keyboard.getScanStats?.()
        if (!stopped && stats) scanStats = stats
      } catch {
        if (!stopped) scanStats = null
      } finally {
        pending = false
      }
    }
    void refresh()
    const interval = setInterval(refresh, 2000)
    return () => {
      stopped = true
      clearInterval(interval)
    }
  })
</script>

{#if he36ScanStats}
  <p class="text-sm">
    Full 36-key scan rate: {scanStats?.hz ? `${scanStats.hz} Hz` : "—"}
    {#if scanStats}
      <span class="text-muted-foreground">
        · ADC stalls since boot: {scanStats.errors}</span
      >
    {/if}
  </p>
  {#if he36ProfileNames && scanStats}
    <p class="text-sm text-muted-foreground">
      Active key configuration · {scanStats.slowProfile ? "Slow flash" : "RAM"}
    </p>
  {/if}
{/if}
