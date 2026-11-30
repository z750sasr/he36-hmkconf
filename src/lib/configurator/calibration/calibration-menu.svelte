<!--
This program is free software: you can redistribute it and/or modify it under
the terms of the GNU General Public License as published by the Free Software
Foundation, either version 3 of the License, or (at your option) any later
version.

This program is distributed in the hope that it will be useful, but WITHOUT
ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS
FOR A PARTICULAR PURPOSE. See the GNU General Public License for more
details.

You should have received a copy of the GNU General Public License along with
this program. If not, see <https://www.gnu.org/licenses/>.
-->

<script lang="ts">
  import CommitSlider from "$lib/components/commit-slider.svelte"
  import FixedScrollArea from "$lib/components/fixed-scroll-area.svelte"
  import * as KeyTester from "$lib/components/key-tester"
  import Switch from "$lib/components/switch.svelte"
  import { Button } from "$lib/components/ui/button"
  import { Input } from "$lib/components/ui/input"
  import { keyboardContext } from "$lib/keyboard"
  import { isFeatureAvailable } from "$lib/libhmk"
  import {
    HE36_ADC_SAMPLE_CYCLES,
    HE36_ADC_SETTLE_MAX_US,
    HE36_ADC_SETTLE_MIN_US,
    type HE36AdcTuning,
  } from "$lib/libhmk/commands/he36-adc-tuning"
  import { resource } from "runed"
  import { toast } from "svelte-sonner"
  import { globalStateContext } from "../context.svelte"
  import { analogInfoQueryContext } from "../queries/analog-info-query.svelte"
  import { calibrationQueryContext } from "../queries/calibration.query.svelte"
  import { optionsQueryContext } from "../queries/options-query.svelte"
  import KeyThreshold from "./key-threshold.svelte"

  const keyboard = keyboardContext.get()
  const {
    demo,
    version,
    metadata: {
      adcResolution,
      he36LedConfig,
      he36ScanStats,
      he36InputSuppression,
      he36ProfileNames,
      he36AdcTuning: hasAdcTuning,
    },
  } = keyboard

  const analogInfoQuery = analogInfoQueryContext.get()
  const calibrationQuery = calibrationQueryContext.get()
  const optionsQuery = optionsQueryContext.get()
  const { current: calibration } = $derived(calibrationQuery.calibration)
  const { current: options } = $derived(optionsQuery.options)
  const globalState = globalStateContext.get()
  const adcMax = (1 << adcResolution) - 1
  const restScale = (value: number) => (he36LedConfig ? adcMax - value : value)
  let scanStats = $state<{
    hz: number
    errors: number
    slowProfile: boolean
  } | null>(null)
  let changingSuppression = $state(false)
  let adcTuning = $state<HE36AdcTuning | null>(null)
  let draftSampleCode = $state(0)
  let draftSettleUs = $state(0)
  let loadingAdcTuning = $state(false)
  let savingAdcTuning = $state(false)
  let adcTuningDirty = $derived(
    adcTuning !== null &&
      (draftSampleCode !== adcTuning.sampleCode ||
        draftSettleUs !== adcTuning.settleUs),
  )
  const suppression = resource(
    () => globalState.tab === "calibration" && he36InputSuppression,
    async (active, _, { signal }) => {
      if (!active) return
      const enabled = await keyboard.he36InputSuppression?.()
      signal.throwIfAborted()
      return enabled
    },
  )

  async function loadAdcTuning() {
    if (!keyboard.he36AdcTuning || loadingAdcTuning) return
    loadingAdcTuning = true
    try {
      const tuning = await keyboard.he36AdcTuning()
      adcTuning = tuning
      draftSampleCode = tuning.sampleCode
      draftSettleUs = tuning.settleUs
    } catch (error) {
      toast.error(String(error))
    } finally {
      loadingAdcTuning = false
    }
  }

  async function saveAdcTuning() {
    if (!keyboard.he36AdcTuning || !adcTuningDirty || savingAdcTuning) return
    savingAdcTuning = true
    let staged = false
    try {
      const tuning = await keyboard.he36AdcTuning({
        sampleCode: draftSampleCode,
        settleUs: draftSettleUs,
      })
      staged = true
      if (!keyboard.saveOnboardSettings) {
        throw new Error(
          "This firmware does not support explicit settings save.",
        )
      }
      await keyboard.saveOnboardSettings()
      adcTuning = tuning
      draftSampleCode = tuning.sampleCode
      draftSettleUs = tuning.settleUs
      toast.success(
        "ADC settings saved to slow flash. Manually restart the keyboard to apply them.",
      )
    } catch (error) {
      toast.error(String(error))
      if (staged) {
        // Keep the draft dirty so Save can be retried if the journal failed.
      }
    } finally {
      savingAdcTuning = false
    }
  }

  async function changeSuppression(enabled: boolean) {
    if (changingSuppression || !keyboard.he36InputSuppression) return
    changingSuppression = true
    try {
      suppression.mutate(await keyboard.he36InputSuppression(enabled))
    } catch (error) {
      toast.error(String(error))
      await suppression.refetch()
    } finally {
      changingSuppression = false
    }
  }

  $effect(() => {
    if (
      !he36ScanStats ||
      !keyboard.getScanStats ||
      globalState.tab !== "calibration"
    )
      return
    let active = true
    let pending = false
    async function refresh() {
      if (pending) return
      pending = true
      try {
        const stats = await keyboard.getScanStats?.()
        if (active && stats) scanStats = stats
      } catch {
        if (active) scanStats = null
      } finally {
        pending = false
      }
    }
    void refresh()
    const interval = setInterval(refresh, 2000)
    return () => {
      active = false
      clearInterval(interval)
    }
  })
