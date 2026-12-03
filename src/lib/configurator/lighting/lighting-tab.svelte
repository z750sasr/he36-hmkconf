<script lang="ts">
  import AreaSelect from "$lib/components/area-select.svelte"
  import FixedScrollArea from "$lib/components/fixed-scroll-area.svelte"
  import { KeyboardEditorKeyboard } from "$lib/components/keyboard-editor"
  import * as KeycodeButton from "$lib/components/keycode-button"
  import LayerSelect from "$lib/components/layer-select.svelte"
  import { Badge } from "$lib/components/ui/badge"
  import { Button } from "$lib/components/ui/button"
  import { keyboardContext } from "$lib/keyboard"
  import { getKeycodeMetadata } from "$lib/keycodes"
  import {
    HE36_LED_BAR_COUNT,
    he36ColorHex,
    he36DeviceColor,
    he36LedCaps,
    type HE36LedCap,
    type HE36LedCaps,
    type HE36LedZone,
  } from "$lib/libhmk/commands/he36-led"
  import { Toggle } from "bits-ui"
  import { untrack } from "svelte"
  import { SvelteSet } from "svelte/reactivity"
  import { displayLayoutContext, globalStateContext } from "../context.svelte"
  import { he36LedQueryContext } from "../queries/he36-led-query.svelte"
  import { keymapQueryContext } from "../queries/keymap-query.svelte"
  import { profileQueryContext } from "../queries/profile-query.svelte"
  import ColorPicker from "./color-picker.svelte"
  import LightingPolicy from "./lighting-policy.svelte"
  import RgbEffectControls from "./rgb-effect-controls.svelte"

  const keyboard = keyboardContext.get()
  const {
    numKeys,
    he36PersistentSettings,
    he36LayerRgb,
    he36RgbEffects,
    he36RainbowEffects,
    he36RgbFx,
    he36LightbarHalfSpeed,
    he36RgbBrightnessExperiment,
    he36RgbBrightnessPersistent,
  } = keyboard.metadata
  const { he36Reference } = displayLayoutContext.get()
  const { profile, tab } = $derived(globalStateContext.get())
  const query = he36LedQueryContext.get()
  const profiles = profileQueryContext.get()
  const keymapQuery = keymapQueryContext.get()
  const { current: keymap } = $derived(keymapQuery.keymap)
  const {
    current: palette,
    loading,
    error: readError,
  } = $derived(query.palette)
  const {
    current: effects,
    loading: loadingEffects,
    error: effectError,
  } = $derived(query.effects)
  const selectedKeys = new SvelteSet<number>()
  const selectedBar = new SvelteSet<number>()
  let keyPaint = $state("#ffffff")
  let barPaint = $state("#ffffff")
  let editKeys = $state(false)
  let editBar = $state(false)
  let applying = $state(false)
  let error = $state("")
  const paletteReady = $derived(
    palette?.profile === profile && palette?.layer === query.layer,
  )
  const matchingEffects = $derived(
    effects?.profile === profile ? effects : null,
  )
  const keysCustomActive = $derived(
    query.layer > 0 ||
      matchingEffects?.keys.mode === 0 ||
      matchingEffects?.keys.available === false,
  )
  const barCustomActive = $derived(
    query.layer > 0 ||
      matchingEffects?.bar.mode === 0 ||
      matchingEffects?.bar.available === false,
  )
  const showKeys = $derived(!he36RgbEffects || keysCustomActive || editKeys)
  const showBar = $derived(!he36RgbEffects || barCustomActive || editBar)

  $effect(() => {
    if (profile >= 0 && query.layer >= 0) {
      selectedKeys.clear()
      selectedBar.clear()
      editKeys = false
      editBar = false
    }
  })

  const lightingZones = ["keys", "bar"] as const
  let brightnessCaps = $state<HE36LedCaps | null>(null)
  let brightnessBusy = $state(false)
  let brightnessError = $state("")

  async function loadBrightnessCaps() {
    if (
      !he36RgbBrightnessExperiment ||
      !keyboard.he36RgbBrightness ||
      brightnessBusy
    )
      return
    brightnessBusy = true
    brightnessError = ""
    try {
      brightnessCaps = await keyboard.he36RgbBrightness()
    } catch (error) {
      brightnessError = String(error)
    } finally {
      brightnessBusy = false
    }
  }

  $effect(() => {
    if (tab === "lighting" && he36RgbBrightnessExperiment)
      untrack(() => void loadBrightnessCaps())
  })

  async function setBrightnessCap(zone: HE36LedZone, cap: HE36LedCap) {
    if (!keyboard.he36RgbBrightness || !brightnessCaps || brightnessBusy) return
    brightnessBusy = true
    brightnessError = ""
    try {
      brightnessCaps = await keyboard.he36RgbBrightness({ zone, cap })
    } catch (error) {
      brightnessError = String(error)
    } finally {
      brightnessBusy = false
    }
  }

  async function applyColor(zone: "keys" | "bar") {
    const selected = zone === "keys" ? selectedKeys : selectedBar
    if (selected.size === 0 || applying || !paletteReady) return
    const target = { profile, layer: query.layer }
    error = ""
    applying = true
    const color = he36DeviceColor(zone === "keys" ? keyPaint : barPaint)
    const runs: number[][] = []
    for (const index of [...selected].sort((a, b) => a - b)) {
      const run = runs.at(-1)
      if (run && run[0] + run.length === index) run.push(index)
      else runs.push([index])
    }
    try {
      for (const run of runs) {
        await query.set(
          zone,
          run[0],
          run.map(() => color),
          target,
        )
      }
      if (zone === "keys") selectedKeys.clear()
      else selectedBar.clear()
    } catch (err) {
      error = String(err)
    } finally {
      applying = false
    }
  }

  function keycodeLabel(keycode: number | undefined) {
    return keycode === undefined ? "—" : getKeycodeMetadata(keycode).name
  }

  function foreground(hex: string) {
    const channels = [1, 3, 5].map((offset) => {
      const value = parseInt(hex.slice(offset, offset + 2), 16) / 255
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
    })
    const luminance =
      0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2]
    return luminance > 0.179 ? "#101010" : "#fff"
  }

  function keyColor(key: number) {
    return he36ColorHex(palette?.keys[key] ?? [0, 0, 0])
  }

  function barColor(index: number) {
    return he36ColorHex(palette?.bar[index] ?? [0, 0, 0])
  }
