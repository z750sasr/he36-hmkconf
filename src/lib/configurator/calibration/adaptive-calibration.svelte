<script lang="ts">
  import FixedScrollArea from "$lib/components/fixed-scroll-area.svelte"
  import * as KeyButton from "$lib/components/key-button"
  import * as KeyboardEditor from "$lib/components/keyboard-editor"
  import Switch from "$lib/components/switch.svelte"
  import { Button } from "$lib/components/ui/button"
  import { Input } from "$lib/components/ui/input"
  import { he36KeyLegends } from "$lib/keyboard/he36-layout"
  import { HMK_MAX_DISTANCE } from "$lib/libhmk"
  import {
    calibrationProgress,
    type HE36Calibration,
  } from "$lib/libhmk/commands/he36-calibration"
  import { analogInfoQueryContext } from "../queries/analog-info-query.svelte"
  import CalibrationKeyboard from "./calibration-keyboard.svelte"
  import InputSuppression from "./input-suppression.svelte"
  import ScanStats from "./scan-stats.svelte"

  type Key = Awaited<ReturnType<HE36Calibration["key"]>>
  type Summary = Awaited<ReturnType<HE36Calibration["page"]>>[number]
  type Status = Awaited<ReturnType<HE36Calibration["status"]>>
  type Save = Awaited<ReturnType<HE36Calibration["saveStatus"]>>
  let {
    api,
    capabilities,
    active,
    showReadings = $bindable(),
  }: {
    api: HE36Calibration
    capabilities: Awaited<ReturnType<HE36Calibration["capabilities"]>>
    active: boolean
    showReadings: boolean
  } = $props()
  const analogInfoQuery = analogInfoQueryContext.get()

  let selected = $state(0)
  let key = $state<Key | null>(null)
  let summaries = $state<Summary[]>([])
  let status = $state<Status | null>(null)
  let save = $state<Save | null>(null)
  let draft = $state<{ rest: number; bottom: number } | null>(null)
  let busy = $state(false)
  let actionError = $state("")
  let readError = $state("")
  let refreshing = false
  let lastPage = 0
  const saveLabels = [
    "",
    "Waiting for idle keys",
    "Writing calibration",
    "Saved",
    "Save failed",
    "Flash protected",
  ]
  const complete = $derived(
    summaries.filter((item) => item.progress === 4).length,
  )
  const pending = $derived(
    summaries.some((item) => item.progress !== 0 && item.progress !== 4),
  )
  const locked = $derived(!!(key && key.flags & 4))

  function select(physicalKey: number) {
    if (physicalKey === selected) return
    selected = physicalKey
    key = null
    draft = null
    actionError = ""
  }

  async function refresh(forcePage = false) {
    if (refreshing || !active) return
    refreshing = true
    try {
      const index = selected
      const current = await api.key(index)
      if (index === selected) key = current
      status = await api.status()
      if (forcePage || Date.now() - lastPage >= (status.guided ? 750 : 2500)) {
        const snapshot = []
        for (let start = 0; start < he36KeyLegends.size && active; start += 6) {
          snapshot.push(...(await api.page(start)))
        }
        if (snapshot.length === he36KeyLegends.size) summaries = snapshot
        if (capabilities.writable) save = await api.saveStatus()
        lastPage = Date.now()
      }
      readError = ""
    } catch (error) {
      readError = error instanceof Error ? error.message : String(error)
    } finally {
      refreshing = false
    }
  }

  async function act(operation: () => Promise<unknown>) {
    if (busy) return
    busy = true
    actionError = ""
    try {
      await operation()
      lastPage = 0
      await refresh(true)
    } catch (error) {
      actionError = error instanceof Error ? error.message : String(error)
    } finally {
      busy = false
    }
  }

  $effect(() => {
    if (!active) return
    const loop = () => {
      if (!busy) void refresh()
    }
    loop()
    const timer = setInterval(loop, 350)
    return () => clearInterval(timer)
  })
</script>