</script>

<div class="grid size-full grid-cols-[minmax(0,1fr)_24rem]">
  <FixedScrollArea class="flex flex-col gap-4 p-4">
    {#if he36InputSuppression}
      <Switch
        id="suppress-keyboard-input"
        title="Suppress host input"
        description="Pause keyboard, mouse, media, and gamepad input. Hall readings and WebHID controls stay active."
        bind:checked={
          () => suppression.current ?? false,
          (enabled) => void changeSuppression(enabled)
        }
        disabled={demo ||
          changingSuppression ||
          suppression.current === undefined}
      />
      {#if suppression.error}
        <Button
          class="w-fit"
          variant="outline"
          size="sm"
          onclick={() => suppression.refetch()}
        >
          Retry input suppression
        </Button>
      {/if}
    {/if}
    {#if he36LedConfig}
      <Switch
        id="pause-analog-info-reads"
        title="Pause 36-key ADC reads across all keys"
        description="Stops configurator WebHID snapshots only. Firmware sensing, key detection, and typing continue normally."
        bind:checked={
          () => !analogInfoQuery.readsEnabled,
          (paused) => {
            analogInfoQuery.readsEnabled = !paused
          }
        }
        disabled={demo}
      />
    {/if}
    {#if hasAdcTuning && keyboard.he36AdcTuning && keyboard.saveOnboardSettings}
      <div
        class="border-warning/40 bg-warning/10 flex flex-col gap-3 rounded-lg border p-4"
      >
        <div class="space-y-1">
          <h3 class="text-sm font-semibold">Experimental ADC timing test</h3>
          <p class="text-sm text-muted-foreground">
            Values are staged in RAM until you press Save; Save commits the
            entire experimental slow-flash settings journal. Manually restart
            the keyboard to apply them. If scanning fails, use the normal
            recovery process. This is not a qualified calibration range.
          </p>
        </div>
        {#if adcTuning === null}
          <Button
            class="w-fit"
            size="sm"
            variant="outline"
            disabled={demo || loadingAdcTuning}
            onclick={() => void loadAdcTuning()}
          >
            {loadingAdcTuning ? "Reading..." : "Read saved test settings"}
          </Button>
        {:else}
          <label class="grid gap-1 text-sm" for="adc-sample-code">
            ADC sample time
            <select
              id="adc-sample-code"
              class="h-9 rounded-md border border-input bg-background px-2.5"
              bind:value={draftSampleCode}
              disabled={demo || savingAdcTuning}
            >
              {#each HE36_ADC_SAMPLE_CYCLES as cycles, code}
                <option value={code}>{cycles} ADC cycles</option>
              {/each}
            </select>
          </label>
          <label class="grid gap-1 text-sm" for="adc-settle-us">
            Bank settle window (microseconds)
            <Input
              id="adc-settle-us"
              type="number"
              min={HE36_ADC_SETTLE_MIN_US}
              max={HE36_ADC_SETTLE_MAX_US}
              step="1"
              bind:value={draftSettleUs}
              disabled={demo || savingAdcTuning}
            />
          </label>
          <div class="flex flex-wrap gap-2">
            <Button
              size="sm"
              disabled={demo ||
                !adcTuningDirty ||
                savingAdcTuning ||
                !Number.isInteger(draftSampleCode) ||
                !Number.isInteger(draftSettleUs) ||
                draftSettleUs < HE36_ADC_SETTLE_MIN_US ||
                draftSettleUs > HE36_ADC_SETTLE_MAX_US}
              onclick={() => void saveAdcTuning()}
            >
              {savingAdcTuning ? "Saving..." : "Save ADC test settings"}
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={demo || savingAdcTuning}
              onclick={() => void loadAdcTuning()}
            >
              Discard / reload
            </Button>
          </div>
        {/if}
      </div>
    {/if}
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
          Active key configuration · {scanStats.slowProfile
            ? "Slow flash"
            : "RAM"}
        </p>
      {/if}
    {/if}
    {#if !isFeatureAvailable("saveCalibrationThreshold", version)}
      <Switch
        bind:checked={
          () => options?.saveBottomOutThreshold ?? false,
          (v) =>
            options &&
            optionsQuery.set({
              data: { ...options, saveBottomOutThreshold: v },
            })
        }
        disabled={demo || !options}
        id="save-bottom-out-threshold"
        title="Save Bottom Out Threshold"
        description="Periodically save the per-key bottom-out threshold values after some inactivity to be restored on next boot. The saved values will only be cleared on recalibration. This setting applies globally across all profiles."
      />
    {/if}
    <CommitSlider
      bind:committed={
        () => (calibration ? restScale(calibration.initialRestValue) : 0),
        (v) =>
          calibration &&
          calibrationQuery.set({
            data: {
              ...calibration,
              initialRestValue: restScale(v),
            },
          })
      }
      description={he36LedConfig
        ? "Starting estimate on the physical ADC scale. A press lowers the reading. Set the estimate slightly below the resting readings, then recalibrate."
        : "Set the estimate slightly above the resting readings, then recalibrate."}
      disabled={demo || !calibration}
      min={0}
      max={adcMax}
      step={10}
      title={he36LedConfig
        ? "Initial rest estimate (ADC)"
        : "Initial Noise Floor"}
    />
    <CommitSlider
      bind:committed={
        () =>
          calibration?.initialBottomOutThreshold ?? (1 << adcResolution) - 1,
        (v) =>
          calibration &&
          calibrationQuery.set({
            data: {
              ...calibration,
              initialBottomOutThreshold: v,
            },
          })
      }
      description="The initial bottom out threshold represents the estimated change in analog value when a key is fully pressed. It should be set slightly lower than the actual change in analog readings when keys are fully pressed to prevent deadzones. Recalibrate the keyboard to apply changes. This setting applies globally across all profiles."
      disabled={demo || !calibration}
      min={0}
      max={(1 << adcResolution) - 1}
      step={10}
      title="Initial Bottom Out Threshold"
    />
    {#if keyboard.metadata.he36Foundation}
      <KeyThreshold />
    {/if}
    <div class="flex gap-2">
      <Button
        disabled={demo}
        onclick={() => analogInfoQuery.recalibrate()}
        size="sm"
        variant="destructive"
      >
        Recalibrate
      </Button>
      {#if isFeatureAvailable("saveCalibrationThreshold", version)}
        <Button
          disabled={demo}
          onclick={async () => {
            await keyboard.saveCalibrationThreshold()
            toast.success("Successfully saved calibration threshold.")
          }}
          size="sm"
        >
          Save Current Threshold
        </Button>
      {/if}
    </div>
  </FixedScrollArea>
  <FixedScrollArea class="flex flex-col gap-4 p-4">
    <KeyTester.Root>
      <div class="flex flex-col gap-2">
        <div class="text-sm font-medium">Pressed Keys</div>
        <KeyTester.Press class="h-32 w-full" />
      </div>
      <div class="flex flex-col gap-2">
        <div class="text-sm font-medium">Released Keys</div>
        <KeyTester.Release class="h-32 w-full" />
      </div>
    </KeyTester.Root>
  </FixedScrollArea>
</div>