</script>

<FixedScrollArea class="h-full">
  <div class="mx-auto flex max-w-5xl flex-col gap-6 p-6">
    <section class="flex flex-col gap-2">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <h2 class="font-semibold">Lighting</h2>
          <Badge variant="secondary">{profiles.nameFor(profile)}</Badge>
        </div>
        {#if he36LayerRgb}
          <LayerSelect bind:layer={query.layer} numLayers={3} />
        {/if}
      </div>
      <p class="text-sm text-muted-foreground">
        {#if he36PersistentSettings}
          Select Save to keyboard to keep your lighting changes after power-off.
        {:else}
          Colors reset when the keyboard loses power.
        {/if}
      </p>
    </section>

    {#if error}
      <p class="text-sm text-destructive" role="alert">{error}</p>
    {/if}

    {#if keyboard.metadata.he36LightingPolicy && keyboard.he36LightingPolicy && tab === "lighting"}
      <LightingPolicy />
    {/if}

    {#if he36RgbBrightnessExperiment}
      <section class="flex flex-col gap-2 rounded-lg border p-4">
        <h3 class="text-sm font-medium">Experimental brightness limits</h3>
        <p class="text-sm text-muted-foreground">
          {#if he36RgbBrightnessPersistent}
            Use Save to keyboard to keep these limits after power-off.
          {:else}
            These limits reset to 32 when the keyboard restarts.
          {/if}
          The 256 setting uses the maximum 8-bit output of 255. Dense scenes are limited
          to the original duty budget.
        </p>
        {#if brightnessCaps}
          <div class="flex flex-wrap gap-4">
            {#each lightingZones as zone (zone)}
              <label class="grid gap-1 text-sm">
                {zone === "keys" ? "Keyboard maximum" : "Lightbar maximum"}
                <select
                  class="rounded-md border border-input bg-background p-2"
                  value={brightnessCaps[zone]}
                  disabled={brightnessBusy}
                  onchange={(event) => {
                    const cap = Number(event.currentTarget.value) as HE36LedCap
                    event.currentTarget.value = String(
                      brightnessCaps?.[zone] ?? 32,
                    )
                    void setBrightnessCap(zone, cap)
                  }}
                >
                  {#each he36LedCaps as cap (cap)}
                    <option value={cap}>{cap}</option>
                  {/each}
                </select>
              </label>
            {/each}
          </div>
        {:else if brightnessBusy}
          <p class="text-sm text-muted-foreground">
            Reading brightness limits...
          </p>
        {:else}
          <Button
            class="w-fit"
            variant="outline"
            size="sm"
            onclick={loadBrightnessCaps}
          >
            Read brightness limits
          </Button>
        {/if}
        {#if brightnessError}
          <p class="text-sm text-destructive" role="alert">{brightnessError}</p>
        {/if}
      </section>
    {/if}

    {#if he36RgbEffects && query.layer === 0}
      {#if effectError}
        <div class="flex flex-wrap items-center gap-3">
          <p class="text-sm text-destructive" role="alert">
            Could not read effect settings. {String(effectError)}
          </p>
          <Button
            variant="outline"
            size="sm"
            onclick={() => query.effects.refetch()}
          >
            Retry effects
          </Button>
        </div>
      {:else if loadingEffects || effects?.profile !== profile}
        <p class="text-sm text-muted-foreground">
          Reading the profile’s RGB effects…
        </p>
      {:else}
        {#if !effects.keys.available || !effects.bar.available}
          <p class="text-sm text-destructive" role="status">
            The keyboard could not verify its effect code. It is using saved
            custom colors.
          </p>
        {/if}
        {#key effects.profile}
          <div class="grid items-start gap-4 lg:grid-cols-2">
            <RgbEffectControls
              zone="keys"
              current={effects.keys}
              supportsRainbow={he36RainbowEffects}
              supportsFx={he36RgbFx}
              apply={(effect) => query.setEffect(profile, "keys", effect)}
            />
            <RgbEffectControls
              zone="bar"
              current={effects.bar}
              supportsHalfSpeed={he36LightbarHalfSpeed}
              apply={(effect) => query.setEffect(profile, "bar", effect)}
            />
          </div>
          {#if !keysCustomActive || !barCustomActive}
            <div class="flex flex-wrap gap-2">
              {#if !keysCustomActive}
                <Button
                  variant="outline"
                  size="sm"
                  aria-expanded={editKeys}
                  onclick={() => (editKeys = !editKeys)}
                >
                  {editKeys ? "Hide saved key colors" : "Edit saved key colors"}
                </Button>
              {/if}
              {#if !barCustomActive}
                <Button
                  variant="outline"
                  size="sm"
                  aria-expanded={editBar}
                  onclick={() => (editBar = !editBar)}
                >
                  {editBar
                    ? "Hide saved lightbar colors"
                    : "Edit saved lightbar colors"}
                </Button>
              {/if}
            </div>
          {/if}
        {/key}
      {/if}
    {/if}

    {#if showKeys || showBar}
      {#if readError}
        <div class="flex items-center gap-3">
          <p class="text-sm text-destructive" role="alert">
            Could not read LED colors. {String(readError)}
          </p>
          <Button
            variant="outline"
            size="sm"
            onclick={() => query.palette.refetch()}
          >
            Retry
          </Button>
        </div>
      {:else if loading || !palette || palette.profile !== profile || palette.layer !== query.layer}
        <p class="text-sm text-muted-foreground">
          Reading the active profile’s LED colors…
        </p>
      {:else}
        {#if showKeys}
          <section
            class="flex flex-col gap-3 rounded-lg border bg-card p-4 text-card-foreground"
          >
            <div class="flex flex-wrap items-center justify-between gap-2">
              <h3 class="font-medium">
                {he36RgbEffects && query.layer === 0
                  ? "Saved per-key colors"
                  : "Per-key colors"}
              </h3>
            </div>
            {#if he36LayerRgb && query.layer > 0}
              <p class="text-sm text-muted-foreground">
                Holding Fn on Layer {query.layer} shows its custom colors.
                {he36RgbEffects ? "Keys and lightbar segments" : "Keys"} without an
                override use their Layer 0 custom colors.
              </p>
            {:else if he36RgbEffects && effects?.keys.mode !== 0}
              <p class="text-sm text-muted-foreground">
                The keyboard uses this palette when its preset is Custom colors.
              </p>
            {/if}
            <div class="flex flex-wrap items-center gap-2">
              <ColorPicker
                label="Color to apply to selected keys"
                bind:value={keyPaint}
                disabled={applying}
              />
              <Button
                size="sm"
                disabled={selectedKeys.size === 0 || applying || !paletteReady}
                onclick={() => applyColor("keys")}
              >
                Apply to {selectedKeys.size || "selected"} keys
              </Button>
              <Button
                variant="ghost"
                size="sm"
                disabled={selectedKeys.size === 0 || applying}
                onclick={() => selectedKeys.clear()}
              >
                Clear selection
              </Button>
              {#if he36Reference}
                <span class="text-xs text-muted-foreground">
                  Illustrative layout · sensor indexed
                </span>
              {/if}
            </div>

            <AreaSelect
              selections={selectedKeys}
              class={applying ? "pointer-events-none" : undefined}
            >
              {#if he36Reference}
                <KeyboardEditorKeyboard
                  class="h-[min(25rem,50svh)] flex-none p-2"
                >
                  {#snippet keyGenerator(key)}
                    {@const color = keyColor(key)}
                    {@const code = keymap?.[query.layer]?.[key]}
                    <Toggle.Root
                      bind:pressed={
                        () => selectedKeys.has(key),
                        (pressed) => {
                          if (pressed) selectedKeys.add(key)
                          else selectedKeys.delete(key)
                        }
                      }
                      aria-label="Select key {keycodeLabel(
                        code,
                      )}, LED index {key}"
                      data-selectable
                      data-selectable-index={key}
                      onmousedown={(event) => event.stopPropagation()}
                      class="size-full rounded-md"
                      disabled={applying}
                    >
                      {#snippet child({ props })}
                        {#if code === undefined}
                          <button
                            type="button"
                            style="background-color: {color}; color: {foreground(
                              color,
                            )}"
                            class="flex size-full flex-col items-center justify-center rounded-md border p-1 text-[0.65em] text-card-foreground ring-offset-background outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=on]:ring-2 data-[state=on]:ring-primary"
                            {...props}
                          >
                            <span>Key {key + 1}</span>
                          </button>
                        {:else}
                          <KeycodeButton.Root
                            keycode={code}
                            style="background-color: {color}; color: {foreground(
                              color,
                            )}"
                            class="border-card-foreground/20 p-1 text-card-foreground ring-offset-background outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=on]:ring-2 data-[state=on]:ring-primary"
                            {...props}
                          />
                        {/if}
                      {/snippet}
                    </Toggle.Root>
                  {/snippet}
                </KeyboardEditorKeyboard>
              {:else}
                <div
                  class="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6"
                >
                  {#each Array.from({ length: numKeys }, (_, index) => index) as index (index)}
                    {@const code = keymap?.[query.layer]?.[index]}
                    <Toggle.Root
                      bind:pressed={
                        () => selectedKeys.has(index),
                        (pressed) => {
                          if (pressed) selectedKeys.add(index)
                          else selectedKeys.delete(index)
                        }
                      }
                      aria-label="Select key {keycodeLabel(
                        code,
                      )}, LED index {index}"
                      data-selectable
                      data-selectable-index={index}
                      onmousedown={(event) => event.stopPropagation()}
                      disabled={applying}
                    >
                      {#snippet child({ props })}
                        <button
                          type="button"
                          style="background-color: {keyColor(
                            index,
                          )}; color: {foreground(keyColor(index))}"
                          class="flex w-full items-center justify-between gap-2 rounded-md border p-3 text-sm text-card-foreground ring-offset-background outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=on]:ring-2 data-[state=on]:ring-primary"
                          {...props}
                        >
                          <span
                            >{code === undefined
                              ? `Key ${index + 1}`
                              : keycodeLabel(code)}</span
                          >
                        </button>
                      {/snippet}
                    </Toggle.Root>
                  {/each}
                </div>
              {/if}
            </AreaSelect>
          </section>
        {/if}

        {#if showBar}
          <section
            class="flex flex-col gap-3 rounded-lg border bg-card p-4 text-card-foreground"
          >
            <div class="flex flex-wrap items-center justify-between gap-2">
              <h3 class="font-medium">
                {he36RgbEffects && query.layer === 0
                  ? "Saved lightbar colors"
                  : "Lightbar"}
              </h3>
              <span class="text-xs text-muted-foreground"
                >{HE36_LED_BAR_COUNT} LEDs</span
              >
            </div>
            <p class="text-sm text-muted-foreground">
              {he36RgbEffects && query.layer === 0 && effects?.bar.mode !== 0
                ? "The lightbar uses this palette when its preset is Custom colors."
                : "Select one or more segments to apply the same color."}
            </p>
            <div class="flex flex-wrap items-center gap-2">
              <ColorPicker
                label="Color to apply to selected lightbar LEDs"
                bind:value={barPaint}
                disabled={applying}
              />
              <Button
                size="sm"
                disabled={selectedBar.size === 0 || applying || !paletteReady}
                onclick={() => applyColor("bar")}
              >
                Apply to {selectedBar.size || "selected"} LEDs
              </Button>
              <Button
                variant="ghost"
                size="sm"
                disabled={selectedBar.size === 0 || applying}
                onclick={() => selectedBar.clear()}
              >
                Clear selection
              </Button>
            </div>
            <AreaSelect
              selections={selectedBar}
              class={[
                "grid grid-cols-5 gap-1 rounded-full border bg-zinc-950 p-2 shadow-inner",
                applying && "pointer-events-none",
              ]}
            >
              {#each Array.from({ length: HE36_LED_BAR_COUNT }, (_, index) => index) as index (index)}
                <Toggle.Root
                  bind:pressed={
                    () => selectedBar.has(index),
                    (pressed) => {
                      if (pressed) selectedBar.add(index)
                      else selectedBar.delete(index)
                    }
                  }
                  aria-label="Select light bar LED {index + 1}"
                  data-selectable
                  data-selectable-index={index}
                  onmousedown={(event) => event.stopPropagation()}
                  disabled={applying}
                >
                  {#snippet child({ props })}
                    <button
                      type="button"
                      style="background-color: {barColor(
                        index,
                      )}; color: {foreground(barColor(index))}"
                      class="flex min-h-9 items-center justify-center rounded-sm border border-white/15 text-xs font-medium shadow-inner outline-none first:rounded-l-full last:rounded-r-full focus-visible:ring-2 focus-visible:ring-white data-[state=on]:ring-2 data-[state=on]:ring-white data-[state=on]:ring-inset"
                      {...props}
                    >
                      {index + 1}
                    </button>
                  {/snippet}
                </Toggle.Root>
              {/each}
            </AreaSelect>
          </section>
        {/if}

        <div class="flex justify-end">
          <Button
            variant="outline"
            size="sm"
            onclick={() => {
              query.palette.refetch()
              if (he36RgbEffects) query.effects.refetch()
            }}
          >
            Refresh from keyboard
          </Button>
        </div>
      {/if}
    {/if}
  </div>
</FixedScrollArea>