<KeyboardEditor.Pane>
  {#if showReadings}
    <CalibrationKeyboard />
  {:else}
    <KeyboardEditor.Keyboard>
      {#snippet keyGenerator(index)}
        {@const summary = summaries[index]}
        <KeyButton.Root
          aria-label={he36KeyLegends.get(index) ?? String(index + 1)}
          aria-pressed={index === selected}
          title={summary ? calibrationProgress[summary.progress] : undefined}
          onclick={() => select(index)}
        >
          <span>{he36KeyLegends.get(index) ?? index + 1}</span>
          {#if status?.guided && summary?.progress}
            <span
              class={{
                "text-emerald-600": summary.progress === 4,
                "text-amber-600": summary.progress === 1,
                "text-destructive": summary.progress === 6,
                "text-sky-600":
                  summary.progress === 2 || summary.progress === 3,
              }}
              >{[
                "",
                "Release",
                "Press",
                "Repeat",
                "Ready",
                "Timeout",
                "Invalid",
              ][summary.progress]}</span
            >
          {:else if summary}
            <span class="text-muted-foreground"
              >{summary.flags & 4
                ? "Locked"
                : summary.flags & 2
                  ? "Ready"
                  : "Learning"}</span
            >
          {/if}
        </KeyButton.Root>
      {/snippet}
    </KeyboardEditor.Keyboard>
  {/if}
  <KeyboardEditor.Menubar
    ><KeyboardEditor.LayoutDialog /></KeyboardEditor.Menubar
  >
</KeyboardEditor.Pane>

<KeyboardEditor.Handle />
<KeyboardEditor.Pane>
  <KeyboardEditor.Container>
    <FixedScrollArea class="flex flex-col gap-5 p-4">
      <ScanStats {active} />
      <Switch
        id="he36-show-key-readings"
        title="Show all 36 key readings"
        description="Show filtered ADC and distance on each key."
        bind:checked={showReadings}
        onCheckedChange={(enabled) => {
          if (enabled) analogInfoQuery.readsEnabled = true
        }}
      />
      {#if showReadings && analogInfoQuery.analogInfo.error}
        <Button
          class="w-fit"
          size="sm"
          variant="outline"
          onclick={() => analogInfoQuery.analogInfo.refetch()}
        >
          Retry key readings
        </Button>
      {/if}
      <InputSuppression {active} />
      <Switch
        id="he36-adaptive-automatic"
        title="Automatic calibration"
        description="Qualify each key at rest and learn from repeated full presses."
        bind:checked={
          () => status?.automatic ?? false,
          (enabled) => void act(() => api.automatic(enabled))
        }
        disabled={busy || !status || status.guided}
      />
      <div class="flex flex-wrap gap-2">
        {#if status?.guided}
          <Button
            size="sm"
            disabled={busy || pending || complete === 0}
            onclick={() => act(() => api.apply())}
          >
            Apply calibration
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onclick={() => act(() => api.cancel())}
          >
            Cancel calibration
          </Button>
        {:else}
          <Button
            size="sm"
            disabled={busy || !status}
            onclick={() => act(() => api.start())}
          >
            Calibrate all keys
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={busy || !status}
            onclick={() => act(() => api.start(selected))}
          >
            Calibrate selected key
          </Button>
        {/if}
        <Button
          size="sm"
          variant="outline"
          disabled={busy ||
            !capabilities.writable ||
            !status?.dirty ||
            status.guided ||
            save?.state === 1 ||
            save?.state === 2}
          onclick={() => act(() => api.save())}>Save calibration</Button
        >
      </div>
      {#if status?.guided}
        <p class="text-sm" role="status">
          Release the highlighted keys. Press each highlighted key fully and
          release it three times. Release all selected keys before applying.
          Host input is paused. {complete} ready.
        </p>
      {:else if status?.timedOut}
        <p class="text-sm" role="status">Guided calibration timed out.</p>
      {/if}
      {#if status?.revalidation}
        <p class="text-sm text-amber-600">
          ADC tuning or key mapping changed. Recalibrate all keys.
        </p>
      {/if}
      {#if actionError || readError}
        <p class="text-sm text-destructive" role="status">
          {actionError || readError}
        </p>
      {/if}
      {#if !capabilities.writable}
        <p class="text-sm text-muted-foreground">
          Calibration changes last until the keyboard restarts. Flash saving is
          disabled in this firmware build.
        </p>
      {:else if save && saveLabels[save.state]}
        <p class="text-sm" role="status">
          {saveLabels[save.state]}{save.state === 3 && status
            ? " ? generation " + status.generation
            : ""}
        </p>
      {/if}
      <section class="grid gap-3">
        <h3 class="font-medium">
          {he36KeyLegends.get(selected)}
          <span class="text-sm text-muted-foreground"
            >? sensor {selected + 1}</span
          >
        </h3>
        {#if key}
          <dl
            class="grid grid-cols-2 gap-x-6 gap-y-1 text-sm tabular-nums sm:grid-cols-4"
          >
            <div>
              <dt>Native ADC</dt>
              <dd>{key.raw}</dd>
            </div>
            <div>
              <dt>Logical ADC</dt>
              <dd>{key.logical}</dd>
            </div>
            <div>
              <dt>Filtered ADC</dt>
              <dd>{key.filtered}</dd>
            </div>
            <div>
              <dt>Noise width</dt>
              <dd>{key.noise} counts</dd>
            </div>
            <div>
              <dt>Rest</dt>
              <dd>{key.rest}</dd>
            </div>
            <div>
              <dt>Bottom-out</dt>
              <dd>{key.bottom}</dd>
            </div>
            <div>
              <dt>Span</dt>
              <dd>{key.span} counts</dd>
            </div>
            <div>
              <dt>Normalized travel</dt>
              <dd>{((key.travel * 100) / 1023).toFixed(1)}%</dd>
            </div>
            <div>
              <dt>Curve estimate</dt>
              <dd>{key.distance} / {HMK_MAX_DISTANCE}</dd>
            </div>
            <div>
              <dt>Actuation</dt>
              <dd>{key.actuation} / {HMK_MAX_DISTANCE}</dd>
            </div>
            <div>
              <dt>Confidence</dt>
              <dd>
                {key.flags & 2
                  ? "Both endpoints"
                  : key.flags & 1
                    ? "Rest only"
                    : "Provisional"}
              </dd>
            </div>
            <div>
              <dt>State</dt>
              <dd>
                {key.armed ? "Armed" : "Waiting for rest"} ? {key.dirty
                  ? "Unsaved"
                  : "Saved"}
              </dd>
            </div>
          </dl>
          <p class="text-sm text-muted-foreground">
            Noise-derived movement floor {key.minimumTravel} / {HMK_MAX_DISTANCE}
          </p>
          {#if key.flags & 16}
            <p class="text-sm text-amber-600">
              This sensor needs attention. Verify released readings and repeat
              calibration.
            </p>
          {/if}
          <div class="grid max-w-2xl gap-2 text-sm">
            <div
              class="relative h-3 overflow-hidden rounded-full bg-muted"
              aria-hidden="true"
            >
              <div
                class="absolute inset-y-0 left-0 bg-primary/20"
                style:width={Math.min(100, (100 * key.noise) / key.span) + "%"}
              ></div>
              <div
                class="absolute inset-y-0 w-0.5 bg-primary"
                style:left={Math.min(
                  99.7,
                  (100 * key.distance) / HMK_MAX_DISTANCE,
                ) + "%"}
              ></div>
              <div
                class="absolute inset-y-0 w-0.5 bg-amber-500"
                style:left={Math.min(
                  99.7,
                  (100 * key.actuation) / HMK_MAX_DISTANCE,
                ) + "%"}
              ></div>
            </div>
            <div
              class="flex flex-wrap justify-between gap-2 text-muted-foreground"
            >
              <span>Rest</span><span>Current travel</span><span
                class="text-amber-600">Actuation</span
              ><span>Bottom-out</span>
            </div>
          </div>
          <div class="flex flex-wrap items-end gap-2">
            {#if draft}
              <label class="grid gap-1 text-sm"
                >Rest ADC <Input
                  type="number"
                  min="0"
                  max="4095"
                  bind:value={draft.rest}
                /></label
              >
              <label class="grid gap-1 text-sm"
                >Bottom ADC <Input
                  type="number"
                  min="0"
                  max="4095"
                  bind:value={draft.bottom}
                /></label
              >
              <Button
                size="sm"
                disabled={busy ||
                  status?.guided ||
                  draft.bottom - draft.rest < capabilities.minimumSpan ||
                  draft.bottom - draft.rest > capabilities.maximumSpan}
                onclick={() =>
                  act(async () => {
                    if (!draft) return
                    await api.set(selected, draft.rest, draft.bottom)
                    draft = null
                  })}>Apply and lock</Button
              >
              <Button size="sm" variant="outline" onclick={() => (draft = null)}
                >Cancel edit</Button
              >
            {:else}
              <Button
                size="sm"
                variant="outline"
                disabled={busy || status?.guided}
                onclick={() => {
                  if (key) draft = { rest: key.rest, bottom: key.bottom }
                }}>Edit endpoints</Button
              >
              <Button
                size="sm"
                variant="outline"
                disabled={busy || status?.guided || !(key.flags & 1)}
                onclick={() => act(() => api.lock(selected, !locked))}
              >
                {locked ? "Unlock automatic learning" : "Lock endpoints"}
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={busy || status?.guided}
                onclick={() => act(() => api.reset(selected))}
                >Reset selected key</Button
              >
            {/if}
          </div>
        {/if}
      </section>
    </FixedScrollArea>
  </KeyboardEditor.Container>
</KeyboardEditor.Pane>
